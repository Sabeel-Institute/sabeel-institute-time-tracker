#!/usr/bin/env node
/**
 * THE visual/layout regression harness. Every screen, every width, looked at
 * AND checked.
 *
 *   npm run test:screens                      the CI sweep
 *   SWEEP_WIDTHS=320 npm run test:screens     one width, for a tight loop
 *
 * It exists because the working rules named a multi-width sweep the highest-value
 * testing work missing from this repo: `scripts/web-e2e.mjs` proves the FLOWS
 * but looks at one 420x860 viewport, so every layout decision on the other side
 * of the breakpoint shipped unphotographed and unchecked.
 *
 * A TOUR THAT CANNOT FAIL IS A SCREENSHOT GENERATOR. So this one asserts and
 * exits non-zero, and `functions/test/unit/ci-coverage.test.ts` fails if CI ever
 * stops running it. Both of the holes found in it so far were found by
 * deliberately breaking a screen and watching it go red — do that again after
 * changing a check; each one is recorded at the check it belongs to.
 *
 * WHAT IT CHECKS, and the bug each one is here for:
 *   - the page never scrolls sideways      the classic responsive failure a
 *                                          top-of-page shot never reveals
 *   - nothing extends past the right edge  react-native-web's vertical
 *                                          ScrollView sets overflow-x: hidden,
 *                                          so an over-wide row is sliced off in
 *                                          silence and the page width above
 *                                          never moves
 *   - no two same-layer controls overlap   crowding that appears at one width
 *                                          and not another
 *   - every screen has a way out           a pushed screen with no header Back
 *                                          is a dead end on a phone browser,
 *                                          where there is no hardware Back
 *                                          either; the root answers with Sign out
 *   - the layout that width should produce  buttons stretch below the breakpoint
 *     actually rendered                    and hug their label above it; card
 *                                          grids stack below and flow above —
 *                                          checked against the breakpoint READ
 *                                          FROM SOURCE
 *   - a native field fits its own value    a field squashed by a flex row
 *                                          neither bleeds nor overlaps, so
 *                                          nothing else here can see it
 *   - targets under 44px are REPORTED      not failed — informational
 *
 * Deliberately NOT checked: a generic "is any text truncated". Every
 * `numberOfLines` in this app is an intentional clamp (the picker's field, an
 * entry's note, a rejection reason), so the check would fire on correct code at
 * every width and drown the real signal. Nor is kanban's "no interactive content
 * nested inside a <button>" ported: this app sets no `accessibilityRole`, so
 * react-native-web emits `<div tabindex>` rather than `<button>`, and the one
 * nesting it does have — the picker's backdrop Pressable wrapping the sheet and
 * its TextInput — is the correct dismiss pattern, not the invalid-HTML bug that
 * check exists for. A check that fires on correct code is worse than no check.
 *
 * A SCREEN WITH AN EDITOR OPEN IS A DIFFERENT SCREEN. The searchable picker is
 * a modal with a text field over a capped list; the review screen grows a reason
 * box and two more buttons only once a timesheet is submitted. Those rows exist
 * in no other state and 320px is where they run out of room, so they are toured
 * explicitly rather than trusted because the screen underneath them measured fine.
 *
 * Seeding goes through the Admin SDK: deterministic, seconds not minutes, and
 * rules would refuse most of it from a client anyway. The shapes seeded are the
 * ones that BREAK layouts — the longest realistic activity name, a note longer
 * than its row, a rejection reason of real length, a week with nothing in it —
 * not tidy ones. Accounts are still provisioned through the UI, because
 * `onUserCreate` is the sole provisioner and a hand-written user doc would be a
 * shape production never produces.
 */
import { writeFileSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  addDays,
  addMonths,
  COLLECTIONS,
  runningEntryId,
  dayKeyFor,
  deviceTimeZone,
  epochFor,
  minutesBetween,
  monthOf,
  monthRange,
  periodLabel,
  periodRangeFor,
  periodsOfMonth,
  RULES_VERSION,
} from '@sabeel/shared';
import {
  ROOT,
  EMULATOR_HOSTS,
  PROJECT,
  buildWebBundle,
  devSignIn,
  grantAdmin,
  launchBrowser,
  serveWebBundle,
  settle,
  shutdown,
  startEmulators,
} from './lib/e2e-stack.mjs';
import { captureFailure, installFailureHook, watchPage } from './lib/failure.mjs';

const SHOTS = process.env.E2E_SHOTS_DIR ?? resolve(ROOT, 'shots', 'screens');

process.env.FIRESTORE_EMULATOR_HOST ??= EMULATOR_HOSTS.firestore;
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= EMULATOR_HOSTS.auth;
process.env.GCLOUD_PROJECT = PROJECT;

/*
 * TEARDOWN ON A SIGNAL, not only on the happy path.
 *
 * `shutdown()` reaps the emulator process GROUP, and it runs at the end of a
 * run and in the catch below — but a signalled process runs neither, so an
 * interrupted sweep orphans its whole emulator group and leaves
 * `functionsEmulatorRuntime` children resident until the next
 * `sabeel-ci free-emulator-ports` finds them as orphans (docs/DEV-TOOLING.md).
 *
 * SIGTERM matters more than SIGINT here: it is what
 * `sabeel-ci free-emulator-ports` sends to this checkout's leftovers, so a
 * second run started here stops this one, and the orphans found on 2026-08-27
 * came from runs stopped by a SIGTERM. The happy path tearing down and the
 * interrupted path silently not is indistinguishable without going to look for
 * the strays.
 */
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    console.error(`\n${sig} — tearing down the emulators before exiting.`);
    shutdown(130);
  });
}
/*
 * …and on a throw outside the tour. Provisioning and seeding run at the top
 * level, outside the tour's try/catch, so a timeout there used to end the
 * process with the whole emulator group still running (seen 2026-10-16), and
 * the next run of anything on this machine met it. The shared failure hook
 * saves the open page's evidence before shutdown(1) reaps the emulators.
 */
installFailureHook('screens-e2e', { shotsDir: SHOTS, onExit: () => shutdown(1) });

const results = [];
/** Sign-ins that reached "Still setting up your account" and took Try again (`settle`). */
let raced = 0;

/**
 * The notification settings screen must always say SOMETHING about this device —
 * exactly one of the four states, never none and never two.
 *
 * Deliberately browser-independent: headless Chromium reports permission as
 * 'denied' and the full browser reports 'default', so asserting a particular
 * message would only ever hold under one of them. What must hold under both is
 * that the section exists at all. Without this the sweep merely photographs
 * whatever renders, and the whole control could vanish with every check green.
 */
async function checkDeviceState(page, tag) {
  const messages = [
    'Notifications are not enabled on this device.',
    'Notifications are enabled on this device.',
    'Notifications are blocked for this app on this device.',
    'This device can\u2019t show notifications.',
  ];
  const shown = [];
  for (const m of messages) {
    if (await page.getByText(m, { exact: false }).first().isVisible().catch(() => false)) {
      shown.push(m);
    }
  }
  check(
    `${tag} / notification-settings says exactly one thing about this device`,
    shown.length === 1,
    `saw ${shown.length}: ${shown.join(' | ') || '(none)'}`,
  );
}

function check(name, ok, detail = '') {
  results.push({ name, ok, ...(ok ? {} : { detail }) });
  // Detail describes the FAILURE, so it is printed only when there is one —
  // appending it to a passing line reads as the opposite of what happened.
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
}

/**
 * Layout constants come from the SOURCE, never from a copy here. A constant
 * restated in a test drifts from the thing it is testing, and a silent fallback
 * is the same failure wearing a default — so a missing one throws.
 */
const layoutSrc = await readFile(resolve(ROOT, 'app/src/theme/layout.ts'), 'utf8');
const fromSource = (name) => {
  const hit = layoutSrc.match(new RegExp(`${name}\\s*=\\s*(\\d+)`));
  if (!hit) throw new Error(`${name} is no longer readable from app/src/theme/layout.ts`);
  return Number(hit[1]);
};
const WIDE_BREAKPOINT = fromSource('WIDE_BREAKPOINT');
const READ_MAX_WIDTH = fromSource('READ_MAX_WIDTH');

/**
 * Widths chosen to STRADDLE the breakpoint rather than to look thorough: a bug
 * on one side of it is invisible from the other. One below, one phone-typical,
 * one exactly at it, one above, one wide.
 */
const WIDTHS = process.env.SWEEP_WIDTHS
  ? process.env.SWEEP_WIDTHS.split(',').map(Number)
  : [320, 390, WIDE_BREAKPOINT, 1024, 1440];

// ---- People -----------------------------------------------------------------
// `landing`: the text of the first screen each account reaches after signing in.
const ADMIN = { email: 'admin@oursabeel.com', name: 'Admin', landing: 'Salaam,' };
const MEMBER = { email: 'volunteer@oursabeel.com', name: 'Fatima Abdul-Rahman', landing: 'Salaam,' };
// A long, real-shaped name and address: the Users card, the approvals row and
// every picker row are laid out around a person's name, and a short one never
// tests them.
const MANAGER = {
  email: 'programme.coordinator@oursabeel.com',
  name: 'Abdur-Rahman Oyelaran',
  landing: 'Salaam,',
};
const PENDING = { email: 'newcomer@oursabeel.com', name: 'Newcomer', landing: 'waiting for an administrator' };
// Approved, but has not yet accepted the institute's rules: the one screen it
// sees, at every width, because the tour never taps I agree.
const UNACCEPTED = { email: 'first.day@oursabeel.com', name: 'Yusuf First-Day', landing: 'Before you continue' };

// A clean folder, so the report (`sabeel-ci screens-report`) shows this run's
// screens and no other's, and the checks beside them however the run ends.
await rm(SHOTS, { recursive: true, force: true });
await mkdir(SHOTS, { recursive: true });
process.on('exit', () => writeFileSync(join(SHOTS, 'results.json'), JSON.stringify(results, null, 1)));

console.log('▸ building functions and web bundle (emulator mode)…');
buildWebBundle();
console.log('▸ starting Firebase emulators…');
await startEmulators({ logPath: join(SHOTS, 'emulator.log') });
const { baseUrl } = await serveWebBundle();
const browser = await launchBrowser();

initializeApp({ projectId: PROJECT });
const db = getFirestore();

// ---- Provision through the UI, then seed against the real uids --------------
/**
 * `onUserCreate` is the SOLE provisioner (it also deletes non-org accounts), so
 * every account here is created the way production creates one and only its
 * role/status is set afterwards. A hand-written user doc would be a shape
 * production never produces, and the gate screens would then be testing fiction.
 */
async function provision({ email }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchPage(page, `provision-${email}`);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));
  try {
    await page.goto(baseUrl + '/');
    await page.getByText('Time Tracker', { exact: true }).waitFor({ timeout: 30000 });
    await devSignIn(page, email);
    if (await settle(page, page.getByText('waiting for an administrator', { exact: false }))) raced += 1;
  } catch (error) {
    console.error('Provisioning page errors:', pageErrors);
    await captureFailure(error);
    throw error;
  } finally {
    await ctx.close();
  }
  const snap = await db.collection(COLLECTIONS.users).where('email', '==', email).get();
  if (snap.empty) throw new Error(`${email} was never provisioned`);
  return snap.docs[0].id;
}

console.log('▸ provisioning accounts through the sign-in gate…');
const adminUid = await provision(ADMIN);
grantAdmin(ADMIN.email);
const memberUid = await provision(MEMBER);
const managerUid = await provision(MANAGER);
const pendingUid = await provision(PENDING);
if (!pendingUid) throw new Error('the pending account was never provisioned');
const unacceptedUid = await provision(UNACCEPTED);

/** Approve + set a role the way an admin does — claims AND doc, or the two disagree. */
async function setAccess(uid, next, extra = {}) {
  await getAuth().setCustomUserClaims(uid, next);
  await db
    .collection(COLLECTIONS.users)
    .doc(uid)
    .set({ ...next, ...extra, claimsUpdatedAt: Date.now() }, { merge: true });
}
/**
 * The institute's rules, accepted, as the acceptRules callable records it. The
 * web e2e proves the screen and the callable; here the three tours are about
 * the screens behind it.
 */
const accepted = { rulesVersion: RULES_VERSION, rulesAcceptedAt: Date.now() };
await setAccess(adminUid, { status: 'active', role: 'manager', admin: true }, {
  displayName: ADMIN.name,
  approverUid: adminUid,
  ...accepted,
});
await setAccess(memberUid, { status: 'active', role: 'member', admin: false }, {
  displayName: MEMBER.name,
  approverUid: adminUid,
  ...accepted,
});
await setAccess(managerUid, { status: 'active', role: 'manager', admin: false }, {
  displayName: MANAGER.name,
  approverUid: adminUid,
  ...accepted,
});
await setAccess(unacceptedUid, { status: 'active', role: 'member', admin: false }, {
  displayName: UNACCEPTED.name,
  approverUid: adminUid,
});
// PENDING is left exactly as the trigger left it — that IS the state under test.

// ---- Seed the shapes that break layouts -------------------------------------
const TZ = deviceTimeZone();
const todayKey = dayKeyFor(Date.now(), TZ);
const CURRENT = periodRangeFor(todayKey);
/**
 * The oldest month Hours reaches and an interior week in it: a hugely tall
 * week far to the left of the recent end, so the wide strip proves its
 * mini-bar scale follows the visible window rather than this off-screen week.
 */
const TALL_WEEK = periodsOfMonth(`${addMonths(monthOf(todayKey), -11)}-01`)[1];

/**
 * The interesting weeks live in the PREVIOUS month, always.
 *
 * The month strip only shows the anchored month's weeks, so a tour that wanted
 * three past weeks in the current one would break on the 1st of a month — a
 * harness that fails on some days of the year for a reason unrelated to layout
 * teaches everyone to ignore it. The previous month always has at least four
 * clipped periods, and reaching them exercises the month-step arrows, which no
 * other step touches.
 */
const LAST_MONTH = periodsOfMonth(addDays(monthRange(todayKey).fromKey, -1));
/**
 * INTERIOR periods, deliberately. Only the first and last period of a month are
 * clipped, and the last one can be a SINGLE DAY (a month ending on a Sunday) —
 * a week seeded across it would spill its later entries into the next month, out
 * of the timesheet they belong to and, because those entries then share a day,
 * into accidental overlaps that the conflict check would report as real. A month
 * always has at least four periods, so indices `len-2` and `len-3` are always
 * full Sunday-to-Saturday weeks. The empty one is the first, which nothing seeds.
 */
const SUBMITTED = LAST_MONTH[LAST_MONTH.length - 2];
const DECIDED = LAST_MONTH[LAST_MONTH.length - 3];
const EMPTY_WEEK = LAST_MONTH[0];

/**
 * The nth day of a period, clamped to the period AND to today. The CURRENT
 * period is clipped by the same month boundary, so on the 1st a fixed `+1` would
 * seed tomorrow's hours into next week — or into the future, which is hours
 * nobody could have worked.
 */
const dayIn = (period, n) => {
  let d = period.fromKey;
  for (let i = 0; i < n; i += 1) {
    const next = addDays(d, 1);
    if (next > period.toKey || next > todayKey) break;
    d = next;
  }
  return d;
};

const ACTIVITIES = [
  ['sw_act_tutoring', 'Tutoring', 'active'],
  // The longest realistic name: it has to lay out beside an Archive button on
  // the Activities row and inside a picker row, and a short name tests neither.
  ['sw_act_mentoring', 'Saturday morning youth mentoring and homework club', 'active'],
  ['sw_act_food', 'Food Drive', 'active'],
  ['sw_act_ramadan', 'Ramadan food distribution (2025)', 'archived'],
];
for (const [id, name, status] of ACTIVITIES) {
  await db.doc(`${COLLECTIONS.activities}/${id}`).set({
    name,
    status,
    createdAt: Date.now(),
    createdBy: adminUid,
  });
}

/** The person whose submitted week nobody can approve: they chose no one after their approver lost the role. */
const STUCK = { uid: 'stuck-colleague', name: 'Maryam Abdullahi-Osei' };
const FORMER = { uid: 'former-approver', name: 'Former Approver' };

const entryDocs = [];
/** One closed entry, with its duration computed the way the app computes it. */
function entry(id, uid, activity, dayKey, from, to, extra = {}) {
  const tz = extra.timeZone ?? TZ;
  const start = epochFor(dayKey, from, tz);
  const end = epochFor(dayKey, to, tz);
  entryDocs.push([
    id,
    {
      uid,
      activityId: activity[0],
      activityName: activity[1],
      start,
      end,
      durationMinutes: Math.max(1, minutesBetween(start, end)),
      timeZone: tz,
      dayKey,
      periodKey: periodRangeFor(dayKey).fromKey,
      source: 'manual',
      createdAt: start,
      updatedAt: start,
      ...extra,
    },
  ]);
  return id;
}
const [TUTORING, MENTORING, FOOD] = ACTIVITIES;

// The member's CURRENT week: in progress, with the two shapes that change how a
// row renders — a note longer than its line, and a pair that OVERLAPS (which
// turns two rows red, adds a conflict label to each and a hint under the list).
entry(
  'sw_e_now_1',
  memberUid,
  TUTORING,
  CURRENT.fromKey,
  '09:00',
  '12:30',
  {
    note: 'Algebra and geometry with the Saturday group — three of them needed the whole session on word problems, so we did not reach the practice test.',
  },
);
entry('sw_e_now_2', memberUid, FOOD, CURRENT.fromKey, '12:00', '13:00');
entry('sw_e_now_3', memberUid, MENTORING, dayIn(CURRENT, 1), '14:00', '16:00', {
  source: 'clock',
});

// The member's SUBMITTED week — what an approver opens. One entry is in another
// timezone (the row grows a "(GMT+n)" suffix), one was auto-closed by the cap.
entry('sw_e_sub_1', memberUid, TUTORING, SUBMITTED.fromKey, '09:00', '11:30', { source: 'clock' });
entry('sw_e_sub_2', memberUid, MENTORING, dayIn(SUBMITTED, 1), '13:00', '17:00', {
  timeZone: 'Asia/Karachi',
  note: 'Travelling — logged against Karachi time, which is the clock the work happened on.',
});
entry('sw_e_sub_3', memberUid, FOOD, dayIn(SUBMITTED, 2), '08:00', '20:00', {
  source: 'clock',
  autoClosed: true,
});
entry('sw_e_sub_4', memberUid, TUTORING, dayIn(SUBMITTED, 4), '10:00', '12:00', {
  lastEditedBy: adminUid,
});

// The member's APPROVED week — the locked state.
entry('sw_e_ok_1', memberUid, TUTORING, DECIDED.fromKey, '09:00', '12:00');
entry('sw_e_ok_2', memberUid, FOOD, dayIn(DECIDED, 3), '14:00', '17:30');

// The admin's own REJECTED week, which is what puts the banner on their Home and
// a row on Needs attention.
entry('sw_e_adm_1', adminUid, MENTORING, DECIDED.fromKey, '10:00', '13:00', {
  note: 'Coordinating the volunteer rota for the term.',
});
entry('sw_e_adm_2', adminUid, TUTORING, dayIn(DECIDED, 2), '15:00', '18:00');

// A tall week far left of the recent end: a 24h slice every day makes the
// oldest month's mini bars dwarf every week on screen at the recent end.
for (let d = TALL_WEEK.fromKey; d <= TALL_WEEK.toKey; d = addDays(d, 1)) {
  entry(`sw_e_tall_${d}`, STUCK.uid, TUTORING, d, '00:00', '23:59');
}

for (const [id, doc] of entryDocs) {
  await db.doc(`${COLLECTIONS.timeEntries}/${id}`).set(doc);
}

/** The admin is CLOCKED IN right now — the running card is its own Home layout. */
const runningStart = Date.now() - 95 * 60 * 1000;
await db.doc(`${COLLECTIONS.timeEntries}/${runningEntryId(adminUid)}`).set({
  uid: adminUid,
  activityId: TUTORING[0],
  activityName: TUTORING[1],
  start: runningStart,
  end: null,
  timeZone: TZ,
  dayKey: dayKeyFor(runningStart, TZ),
  periodKey: periodRangeFor(dayKeyFor(runningStart, TZ)).fromKey,
  source: 'clock',
  createdAt: runningStart,
  updatedAt: runningStart,
});

const minutesIn = (period, uid) =>
  entryDocs
    .filter(([, d]) => d.uid === uid && d.periodKey === period.fromKey)
    .reduce((s, [, d]) => s + d.durationMinutes, 0);
const countIn = (period, uid) =>
  entryDocs.filter(([, d]) => d.uid === uid && d.periodKey === period.fromKey).length;

async function timesheet(uid, period, fields) {
  const now = Date.now();
  await db.doc(`${COLLECTIONS.timesheets}/${uid}_${period.fromKey}`).set({
    uid,
    periodKey: period.fromKey,
    toKey: period.toKey,
    approverUid: adminUid,
    submittedAt: now,
    totalMinutes: minutesIn(period, uid),
    entryCount: countIn(period, uid),
    createdAt: now,
    updatedAt: now,
    ...fields,
  });
}
await timesheet(memberUid, SUBMITTED, { status: 'submitted' });
await timesheet(memberUid, DECIDED, {
  status: 'approved',
  decidedAt: Date.now(),
  decidedBy: adminUid,
});
// A rejection reason of REAL length — the card wraps it, the Needs-attention row
// clamps it to three lines, and a two-word reason tests neither.
await timesheet(adminUid, DECIDED, {
  status: 'rejected',
  decidedAt: Date.now(),
  decidedBy: adminUid,
  rejectReason:
    'Thursday and Friday are both logged against Tutoring, but the Friday session was the food drive — please move it before this goes into the quarterly report.',
});

// STUCK's week nobody can approve: its person chose no one after their approver
// lost the role, so it is still with them. Profiles only; neither signs in.
for (const [person, approverUid] of [[STUCK, null], [FORMER, null]]) {
  await db.doc(`${COLLECTIONS.users}/${person.uid}`).set({
    displayName: person.name, email: `${person.uid}@oursabeel.com`, photoURL: null,
    status: 'active', role: 'member', admin: false, approverUid, createdAt: Date.now(), ...accepted,
  });
}
await timesheet(STUCK.uid, SUBMITTED, { status: 'submitted', approverUid: FORMER.uid });

console.log(
  `  seeded ${ACTIVITIES.length} activities, ${entryDocs.length + 1} entries, 4 timesheets, 5 accounts and 2 profiles`,
);
console.log(`  breakpoint read from source: ${WIDE_BREAKPOINT}px`);
console.log(
  `  weeks: current ${periodLabel(CURRENT)} · submitted ${periodLabel(SUBMITTED)} · ` +
    `decided ${periodLabel(DECIDED)} · empty ${periodLabel(EMPTY_WEEK)}\n`,
);

/**
 * `SWEEP_EXPLORE=1` stops here, with the world seeded and the stack up, for a
 * person (or an agent with a browser) to explore by hand: sign in through the
 * dev row as any of the accounts above. Ctrl-C ends it and stops the stack.
 */
if (process.env.SWEEP_EXPLORE) {
  console.log(`▸ exploring: ${baseUrl}  (dev sign-in as ${[ADMIN, MEMBER, MANAGER, PENDING, UNACCEPTED].map((a) => a.email).join(', ')})`);
  await new Promise(() => {});
}

// ---- Assertions -------------------------------------------------------------
/**
 * react-native-web renders every `Pressable` as a `<div tabindex="0">` (or
 * `-1` when disabled) — this app sets no `accessibilityRole`, so `[tabindex]`
 * is what "a control" looks like in its DOM. Native inputs and the navigation
 * header's back link are added explicitly.
 */
const CONTROLS = '[tabindex], input, textarea, select, a[href]';

const layoutFaults = (page) =>
  page.evaluate(
    (sel) => {
      const faults = [];
      /**
       * THE REFERENCE WIDTH IS WHAT THE PAGE LAID OUT AT, not what this run
       * asked for.
       *
       * Every geometric check below is measured against `w`, which makes it the
       * most load-bearing number in the sweep — and taking it from the Playwright
       * viewport option would be measuring against an ASSUMPTION that the option
       * applied. If it ever did not (a context-option change, a device profile,
       * a scrollbar taking ~15px out of the layout box on some other runner),
       * every check here would quietly compare against the wrong reference and
       * pass. That is a check that cannot fail, which is the thing this file
       * exists to avoid.
       *
       * `documentElement.clientWidth` IS the layout viewport, by definition, so
       * the question is answered rather than assumed. The two are reported
       * separately once per width — see "laid out at the width it was asked for"
       * — so a divergence is named loudly instead of silently moving the goalposts.
       */
      const w = document.documentElement.clientWidth;
      // The PAGE must never widen: any horizontal scroller in this app is its
      // own element. This is the classic responsive failure a top-of-page
      // screenshot never reveals.
      const bleed = document.documentElement.scrollWidth - w;
      if (bleed > 1) faults.push(`page scrolls sideways by ${bleed}px`);

      /**
       * The part of an element that is actually laid out where it claims.
       *
       * `getBoundingClientRect` reports where an element would be, not what is
       * on screen — and the sibling kanban's version of this clips to the
       * VIEWPORT in both axes. That is wrong here: every screen in this app is
       * one tall scrolling column, so clipping the vertical axis to the viewport
       * would zero out everything below the fold and the overlap check would
       * quietly stop looking at most of the page — a check that cannot fail.
       *
       * So: clip HORIZONTALLY to the viewport and to any ancestor that clips or
       * scrolls sideways (being sliced off at the right edge is exactly that),
       * and clip VERTICALLY only to ancestors with `overflow-y: hidden`, which
       * genuinely hide what overflows. A scrolling ancestor hides nothing — you
       * scroll to it — and two controls inside one scroller are laid out against
       * each other wherever they sit.
       */
      const visibleRect = (el) => {
        const raw = el.getBoundingClientRect();
        let { left, right, top, bottom } = raw;
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const cs = getComputedStyle(n);
          const c = n.getBoundingClientRect();
          if (/hidden|auto|scroll|clip/.test(cs.overflowX)) {
            left = Math.max(left, c.left);
            right = Math.min(right, c.right);
          }
          if (/hidden|clip/.test(cs.overflowY)) {
            top = Math.max(top, c.top);
            bottom = Math.min(bottom, c.bottom);
          }
        }
        return { left: Math.max(left, 0), right: Math.min(right, w), top, bottom };
      };
      const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

      /**
       * The vertical scroller an element sits in, if any. Two controls in ONE
       * scroller are laid out against each other wherever they sit (above); but
       * a control in the scroller and one outside it — the header's Back, the
       * tab bar — only meet where the scroller actually shows its content, so
       * across scrollers each is clipped to its own. Without this, a row
       * scrolled up under the header read as overlapping Back.
       */
      const scrollerOf = (el) => {
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (/auto|scroll/.test(cs.overflowY) && n.scrollHeight > n.clientHeight) return n;
        }
        return null;
      };
      const clipTo = (r, scroller) => {
        if (!scroller) return r;
        const c = scroller.getBoundingClientRect();
        return { ...r, top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) };
      };

      /** The nearest positioned ancestor — a modal, or the page. */
      const layerOf = (el) => {
        for (let n = el; n && n !== document.body; n = n.parentElement) {
          const pos = getComputedStyle(n).position;
          if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') return n;
        }
        return document.body;
      };

      // A pushed screen leaves the one under it mounted at zero size, so an
      // area filter is also what keeps the previous screen's controls out of
      // this measurement.
      const els = [...document.querySelectorAll(sel)].filter((e) => area(visibleRect(e)) > 4);
      const name = (e) =>
        (
          e.getAttribute('aria-label') ||
          e.textContent ||
          e.getAttribute('placeholder') ||
          `<${e.tagName.toLowerCase()} ${e.getAttribute('type') ?? ''}>`
        )
          .trim()
          .slice(0, 26);

      for (let i = 0; i < els.length; i++) {
        for (let j = i + 1; j < els.length; j++) {
          const a = els[i];
          const b = els[j];
          // Nesting is legitimate (a control inside a pressable row); two
          // INDEPENDENT controls sharing pixels is not.
          if (a.contains(b) || b.contains(a)) continue;
          // Neither is overlap ACROSS LAYERS: a modal sits over a screen by
          // design, and comparing the two reports every control on the screen
          // beneath as overlapping the sheet.
          if (layerOf(a) !== layerOf(b)) continue;
          let ra = visibleRect(a);
          let rb = visibleRect(b);
          const sa = scrollerOf(a);
          const sb = scrollerOf(b);
          if (sa !== sb) {
            ra = clipTo(ra, sa);
            rb = clipTo(rb, sb);
          }
          const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ox > 1 && oy > 1) {
            faults.push(
              `"${name(a)}" overlaps "${name(b)}" by ${Math.round(ox)}x${Math.round(oy)}px`,
            );
          }
        }
      }

      /*
       * A NATIVE FIELD MUST BE WIDE ENOUGH FOR ITS OWN CONTENT.
       *
       * The narrow, targeted version of the generic "is any text truncated"
       * check that is deliberately absent above: scoped to `<input>`, where the
       * value is never an intentional clamp. A field squashed by a flex row
       * neither bleeds the page nor overlaps anything, so nothing else here can
       * see it — at 320px the Add-hours date input was squeezed to "08" while
       * every other check stayed green.
       *
       * Measured by CLONING the field outside the flex row, because a squashed
       * date input does not report it: `scrollWidth` equals `clientWidth` on a
       * `type="date"` (its segments are clipped, not scrolled), so the obvious
       * test passes on the very bug it was written for.
       */
      /*
       * INPUT ONLY, and that is a SCOPE not an oversight — a control this skips
       * passes by never being looked at, which is the shape this whole file
       * exists to distrust. `<select>` and `<textarea>` are excluded because
       * this app renders neither: every picker here is a custom Modal, not a
       * native select. If one ever appears, widen this loop rather than assuming
       * it is covered — and note that `width: auto` sizes a select to its
       * LONGEST OPTION, which is not always the same as its min-content width.
       */
      for (const e of els) {
        if (e.tagName !== 'INPUT' || ['checkbox', 'radio'].includes(e.type)) continue;
        const clone = e.cloneNode(false);
        clone.style.position = 'absolute';
        clone.style.visibility = 'hidden';
        clone.style.width = 'auto';
        clone.style.maxWidth = 'none';
        clone.style.flex = 'none';
        document.body.appendChild(clone);
        const natural = clone.getBoundingClientRect().width;
        clone.remove();
        const shown = e.getBoundingClientRect().width;
        if (natural - shown > 2) {
          faults.push(
            `the ${e.type} field is squashed to ${Math.round(shown)}px, ` +
              `${Math.round(natural - shown)}px under what its own value needs`,
          );
        }
      }

      /*
       * NOTHING MAY EXTEND PAST THE RIGHT EDGE.
       *
       * Distinct from "the page scrolls sideways": react-native-web's vertical
       * ScrollView sets `overflow-x: hidden`, so a child wider than the screen
       * is silently sliced off and the page width never moves. Checked over
       * EVERY element rather than over controls, and reporting only the
       * OUTERMOST offender — the one whose parent still fits — because a card
       * that overflows drags its whole subtree past the edge with it and naming
       * all forty of them buries the one line that matters.
       *
       * The first version of this looped over the controls that survived the
       * visible-area filter, which is the sibling kanban's shape and correct
       * THERE (its board pager lays whole columns off-screen by design). Here it
       * meant a control pushed ENTIRELY off the edge had no visible area left
       * and was skipped — so widening a card to 520px at 320px wide was toured,
       * screenshotted, and passed.
       */
      for (const e of document.querySelectorAll('*')) {
        const r = e.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.right <= w + 1) continue;
        const p = e.parentElement;
        if (!p) continue;
        // The outermost offender only…
        if (p.getBoundingClientRect().right > w + 1) continue;
        // …and never the content of something built to scroll sideways.
        if (/auto|scroll/.test(getComputedStyle(p).overflowX)) continue;
        const label = (e.getAttribute('aria-label') || e.textContent || `<${e.tagName.toLowerCase()}>`)
          .trim()
          .slice(0, 40);
        faults.push(`"${label}" runs ${Math.round(r.right - w)}px past the right edge`);
      }

      /*
       * GUARD THE GUARD.
       *
       * Every fault above is produced by iterating `els`. If that selector ever
       * matches nothing — react-native-web dropping `tabindex` from Pressable,
       * a screen that renders no control — the loops run zero times, zero faults
       * are reported, and the sweep stays green forever with two of its checks
       * silently switched off. Same failure as a blind signal, wearing an empty
       * population instead: both pass, both look exactly like working.
       *
       * So the counts come back too, and the caller asserts on them. This repo
       * already had the pattern in `ci-coverage.test.ts` ("if the glob ever
       * matches nothing, this test would pass while proving nothing") — it just
       * had not been applied here.
       */
      return {
        faults: [...new Set(faults)],
        controls: els.length,
        fields: els.filter((e) => e.tagName === 'INPUT' && !['checkbox', 'radio'].includes(e.type))
          .length,
      };
    },
    CONTROLS,
  );


/**
 * Can you LEAVE this screen without the browser's Back?
 *
 * Inside the app the tabs are on every screen (a bar on a phone, a rail on a
 * wide screen) and every pushed screen also has the header's back link
 * ("<previous screen>, back"). The gates have no navigator, and answer with
 * Sign out. A screen with none of these is a dead end on a phone browser, where
 * there is no hardware Back either.
 */
const escapes = (page) =>
  page.evaluate(
    (sel) => {
      const shown = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const controls = [...document.querySelectorAll(sel)].filter(shown);
      return {
        back: controls.some((e) => /,\s*back$/i.test(e.getAttribute('aria-label') ?? '')),
        tabs: controls.some((e) => (e.getAttribute('data-testid') ?? '').startsWith('tab-')),
        signOut: controls.some((e) => (e.textContent ?? '').trim() === 'Sign out'),
      };
    },
    CONTROLS,
  );

/** Reported, never failed: a list of what a thumb would struggle with. */
const smallTargets = (page) =>
  page.evaluate(
    (sel) => [
      ...new Set(
        [...document.querySelectorAll(sel)]
          .map((e) => ({
            // Same fallback chain as the fault reporter: a switch and a search
            // box have no text, and a report of "? 20px" names nothing.
            n: (
              e.getAttribute('aria-label') ||
              e.textContent ||
              e.getAttribute('placeholder') ||
              `<${e.tagName.toLowerCase()} ${e.getAttribute('type') ?? ''}>`
            )
              .trim()
              .slice(0, 18),
            r: e.getBoundingClientRect(),
          }))
          .filter((x) => x.r.width > 0 && x.r.height > 0 && x.r.height < 44)
          .map((x) => `${x.n} ${Math.round(x.r.height)}px`),
      ),
    ],
    CONTROLS,
  );

/**
 * DID THIS WIDTH ACTUALLY PRODUCE ITS LAYOUT?
 *
 * `Button` stretches to its column below the breakpoint and hugs its label above
 * it (a full-width button becomes a bar on a desktop); `Screen` caps and centres
 * the column on wide only. Both come off `useLayout().isWide`, so this is the
 * check that the width the browser reports is the width the app laid out for —
 * with the threshold read from source, never copied here.
 */
const buttonLayout = (page) =>
  page.evaluate(() => {
    const btn = [...document.querySelectorAll('[tabindex]')].find(
      (e) => (e.textContent ?? '').trim() === 'Add hours',
    );
    if (!btn) return null;
    return {
      button: Math.round(btn.getBoundingClientRect().width),
      column: Math.round(btn.parentElement.getBoundingClientRect().width),
    };
  });

/**
 * The card GRID, which is the other thing the breakpoint decides: one full-width
 * column on a phone, as many cards as fit above it. Measured by the LEFT edge of
 * each card's email line rather than its top — cards in one row need not be the
 * same height, and comparing tops would make a wrapped name look like a stacked
 * grid.
 */
const gridLayout = (page) =>
  page.evaluate(() => {
    const emails = [...document.querySelectorAll('div')].filter(
      (e) => e.children.length === 0 && /@oursabeel\.com$/.test((e.textContent ?? '').trim()),
    );
    const rects = emails.map((e) => e.getBoundingClientRect());
    return {
      cards: rects.length,
      columns: new Set(rects.map((r) => Math.round(r.left))).size,
      span: rects.length
        ? Math.round(Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)))
        : 0,
    };
  });

// ---- The tour ---------------------------------------------------------------
const ADMIN_SCREENS = 28;
const MEMBER_SCREENS = 7;
const MANAGER_SCREENS = 4;
const PENDING_SCREENS = 1;
const UNACCEPTED_SCREENS = 1;

/** Only what is on screen. `getByText` matches a hidden node; a person cannot tap one. */
const vis = (loc) => loc.filter({ visible: true }).first();
const tap = async (page, text, exact = true) => {
  await vis(page.getByText(text, { exact })).click();
  await page.waitForTimeout(400);
};
/**
 * A picker is a react-native-web `Modal`, which portals to `document.body` with
 * `role="dialog"`. Scoping to it matters: the field that OPENED the picker
 * carries the same text as the row that is selected inside it, so an unscoped
 * click lands on the field, which the backdrop is covering, and hangs.
 */
const sheet = (page) => page.getByRole('dialog');
const tapInSheet = async (page, text, exact = true) => {
  await vis(sheet(page).getByText(text, { exact })).click();
  await page.waitForTimeout(400);
};
/**
 * The header back link, which react-navigation labels "<previous screen>, back".
 * `getByRole` skips `display: none` subtrees exactly as a screen reader does, so
 * this can never pick up the back link of a screen further down the stack.
 */
const goBack = async (page) => {
  await page.getByRole('link', { name: /,\s*back$/i }).first().click();
  await page.waitForTimeout(700);
};
/** A tab, in the bar or the rail — whichever this width draws. */
const tab = async (page, key) => {
  await vis(page.getByTestId(`tab-${key}`)).click();
  await page.waitForTimeout(600);
};
/** A destination in the More sheet. */
const more = async (page, label) => {
  await tab(page, 'more');
  await tapInSheet(page, label);
  await page.waitForTimeout(400);
};
/** Page the Timesheet tab back a month. */
const previousMonth = async (page) => {
  await vis(page.getByRole('button', { name: 'Previous month', exact: true })).click();
  await page.waitForTimeout(500);
};

/**
 * THE SWEEP'S OWN PREMISE, checked before a single screen is measured.
 *
 * Every geometric assertion in this file is relative to the layout viewport, so
 * if a viewport option ever silently failed to apply, all of them would compare
 * against the wrong reference and pass — the screenshots would be mislabelled
 * and "300 checks across five widths" would be a sentence about nothing. That is
 * this file's own headline rule (a tour that cannot fail is a screenshot
 * generator) applied one level up, to the tour's premise.
 *
 * Asked once per CONTEXT and BEFORE that context's tour, so a wrong width fails
 * here rather than after a tour's worth of geometry has been measured against
 * it. Per context rather than per width because each context carries its OWN
 * viewport option, and per context rather than per screen because the answer is
 * a property of the viewport: that is four lines per width instead of the
 * twenty-three a per-screen version would print on a runner whose scrollbars
 * take space.
 */
async function checkViewport(page, tag, width) {
  const actual = await page.evaluate(() => document.documentElement.clientWidth);
  check(
    `${tag} / the page laid out at the width it was asked for`,
    actual === width,
    `asked ${width}px, laid out ${actual}px — every geometric check is measured against the latter`,
  );
}

/** Sign in fresh, in this width's own context. */
async function open(who, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  watchPage(page, `${width}px-${who.email}`);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 90)));
  await page.goto(baseUrl + '/');
  await page.getByText('Time Tracker', { exact: true }).waitFor({ timeout: 30000 });
  await devSignIn(page, who.email);
  await checkViewport(page, `${width}px`, width);
  if (await settle(page, page.getByText(who.landing, { exact: false }))) raced += 1;
  return { ctx, page, errors };
}

/**
 * Look at one screen, and check it. Everything a screen must satisfy regardless
 * of what is on it goes here — a screen added to a tour cannot forget them.
 */
function visitor(page, tag) {
  let seen = 0;
  let fieldsSeen = 0;
  const visit = async (name, go) => {
    await go();
    await page.waitForTimeout(400);
    const { faults, controls, fields } = await layoutFaults(page);
    check(`${tag} / ${name}`, faults.length === 0, faults.join('; ').slice(0, 200));
    // A screen with no controls found is not a clean screen, it is a check that
    // examined nothing. Every screen in this app has at least one — even the
    // gate, which has Sign out.
    check(`${tag} / ${name} — the layout checks examined something`, controls > 0, '0 controls');
    fieldsSeen += fields;
    const out = await escapes(page);
    check(`${tag} / ${name} has a way out`, out.back || out.tabs || out.signOut, 'no Back, no tabs and no Sign out');
    const small = await smallTargets(page);
    if (small.length) console.log(`         under 44px: ${small.join(', ').slice(0, 110)}`);
    await page.screenshot({ path: join(SHOTS, `${tag}-${name}.png`), fullPage: true });
    seen += 1;
  };
  return { visit, count: () => seen, fields: () => fieldsSeen };
}

/** The whole app, as the person who can see all of it. */
async function tourAdmin(tag, width) {
  const { ctx, page, errors } = await open(ADMIN, width);
  const { visit, count, fields } = visitor(page, tag);
  const wide = width >= WIDE_BREAKPOINT;

  await visit('home', async () => {
    await page.getByText('Salaam,', { exact: false }).waitFor({ timeout: 45000 });
    // The two states that make this the fullest Home there is.
    await page.getByText('CLOCKED IN').waitFor({ timeout: 20000 });
    await vis(page.getByText('A timesheet was rejected', { exact: false })).waitFor({
      timeout: 20000,
    });
  });

  /**
   * THE BREAKPOINT ITSELF, on the screen everybody lands on.
   *
   * Checked here rather than once at the end because it is the assertion that
   * the width the browser reports is the width the app LAID OUT FOR — if that
   * ever stops being true, every other check in this sweep is measuring the
   * wrong layout and passing.
   */
  {
    const l = await buttonLayout(page);
    const ok =
      l &&
      (wide
        ? // Hugging its label, inside a column the cap has narrowed.
          l.button < l.column - 20 && l.column <= READ_MAX_WIDTH
        : // Stretched to the full width of the column.
          Math.abs(l.button - l.column) <= 1);
    check(
      `${tag} / home renders the ${wide ? 'wide (buttons hug, column capped)' : 'narrow (buttons stretch)'} layout`,
      ok,
      JSON.stringify(l),
    );
  }

  /** The More sheet: the tail of the navigation, as an admin sees all of it. */
  await visit('more', async () => {
    await tab(page, 'more');
    await vis(sheet(page).getByText('People', { exact: true })).waitFor({ timeout: 15000 });
  });
  await vis(sheet(page).getByRole('button', { name: 'Close' })).click();
  await page.waitForTimeout(400);

  await visit('manual-entry', async () => {
    await tap(page, 'Add hours');
    await vis(page.getByText('Pick an activity')).waitFor({ timeout: 20000 });
  });
  /** The activity list, which is where the longest name in the app has to fit. */
  await visit('manual-entry-picker', async () => {
    await tap(page, 'Pick an activity');
    await sheet(page).waitFor({ timeout: 15000 });
    await vis(sheet(page).getByText(ACTIVITIES[1][1])).waitFor({ timeout: 10000 });
  });
  await tapInSheet(page, 'Tutoring');
  await goBack(page);

  await visit('timesheet', async () => {
    await tab(page, 'timesheet');
    await vis(page.getByText('in progress', { exact: true })).waitFor({ timeout: 20000 });
  });

  /**
   * A PICKER IS ITS OWN SCREEN — a modal with a text field over a capped list,
   * which is the shape most likely to break narrow and the one no structural
   * check can see while it is closed. The approver is chosen beside Submit.
   */
  await visit('approver-picker', async () => {
    await tap(page, 'Admin (myself)');
    await sheet(page).waitFor({ timeout: 15000 });
    await page.getByPlaceholder('Search…').waitFor({ timeout: 15000 });
  });
  await tapInSheet(page, 'Admin (myself)'); // re-pick the same approver; closes the sheet
  await page.waitForTimeout(500);

  /**
   * REJECTED, which has rows this screen has in no other state: the reason,
   * the approver and Resubmit. Reached by paging back a month to its chip.
   */
  await visit('timesheet-rejected', async () => {
    await previousMonth(page);
    await tap(page, periodLabel(DECIDED));
    await vis(page.getByText('Fix the entries below', { exact: false })).waitFor({ timeout: 20000 });
  });

  /** An EMPTY week: the state with nothing to lay out, which lays out badly too. */
  await visit('timesheet-empty', async () => {
    await tap(page, periodLabel(EMPTY_WEEK));
    await vis(page.getByText('Nothing logged this week yet', { exact: false })).waitFor({ timeout: 20000 });
  });

  await visit('entry-edit', async () => {
    await tap(page, periodLabel(DECIDED));
    await vis(page.getByText('Coordinating the volunteer rota for the term.')).click();
    await vis(page.getByText('Save changes')).waitFor({ timeout: 20000 });
  });
  await goBack(page);
  await tab(page, 'today');

  await visit('needs-attention', async () => {
    await tap(page, 'A timesheet was rejected', false);
    await vis(page.getByText('to fix it and resubmit', { exact: false })).waitFor({ timeout: 20000 });
  });
  await goBack(page);

  await visit('timesheet-review-settings', async () => {
    await more(page, 'Timesheet review settings');
    await vis(page.getByText('Maximum total per day (hours)', { exact: true })).waitFor({ timeout: 20000 });
  });
  await goBack(page);

  await visit('notification-settings', async () => {
    await more(page, 'Notifications');
    await vis(page.getByText('Weekly submit reminder')).waitFor({ timeout: 20000 });
  });
  await checkDeviceState(page, tag);
  await goBack(page);

  /** One field and Send, with a report of real length typed in (Send enabled). */
  await visit('report-problem', async () => {
    await more(page, 'Report a problem');
    const field = page.getByRole('textbox', { name: 'What or who are you reporting, and what is wrong?' });
    await field.waitFor({ timeout: 20000 });
    await field.fill(
      'On the Saturday mentoring week, two of my entries now carry a note I did not write, ' +
        'and the activity on Friday was changed from Food Drive to Tutoring. Could someone look?',
    );
  });
  await goBack(page);

  await visit('approvals', async () => {
    await tab(page, 'approvals');
    await vis(page.getByText(MEMBER.name)).waitFor({ timeout: 20000 });
  });

  /** A SUBMITTED week under review: the decision buttons exist in no other state. */
  await visit('timesheet-review', async () => {
    await vis(page.getByText(MEMBER.name)).click();
    await vis(page.getByText('Approve timesheet', { exact: true })).waitFor({ timeout: 20000 });
  });
  await visit('timesheet-review-confirm', async () => {
    await tap(page, 'Approve timesheet');
    await vis(sheet(page).getByText('Confirm approval', { exact: true })).waitFor({ timeout: 20000 });
  });
  await vis(sheet(page).getByText('Cancel', { exact: true })).click();
  await page.waitForTimeout(400);

  /** Reject, which asks for the reason in a sheet over the week. */
  await visit('timesheet-review-reject', async () => {
    await tap(page, 'Reject timesheet…');
    await vis(sheet(page).getByPlaceholder('What needs fixing?')).waitFor({ timeout: 20000 });
  });
  await vis(sheet(page).getByText('Cancel', { exact: true })).click();
  await page.waitForTimeout(400);
  await goBack(page);

  /** Payroll: last month, where the sweep's weeks are: the legend, and the card nobody can approve first. */
  await visit('reports', async () => {
    await tab(page, 'reports');
    await vis(page.getByTestId('payroll-legend')).waitFor({ timeout: 25000 });
    await vis(page.getByRole('button', { name: new RegExp(`^${STUCK.name}: .*\\. Needs a new approver: `) })).waitFor({ timeout: 25000 });
  });
  /**
   * The wide table: every column's right edge the same in the heading, each
   * row and the foot, and on a wide screen no sideways scroll. A long card line
   * once set the table's width and pushed it off the screen.
   */
  if (width >= WIDE_BREAKPOINT) {
    const grid = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-testid="payroll-grid"]')].find((g) => g.offsetParent !== null);
      if (!el) return null;
      const [head, rows, foot] = el.children;
      const edges = (tr) => [...tr.children].slice(1).map((c) => Math.round(c.getBoundingClientRect().right));
      const want = edges(head);
      const off = [...rows.children, foot].filter((tr) => edges(tr).some((r, i) => Math.abs(r - want[i]) > 1)).length;
      const scroller = el.parentElement.parentElement;
      return { off, rows: rows.children.length, overflow: scroller.scrollWidth - scroller.clientWidth };
    });
    check(`${tag} / payroll table columns line up`, grid !== null && grid.rows > 0 && grid.off === 0, JSON.stringify(grid));
    if (width >= 1024) check(`${tag} / payroll table fits without scrolling`, grid !== null && grid.overflow <= 0, JSON.stringify(grid));
  }
  /** That person's weeks, opened at the month, and the week: who had it, and the picker that gives them a new approver. */
  await visit('person-detail-stuck', async () => {
    await vis(page.getByRole('button', { name: new RegExp(`^${STUCK.name}: `) })).click();
    await vis(page.getByText('With Former, who no longer approves', { exact: true })).waitFor({ timeout: 25000 });
  });
  await visit('timesheet-review-stuck', async () => {
    await vis(page.getByText('With Former, who no longer approves', { exact: true })).click();
    await vis(page.getByText(`Former Approver can no longer approve timesheets, so this week is waiting for a new approver. Choose who approves ${STUCK.name}'s timesheets below. You can also approve or reject it yourself.`, { exact: true }))
      .waitFor({ timeout: 20000 });
    await vis(page.getByText('Choose an approver', { exact: true })).waitFor({ timeout: 20000 });
  });
  await goBack(page);
  await goBack(page);
  /** The download sheet: its kinds, the switch, and the file's first lines. */
  await visit('reports-export', async () => {
    await vis(page.getByRole('button', { name: 'Download for payroll', exact: true })).click();
    await vis(sheet(page).getByText(/^hours-\d{4}-\d{2}-by-person\.csv$/)).waitFor({ timeout: 15000 });
  });
  await vis(sheet(page).getByRole('button', { name: 'Close', exact: true })).click();
  await page.waitForTimeout(400);
  /** One person's weeks, opened from their Payroll row. */
  await visit('person-detail', async () => {
    await vis(page.getByRole('button', { name: new RegExp(`^${MEMBER.name}: `) })).click();
    await vis(page.getByRole('tab', { name: /^Not approved \(\d+\)$/ })).waitFor({ timeout: 25000 });
  });
  await goBack(page);
  /** Hours: the weeks, the tiles, the chart and the breakdown. */
  await visit('reports-hours', async () => {
    await vis(page.getByRole('tab', { name: 'Hours', exact: true })).click();
    await vis(page.getByText('Hours each week', { exact: true })).waitFor({ timeout: 25000 });
    // The chart is what this screen is for: the shot shows it, not the filters above it.
    await vis(page.getByTestId('hours-chart')).scrollIntoViewIfNeeded();
  });
  /** Choosing weeks: a sheet on a phone, the strip of weeks on a wide screen. */
  await visit('reports-weeks', async () => {
    const change = page.getByRole('button', { name: 'Change', exact: true }).filter({ visible: true });
    if (await change.count()) {
      await change.first().click();
      await vis(sheet(page).getByText('Choose weeks', { exact: true })).waitFor({ timeout: 15000 });
    } else {
      await page.getByRole('button', { name: /^All of \w+$/ }).filter({ visible: true }).last().click();
      await vis(page.getByText('Choose the first week, then the last. Or choose a month for all of it.', { exact: true })).waitFor();
    }
  });
  if (await sheet(page).count()) {
    await vis(sheet(page).getByRole('button', { name: 'Close', exact: true })).click();
    await page.waitForTimeout(400);
  }
  /**
   * On the wide strip, the tall week in the oldest month is off screen at the
   * recent end. The visible mini-bars must scale to the window, not flatten
   * under that off-screen week; and every bar stays inside its own track.
   */
  if (width >= WIDE_BREAKPOINT) {
    const stripReady = await page
      .waitForFunction(
        () => {
          const root = document.querySelector('[data-testid="week-strip"]');
          if (!root) return false;
          const scroller = [root, ...root.querySelectorAll('*')].find((el) => {
            const style = getComputedStyle(el);
            return el.scrollWidth > el.clientWidth + 1
              && /(auto|scroll)/.test(`${style.overflowX} ${style.overflow}`);
          });
          return Boolean(
            scroller
              && Math.abs(scroller.scrollLeft - (scroller.scrollWidth - scroller.clientWidth)) <= 1
              && document.querySelectorAll('[data-testid^="week-fill-"]').length > 0,
          );
        },
        { timeout: 10000 },
      )
      .then(() => true, () => false);
    const strip = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="week-strip"]');
      if (!root) return null;
      const scroller = [root, ...root.querySelectorAll('*')].find((el) => {
        const style = getComputedStyle(el);
        return el.scrollWidth > el.clientWidth + 1
          && /(auto|scroll)/.test(`${style.overflowX} ${style.overflow}`);
      });
      if (!scroller) return null;
      const bounds = scroller.getBoundingClientRect();
      const bars = [...document.querySelectorAll('[data-testid^="week-fill-"]')].map((el) => {
        const track = el.parentElement;
        const rect = track.getBoundingClientRect();
        const fill = el.getBoundingClientRect();
        return {
          fromKey: el.getAttribute('data-testid')?.replace('week-fill-', ''),
          visible: rect.right >= bounds.left - 1 && rect.left <= bounds.right + 1,
          ratio: rect.height > 0 ? fill.height / rect.height : 0,
        };
      });
      return {
        scrollLeft: scroller.scrollLeft,
        scrollMax: Math.max(0, scroller.scrollWidth - scroller.clientWidth),
        bars,
      };
    });
    const tall = strip?.bars.find((b) => b.fromKey === TALL_WEEK.fromKey);
    const visiblePeak = Math.max(
      0,
      ...(strip?.bars.filter((b) => b.visible).map((b) => b.ratio) ?? []),
    );
    check(
      `${tag} / week strip starts at the recent end`,
      stripReady && strip !== null && strip.scrollMax > 1
        && Math.abs(strip.scrollLeft - strip.scrollMax) <= 1,
      JSON.stringify(strip && { ready: stripReady, left: strip.scrollLeft, max: strip.scrollMax }),
    );
    check(
      `${tag} / the tall oldest week is off screen`,
      tall !== undefined && !tall.visible,
      JSON.stringify(tall),
    );
    check(
      `${tag} / visible mini-bars scale to the visible window`,
      visiblePeak >= 0.5,
      `tallest visible bar is ${(visiblePeak * 100).toFixed(1)}% of its track`,
    );
    check(
      `${tag} / every mini-bar stays inside its track`,
      Boolean(strip) && strip.bars.length > 0 && strip.bars.every((b) => b.ratio <= 1.01),
      JSON.stringify(strip?.bars.filter((b) => b.ratio > 1.01)),
    );
  }
  /** The person filter: the longest list in the app, and the one that grows. */
  await visit('reports-picker', async () => {
    await tap(page, 'Everyone');
    await sheet(page).waitFor({ timeout: 15000 });
    await vis(sheet(page).getByText(MEMBER.email)).waitFor({ timeout: 10000 });
  });
  await tapInSheet(page, 'Everyone');
  await page.waitForTimeout(500);

  await visit('activities', async () => {
    await more(page, 'Activities');
    await vis(page.getByText(ACTIVITIES[0][1], { exact: true })).waitFor({ timeout: 20000 });
    // The archived one, in its section opened.
    await page.getByRole('button', { name: 'Show Archived (1)' }).click();
    await vis(page.getByText(ACTIVITIES[3][1])).waitFor({ timeout: 20000 });
  });
  await goBack(page);

  await visit('users', async () => {
    await more(page, 'People');
    await vis(page.getByText(PENDING.email)).waitFor({ timeout: 25000 });
  });
  {
    // One list of people at every width, read top to bottom, inside the
    // reading column.
    const g = await gridLayout(page);
    check(
      `${tag} / people is one list`,
      g.cards >= 4 && g.columns === 1 && g.span <= READ_MAX_WIDTH,
      JSON.stringify(g),
    );
  }

  /** A person's own page: approver, role and the access switches. */
  await visit('person', async () => {
    await vis(page.getByText(MEMBER.name, { exact: true })).click();
    await vis(page.getByRole('switch', { name: 'Active' })).waitFor({ timeout: 20000 });
  });

  check(
    `${tag} / admin reached every screen`,
    count() === ADMIN_SCREENS,
    `${count()}/${ADMIN_SCREENS}`,
  );
  /*
   * …and the squashed-FIELD check had fields to look at.
   *
   * It is scoped to `<input>`, so unlike the checks above it can be starved by
   * a population that is empty for its own narrower reason — every control on
   * screen being a Pressable, say.
   *
   * The floor is ONE, deliberately, and the count is printed rather than
   * asserted at some tighter number. A higher floor would be a figure reasoned
   * to rather than measured, which is the thing this file exists to distrust;
   * the printed count is what makes a drop from many to few visible to a reader
   * without pretending a threshold was derived from anything.
   */
  check(
    `${tag} / the squashed-field check had fields to examine`,
    fields() > 0,
    `${fields()} field-measurements across ${count()} screens`,
  );
  console.log(`         fields measured: ${fields()} across ${count()} screens`);
  check(`${tag} / admin raised no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * THE MEMBER, whose Home is a DIFFERENT SCREEN — no Approvals, Reports,
 * Activities or Manage users. It is the layout the person who owns the app never
 * renders, which is exactly where a bug survives longest.
 */
async function tourMember(tag, width) {
  const { ctx, page, errors } = await open(MEMBER, width);
  const { visit, count } = visitor(page, tag);

  await visit('member-home', async () => {
    await page.getByText('Salaam,', { exact: false }).waitFor({ timeout: 45000 });
    await vis(page.getByText('What are you working on?')).waitFor({ timeout: 20000 });
  });
  // Once the fold is drawn the list is in, so a row shown now would be one not folded away.
  await vis(page.getByRole('button', { name: 'Show Waiting for approval (1)', exact: true })).waitFor({ timeout: 20000 });
  const waitingFolded = await page.getByText(/^With Admin since /).filter({ visible: true }).count();
  check(`${tag} / weeks waiting for approval start folded away on Today`, waitingFolded === 0, `${waitingFolded} row(s) shown`);
  /** Today with the waiting weeks unfolded: who has each, and since when. */
  await visit('member-home-waiting', async () => {
    await vis(page.getByRole('button', { name: 'Show Waiting for approval (1)', exact: true })).click();
    await vis(page.getByText(/^With Admin since /)).waitFor({ timeout: 20000 });
  });
  /** A member's More: their own settings, and nothing of the institute's. */
  await visit('member-more', async () => {
    await tab(page, 'more');
    await vis(sheet(page).getByText('Notifications', { exact: true })).waitFor({ timeout: 15000 });
  });
  const gated = await page.evaluate(() => {
    // The accessible name: a tab's text also holds its icon's glyph.
    const labels = [...document.querySelectorAll('[tabindex]')]
      .filter((e) => e.getBoundingClientRect().width > 2)
      .map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim());
    return {
      manager: labels.filter((l) => /^(Reports|Activities|Approvals|People)/.test(l)),
      own: labels.includes('Timesheet'),
    };
  });
  check(
    `${tag} / a member sees none of the manager entry points`,
    gated.manager.length === 0 && gated.own,
    JSON.stringify(gated),
  );
  await vis(sheet(page).getByRole('button', { name: 'Close' })).click();
  await page.waitForTimeout(400);

  /** Overlapping entries: two rows turn red, each grows a label, the list grows a hint. */
  await visit('member-timesheet', async () => {
    await tab(page, 'timesheet');
    await vis(page.getByText('Fix the flagged times', { exact: false })).waitFor({
      timeout: 25000,
    });
  });
  const flagged = await page
    .getByText('Overlaps another entry')
    .filter({ visible: true })
    .count();
  // BOTH rows, not one: the seed puts 09:00–12:30 against 12:00–13:00, and a
  // conflict marked on only one of them tells the owner half of what to fix.
  check(`${tag} / both sides of an overlap are flagged`, flagged === 2, `${flagged} row(s)`);

  /** APPROVED: the locked week, where the submit controls are replaced by a notice. */
  await visit('member-timesheet-locked', async () => {
    await previousMonth(page);
    await tap(page, periodLabel(DECIDED));
    await vis(page.getByText('this week is closed', { exact: false })).waitFor({ timeout: 20000 });
  });

  /** Help: the list of films, then one film, which must fit the screen WHOLE. */
  await visit('help', async () => {
    await more(page, 'Help');
    await vis(page.getByText('Clocking in and out', { exact: true })).waitFor({ timeout: 20000 });
  });
  await visit('help-film', async () => {
    await vis(page.getByTestId('help-film-clocking')).click();
    await vis(page.getByRole('tab', { name: 'On a phone' })).waitFor({ timeout: 20000 });
    await page.waitForTimeout(1200);
  });
  {
    // A standing film drawn at the column's width is taller than a phone: the
    // frame is fitted to the room under the heading, so all of it is on screen.
    const frame = await page.evaluate(() => {
      const e = [...document.querySelectorAll('[data-testid="help-film"]')].find((x) => x.getBoundingClientRect().width > 0);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { bottom: Math.round(r.bottom), right: Math.round(r.right), h: innerHeight, w: innerWidth };
    });
    const unplayable = await page.getByText('This film could not be played', { exact: false }).filter({ visible: true }).count();
    check(
      `${tag} / the help film fits the screen whole, or says it cannot play`,
      frame ? frame.bottom <= frame.h && frame.right <= frame.w : unplayable > 0,
      JSON.stringify({ frame, unplayable }),
    );
  }
  await page.goBack();
  await page.goBack();
  await page.waitForTimeout(600);

  /**
   * THE BROWSER'S BACK walks the app's screens rather than leaving the site:
   * from a tab it returns to Today, and from a More destination to where More
   * was opened. Until the web had addresses, Back from anywhere left the app.
   */
  await page.goBack();
  await page.waitForTimeout(600);
  const backToToday = await vis(page.getByText('What are you working on?')).isVisible().catch(() => false);
  check(`${tag} / Back from a tab returns to Today`, backToToday, `on ${page.url()}`);
  await more(page, 'Notifications');
  await vis(page.getByText('Weekly submit reminder')).waitFor({ timeout: 20000 });
  await page.goBack();
  await page.waitForTimeout(600);
  const backFromMore = await vis(page.getByText('What are you working on?')).isVisible().catch(() => false);
  check(`${tag} / Back from a More screen returns to it`, backFromMore, `on ${page.url()}`);

  check(
    `${tag} / member reached every screen`,
    count() === MEMBER_SCREENS,
    `${count()}/${MEMBER_SCREENS}`,
  );
  check(`${tag} / member raised no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * THE NON-ADMIN MANAGER: the same two screens as the admin's, minus the controls
 * only an admin may use. Both are laid out around what is missing, so the
 * read-only shapes have no coverage from any other run.
 */
async function tourManager(tag, width) {
  const { ctx, page, errors } = await open(MANAGER, width);
  const { visit, count } = visitor(page, tag);

  await page.getByText('Salaam,', { exact: false }).waitFor({ timeout: 45000 });
  await visit('manager-users', async () => {
    await more(page, 'People');
    await vis(page.getByText(PENDING.email)).waitFor({ timeout: 25000 });
  });
  const approveButtons = await page
    .getByRole('button', { name: 'Approve', exact: true })
    .filter({ visible: true })
    .count();
  check(`${tag} / a manager cannot approve accounts`, approveButtons === 0, `${approveButtons} Approve button(s)`);

  await visit('manager-person', async () => {
    await vis(page.getByText(MEMBER.name, { exact: true })).click();
    await vis(page.getByText('Approver', { exact: true })).waitFor({ timeout: 20000 });
  });
  const readOnly = await page.evaluate(() => {
    const vis2 = [...document.querySelectorAll('[tabindex], [role="switch"]')].filter(
      (e) => e.getBoundingClientRect().width > 2,
    );
    return {
      approve: vis2.filter((e) => (e.textContent ?? '').trim() === 'Approve').length,
      switches: vis2.filter((e) => e.getAttribute('role') === 'switch').length,
      roleOptions: vis2.filter((e) => /^(Member|Manager)$/.test((e.textContent ?? '').trim()))
        .length,
      approverFields: vis2.filter((e) => /^(No approver assigned|Admin)/.test((e.textContent ?? '').trim()))
        .length,
    };
  });
  check(
    `${tag} / a manager sees a person read-only, and can still assign their approver`,
    readOnly.approve === 0 &&
      readOnly.switches === 0 &&
      readOnly.roleOptions === 0 &&
      readOnly.approverFields > 0,
    JSON.stringify(readOnly),
  );
  await goBack(page);

  /** Someone else's week: who has it, and no decision for a manager who does not. */
  await visit('manager-review-not-holder', async () => {
    await page.goto(`${baseUrl}/approvals/review?uid=${memberUid}&displayName=${encodeURIComponent(MEMBER.name)}&periodKey=${SUBMITTED.fromKey}`);
    await vis(page.getByText('This week is with Admin. Only they or an admin can approve or reject it.', { exact: true }))
      .waitFor({ timeout: 25000 });
  });
  const decisions = await page.getByRole('button', { name: /^(Approve|Reject) timesheet/ }).filter({ visible: true }).count();
  check(`${tag} / a manager who does not have the week is offered no decision`, decisions === 0, `${decisions} button(s)`);

  await visit('manager-approvals', async () => {
    await tab(page, 'approvals');
    await vis(page.getByText('Nothing waiting for you', { exact: false })).waitFor({
      timeout: 20000,
    });
  });
  check(
    `${tag} / manager reached every screen`,
    count() === MANAGER_SCREENS,
    `${count()}/${MANAGER_SCREENS}`,
  );
  check(`${tag} / manager raised no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * THE GATE, which is the first screen a new colleague ever sees and the one with
 * the fewest ways out — it has no navigator at all, so Sign out is the ONLY one.
 */
async function tourPending(tag, width) {
  const { ctx, page, errors } = await open(PENDING, width);
  const { visit, count } = visitor(page, tag);
  await visit('pending-gate', async () => {
    await page.getByText('waiting for an administrator', { exact: false }).waitFor({
      timeout: 45000,
    });
  });
  check(
    `${tag} / pending reached every screen`,
    count() === PENDING_SCREENS,
    `${count()}/${PENDING_SCREENS}`,
  );
  check(`${tag} / pending raised no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/**
 * APPROVED, NOT YET AGREED: the institute's rules, which stand in front of
 * everything else. Like the gate it has no navigator, so Sign out is its only
 * way out; and nothing of Home may be on screen behind it.
 */
async function tourUnaccepted(tag, width) {
  const { ctx, page, errors } = await open(UNACCEPTED, width);
  const { visit, count } = visitor(page, tag);
  await visit('rules', async () => {
    await page.getByText('Before you continue', { exact: true }).waitFor({ timeout: 45000 });
    await vis(page.getByText('I agree', { exact: true })).waitFor({ timeout: 20000 });
  });
  const behind = await page.evaluate(() =>
    [...document.querySelectorAll('[tabindex]')]
      .filter((e) => e.getBoundingClientRect().width > 2)
      .map((e) => (e.textContent ?? '').trim())
      .filter((l) => /^(Clock in|Add hours|Timesheet|Report a problem)$/.test(l)),
  );
  check(`${tag} / nothing to post with behind the rules`, behind.length === 0, JSON.stringify(behind));
  check(
    `${tag} / unaccepted reached every screen`,
    count() === UNACCEPTED_SCREENS,
    `${count()}/${UNACCEPTED_SCREENS}`,
  );
  check(`${tag} / unaccepted raised no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ---- Run --------------------------------------------------------------------
try {
  for (const width of WIDTHS) {
    const tag = `${width}px`;
    console.log(`\n▸ ${tag} (${width >= WIDE_BREAKPOINT ? 'wide' : 'narrow'})`);
    await tourAdmin(tag, width);
    await tourMember(tag, width);
    await tourManager(tag, width);
    await tourPending(tag, width);
    await tourUnaccepted(tag, width);
  }
} catch (e) {
  check('the tour completed', false, String(e).split('\n')[0].slice(0, 200));
  // Keep the failing page's screenshot and visible text before teardown.
  await captureFailure(e);
}

const failed = results.filter((r) => !r.ok);
const perWidth = ADMIN_SCREENS + MEMBER_SCREENS + MANAGER_SCREENS + PENDING_SCREENS + UNACCEPTED_SCREENS;
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
console.log(`${SHOTS} — ${WIDTHS.length} widths x ${perWidth} screens`);
console.log('SWEEP_WIDTHS=320 runs one width, for a tight loop.');
if (raced) {
  console.log(
    `${raced} sign-in(s) reached "Still setting up your account" and took Try again: ` +
      'a database connection that delivered nothing (settle, scripts/lib/e2e-stack.mjs).',
  );
}
if (failed.length) {
  console.error(`\nFAILED: ${failed.map((f) => f.name).join('; ')}`);
  shutdown(1);
}
shutdown(0);
