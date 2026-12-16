import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { EMULATOR_PROJECT_ID, timeOfDayFor, type TimeEntryDoc } from '@sabeel/shared';
import { copyPreviousWeek } from '../../src/timesheetCopy';

const previous = '2026-07-12';
const target = '2026-07-19';
const uid = 'volunteer';
const entries = () => getFirestore().collection('timeEntries');
const destination = () => entries().where('uid', '==', uid).where('periodKey', '==', target).get();

const original: TimeEntryDoc = {
  uid, activityId: 'setup', activityName: 'Setup', timeZone: 'UTC', source: 'manual',
  start: Date.UTC(2026, 6, 13, 12), end: Date.UTC(2026, 6, 13, 13), durationMinutes: 60,
  dayKey: '2026-07-13', periodKey: previous, note: 'Original note', createdAt: 1, updatedAt: 1,
};

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: EMULATOR_PROJECT_ID });
});

beforeEach(async () => {
  const db = getFirestore();
  await Promise.all(['timesheets', 'timeEntries', 'users', 'activities'].map(async (name) => {
    const docs = (await db.collection(name).get()).docs;
    await Promise.all(docs.map((doc) => doc.ref.delete()));
  }));
  await db.doc('users/' + uid).set({ status: 'active' });
  await db.doc('activities/setup').set({ name: 'Setup', status: 'active' });
  await entries().doc('original').set(original);
});

describe('copy previous week', () => {
  it('allows only one copy when simultaneous requests target an empty week', async () => {
    const results = await Promise.allSettled([copyPreviousWeek(uid, target), copyPreviousWeek(uid, target)]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const [copied] = (await destination()).docs;
    expect((await destination()).size).toBe(1);
    expect(copied.data()).toMatchObject({ dayKey: '2026-07-20', durationMinutes: 60, note: original.note });
  });

  it('copies only matching weekdays in a clipped period and preserves recorded minutes', async () => {
    const entry = { ...original, periodKey: '2026-07-26', dayKey: '2026-07-27',
      start: Date.UTC(2026, 6, 27, 12), end: Date.UTC(2026, 6, 27, 13), durationMinutes: 55 };
    await entries().doc('before-clipped-boundary').set(entry);
    // August 1 is a one-day period. No weekday in the preceding July 26–31
    // period has a +7-day copy in that clipped range.
    expect(await copyPreviousWeek(uid, '2026-08-01')).toEqual({ copied: 0, skipped: 1 });
    await entries().doc('original').update({ durationMinutes: 55 });
    expect(await copyPreviousWeek(uid, target)).toEqual({ copied: 1, skipped: 0 });
    const [copied] = (await destination()).docs;
    expect(copied.data().durationMinutes).toBe(55);
  });

  it('skips a legacy row it cannot copy instead of refusing the whole week', async () => {
    await entries().doc('legacy-zone').set({ ...original, timeZone: 'Etc/Unknown', note: 'legacy' });
    await entries().doc('bad-minutes').set({ ...original, durationMinutes: 999, note: 'bad minutes',
      start: Date.UTC(2026, 6, 14, 12), end: Date.UTC(2026, 6, 14, 13), dayKey: '2026-07-14' });
    expect(await copyPreviousWeek(uid, target)).toEqual({ copied: 1, skipped: 2 });
    expect((await destination()).docs.map((doc) => doc.data().note)).toEqual([original.note]);
  });

  it('preserves a manual entry added before the copy and keeps existing hours unchanged', async () => {
    await entries().doc('manual').set({ ...original, periodKey: target, dayKey: '2026-07-20', note: 'New manual entry' });
    await expect(copyPreviousWeek(uid, target)).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await destination()).docs.map((entry) => entry.data().note)).toEqual(['New manual entry']);
  });

  it('keeps wall-clock end times when copying across a DST change', async () => {
    const tz = 'America/Chicago';
    await entries().doc('dst-source').set({
      ...original,
      timeZone: tz,
      dayKey: '2026-03-07',
      periodKey: '2026-03-01',
      start: Date.parse('2026-03-08T04:00:00Z'), // Mar 7 22:00 CST
      end: Date.parse('2026-03-08T11:00:00Z'), // Mar 8 06:00 CDT (7h elapsed)
      durationMinutes: 420,
    });
    await copyPreviousWeek(uid, '2026-03-08');
    const [copied] = (await entries().where('uid', '==', uid).where('periodKey', '==', '2026-03-08').get()).docs;
    const data = copied.data() as TimeEntryDoc;
    expect(data.dayKey).toBe('2026-03-14');
    expect(timeOfDayFor(data.start, tz)).toBe('22:00');
    expect(timeOfDayFor(data.end as number, tz)).toBe('06:00');
    expect(data.durationMinutes).toBe(420);
  });

  it('skips a copy that would span more than 24 hours across fall-back DST', async () => {
    const tz = 'America/Chicago';
    await entries().doc('fall-back-over-24h').set({
      ...original,
      timeZone: tz,
      dayKey: '2026-10-25',
      periodKey: '2026-10-25',
      start: Date.parse('2026-10-25T05:00:00Z'), // Oct 25 00:00 CDT
      end: Date.parse('2026-10-26T05:00:00Z'), // Oct 26 00:00 CDT (24h)
      durationMinutes: 1440,
    });
    expect(await copyPreviousWeek(uid, '2026-11-01')).toEqual({ copied: 0, skipped: 1 });
  });

  it('refuses an oversized week with a clear error instead of exceeding the transaction limit', async () => {
    const batch = getFirestore().batch();
    for (let i = 0; i < 401; i++) {
      batch.set(entries().doc(`bulk-${i}`), {
        ...original,
        start: original.start + i * 60000,
        end: (original.end as number) + i * 60000,
      });
    }
    await batch.commit();
    await expect(copyPreviousWeek(uid, target)).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await destination()).empty).toBe(true);
  });

  it('rejects locked, inactive and invalid destinations even if they contain no hours', async () => {
    const db = getFirestore();
    const lock = db.doc('timesheets/' + uid + '_' + target);
    await lock.set({ status: 'submitted' });
    await expect(copyPreviousWeek(uid, target)).rejects.toMatchObject({ code: 'failed-precondition' });
    await lock.delete();
    await expect(copyPreviousWeek(uid, '2026-07-20')).rejects.toMatchObject({ code: 'invalid-argument' });
    await db.doc('users/' + uid).update({ status: 'disabled' });
    await expect(copyPreviousWeek(uid, target)).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await destination()).empty).toBe(true);
  });
});
