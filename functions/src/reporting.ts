import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, type Query } from 'firebase-admin/firestore';
import {
  addDays,
  csvCell,
  exportFileName,
  isDayKey,
  periodKeyFor,
  periodRangeFor,
  REPORT_COLUMNS,
  reportRow,
  type ReportFilter,
  type ReportSheet,
  type ReportWeeks,
  type ReportWeeksRequest,
  type Totals,
  type TimeEntryDoc,
  type TimesheetDoc,
} from '@sabeel/shared';
import { requireManagerOrAdmin } from './auth';
import { guarded, sentryDsn } from './sentry';

function validate(data: unknown): ReportFilter {
  const d = data as Partial<ReportFilter> | null;
  if (!d || !isDayKey(d.fromKey) || !isDayKey(d.toKey)) {
    throw new HttpsError('invalid-argument', 'fromKey and toKey must be YYYY-MM-DD.');
  }
  if (d.fromKey > d.toKey) {
    throw new HttpsError('invalid-argument', 'fromKey must be on or before toKey.');
  }
  return {
    fromKey: d.fromKey,
    toKey: d.toKey,
    ...(typeof d.uid === 'string' ? { uid: d.uid } : {}),
    ...(typeof d.activityId === 'string' ? { activityId: d.activityId } : {}),
    ...(d.includeUnapproved === true ? { includeUnapproved: true } : {}),
  };
}

/**
 * Ids (`${uid}_${periodKey}`) of APPROVED timesheets whose period overlaps the
 * inclusive [fromKey, toKey] dayKey range. Periods span at most 7 days, so a
 * period overlapping the range must start no earlier than fromKey-6.
 */
function approvedPeriodsQuery(fromKey: string, toKey: string): Query {
  return getFirestore()
    .collection('timesheets')
    .where('status', '==', 'approved')
    .where('periodKey', '>=', addDays(fromKey, -6))
    .where('periodKey', '<=', toKey);
}

/** Build the filtered, dayKey-ordered query shared by the CSV export and totals. */
function entriesQuery(input: ReportFilter): Query {
  let q: Query = getFirestore().collection('timeEntries');
  if (input.uid) q = q.where('uid', '==', input.uid);
  if (input.activityId) q = q.where('activityId', '==', input.activityId);
  q = q
    .where('dayKey', '>=', input.fromKey)
    .where('dayKey', '<=', input.toKey)
    .orderBy('dayKey');
  return q;
}

/**
 * Official reports read the hours and their approvals at the same point in
 * time. Otherwise a concurrent edit and approval can certify an older set.
 */
async function reportEntries(input: ReportFilter): Promise<TimeEntryDoc[]> {
  const db = getFirestore();
  const entries = entriesQuery(input);
  const closedRows = (docs: { data(): unknown }[]) => docs
    .map((doc) => doc.data() as TimeEntryDoc)
    .filter((entry) => entry.end !== null);
  if (input.includeUnapproved) return closedRows((await entries.get()).docs);

  return db.runTransaction(async (tx) => {
    const [hours, sheets] = await Promise.all([
      tx.get(entries),
      tx.get(approvedPeriodsQuery(input.fromKey, input.toKey)),
    ]);
    const approved = new Map(sheets.docs.map((doc) => [doc.id, (doc.data() as TimesheetDoc).toKey]));
    return closedRows(hours.docs).filter((entry) => {
      const toKey = approved.get(entry.uid + '_' + entry.periodKey);
      return toKey !== undefined && entry.dayKey >= entry.periodKey && entry.dayKey <= toKey;
    });
  }, { readOnly: true });
}

/** Closed entries (approved-only unless asked otherwise) → CSV, times rendered
 *  in each entry's own timezone. People show as name + email, never raw uids. */
export async function buildCsv(input: ReportFilter): Promise<string> {
  const rows = await reportEntries(input);

  const uids = [...new Set(rows.map((e) => e.uid))];
  const people = new Map<string, { name: string; email: string }>();
  await Promise.all(
    uids.map(async (uid) => {
      const u = await getFirestore().collection('users').doc(uid).get();
      people.set(uid, {
        name: (u.data()?.displayName as string) ?? uid,
        email: (u.data()?.email as string) ?? '',
      });
    }),
  );

  const lines = [REPORT_COLUMNS.map(csvCell).join(',')];
  for (const e of rows) {
    const person = people.get(e.uid) ?? { name: e.uid, email: '' };
    lines.push(reportRow(e, person).map(csvCell).join(','));
  }
  return lines.join('\n');
}

/**
 * In-memory rollups over the same filtered set, for the reportTotals callable.
 * Reports has asked reportWeeks since v0.35.0; this stays while builds before
 * it are installed (remove it once the update floor passes 0.35.0).
 */
export async function computeTotals(input: ReportFilter): Promise<Totals> {
  const rows = await reportEntries(input);

  const act = new Map<string, { activityName: string; minutes: number }>();
  const per = new Map<string, number>();
  let total = 0;
  for (const e of rows) {
    const m = e.durationMinutes ?? 0;
    total += m;
    const a = act.get(e.activityId) ?? { activityName: e.activityName, minutes: 0 };
    a.minutes += m;
    act.set(e.activityId, a);
    per.set(e.uid, (per.get(e.uid) ?? 0) + m);
  }

  // Resolve display names so the dashboard shows people, not uids.
  const names = new Map<string, string>();
  await Promise.all(
    [...per.keys()].map(async (uid) => {
      const u = await getFirestore().collection('users').doc(uid).get();
      names.set(uid, (u.data()?.displayName as string) ?? uid);
    }),
  );

  return {
    totalMinutes: total,
    byActivity: [...act.entries()]
      .map(([activityId, v]) => ({ activityId, ...v }))
      .sort((a, b) => b.minutes - a.minutes),
    byPerson: [...per.entries()]
      .map(([uid, minutes]) => ({ uid, displayName: names.get(uid) ?? uid, minutes }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

/** Twelve months of everyone's weeks, the most Reports asks for at once. */
const MAX_DAYS_EVERYONE = 12 * 31;

function validateWeeks(data: unknown): ReportWeeksRequest {
  const d = data as Partial<ReportWeeksRequest> | null;
  if (!d || !isDayKey(d.fromKey) || !isDayKey(d.toKey)) {
    throw new HttpsError('invalid-argument', 'fromKey and toKey must be YYYY-MM-DD.');
  }
  if (d.fromKey > d.toKey) {
    throw new HttpsError('invalid-argument', 'fromKey must be on or before toKey.');
  }
  if (d.uid !== undefined && (typeof d.uid !== 'string' || d.uid === '')) {
    throw new HttpsError('invalid-argument', 'uid must be a user id.');
  }
  if (d.uid === undefined && addDays(d.fromKey, MAX_DAYS_EVERYONE) <= d.toKey) {
    throw new HttpsError('invalid-argument', `Everyone's weeks come at most ${MAX_DAYS_EVERYONE} days at a time.`);
  }
  return { fromKey: d.fromKey, toKey: d.toKey, ...(d.uid !== undefined ? { uid: d.uid } : {}) };
}

/**
 * Every closed entry in the range summed per person, week and activity, and
 * every submitted week the range holds, read in one transaction: an approval
 * and the hours it approved are seen together or not at all.
 */
export async function computeWeeks(input: ReportWeeksRequest): Promise<ReportWeeks> {
  const db = getFirestore();
  let entries: Query = db.collection('timeEntries');
  let sheets: Query = db.collection('timesheets');
  if (input.uid) {
    entries = entries.where('uid', '==', input.uid);
    sheets = sheets.where('uid', '==', input.uid);
  }
  entries = entries.where('dayKey', '>=', input.fromKey).where('dayKey', '<=', input.toKey);
  sheets = sheets
    .where('periodKey', '>=', periodKeyFor(input.fromKey))
    .where('periodKey', '<=', input.toKey);

  return db.runTransaction(async (tx) => {
    const [hourDocs, sheetDocs] = await Promise.all([tx.get(entries), tx.get(sheets)]);
    const sums = new Map<string, [string, string, string, number]>();
    const activityNames: Record<string, string> = {};
    for (const doc of hourDocs.docs) {
      const e = doc.data() as TimeEntryDoc;
      if (e.end === null) continue;
      const key = `${e.uid}\u0000${e.periodKey}\u0000${e.activityId}`;
      const row = sums.get(key);
      if (row) row[3] += e.durationMinutes ?? 0;
      else sums.set(key, [e.uid, e.periodKey, e.activityId, e.durationMinutes ?? 0]);
      activityNames[e.activityId] = e.activityName;
    }
    return {
      fromKey: input.fromKey,
      toKey: input.toKey,
      hours: [...sums.values()],
      activityNames,
      // A week whose stored days are not its period's (an old sheet) never
      // vouches for hours it did not cover: it reads as not submitted, which
      // puts it in front of someone, rather than as approved.
      sheets: sheetDocs.docs
        .map((doc) => doc.data() as TimesheetDoc)
        .filter((t) => t.toKey === periodRangeFor(t.periodKey).toKey)
        .map(reportSheet),
    };
  }, { readOnly: true });
}

function reportSheet(t: TimesheetDoc): ReportSheet {
  return {
    uid: t.uid,
    periodKey: t.periodKey,
    status: t.status,
    approverUid: t.approverUid,
    heldSince: t.heldSince ?? t.submittedAt,
    ...(t.decidedAt !== undefined ? { decidedAt: t.decidedAt } : {}),
    ...(t.decidedBy !== undefined ? { decidedBy: t.decidedBy } : {}),
    ...(t.rejectReason !== undefined ? { rejectReason: t.rejectReason } : {}),
  };
}

export const reportWeeks = onCall(
  { secrets: [sentryDsn] },
  guarded(async (req) => {
    requireManagerOrAdmin(req);
    return computeWeeks(validateWeeks(req.data));
  }),
);

export const exportCsv = onCall(
  { secrets: [sentryDsn] },
  guarded(async (req) => {
    requireManagerOrAdmin(req);
    const input = validate(req.data);
    const csv = await buildCsv(input);
    return { csv, filename: exportFileName(input.fromKey, input.toKey, 'entry', input.includeUnapproved === true) };
  }),
);

export const reportTotals = onCall(
  { secrets: [sentryDsn] },
  guarded(async (req) => {
    requireManagerOrAdmin(req);
    return computeTotals(validate(req.data));
  }),
);

