import { describe, expect, it } from 'vitest';
import {
  addMonths,
  cardLine,
  summaryCsv,
  exportFileName,
  formatHours,
  hourTicks,
  indexReport,
  monthsBetween,
  payroll,
  personMonths,
  presetOf,
  rangePresets,
  rangeWords,
  readiness,
  summarize,
  waitingEarlier,
  weekDetail,
  weekDays,
  weekLabel,
  weeksOfMonth,
  weeksOfMonths,
  withEveryone,
  type ReportPerson,
} from '../src/reportModel';
import type { ReportWeeks } from '../src/report';

// Today is Wednesday 2 December 2026. November 2026 starts on a Sunday, so its
// weeks are Nov 1–7, 8–14, 15–21, 22–28 and the two-day 29–30.
const TODAY = '2026-12-02';
const DAY = (key: string) => Date.parse(`${key}T12:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const person = (uid: string, name: string, joinedKey: string | null = null, active = true): ReportPerson => ({
  uid,
  name,
  email: `${uid}@example.org`,
  joinedKey,
  active,
  approverUid: 'amina',
  admin: false,
});
// Amina is an admin with no approver chosen: she approves her own weeks.
const AMINA = { ...person('amina', 'Amina Yusuf'), approverUid: null, admin: true };
const OMAR = person('omar', 'Omar Farooq');
const SARA = person('sara', 'Sara Khan', '2026-11-10');
const IDLE = person('idle', 'Idris Idle');
const GONE = person('gone', 'Gina Gone', null, false);
const PEOPLE = [OMAR, AMINA, SARA, IDLE, GONE];

const approved = (uid: string, periodKey: string) => ({
  uid,
  periodKey,
  status: 'approved' as const,
  approverUid: 'amina',
  heldSince: DAY(periodKey),
  decidedAt: DAY('2026-11-24'),
  decidedBy: 'amina',
});

const DATA: ReportWeeks = {
  fromKey: '2026-11-01',
  toKey: '2026-12-31',
  activityNames: { teach: 'Teaching', events: 'Events' },
  hours: [
    ['amina', '2026-11-01', 'teach', 600],
    ['amina', '2026-11-08', 'teach', 300],
    ['amina', '2026-11-08', 'events', 120],
    ['amina', '2026-11-15', 'teach', 480],
    ['amina', '2026-11-22', 'teach', 480],
    ['amina', '2026-11-29', 'events', 90],
    ['omar', '2026-11-01', 'teach', 240],
    ['omar', '2026-11-22', 'events', 315],
    ['sara', '2026-11-15', 'events', 60],
    ['sara', '2026-11-29', 'events', 45],
    ['amina', '2026-11-29', 'teach', 30],
    ['omar', '2026-12-01', 'teach', 120],
  ],
  sheets: [
    approved('amina', '2026-11-01'),
    approved('amina', '2026-11-08'),
    approved('amina', '2026-11-15'),
    approved('amina', '2026-11-22'),
    approved('amina', '2026-11-29'),
    approved('omar', '2026-11-01'),
    { uid: 'omar', periodKey: '2026-11-22', status: 'submitted', approverUid: 'amina', heldSince: DAY('2026-11-29') },
    {
      uid: 'sara',
      periodKey: '2026-11-15',
      status: 'rejected',
      approverUid: 'amina',
      heldSince: DAY('2026-11-22'),
      decidedAt: DAY('2026-11-23'),
      decidedBy: 'amina',
      rejectReason: 'Thursday is missing.',
    },
  ],
};
// Who may approve now: Amina.
const ELIGIBLE = new Set(['amina']);
const index = indexReport(DATA, ELIGIBLE);
const nameOf = (uid: string) => PEOPLE.find((p) => p.uid === uid)?.name.split(' ')[0] ?? uid;

describe('weeks', () => {
  it('are the timesheet periods of each month, numbered within it', () => {
    const nov = weeksOfMonth('2026-11', TODAY);
    expect(nov.map((w) => [w.fromKey, w.toKey, w.weekNo, w.days])).toEqual([
      ['2026-11-01', '2026-11-07', 1, 7],
      ['2026-11-08', '2026-11-14', 2, 7],
      ['2026-11-15', '2026-11-21', 3, 7],
      ['2026-11-22', '2026-11-28', 4, 7],
      ['2026-11-29', '2026-11-30', 5, 2],
    ]);
    const dec = weeksOfMonth('2026-12', TODAY);
    expect(dec[0]).toMatchObject({ fromKey: '2026-12-01', toKey: '2026-12-05', current: true, future: false });
    expect(dec[1]).toMatchObject({ current: false, future: true });
  });

  it('step across years', () => {
    expect(addMonths('2026-11', 2)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('are labelled by their days', () => {
    expect(weekLabel({ fromKey: '2026-11-15', toKey: '2026-11-21' })).toBe('Nov 15–21');
    expect(weekLabel({ fromKey: '2026-05-31', toKey: '2026-05-31' })).toBe('May 31');
    expect(weekDays({ fromKey: '2026-11-15', toKey: '2026-11-21' })).toBe('15–21');
    expect(weekDays({ fromKey: '2026-05-31', toKey: '2026-05-31' })).toBe('31');
  });
});

describe('rangeWords', () => {
  const weeks = weeksOfMonths('2026-10', '2026-11', TODAY);
  const at = (key: string) => weeks.find((w) => w.fromKey === key)!;
  it('names a whole month, or whole months', () => {
    expect(rangeWords(at('2026-11-01'), at('2026-11-29')).words).toBe('November');
    expect(rangeWords(at('2026-10-01'), at('2026-11-29')).words).toBe('October to November');
  });
  it('names one week, and weeks inside one month', () => {
    expect(rangeWords(at('2026-11-15'), at('2026-11-15'))).toEqual({ words: 'The third week of November', dates: 'Nov 15–21' });
    expect(rangeWords(at('2026-11-08'), at('2026-11-22')).words).toBe('Weeks 2 to 4 of November');
  });
  it('says "second week of this month to third week of that one"', () => {
    // October 2026 starts on a Thursday: Oct 1–3 is its first week, Oct 4–10 its second.
    expect(rangeWords(at('2026-10-04'), at('2026-11-15'))).toEqual({
      words: 'From the second week of October to the third week of November',
      dates: 'Oct 4 – Nov 21',
    });
  });
  it('gives the years when whole months cross one', () => {
    const w = weeksOfMonths('2025-12', '2026-01', TODAY);
    expect(rangeWords(w[0], w[w.length - 1]).words).toBe('December 2025 to January 2026');
  });
});

describe('rangePresets', () => {
  const weeks = weeksOfMonths('2026-01', '2026-12', TODAY).filter((w) => !w.future);
  const p = Object.fromEntries(rangePresets(weeks).map((x) => [x.id, [weeks[x.from].fromKey, weeks[x.to].toKey]]));
  it('picks whole months and the weeks before this one', () => {
    expect(p.thisMonth).toEqual(['2026-12-01', '2026-12-05']);
    expect(p.lastMonth).toEqual(['2026-11-01', '2026-11-30']);
    expect(p.last4).toEqual(['2026-11-01', '2026-11-30']);
    expect(p.last3).toEqual(['2026-09-01', '2026-11-30']);
    expect(p.year).toEqual(['2026-01-01', '2026-12-05']);
  });
  it('takes four weeks of days for Last 4 weeks, however months cut them', () => {
    const later = weeksOfMonths('2026-11', '2026-12', '2026-12-15').filter((w) => !w.future);
    const last4 = rangePresets(later).find((x) => x.id === 'last4');
    expect(last4 && [later[last4.from].fromKey, later[last4.to].toKey]).toEqual(['2026-11-15', '2026-12-12']);
  });
  it('shows the common choice a range was made with, when two cover the same weeks', () => {
    const presets = rangePresets(weeks);
    const last4 = presets.find((x) => x.id === 'last4');
    expect(last4 && presetOf(presets, { from: last4.from, to: last4.to })).toBe('lastMonth');
    expect(last4 && presetOf(presets, { from: last4.from, to: last4.to, preset: 'last4' })).toBe('last4');
    expect(presetOf(presets, { from: 0, to: 1, preset: 'last4' })).toBeNull();
  });
  it('start where the weeks do', () => {
    const short = weeksOfMonths('2026-11', '2026-12', TODAY).filter((w) => !w.future);
    const q = Object.fromEntries(rangePresets(short).map((x) => [x.id, short[x.from].fromKey]));
    expect(q.year).toBe('2026-11-01');
    expect(q.last3).toBe('2026-11-01');
  });
});

describe('a week’s state', () => {
  const nov = weeksOfMonth('2026-11', TODAY);
  const dec = weeksOfMonth('2026-12', TODAY);
  it('follows its timesheet, then whether it has hours', () => {
    expect(index.cell(AMINA, nov[0]).state).toBe('approved');
    expect(index.cell(OMAR, nov[3]).state).toBe('submitted');
    expect(index.cell(SARA, nov[2]).state).toBe('rejected');
    expect(index.cell(SARA, nov[4]).state).toBe('draft');
    expect(index.cell(OMAR, nov[1]).state).toBe('nohours');
    expect(index.cell(SARA, nov[0]).state).toBe('before');
    expect(index.cell(OMAR, dec[0]).state).toBe('open');
    expect(index.cell(OMAR, dec[1]).state).toBe('future');
  });
  it('sums its activities', () => {
    expect(index.cell(AMINA, nov[1])).toMatchObject({ minutes: 420, byActivity: { teach: 300, events: 120 } });
  });
  it('says what happened to it', () => {
    expect(weekDetail(index.cell(OMAR, nov[3]), nameOf, dayOf)).toBe('With Amina since Nov 29');
    expect(weekDetail(index.cell(SARA, nov[2]), nameOf, dayOf)).toBe('By Amina, Nov 23: “Thursday is missing.”');
    expect(weekDetail(index.cell(AMINA, nov[0]), nameOf, dayOf)).toBe('By Amina, Nov 24');
    expect(weekDetail(index.cell(SARA, nov[4]), nameOf, dayOf)).toBe('');
  });
  it('needs a new approver when the one holding it may no longer approve', () => {
    const lost = indexReport(DATA, new Set());
    expect(lost.cell(OMAR, nov[3]).state).toBe('stuck');
    expect(weekDetail(lost.cell(OMAR, nov[3]), nameOf, dayOf)).toBe('With Amina, who no longer approves');
    // Choosing someone who may approve passes it on: it is waiting, not stuck.
    const chose = indexReport(DATA, new Set(['bilal']));
    expect(chose.cell({ ...OMAR, approverUid: 'bilal' }, nov[3]).state).toBe('submitted');
  });
  it('keeps real hours and approvals in a week that is future in the viewer timezone', () => {
    const ahead: ReportWeeks = {
      ...DATA,
      hours: [['omar', '2026-12-06', 'teach', 120]],
      sheets: [approved('omar', '2026-12-06')],
    };
    const idx = indexReport(ahead, ELIGIBLE);
    const dec = weeksOfMonth('2026-12', TODAY);
    const futureWeek = dec.find((w) => w.fromKey === '2026-12-06')!;
    expect(futureWeek.future).toBe(true);
    expect(idx.cell(OMAR, futureWeek)).toMatchObject({ state: 'approved', minutes: 120 });
    expect(summarize(idx, [OMAR], dec, null).approved).toBe(120);
    // Future weeks without data still read as future.
    expect(idx.cell(OMAR, dec[dec.length - 1]).state).toBe('future');
  });
});

describe('withEveryone', () => {
  it('keeps the hours of an account no longer listed', () => {
    const people = withEveryone([AMINA], DATA);
    expect(people.map((p) => p.uid).sort()).toEqual(['amina', 'omar', 'sara']);
    expect(people.find((p) => p.uid === 'omar')).toMatchObject({ name: 'Removed account omar', active: false });
  });
  it('tells apart removed accounts whose ids share a prefix', () => {
    const data: ReportWeeks = { ...DATA, hours: [['abcdef1', '2026-11-01', 'teach', 60], ['abcdef2', '2026-11-01', 'teach', 60]], sheets: [] };
    const people = withEveryone([], data);
    expect(people.map((p) => p.name)).toEqual(['Removed account abcdef1', 'Removed account abcdef2']);
  });
});

describe('payroll', () => {
  const p = payroll(index, PEOPLE, '2026-11', TODAY);
  it('lists everyone with hours, the most urgent first, and names the rest', () => {
    expect(p.rows.map((r) => [r.person.uid, r.urgency])).toEqual([
      ['sara', 'rejected'],
      ['omar', 'submitted'],
      ['amina', null],
    ]);
    // Gina is not active and has nothing: not listed at all.
    expect(p.idle.map((x) => x.uid)).toEqual(['idle']);
  });
  it('counts approved hours, and holds the rest beside them', () => {
    expect(p.approved).toBe(600 + 420 + 480 + 480 + 120 + 240);
    expect(p.pending).toBe(315 + 60 + 45);
    expect(p.rows.find((r) => r.person.uid === 'omar')).toMatchObject({ approved: 240, pending: 315 });
    expect(p.weekTotals).toEqual([840, 420, 480, 480, 120]);
  });
  it('lists the weeks the month is waiting for, oldest first', () => {
    expect(p.open.map((o) => `${o.person.uid} ${o.week.fromKey} ${o.cell.state}`)).toEqual([
      'sara 2026-11-15 rejected',
      'omar 2026-11-22 submitted',
      'sara 2026-11-29 draft',
    ]);
    expect(p.approvedWeeks).toBe(6);
    expect(p.expectedWeeks).toBe(9);
    expect(readiness(p)).toMatchObject({ tone: 'waiting', headline: '3 timesheets not approved yet' });
    expect(readiness(p).subline).toMatch(/^6 of 9 timesheets in November are approved\./);
  });
  it('is not held up by weeks only someone who can no longer sign in could send or fix', () => {
    const left = PEOPLE.map((x) => (x.uid === 'sara' ? { ...x, active: false } : x));
    const q = payroll(index, left, '2026-11', TODAY);
    expect(q.open.map((o) => `${o.person.uid} ${o.cell.state}`)).toEqual(['omar submitted']);
    expect(q.pending).toBe(p.pending); // still not approved, so still beside the total
    // A removed account's week already with an approver still waits for them.
    const gone = payroll(index, withEveryone(PEOPLE.filter((x) => x.uid !== 'omar'), DATA), '2026-11', TODAY);
    expect(gone.open.map((o) => `${o.person.uid} ${o.cell.state}`)).toContain('omar submitted');
  });
  it('puts a week nobody can approve first', () => {
    const q = payroll(indexReport(DATA, new Set()), PEOPLE, '2026-11', TODAY);
    expect(q.rows.map((r) => [r.person.uid, r.urgency])).toEqual([
      ['omar', 'stuck'],
      ['sara', 'rejected'],
      ['amina', null],
    ]);
  });
  it('says on each card what holds it up, most urgent first', () => {
    const line = (uid: string) => cardLine(p, p.rows.find((r) => r.person.uid === uid) as (typeof p.rows)[number], nameOf, dayOf);
    expect(line('sara')).toBe('Nov 15–21 rejected by Amina: “Thursday is missing.” · Nov 29–30 not submitted');
    expect(line('omar')).toBe('Nov 22–28 with Amina since Nov 29');
    expect(line('amina')).toBe('');
    const two = payroll(
      indexReport({ ...DATA, sheets: [...DATA.sheets, { ...DATA.sheets[6], periodKey: '2026-11-01', heldSince: DAY('2026-11-09') }] }, ELIGIBLE),
      PEOPLE,
      '2026-11',
      TODAY,
    );
    const omar = two.rows.find((r) => r.person.uid === 'omar') as (typeof two.rows)[number];
    expect(cardLine(two, omar, nameOf, dayOf)).toBe('2 weeks with Amina since Nov 9');
  });
  it('counts the weeks still waiting from earlier months', () => {
    expect(waitingEarlier(index, PEOPLE, '2026-11', '2026-12', TODAY)).toEqual({ weeks: 3, oldest: '2026-11' });
    expect(waitingEarlier(index, PEOPLE, '2026-11', '2026-11', TODAY)).toEqual({ weeks: 0, oldest: null });
  });
  it('says a month still going is still going, and a finished one is ready', () => {
    expect(readiness(payroll(index, PEOPLE, '2026-12', TODAY)).headline).toBe('December is still going');
    const done = indexReport(
      { ...DATA, sheets: DATA.sheets.filter((s) => s.status === 'approved'), hours: DATA.hours.filter((h) => h[0] === 'amina') },
      ELIGIBLE,
    );
    expect(readiness(payroll(done, PEOPLE, '2026-11', TODAY))).toMatchObject({ tone: 'ready', headline: 'Ready for payroll' });
  });

  it('does not say every timesheet is approved when inactive people have unapproved hours', () => {
    const data: ReportWeeks = {
      ...DATA,
      hours: [['amina', '2026-11-01', 'teach', 120], ['gone', '2026-11-08', 'teach', 60]],
      sheets: [approved('amina', '2026-11-01')],
    };
    const idx = indexReport(data, ELIGIBLE);
    const p = payroll(idx, [AMINA, GONE], '2026-11', TODAY);
    expect(p.open).toEqual([]);
    expect(p.pending).toBe(60);
    const r = readiness(p);
    expect(r.headline).toBe('Ready for payroll');
    expect(r.subline).not.toMatch(/Every timesheet in November is approved/);
    expect(r.subline).toMatch(/not approved are left out/);

    const onlyPending = payroll(indexReport({ ...data, hours: [['gone', '2026-11-08', 'teach', 60]], sheets: [] }, ELIGIBLE), [GONE], '2026-11', TODAY);
    const r2 = readiness(onlyPending);
    expect(r2.subline).not.toMatch(/Nobody logged hours/);
    expect(r2.headline).toBe('Nothing approved for payroll yet');
  });
});

describe('summarize', () => {
  const weeks = weeksOfMonth('2026-11', TODAY);
  it('adds approved hours and keeps the rest apart', () => {
    const s = summarize(index, PEOPLE, weeks, null);
    expect(s.approved).toBe(2340);
    expect(s.pending).toBe(420);
    expect(s.people.map((x) => [x.person.uid, x.approved, x.pending])).toEqual([
      ['amina', 2100, 0],
      ['omar', 240, 315],
      ['sara', 0, 105],
    ]);
    expect(s.activities).toEqual([
      { activityId: 'teach', approved: 2130 },
      { activityId: 'events', approved: 210 },
    ]);
  });
  it('averages only the full seven-day weeks', () => {
    // Nov 29–30 has two days; it does not drag the average down.
    expect(summarize(index, PEOPLE, weeks, null).fullWeekAverage).toBe((840 + 420 + 480 + 480) / 4);
  });
  it('counts hours in a week future to the viewer as pending, not dropping them', () => {
    const future: ReportWeeks = { ...DATA, hours: [['omar', '2026-12-20', 'teach', 120]], sheets: [] };
    const idx = indexReport(future, ELIGIBLE);
    const weeks = weeksOfMonths('2026-12', '2026-12', TODAY);
    const s = summarize(idx, [OMAR], weeks, null);
    expect(s.people.map((x) => [x.person.uid, x.approved, x.pending])).toEqual([['omar', 0, 120]]);
    expect(s.approved).toBe(0);
    expect(s.pending).toBe(120);
  });
  it('narrows to one activity', () => {
    const s = summarize(index, PEOPLE, weeks, 'events');
    expect(s.approved).toBe(120 + 90);
    expect(s.pending).toBe(315 + 60 + 45);
    expect(s.activities).toEqual([{ activityId: 'events', approved: 210 }]);
  });
  it('gives round ticks above the tallest bar', () => {
    expect(hourTicks(14 * 60)).toEqual([0, 5, 10, 15, 20]);
    expect(hourTicks(0)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('personMonths', () => {
  it('lists a person’s weeks, newest first, from when they joined', () => {
    const months = personMonths(index, SARA, ['2026-11', '2026-12'], TODAY);
    expect(months.map((m) => m.month)).toEqual(['2026-12', '2026-11']);
    const nov = months[1];
    expect(nov.weeks.map((w) => w.week.fromKey)).toEqual(['2026-11-29', '2026-11-22', '2026-11-15', '2026-11-08']);
    expect(nov).toMatchObject({ approved: 0, pending: 105, openCount: 2 });
  });
});

describe('the files', () => {
  const weeks = weeksOfMonth('2026-11', TODAY);
  const scope = {
    index,
    people: PEOPLE,
    weeks,
    activityId: null,
    pending: false,
    activityName: (id: string) => DATA.activityNames[id] ?? id,
  };
  it('one line a person, approved hours only', () => {
    expect(summaryCsv('person', scope)).toBe(
      'Person,Email,Approved hours\nAmina Yusuf,amina@example.org,35.00\nOmar Farooq,omar@example.org,4.00',
    );
  });
  it('adds the hours not approved, in a column of their own', () => {
    expect(summaryCsv('person', { ...scope, pending: true }).split('\n')).toEqual([
      'Person,Email,Approved hours,Not approved hours',
      'Amina Yusuf,amina@example.org,35.00,0.00',
      'Omar Farooq,omar@example.org,4.00,5.25',
      'Sara Khan,sara@example.org,0.00,1.75',
    ]);
  });
  it('one line a week, with its state', () => {
    const lines = summaryCsv('week', { ...scope, pending: true }).split('\n');
    expect(lines[0]).toBe('Person,Email,Week from,Week to,State,Hours');
    expect(lines).toContain('Omar Farooq,omar@example.org,2026-11-22,2026-11-28,Submitted,5.25');
    expect(lines).toContain('Sara Khan,sara@example.org,2026-11-29,2026-11-30,Not submitted,0.75');
    expect(summaryCsv('week', scope)).not.toContain('Submitted');
  });
  it('one line a person and activity', () => {
    expect(summaryCsv('activity', scope).split('\n')).toEqual([
      'Person,Email,Activity,Approved hours',
      'Amina Yusuf,amina@example.org,Events,3.50',
      'Amina Yusuf,amina@example.org,Teaching,31.50',
      'Omar Farooq,omar@example.org,Teaching,4.00',
    ]);
  });
  it('is named for the month, the kind, and whether it is official', () => {
    expect(exportFileName('2026-11-01', '2026-11-30', 'person', false)).toBe('hours-2026-11-by-person.csv');
    expect(exportFileName('2026-10-04', '2026-11-21', 'week', true)).toBe('hours-2026-10-04-to-2026-11-21-by-week-unofficial.csv');
    expect(exportFileName('2026-11-01', '2026-11-30', 'week', true, 'Zoë Abdul-Rahman')).toBe('hours-2026-11-zoe-abdul-rahman-by-week-unofficial.csv');
  });
});

describe('formatHours', () => {
  it('always shows two places', () => {
    expect(formatHours(435)).toBe('7.25');
    expect(formatHours(60)).toBe('1.00');
    expect(formatHours(90000)).toBe('1,500.00');
  });
});
