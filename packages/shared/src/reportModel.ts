import { monthRange, parseDayKey, periodsOfMonth, shortDayLabel } from './time';
import { toCsv, type ReportSheet, type ReportWeeks } from './report';
import { approverFor, waitingState } from './approver';

/**
 * REPORTS, WORKED OUT FROM ONE SET OF ROWS.
 *
 * The reportWeeks callable returns every hour in a run of months, summed per
 * person, week and activity, with every submitted week's state. Everything
 * Reports shows is a sum over those rows, here: Payroll's month, Hours over any
 * run of weeks, one person's weeks, and the CSVs. So the file a person downloads
 * holds exactly the numbers on the screen they downloaded it from.
 *
 * Weeks are the app's timesheet periods: Sunday to Saturday, cut at the month's
 * edge (time.ts), so a month is always whole weeks. Only approved weeks count;
 * every other week's hours are shown beside them as "not approved yet", never
 * added in.
 */

// ---------------------------------------------------------------- weeks

export interface Week {
  fromKey: string;
  toKey: string;
  /** 'YYYY-MM' */
  month: string;
  /** 1-based, within its month */
  weekNo: number;
  weeksInMonth: number;
  days: number;
  /** Today falls in it. */
  current: boolean;
  /** It starts after today. */
  future: boolean;
}

/** 'YYYY-MM' of a dayKey. */
export function monthOf(dayKey: string): string {
  return dayKey.slice(0, 7);
}

/** The month n months after 'YYYY-MM'. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const i = y * 12 + (m - 1) + n;
  const mm = (i % 12) + 1;
  return `${Math.floor(i / 12)}-${mm < 10 ? '0' : ''}${mm}`;
}

/** Every month from `from` to `to`, inclusive, oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** A month's first and last day. */
export function monthDays(month: string): { fromKey: string; toKey: string } {
  return monthRange(`${month}-01`);
}

function daysBetween(fromKey: string, toKey: string): number {
  const a = parseDayKey(fromKey);
  const b = parseDayKey(toKey);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000) + 1;
}

/** A month's weeks, in order. */
export function weeksOfMonth(month: string, todayKey: string): Week[] {
  const periods = periodsOfMonth(`${month}-01`);
  return periods.map((p, i) => ({
    fromKey: p.fromKey,
    toKey: p.toKey,
    month,
    weekNo: i + 1,
    weeksInMonth: periods.length,
    days: daysBetween(p.fromKey, p.toKey),
    current: p.fromKey <= todayKey && todayKey <= p.toKey,
    future: p.fromKey > todayKey,
  }));
}

/** The weeks of every month from `from` to `to`, in order. */
export function weeksOfMonths(from: string, to: string, todayKey: string): Week[] {
  return monthsBetween(from, to).flatMap((m) => weeksOfMonth(m, todayKey));
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'November' */
export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5)) - 1];
}

/** 'November 2026' */
export function monthTitle(month: string): string {
  return `${monthName(month)} ${month.slice(0, 4)}`;
}

/** 'Nov 15–21', 'Nov 29–30', or 'Nov 1' for a week of one day. */
export function weekLabel(w: { fromKey: string; toKey: string }): string {
  const from = shortDayLabel(w.fromKey);
  if (w.fromKey === w.toKey) return from;
  return `${from}–${parseDayKey(w.toKey).d}`;
}

/** 'Nov 15–21' without the month: '15–21', where the month is shown nearby. */
export function weekDays(w: { fromKey: string; toKey: string }): string {
  const from = parseDayKey(w.fromKey).d;
  return w.fromKey === w.toKey ? `${from}` : `${from}–${parseDayKey(w.toKey).d}`;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/**
 * A run of weeks in words: 'November', 'October to November', 'The third week
 * of November', 'Weeks 2 to 4 of November', 'From the second week of October to
 * the third week of November'. With the dates beside it.
 */
export function rangeWords(first: Week, last: Week): { words: string; dates: string } {
  const sameMonth = first.month === last.month;
  const whole = first.weekNo === 1 && last.weekNo === last.weeksInMonth;
  let words: string;
  if (whole && sameMonth) words = monthName(first.month);
  else if (whole) words = `${monthName(first.month)} to ${monthName(last.month)}`;
  else if (first.fromKey === last.fromKey) words = `The ${ORDINAL[first.weekNo]} week of ${monthName(first.month)}`;
  else if (sameMonth) words = `Weeks ${first.weekNo} to ${last.weekNo} of ${monthName(first.month)}`;
  else {
    words = `From the ${ORDINAL[first.weekNo]} week of ${monthName(first.month)} `
      + `to the ${ORDINAL[last.weekNo]} week of ${monthName(last.month)}`;
  }
  if (whole && first.month.slice(0, 4) !== last.month.slice(0, 4)) {
    words = `${monthTitle(first.month)} to ${monthTitle(last.month)}`;
  }
  const dates = sameMonth
    ? weekLabel({ fromKey: first.fromKey, toKey: last.toKey })
    : `${shortDayLabel(first.fromKey)} – ${shortDayLabel(last.toKey)}`;
  return { words, dates };
}

export type RangePresetId = 'thisMonth' | 'lastMonth' | 'last4' | 'last3' | 'year';

/** A choice of weeks, as indexes into a list of weeks, first and last inclusive. */
export interface WeekRange {
  from: number;
  to: number;
  /** The common choice it was made with: two can cover the same weeks. */
  preset?: RangePresetId;
}

export interface RangePreset extends WeekRange {
  id: RangePresetId;
  label: string;
}

/** The common choice a range shows as: the one it was made with, else the first that covers it. */
export function presetOf(presets: RangePreset[], r: WeekRange): RangePresetId | null {
  const covers = presets.filter((p) => p.from === r.from && p.to === r.to);
  return (covers.find((p) => p.id === r.preset) ?? covers[0])?.id ?? null;
}

/**
 * The runs of weeks people ask for most, inside `weeks` (oldest first, up to
 * and including today's week). A preset that starts before the list starts
 * where the list does.
 */
export function rangePresets(weeks: Week[]): RangePreset[] {
  const now = weeks.findIndex((w) => w.current);
  if (now < 0) return [];
  const month = weeks[now].month;
  const firstOf = (m: string) => {
    const i = weeks.findIndex((w) => w.month >= m);
    return i < 0 ? now : i;
  };
  const lastOf = (m: string) => {
    let i = -1;
    weeks.forEach((w, j) => {
      if (w.month === m) i = j;
    });
    return i;
  };
  const prev = addMonths(month, -1);
  const out: RangePreset[] = [{ id: 'thisMonth', label: 'This month', from: firstOf(month), to: now }];
  if (lastOf(prev) >= 0) {
    out.push({ id: 'lastMonth', label: 'Last month', from: firstOf(prev), to: lastOf(prev) });
  }
  // Four weeks of days: a week cut at a month's edge is part of one, so it takes more of them.
  let from = now;
  for (let days = 0; days < 28 && from > 0; ) days += weeks[--from].days;
  if (from < now) out.push({ id: 'last4', label: 'Last 4 weeks', from, to: now - 1 });
  if (lastOf(prev) >= 0) {
    out.push({ id: 'last3', label: 'Last 3 months', from: firstOf(addMonths(month, -3)), to: lastOf(prev) });
  }
  out.push({ id: 'year', label: 'This year', from: firstOf(`${month.slice(0, 4)}-01`), to: now });
  return out;
}

// ---------------------------------------------------------------- one person's week

export type WeekState =
  | 'approved'
  | 'submitted'
  /** Submitted, and the one holding it may no longer approve: an admin chooses who does. */
  | 'stuck'
  | 'rejected'
  /** Has hours; nobody submitted it. */
  | 'draft'
  /** This week, not submitted yet. */
  | 'open'
  | 'nohours'
  /** Ended before the person joined. */
  | 'before'
  | 'future';

export type StateTone = 'good' | 'waiting' | 'fix' | 'none';

/** A week's state in words, with the same colour every screen gives it. */
export const STATE: Record<WeekState, { label: string; tone: StateTone }> = {
  approved: { label: 'Approved', tone: 'good' },
  submitted: { label: 'Submitted', tone: 'waiting' },
  stuck: { label: 'Needs a new approver', tone: 'fix' },
  rejected: { label: 'Rejected', tone: 'fix' },
  draft: { label: 'Not submitted', tone: 'none' },
  open: { label: 'In progress', tone: 'none' },
  nohours: { label: 'No hours', tone: 'none' },
  before: { label: 'Before joining', tone: 'none' },
  future: { label: '', tone: 'none' },
};

/** Hours not counted yet: they would count once approved. */
export function isPending(state: WeekState): boolean {
  return state === 'submitted' || state === 'stuck' || state === 'rejected' || state === 'draft' || state === 'open';
}

/**
 * A finished week that still needs someone to act before its month is
 * complete. Only its person can send or fix a week, so one who may no longer
 * sign in (disabled, or removed) holds nothing up but a week already with an
 * approver; their other hours stay "not approved yet".
 */
export function isBlocking(state: WeekState, active: boolean): boolean {
  return state === 'submitted' || state === 'stuck' || (active && (state === 'rejected' || state === 'draft'));
}

export interface Cell {
  state: WeekState;
  minutes: number;
  byActivity: Record<string, number>;
  sheet?: ReportSheet;
}

/** Someone Reports can list. */
export interface ReportPerson {
  uid: string;
  name: string;
  email: string;
  /** The day the account was made, in this device's time zone; null when unknown. */
  joinedKey: string | null;
  /** May log hours now: listed in a month even with none. */
  active: boolean;
  /** Who they chose to approve their weeks; null for nobody. */
  approverUid: string | null;
  admin: boolean;
}

/** `people`, and anyone the rows name who is not among them: an account since removed. */
export function withEveryone(people: ReportPerson[], data: ReportWeeks): ReportPerson[] {
  const known = new Set(people.map((p) => p.uid));
  const extra = new Set<string>();
  for (const [uid] of data.hours) if (!known.has(uid)) extra.add(uid);
  for (const s of data.sheets) if (!known.has(s.uid)) extra.add(s.uid);
  return [
    ...people,
    // The whole id keeps two removed accounts from reading as one in a file.
    ...[...extra].map((uid) => ({ uid,
      name: `Removed account ${uid}`,
      email: '',
      joinedKey: null,
      active: false,
      approverUid: null,
      admin: false,
    })),
  ];
}

/** The rows of a ReportWeeks, looked up by person and week. */
export interface ReportIndex {
  cell(person: ReportPerson, week: Week): Cell;
  /** Everyone with hours or a submitted week in these weeks. */
  uidsIn(weeks: Week[]): Set<string>;
  activityNames: Record<string, string>;
}

const NO_HOURS: Record<string, number> = {};

/**
 * `eligible`: everyone who may approve now (canApproveTimesheets), from an
 * answer the server gave: a submitted week held by anyone else is stuck.
 */
export function indexReport(data: ReportWeeks, eligible: ReadonlySet<string>): ReportIndex {
  const hours = new Map<string, Record<string, number>>();
  const totals = new Map<string, number>();
  const byWeek = new Map<string, Set<string>>();
  const touch = (uid: string, periodKey: string) => {
    let s = byWeek.get(periodKey);
    if (!s) byWeek.set(periodKey, (s = new Set()));
    s.add(uid);
  };
  for (const [uid, periodKey, activityId, minutes] of data.hours) {
    const key = `${uid}_${periodKey}`;
    let acts = hours.get(key);
    if (!acts) hours.set(key, (acts = {}));
    acts[activityId] = (acts[activityId] ?? 0) + minutes;
    totals.set(key, (totals.get(key) ?? 0) + minutes);
    touch(uid, periodKey);
  }
  const sheets = new Map<string, ReportSheet>();
  for (const s of data.sheets) {
    sheets.set(`${s.uid}_${s.periodKey}`, s);
    touch(s.uid, s.periodKey);
  }
  return {
    activityNames: data.activityNames,
    cell(person, week) {
      const key = `${person.uid}_${week.fromKey}`;
      const minutes = totals.get(key) ?? 0;
      const byActivity = hours.get(key) ?? NO_HOURS;
      const sheet = sheets.get(key);
      let state: WeekState;
      // Actual data wins over the viewer's calendar: a colleague ahead in time
      // can have logged and approved a week that is still 'future' here.
      if (sheet?.status === 'submitted') {
        const stuck = waitingState(sheet, approverFor(person.uid, person), eligible).kind === 'stuck';
        state = stuck ? 'stuck' : 'submitted';
      } else if (sheet) state = sheet.status;
      else if (minutes > 0) state = week.current ? 'open' : 'draft';
      else if (week.future) state = 'future';
      else if (week.current) state = 'open';
      else if (person.joinedKey && week.toKey < person.joinedKey) state = 'before';
      else state = 'nohours';
      return sheet ? { state, minutes, byActivity, sheet } : { state, minutes, byActivity };
    },
    uidsIn(weeks) {
      const out = new Set<string>();
      for (const w of weeks) byWeek.get(w.fromKey)?.forEach((u) => out.add(u));
      return out;
    },
  };
}

/** Minutes of one activity, or of all of them. */
function counted(c: Cell, activityId: string | null): number {
  return activityId ? (c.byActivity[activityId] ?? 0) : c.minutes;
}

/** 'Nov 23', from an instant, in this device's calendar. */
export type DayOf = (epochMs: number) => string;

/**
 * What happened to a week, after its state's label ("Rejected" then this): who
 * decided and when, who has it, the reason it was sent back. Empty when the
 * label says it all. Names come from `nameOf`.
 */
export function weekDetail(c: Cell, nameOf: (uid: string) => string, dayOf: DayOf): string {
  const s = c.sheet;
  switch (c.state) {
    case 'approved':
    case 'rejected': {
      const who = s?.decidedBy ? `By ${nameOf(s.decidedBy)}` : '';
      const when = who && s?.decidedAt ? `, ${shortDayLabel(dayOf(s.decidedAt))}` : '';
      const why = c.state === 'rejected' && s?.rejectReason ? `“${s.rejectReason}”` : '';
      return [who + when, why].filter(Boolean).join(': ');
    }
    case 'submitted':
      return s ? `With ${nameOf(s.approverUid)} since ${shortDayLabel(dayOf(s.heldSince))}` : '';
    case 'stuck':
      return s ? `With ${nameOf(s.approverUid)}, who no longer approves` : '';
    case 'open':
      return 'This week, still going';
    case 'draft':
    case 'nohours':
    case 'before':
    case 'future':
      return '';
  }
}

// ---------------------------------------------------------------- hours as numbers

let hoursFormat: Intl.NumberFormat | undefined;

/** Minutes as decimal hours, always two places: 435 → '7.25', 90000 → '1,500.00'. */
export function formatHours(minutes: number): string {
  hoursFormat ??= new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return hoursFormat.format(minutes / 60);
}

/** Minutes as decimal hours for a file: no thousands separator. */
function fileHours(minutes: number): string {
  return (minutes / 60).toFixed(2);
}

// ---------------------------------------------------------------- Payroll: one month

/** The states that hold a month up, most urgent first: a card shows the first it has. */
export const URGENCY = ['stuck', 'rejected', 'draft', 'submitted'] as const;
export type Urgency = (typeof URGENCY)[number];

export interface PayrollRow {
  person: ReportPerson;
  cells: Cell[];
  approved: number;
  pending: number;
  /** The most urgent of its weeks that hold the month up; null when none does. */
  urgency: Urgency | null;
}

export interface OpenWeek {
  person: ReportPerson;
  week: Week;
  cell: Cell;
}

export interface Payroll {
  month: string;
  weeks: Week[];
  /** Everyone with hours or a submitted week in the month: the most urgent first, then by name. */
  rows: PayrollRow[];
  /** Active people with nothing in the month, by name. */
  idle: ReportPerson[];
  /** The finished weeks that keep the month from being complete. */
  open: OpenWeek[];
  approvedWeeks: number;
  /** Approved weeks plus open ones: what complete would be. */
  expectedWeeks: number;
  /** Approved minutes per week, everyone together. */
  weekTotals: number[];
  approved: number;
  pending: number;
  /** Today is in the month, or before it. */
  inProgress: boolean;
}

const byName = (a: ReportPerson, b: ReportPerson) => a.name.localeCompare(b.name);
const rank = (u: Urgency | null) => (u === null ? URGENCY.length : URGENCY.indexOf(u));

/** One month, as payroll needs it. */
export function payroll(index: ReportIndex, people: ReportPerson[], month: string, todayKey: string): Payroll {
  const weeks = weeksOfMonth(month, todayKey);
  const present = index.uidsIn(weeks);
  const monthEnd = weeks[weeks.length - 1].toKey;
  const listed = people.filter((p) => present.has(p.uid)).sort(byName);
  const idle = people
    .filter((p) => !present.has(p.uid) && p.active && (!p.joinedKey || p.joinedKey <= monthEnd))
    .sort(byName);
  const open: OpenWeek[] = [];
  let approvedWeeks = 0;
  const rows = listed.map((person) => {
    let approved = 0;
    let pending = 0;
    let urgency: Urgency | null = null;
    const cells = weeks.map((week) => {
      const c = index.cell(person, week);
      if (c.state === 'approved') {
        approved += c.minutes;
        approvedWeeks++;
      } else if (isPending(c.state)) pending += c.minutes;
      if (isBlocking(c.state, person.active)) {
        open.push({ person, week, cell: c });
        const u = c.state as Urgency;
        if (rank(u) < rank(urgency)) urgency = u;
      }
      return c;
    });
    return { person, cells, approved, pending, urgency };
  });
  rows.sort((a, b) => rank(a.urgency) - rank(b.urgency) || byName(a.person, b.person));
  open.sort((a, b) => a.week.fromKey.localeCompare(b.week.fromKey) || byName(a.person, b.person));
  return {
    month,
    weeks,
    rows,
    idle,
    open,
    approvedWeeks,
    expectedWeeks: approvedWeeks + open.length,
    weekTotals: weeks.map((_, i) => rows.reduce((sum, r) => sum + (r.cells[i].state === 'approved' ? r.cells[i].minutes : 0), 0)),
    approved: rows.reduce((sum, r) => sum + r.approved, 0),
    pending: rows.reduce((sum, r) => sum + r.pending, 0),
    inProgress: monthOf(todayKey) <= month,
  };
}

/**
 * What a card says about the weeks holding its month up, most urgent first:
 * "Nov 15–21 needs a new approver · Nov 8–14 with Omar since Nov 16". One week
 * of a kind is named with what happened to it; several are counted.
 */
export function cardLine(p: Payroll, row: PayrollRow, nameOf: (uid: string) => string, dayOf: DayOf): string {
  const held = row.cells.flatMap((cell, i) => (isBlocking(cell.state, row.person.active) ? [{ week: p.weeks[i], cell }] : []));
  return URGENCY.flatMap((u) => {
    const of = held.filter((h) => h.cell.state === u);
    if (of.length === 0) return [];
    if (of.length > 1) {
      const holders = new Set(of.map((h) => h.cell.sheet?.approverUid));
      const first = of.reduce((a, h) => Math.min(a, h.cell.sheet?.heldSince ?? Infinity), Infinity);
      const sole = holders.size === 1 ? of[0].cell.sheet?.approverUid : undefined;
      if (u === 'submitted' && sole) {
        return [`${of.length} weeks with ${nameOf(sole)} since ${shortDayLabel(dayOf(first))}`];
      }
      return [`${of.length} weeks ${CARD_WORDS[u].many}`];
    }
    const { week, cell } = of[0];
    const s = cell.sheet;
    let words = CARD_WORDS[u].one;
    if (u === 'submitted' && s) words = `with ${nameOf(s.approverUid)} since ${shortDayLabel(dayOf(s.heldSince))}`;
    if (u === 'rejected' && s) {
      words += s.decidedBy ? ` by ${nameOf(s.decidedBy)}` : '';
      words += s.rejectReason ? `: “${s.rejectReason}”` : '';
    }
    return [`${weekLabel(week)} ${words}`];
  }).join(' · ');
}

const CARD_WORDS: Record<Urgency, { one: string; many: string }> = {
  stuck: { one: 'needs a new approver', many: 'need a new approver' },
  rejected: { one: 'rejected', many: 'rejected' },
  draft: { one: 'not submitted', many: 'not submitted' },
  submitted: { one: 'submitted', many: 'submitted' },
};

/**
 * Weeks before `month` (from `since`) that still hold their months up, and the
 * oldest month with one: what the Payroll box points back to.
 */
export function waitingEarlier(
  index: ReportIndex,
  people: ReportPerson[],
  since: string,
  month: string,
  todayKey: string,
): { weeks: number; oldest: string | null } {
  if (since >= month) return { weeks: 0, oldest: null };
  const weeks = weeksOfMonths(since, addMonths(month, -1), todayKey);
  const present = index.uidsIn(weeks);
  let count = 0;
  let oldest: string | null = null;
  for (const person of people) {
    if (!present.has(person.uid)) continue;
    for (const week of weeks) {
      if (!isBlocking(index.cell(person, week).state, person.active)) continue;
      count++;
      if (oldest === null || week.month < oldest) oldest = week.month;
    }
  }
  return { weeks: count, oldest };
}

/** The sentence at the top of Payroll. */
export function readiness(p: Payroll): { tone: 'progress' | 'ready' | 'waiting'; headline: string; subline: string } {
  const name = monthName(p.month);
  if (p.inProgress) {
    return {
      tone: 'progress',
      headline: `${name} is still going`,
      subline: 'Its weeks are approved as they finish. The hours here are those approved so far.',
    };
  }
  if (p.open.length === 0) {
    if (p.pending > 0 && p.approvedWeeks === 0) {
      return {
        tone: 'waiting',
        headline: 'Nothing approved for payroll yet',
        subline: `${name} has hours logged but no approved timesheet; they would be left out.`,
      };
    }
    if (p.pending > 0) {
      return {
        tone: 'ready',
        headline: 'Ready for payroll',
        subline: `Every timesheet that can be approved is approved; ${formatHours(p.pending)} hours not approved are left out.`,
      };
    }
    return {
      tone: 'ready',
      headline: 'Ready for payroll',
      subline: p.approvedWeeks ? `Every timesheet in ${name} is approved.` : `Nobody logged hours in ${name}.`,
    };
  }
  const n = p.open.length;
  return {
    tone: 'waiting',
    headline: `${n} ${n === 1 ? 'timesheet' : 'timesheets'} not approved yet`,
    subline: `${p.approvedWeeks} of ${p.expectedWeeks} timesheets in ${name} are approved. `
      + 'You can download now, but these hours would be left out.',
  };
}

// ---------------------------------------------------------------- Hours: any run of weeks

export interface WeekSum {
  week: Week;
  approved: number;
  pending: number;
}

export interface HoursSummary {
  approved: number;
  pending: number;
  weeks: WeekSum[];
  /** Approved and pending minutes per person, most approved first; people with neither left out. */
  people: { person: ReportPerson; approved: number; pending: number }[];
  /** Approved minutes per activity, most first. */
  activities: { activityId: string; approved: number }[];
  /** Approved minutes over the finished, full seven-day weeks, on average; null with none. */
  fullWeekAverage: number | null;
}

/** Hours over `weeks` for `people`, all activities or one. */
export function summarize(
  index: ReportIndex,
  people: ReportPerson[],
  weeks: Week[],
  activityId: string | null,
): HoursSummary {
  const perPerson = new Map<string, { approved: number; pending: number }>();
  const perActivity = new Map<string, number>();
  const sums = weeks.map((week) => {
    const sum: WeekSum = { week, approved: 0, pending: 0 };
    for (const person of people) {
      const c = index.cell(person, week);
      const m = counted(c, activityId);
      if (!m || (c.state !== 'approved' && !isPending(c.state))) continue;
      let pp = perPerson.get(person.uid);
      if (!pp) perPerson.set(person.uid, (pp = { approved: 0, pending: 0 }));
      if (c.state === 'approved') {
        sum.approved += m;
        pp.approved += m;
        for (const [a, mins] of Object.entries(c.byActivity)) {
          if (!activityId || a === activityId) perActivity.set(a, (perActivity.get(a) ?? 0) + mins);
        }
      } else {
        sum.pending += m;
        pp.pending += m;
      }
    }
    return sum;
  });
  const full = sums.filter((s) => s.week.days === 7 && !s.week.current && !s.week.future);
  return {
    approved: sums.reduce((a, s) => a + s.approved, 0),
    pending: sums.reduce((a, s) => a + s.pending, 0),
    weeks: sums,
    people: people
      .filter((p) => perPerson.has(p.uid))
      .map((person) => ({ person, ...(perPerson.get(person.uid) as { approved: number; pending: number }) }))
      .sort((a, b) => b.approved - a.approved || byName(a.person, b.person)),
    activities: [...perActivity.entries()]
      .map(([id, approved]) => ({ activityId: id, approved }))
      .sort((a, b) => b.approved - a.approved),
    fullWeekAverage: full.length ? full.reduce((a, s) => a + s.approved, 0) / full.length : null,
  };
}

/** Axis ticks for a chart whose tallest bar is `maxMinutes`: five round numbers of hours from 0. */
export function hourTicks(maxMinutes: number): number[] {
  const max = maxMinutes / 60;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => s * 4 >= max) ?? 10000;
  return [0, 1, 2, 3, 4].map((k) => k * step);
}

// ---------------------------------------------------------------- one person

export interface PersonMonth {
  month: string;
  /** Most recent first; weeks before joining and weeks to come left out. */
  weeks: { week: Week; cell: Cell }[];
  approved: number;
  pending: number;
  /** Weeks that keep the month from being complete. */
  openCount: number;
}

/** One person's months, most recent first, with every week they had. */
export function personMonths(index: ReportIndex, person: ReportPerson, months: string[], todayKey: string): PersonMonth[] {
  return [...months]
    .reverse()
    .map((month) => {
      const weeks = weeksOfMonth(month, todayKey)
        .map((week) => ({ week, cell: index.cell(person, week) }))
        .filter((w) => w.cell.state !== 'future' && w.cell.state !== 'before')
        .reverse();
      return {
        month,
        weeks,
        approved: weeks.reduce((a, w) => a + (w.cell.state === 'approved' ? w.cell.minutes : 0), 0),
        pending: weeks.reduce((a, w) => a + (isPending(w.cell.state) ? w.cell.minutes : 0), 0),
        openCount: weeks.filter((w) => isBlocking(w.cell.state, person.active)).length,
      };
    })
    .filter((m) => m.weeks.length > 0);
}

// ---------------------------------------------------------------- the files

export type ExportKind = 'person' | 'week' | 'activity' | 'entry';

export const EXPORT_KINDS: { id: ExportKind; label: string; hint: string }[] = [
  { id: 'person', label: 'Person', hint: 'One line each, with their total. What most payroll systems want.' },
  { id: 'week', label: 'Person and week', hint: 'Each week on its own line, with its state.' },
  { id: 'activity', label: 'Person and activity', hint: 'For grants or programmes paid by activity.' },
  { id: 'entry', label: 'Every entry', hint: 'Each entry’s day, times and note. For checking a total.' },
];

export interface ExportScope {
  index: ReportIndex;
  people: ReportPerson[];
  weeks: Week[];
  activityId: string | null;
  /** Add the hours not approved yet, in columns of their own. */
  pending: boolean;
  /** An activity's name. */
  activityName: (id: string) => string;
}

/**
 * The file for one of the summary kinds, built from the rows on the screen.
 * ('entry' is every entry, which only the server holds: the exportCsv callable.)
 */
export function summaryCsv(kind: Exclude<ExportKind, 'entry'>, s: ExportScope): string {
  const people = [...s.people].sort(byName);
  const rows: (string | number)[][] = [];
  if (kind === 'person') {
    rows.push(['Person', 'Email', 'Approved hours', ...(s.pending ? ['Not approved hours'] : [])]);
    for (const person of people) {
      let approved = 0;
      let pending = 0;
      for (const w of s.weeks) {
        const c = s.index.cell(person, w);
        const m = counted(c, s.activityId);
        if (c.state === 'approved') approved += m;
        else if (isPending(c.state)) pending += m;
      }
      if (approved || (s.pending && pending)) {
        rows.push([person.name, person.email, fileHours(approved), ...(s.pending ? [fileHours(pending)] : [])]);
      }
    }
  } else if (kind === 'week') {
    rows.push(['Person', 'Email', 'Week from', 'Week to', 'State', 'Hours']);
    for (const person of people) {
      for (const w of s.weeks) {
        const c = s.index.cell(person, w);
        const m = counted(c, s.activityId);
        if (c.state === 'approved' ? m > 0 : s.pending && isPending(c.state) && m > 0) {
          rows.push([person.name, person.email, w.fromKey, w.toKey, STATE[c.state].label, fileHours(m)]);
        }
      }
    }
  } else {
    rows.push(['Person', 'Email', 'Activity', 'Approved hours', ...(s.pending ? ['Not approved hours'] : [])]);
    for (const person of people) {
      const approved = new Map<string, number>();
      const pending = new Map<string, number>();
      for (const w of s.weeks) {
        const c = s.index.cell(person, w);
        const into = c.state === 'approved' ? approved : s.pending && isPending(c.state) ? pending : null;
        if (!into) continue;
        for (const [a, m] of Object.entries(c.byActivity)) {
          if (!s.activityId || a === s.activityId) into.set(a, (into.get(a) ?? 0) + m);
        }
      }
      const ids = [...new Set([...approved.keys(), ...pending.keys()])]
        .sort((a, b) => s.activityName(a).localeCompare(s.activityName(b)));
      for (const a of ids) {
        rows.push([
          person.name,
          person.email,
          s.activityName(a),
          fileHours(approved.get(a) ?? 0),
          ...(s.pending ? [fileHours(pending.get(a) ?? 0)] : []),
        ]);
      }
    }
  }
  return toCsv(rows);
}

/**
 * The file's name: the month or the days, the one person it is about if any,
 * the kind, and "unofficial" when it holds hours nobody has approved.
 * 'hours-2026-11-by-person.csv', 'hours-2026-11-sara-malik-by-week-unofficial.csv'.
 */
export function exportFileName(fromKey: string, toKey: string, kind: ExportKind, unofficial: boolean, who?: string): string {
  const whole = monthDays(monthOf(fromKey));
  const span = monthOf(fromKey) === monthOf(toKey) && fromKey === whole.fromKey && toKey === whole.toKey
    ? monthOf(fromKey)
    : `${fromKey}-to-${toKey}`;
  const name = who
    ?.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `hours-${span}${name ? `-${name}` : ''}-by-${kind}${unofficial ? '-unofficial' : ''}.csv`;
}
