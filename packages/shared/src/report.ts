import { entryDisplayTimeZone, timeOfDayFor } from './time';
import type { TimeEntryDoc, TimesheetStatus } from './types';

/**
 * The one reporting contract, shared by the client callers (app/src/reporting.ts)
 * and the function handlers (functions/src/reporting.ts). Kept here so the wire
 * shapes can't drift between the two sides.
 */

/** Request filter for reports and CSV export. */
export interface ReportFilter {
  uid?: string;
  activityId?: string;
  /** inclusive dayKey 'YYYY-MM-DD' */
  fromKey: string;
  /** inclusive dayKey 'YYYY-MM-DD' */
  toKey: string;
  /** Official numbers are approved-timesheets-only; true adds unapproved hours (unofficial view). */
  includeUnapproved?: boolean;
}

/** What Reports asks for: every week in a run of days, for everyone or one person. */
export interface ReportWeeksRequest {
  /** inclusive dayKey; Reports asks from a month's first day */
  fromKey: string;
  /** inclusive dayKey; Reports asks to a month's last day */
  toKey: string;
  uid?: string;
}

/** The state of one submitted week, as Reports needs it. */
export interface ReportSheet {
  uid: string;
  periodKey: string;
  status: TimesheetStatus;
  /** Who has it while it waits; once decided, who had it. */
  approverUid: string;
  /** When the one in approverUid got it. */
  heldSince: number;
  decidedAt?: number;
  decidedBy?: string;
  rejectReason?: string;
}

/**
 * Every hour in the range, approved or not, with every submitted week's state:
 * Reports works out the rest (reportModel.ts), so Payroll, Hours, one person's
 * weeks and the CSVs are sums of the same rows. Hours and approvals are read
 * at one point in time, so an approval never certifies hours it did not see.
 */
export interface ReportWeeks {
  fromKey: string;
  toKey: string;
  /** Closed entries summed: [uid, periodKey, activityId, minutes]. Running sessions are left out. */
  hours: [string, string, string, number][];
  /** Each activity's name on its entries, for one since deleted. */
  activityNames: Record<string, string>;
  sheets: ReportSheet[];
}

/** One CSV cell. A cell a spreadsheet would read as a formula (it starts with
 *  = + - @, a tab or a return) gets a leading quote, so opening the file runs
 *  nothing: names, activities and notes are typed by people. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text, every cell through csvCell. */
export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

/** Dashboard rollups over the filtered set: the reportTotals callable, which
 *  builds before Reports by week (v0.35.0) still call. */
export interface Totals {
  totalMinutes: number;
  byActivity: { activityId: string; activityName: string; minutes: number }[];
  byPerson: { uid: string; displayName: string; minutes: number }[];
}

/** The columns of the per-entry report grid, shared by the CSV export and the
 *  row projection below. Reorder/add here once. */
export const REPORT_COLUMNS = [
  'Person',
  'Email',
  'Activity',
  'Date',
  'Start',
  'End',
  'Timezone',
  'Hours',
  'Minutes',
  'Source',
  'Note',
] as const;

/**
 * Project one CLOSED entry into a report row, times rendered in the entry's own
 * timezone. `person` is pre-resolved to name + email (never a raw uid). Hours is
 * a 2-decimal number; the CSV writer stringifies it, the Sheet keeps it numeric.
 * Callers must exclude running sessions (end === null) before calling.
 */
export function reportRow(
  entry: TimeEntryDoc,
  person: { name: string; email: string },
): (string | number)[] {
  const minutes = entry.durationMinutes ?? 0;
  const zone = entryDisplayTimeZone(entry.timeZone);
  return [
    person.name,
    person.email,
    entry.activityName,
    entry.dayKey,
    timeOfDayFor(entry.start, zone),
    timeOfDayFor(entry.end as number, zone),
    zone === entry.timeZone ? zone : 'UTC (stored time zone unavailable)',
    Number((minutes / 60).toFixed(2)),
    minutes,
    entry.source,
    entry.note ?? '',
  ];
}
