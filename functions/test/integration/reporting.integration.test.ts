import { describe, it, beforeAll, beforeEach, expect } from 'vitest';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { buildCsv, computeWeeks } from '../../src/reporting';
import { addDays, dayKeyFor, EMULATOR_PROJECT_ID, periodKeyFor, periodRangeFor, REPORT_COLUMNS } from '@sabeel/shared';

const T = (dayKey: string, hhmmUTC: string) => {
  const [y, m, d] = dayKey.split('-').map(Number);
  const [h, min] = hhmmUTC.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
};

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: EMULATOR_PROJECT_ID });
});

// dayKeys 2026-07-12..18 → period 2026-07-12; 2026-07-01..04 → clipped period
// 2026-07-01 (July 2026 starts Wednesday).
const approvedSheet = (uid: string, periodKey: string, toKey: string) => ({
  uid,
  periodKey,
  toKey,
  status: 'approved',
  approverUid: 'mgr',
  submittedAt: 1,
  decidedAt: 2,
  decidedBy: 'mgr',
  totalMinutes: 0,
  entryCount: 0,
  createdAt: 1,
  updatedAt: 2,
});

async function seed() {
  const db = getFirestore();
  await db.collection('users').doc('alice').set({
    displayName: 'Alice A.',
    email: 'alice@example.com',
  });
  await db.collection('users').doc('bob').set({
    displayName: 'Bob B.',
    email: 'bob@example.com',
  });

  const entries = [
    // Alice, Tutoring, Mon 2026-07-13, 2h — approved period
    {
      uid: 'alice',
      activityId: 'tut',
      activityName: 'Tutoring',
      start: T('2026-07-13', '14:00'),
      end: T('2026-07-13', '16:00'),
      durationMinutes: 120,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-13',
      periodKey: '2026-07-12',
      source: 'manual',
      note: 'with, comma',
      createdAt: 1,
      updatedAt: 1,
    },
    // Alice, Food Drive, Wed 2026-07-15, 1h — approved period
    {
      uid: 'alice',
      activityId: 'fd',
      activityName: 'Food Drive',
      start: T('2026-07-15', '09:00'),
      end: T('2026-07-15', '10:00'),
      durationMinutes: 60,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-15',
      periodKey: '2026-07-12',
      source: 'clock',
      createdAt: 1,
      updatedAt: 1,
    },
    // Bob, Tutoring, Tue 2026-07-14, 30m — approved period
    {
      uid: 'bob',
      activityId: 'tut',
      activityName: 'Tutoring',
      start: T('2026-07-14', '18:00'),
      end: T('2026-07-14', '18:30'),
      durationMinutes: 30,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-14',
      periodKey: '2026-07-12',
      source: 'manual',
      createdAt: 1,
      updatedAt: 1,
    },
    // Alice, running session (must be excluded everywhere)
    {
      uid: 'alice',
      activityId: 'tut',
      activityName: 'Tutoring',
      start: T('2026-07-15', '20:00'),
      end: null,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-15',
      periodKey: '2026-07-12',
      source: 'clock',
      createdAt: 1,
      updatedAt: 1,
    },
    // Bob, NEXT period (2026-07-19), NOT approved — official reports must skip it
    {
      uid: 'bob',
      activityId: 'tut',
      activityName: 'Tutoring',
      start: T('2026-07-20', '18:00'),
      end: T('2026-07-20', '19:00'),
      durationMinutes: 60,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-20',
      periodKey: '2026-07-19',
      source: 'manual',
      createdAt: 1,
      updatedAt: 1,
    },
    // Alice, clipped FIRST period of July (dayKey 07-03 → period 07-01), approved
    {
      uid: 'alice',
      activityId: 'fd',
      activityName: 'Food Drive',
      start: T('2026-07-03', '12:00'),
      end: T('2026-07-03', '12:45'),
      durationMinutes: 45,
      timeZone: 'America/Chicago',
      dayKey: '2026-07-03',
      periodKey: '2026-07-01',
      source: 'manual',
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  for (const e of entries) await db.collection('timeEntries').add(e);

  // Approved sheets: alice + bob for 07-12 week; alice for the clipped 07-01 week.
  await db.collection('timesheets').doc('alice_2026-07-12')
    .set(approvedSheet('alice', '2026-07-12', '2026-07-18'));
  await db.collection('timesheets').doc('bob_2026-07-12')
    .set(approvedSheet('bob', '2026-07-12', '2026-07-18'));
  await db.collection('timesheets').doc('alice_2026-07-01')
    .set(approvedSheet('alice', '2026-07-01', '2026-07-04'));
}

beforeEach(async () => {
  const db = getFirestore();
  for (const c of ['timeEntries', 'users', 'timesheets']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
  await seed();
});

/** The CSV's data rows as cells, quoted fields unquoted. */
function csvRows(csv: string): string[][] {
  return csv.split('\n').slice(1).map((line) => {
    const cells: string[] = [];
    for (const m of line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)) {
      cells.push(m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
      if (m[2] === '') break;
    }
    return cells;
  });
}

/** Minutes the CSV holds, all told or one person's (by name). */
async function minutes(filter: Parameters<typeof buildCsv>[0], person?: string): Promise<number> {
  const at = REPORT_COLUMNS.indexOf('Minutes');
  return csvRows(await buildCsv(filter))
    .filter((r) => person === undefined || r[0] === person)
    .reduce((sum, r) => sum + Number(r[at]), 0);
}

describe('buildCsv — approved timesheets only by default', () => {
  it('holds approved periods, excluding the running session and unapproved weeks', async () => {
    const filter = { fromKey: '2026-07-01', toKey: '2026-07-31' };
    expect(await minutes(filter)).toBe(255); // 120 + 60 + 30 + 45; NOT bob's unapproved 60
    expect(await minutes(filter, 'Alice A.')).toBe(225);
  });

  it('includeUnapproved adds the pending hours (unofficial view)', async () => {
    expect(await minutes({ fromKey: '2026-07-01', toKey: '2026-07-31', includeUnapproved: true })).toBe(315);
  });

  it('counts an entry in a CLIPPED first period only via that period’s own approval', async () => {
    const filter = { fromKey: '2026-07-01', toKey: '2026-07-04' };
    expect(await minutes(filter)).toBe(45);
    // Remove the clipped period's approval → nothing official remains in range.
    await getFirestore().collection('timesheets').doc('alice_2026-07-01').delete();
    expect(await minutes(filter)).toBe(0);
  });

  it('filters by person', async () => {
    expect(await minutes({ uid: 'bob', fromKey: '2026-07-01', toKey: '2026-07-31' })).toBe(30);
  });

  it('filters by activity and date window', async () => {
    // only Bob's tutoring that day
    expect(await minutes({ activityId: 'tut', fromKey: '2026-07-14', toKey: '2026-07-14' })).toBe(30);
  });
});

describe('buildCsv', () => {
  it('emits header + one row per approved closed entry, with real emails', async () => {
    const csv = await buildCsv({ fromKey: '2026-07-12', toKey: '2026-07-18' });
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Person,Email,Activity,Date,Start,End');
    expect(lines).toHaveLength(4); // header + 3 approved closed entries in range
    // Alice's tutoring 14:00–16:00 UTC = 09:00–11:00 America/Chicago (CDT)
    const aliceTut = lines.find((l) => l.includes('Alice A.') && l.includes('Tutoring'));
    expect(aliceTut).toContain('alice@example.com');
    expect(aliceTut).toContain('09:00,11:00');
    expect(aliceTut).toContain('"with, comma"'); // comma-safe quoting
    expect(csv).not.toContain('20:00'); // running session excluded
  });

  it('counts nothing of a week whose sheet does not cover all of it, as Reports shows it', async () => {
    await getFirestore().doc('timesheets/alice_2026-07-12').update({ toKey: '2026-07-14' });
    const filter = { uid: 'alice', fromKey: '2026-07-12', toKey: '2026-07-18' };
    expect((await buildCsv(filter)).split('\n')).toHaveLength(1);
    const unofficial = await buildCsv({ ...filter, includeUnapproved: true });
    expect(unofficial.split('\n').slice(1).every((l) => l.endsWith(',Not submitted'))).toBe(true);
  });

  it('exports legacy entries with invalid zones using explicitly labeled UTC times', async () => {
    const entries = await getFirestore().collection('timeEntries').where('activityName', '==', 'Tutoring').get();
    await Promise.all(entries.docs.map((doc) => doc.ref.update({ timeZone: 'unknown' })));
    const csv = await buildCsv({ uid: 'alice', fromKey: '2026-07-12', toKey: '2026-07-18' });
    expect(csv).toContain('14:00,16:00,UTC (stored time zone unavailable)');
  });

  it('excludes unapproved weeks by default; includes them when asked', async () => {
    const official = await buildCsv({ fromKey: '2026-07-01', toKey: '2026-07-31' });
    expect(official).not.toContain('2026-07-20');
    const unofficial = await buildCsv({
      fromKey: '2026-07-01',
      toKey: '2026-07-31',
      includeUnapproved: true,
    });
    expect(unofficial).toContain('2026-07-20');
  });

  it('marks this week in progress and leaves out weeks to come, as the screens do', async () => {
    const today = dayKeyFor(Date.now(), 'UTC');
    const later = addDays(periodRangeFor(periodKeyFor(today)).toKey, 1);
    const entry = (dayKey: string, note: string) => ({
      uid: 'bob', activityId: 'tut', activityName: 'Tutoring', start: T(dayKey, '09:00'), end: T(dayKey, '10:00'),
      durationMinutes: 60, timeZone: 'UTC', dayKey, periodKey: periodKeyFor(dayKey), source: 'manual', note,
      createdAt: 1, updatedAt: 1,
    });
    await getFirestore().collection('timeEntries').add(entry(today, 'this week'));
    await getFirestore().collection('timeEntries').add(entry(later, 'next week'));
    const csv = await buildCsv({ uid: 'bob', fromKey: today, toKey: later, includeUnapproved: true });
    expect(csv.split('\n').find((l) => l.includes('this week'))?.endsWith(',In progress')).toBe(true);
    expect(csv).not.toContain('next week');
  });

  it('says each entry’s week’s state in a last column only when it holds unapproved hours', async () => {
    const official = await buildCsv({ fromKey: '2026-07-01', toKey: '2026-07-31' });
    expect(official.split('\n')[0]).not.toContain('State');
    const lines = (await buildCsv({ fromKey: '2026-07-01', toKey: '2026-07-31', includeUnapproved: true })).split('\n');
    expect(lines[0].endsWith(',State')).toBe(true);
    expect(lines.find((l) => l.includes('2026-07-20'))?.endsWith(',Not submitted')).toBe(true);
    expect(lines.find((l) => l.includes('Alice A.') && l.includes('Tutoring'))?.endsWith(',Approved')).toBe(true);
  });
});

describe('computeWeeks — every hour, with every week’s state', () => {
  it('sums closed entries per person, week and activity, approved or not', async () => {
    const r = await computeWeeks({ fromKey: '2026-07-01', toKey: '2026-07-31' });
    const hours = [...r.hours].sort((a, b) => a.join().localeCompare(b.join()));
    expect(hours).toEqual([
      ['alice', '2026-07-01', 'fd', 45],
      ['alice', '2026-07-12', 'fd', 60],
      ['alice', '2026-07-12', 'tut', 120], // the running session is not here
      ['bob', '2026-07-12', 'tut', 30],
      ['bob', '2026-07-19', 'tut', 60], // not approved: Reports shows it beside, never in
    ]);
    expect(r.activityNames).toEqual({ fd: 'Food Drive', tut: 'Tutoring' });
    expect(r.sheets.map((s) => `${s.uid}_${s.periodKey} ${s.status}`).sort()).toEqual([
      'alice_2026-07-01 approved',
      'alice_2026-07-12 approved',
      'bob_2026-07-12 approved',
    ]);
    expect(r.sheets[0]).toMatchObject({ approverUid: 'mgr', heldSince: 1, decidedAt: 2, decidedBy: 'mgr' });
  });

  it('narrows to one person', async () => {
    const r = await computeWeeks({ uid: 'bob', fromKey: '2026-07-01', toKey: '2026-07-31' });
    expect(r.hours.every((h) => h[0] === 'bob')).toBe(true);
    expect(r.sheets.map((s) => s.uid)).toEqual(['bob']);
  });

  it('puts hours in the week their day falls in, whatever week they were stored under', async () => {
    const early = await getFirestore().collection('timeEntries').where('dayKey', '<', '2026-07-12').get();
    await Promise.all(early.docs.map((doc) => doc.ref.update({ periodKey: '2026-06-28' })));
    const r = await computeWeeks({ uid: 'alice', fromKey: '2026-07-01', toKey: '2026-07-31' });
    expect(r.hours).toContainEqual(['alice', '2026-07-01', 'fd', 45]);
  });

  it('does not let a sheet whose days are not its week’s vouch for that week', async () => {
    await getFirestore().doc('timesheets/alice_2026-07-12').update({ toKey: '2026-07-14' });
    const r = await computeWeeks({ uid: 'alice', fromKey: '2026-07-01', toKey: '2026-07-31' });
    expect(r.sheets.map((s) => s.periodKey)).toEqual(['2026-07-01']);
  });
});
