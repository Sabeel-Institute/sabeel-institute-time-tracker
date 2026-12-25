# Dev tooling — what each script is for, and the bug that paid for it

Every entry here exists because something cost hours. The scripts encode the
fix; this file keeps the reasoning, so nobody "simplifies" a guard back into a
bug.

**Scope:** this file covers *our* scripts and conventions. The underlying
stack behaviour they guard against is documented once, in ci-tools'
guides (`node_modules/@sabeel-institute/ci-tools/docs/stack/`). Facts about Expo,
Firebase or the emulators belong there; what we built in response belongs here.

**Two homes for the tools.** The CI, release, emulator and device tools are
the shared `Sabeel-Institute/ci-tools` package, pinned to a commit in
`package-lock.json` and run as `npx sabeel-ci <command>`; its README lists
every command and every `ci-tools.json` key, and `ci-tools.json` says what
differs for this app. Only this app's own tools live in `scripts/`: the two
browser suites and their shared bring-up (`web-e2e.mjs`, `screens-e2e.mjs`,
`push-e2e.mjs`, `lib/e2e-stack.mjs`), the help films' module, scripts and
world (`films/`), the manual's screenshots (`manual-shots.mjs`), the native
flows' seed (`seed-emulators.mjs`) and the first-admin bootstrap
(`grant-admin.mjs`). The entries below keep the reasons
for both.

## Commands

| Command | What it does |
|---|---|
| `npm run verify` | the fast CI gates in one shot: lint + typecheck + knip + unit — **run before pushing** |
| `npm run lint` | eslint + `check:text` + `check:version` (see below) |
| `npm run typecheck` | tsc across all workspaces |
| `npm test` | Vitest units (functions + shared) |
| `npm run test:emulator` | rules/integration suites, `sabeel-ci test-emulator` (frees ports first) |
| `scripts/dev.sh status\|stop\|web\|android\|ios\|e2e` | the dev loop: the emulators, a dev server or Metro, and the seed, started and stopped together (below) |
| `npm run emulators` | the emulators, left running for a dev server (`sabeel-ci emulators`) |
| `npm run test:e2e` | full browser e2e against emulators — the product LIFECYCLE |
| `npm run test:screens` | every screen at five widths, asserted — the LAYOUT sweep (in CI) |
| `npm run test:e2e:push` | every kind of notification, delivered to the real service worker and tapped, opens its screen (in CI) |
| `npm run knip` | dead-code audit |
| `npm run manual:shots [-- <name> …]` | the user manual's screenshots, in the help films' world (below); then `npx sabeel-ci render-manual` |
| `npx sabeel-ci films lines\|tts\|asr\|record\|publish` | the help films: narration, the speech check, recording, and the help site (below) |
| `npm run emulators:free` | stop this checkout's leftovers on its emulator ports (`sabeel-ci free-emulator-ports`) |
| `npx sabeel-ci check-app` | what ci-tools assumes of this repo: `ci-tools.json`, the rendered workflows, the ports, the version and its deploy-log entry, `.gitignore` (in CI) |
| `npx sabeel-ci native-e2e [--ios]` | the Maestro flows on the emulator, or an iPhone simulator (below) |
| `npx sabeel-ci release X.Y.Z --notes <entry>` | open a release pull request; `npx sabeel-ci release --ship` after the merge publishes CI's bundle to Play internal testing, then the GitHub release with Play's APK (`docs/DEPLOY.md`) |
| `npx sabeel-ci publish-play --check` / `--internal` | the Play gates alone / rerun the Play upload alone |
| `npm run build:aab` | the signed Play bundle alone, every gate first (`sabeel-ci build-aab`) |
| `npm run check:web-push` | the exported web bundle carries the VAPID key (`docs/DEPLOY.md`) |
| `npm run check:push` | FCM and Apple accept a message from the project |
| `npm run check:ios` | the iOS config: app.json against the plist, plugins, export compliance, icon, privacy manifest, DSN |
| `npm run build:ios` | `sabeel-ci build-ios`: every gate, then archive and export a signed `.ipa` (Mac only, never uploads) |

## The dev loop: `scripts/dev.sh`

```sh
scripts/dev.sh status     # what holds this checkout's ports and Metro's (sabeel-ci listeners)
scripts/dev.sh stop       # stop what dev.sh started, then check the ports
scripts/dev.sh web        # stop, start the emulators + the web dev server, seed
scripts/dev.sh android    # stop, start the emulators + Metro for the debug build, seed
scripts/dev.sh ios        # the same for an iPhone; on Linux, sabeel-ci iphone-linux doctor first
scripts/dev.sh e2e        # stop, then the browser walkthrough (its own stack)
```

The same commands as Kanban's and the LMS's. Always `stop` before
starting anything: a stale emulator or dev server on a port fails in ways that
look like application bugs. `stop` stops only what `dev.sh` started (each job
in a process group of its own, recorded in `.dev-pids`; ci-tools' README,
"Shell helpers for an app's scripts"), then names whatever else holds one of
this checkout's ports, with its pid and directory, and leaves it running.
Metro's port is shared with every checkout on the machine: `android` and `ios`
refuse another checkout's Metro (`sabeel-ci preflight-metro`). Logs are
`shots/dev-<job>.log`. The seed (`scripts/seed-emulators.mjs`) makes the
admin the native flows sign in as, `volunteer@oursabeel.com`; on the web the
dev row makes any other account as it signs in.

## Setting up a machine

Node 22+, **two** JDKs — 21 for the Firebase emulators (they are Java), 17 as
the default `java` because the Android Gradle Plugin targets it — plus the
Android SDK and the `tb_emu` AVD.

Do not install these by hand. ci-tools carries a bootstrap that installs the
lot under `$HOME` with no root, and is idempotent (a new machine has no
`node_modules` yet, so it runs from a clone):

```sh
git clone https://github.com/Sabeel-Institute/ci-tools /tmp/ci-tools
/tmp/ci-tools/tools/check-host.sh   # what is missing
/tmp/ci-tools/tools/bootstrap-linux.sh \
    --jdk21-aliases SABEEL --repo "$PWD"
```

`--jdk21-aliases SABEEL` sets `SABEEL_JDK21_HOME`, which `npx sabeel-ci jdk21`
reads first to find JDK 21 without disturbing the Gradle default (it also looks
in `~/opt/jdk-21`, `JAVA_HOME` and the `java` on `PATH`). The other local
settings ci-tools reads: `SABEEL_AVD`, the AVD `sabeel-ci emulator` boots
(`tb_emu` unless set), and `SABEEL_STOP_GRADLE=1`, which makes `npm run
test:emulator` stop the Gradle daemons first (below).

Releasing needs more (access, the download-page clone, the keys, the manual
renderer's tools): `docs/DEPLOY.md`, "Before your first release".

**The Android emulator needs hardware virtualization, which a VM may not have.**
`emulator -accel-check` is authoritative — `accel: 3` means no KVM, and if
`/proc/cpuinfo` shows `hypervisor` with neither `vmx` nor `svm` then nested
virtualization is off at the host and nothing inside the machine, root
included, can enable it. The AVD still boots in software: measured at **805 s
to boot and ~14 s per `screencap`**, so screenshot-based verification stops
being practical while input events (~1.4 s) remain usable. **Builds are
unaffected** — Gradle needs no KVM. `check-host.sh` gives the verdict.

## `sabeel-ci free-emulator-ports` (`npm run emulators:free`)

A killed run leaves emulators holding this checkout's ports. The next run then
talks to a **half-dead emulator**: it answers on the port but has registered no
functions, so every callable 404s. `npm run test:emulator`, `npm run emulators`
and both browser suites free the ports first.

The symptom chain is vicious — a 404 carries no CORS headers, so the browser
reports *"blocked by CORS policy"*, and the app surfaces a bare **`internal`**.
Three misleading symptoms, none pointing at the leftover process. On 2026-07-20
this made a clean `HEAD` fail identically to a working branch, which is the only
reason it was caught: **when a failure reproduces on stashed changes, it is
environmental.** Bisect against clean HEAD before debugging your own diff.

Owners are looked up **by port**, never `pkill -f firebase` — that pattern also
matches the caller's own command line and kills it (seen as a shell exiting
144). This is easy to re-learn the hard way: on 2026-07-26 a
`pkill -f functionsEmulatorRuntime` typed by hand killed the agent shell the
same way. By hand, kill by PID, skipping `$$`/`$PPID`:

```sh
for p in $(pgrep -f "emulator/functionsEmulatorRuntime"); do
  case " $$ $PPID " in *" $p "*) continue;; esac
  kill -9 "$p"
done
```

**It reaches no further than this checkout.** It sweeps only this app's suite
ports (`npx sabeel-ci ports --suite`), and stops a holder only when its working
directory is inside this checkout; a holder from anywhere else (the other
checkout of this repo, a worktree, a sibling app) is named with its pid and
directory, nothing is stopped, and the run fails. Stop it by pid if it is yours.

**Orphaned `functionsEmulatorRuntime` children** hold no fixed port, so a
port-based sweep never sees them; it stops the ones working in this checkout's
`functions/` whose emulator is gone. Check for any others directly when a run
misbehaves:

```sh
ps -eo pid,args --no-headers | grep [f]unctionsEmulatorRuntime
```

(`pgrep -f` counts its own subshell, so it reports one or two phantom hits —
use `ps | grep [f]…` when you want a truthful count.)

## The emulator suite dies with `ECONNREFUSED` and most tests "skipped"

Signature: the run lasts ~6 seconds, a dozen tests fail with
`connect ECONNREFUSED 127.0.0.1:61002` (this checkout's auth port), and 80+
are skipped.
Buried above the vitest output — and easy to miss, because the tail of the log
is all test noise — is the real cause:

```
⚠  Firestore Emulator has exited upon receiving signal: SIGKILL
Killed
```

That is a process stopped for memory, not a bug in your diff. **earlyoom**
stops one when available memory falls below 3%, preferring an Android
emulator, Java (the Firestore emulator, Gradle) and Node (Metro, the
Firebase CLI); `journalctl -u earlyoom --since -1h` names what it stopped.
The memory it was short of was usually taken by something else — quite
possibly a process in a **sibling repo**, since `~/.gradle` and the AVD are
shared machine-wide. The machine's memory and its rules: ci-tools' README,
"This machine".

Before a kill, memory pressure shows up as **swapping** — an AVD or emulator
that has gone treacle-slow. Treat a suite that suddenly takes minutes per
step as a memory symptom, not a flaky test.

A common culprit is a **Gradle daemon left by an APK build**, holding ~3.7 GB
until it has been idle 15 minutes (this machine's
`~/.gradle/gradle.properties`). Seen 2026-07-26, when it stayed for hours:
the emulator suite failed three times in a row, looking exactly like a
broken change, until:

```sh
cd app/android && ./gradlew --stop    # freed 4.1 GB; suite immediately green
```

So when the suite fails right after you have built an APK or run the AVD, check
`free -h` and `ps -eo pid,rss,comm --sort=-rss | head` **before** reading the
failures. `npm run test:emulator` says when a Gradle daemon is resident and
leaves it, since `./gradlew --stop` stops every checkout's daemons, a sibling
session's build included; `SABEEL_STOP_GRADLE=1 npm run test:emulator` stops
them first. Always `./gradlew --stop` and kill the AVD when finishing build
work — it also keeps the machine usable for anyone else working in the repo.

## `sabeel-ci check-text-sources` (`npm run check:text`, inside `npm run lint`)

A functions source file once contained a **raw NUL byte** inside a template
literal used as a composite Map-key separator. It compiled and ran correctly —
but `file` called the source "data", git diffed it as binary, and **grep
silently skipped the entire file**.

During a dead-code audit that made a live constant (`ENTRIES_HEADER`) look
unreferenced. A verification tool that returns "no matches" for a file it cannot
read is worse than no tool at all. Write control characters as escapes
(`\u0000`): identical runtime value, readable source.

## `knip.json` + `npm run knip`

Knip has three failure modes in this stack. All three fired on the first run:

1. **Platform seams are false positives.** Every `.web.ts(x)` is resolved by the
   bundler, not by an import, so knip called all 13 of them unused. They are
   entry points in `knip.json`.
2. **An export used only from a seam reads as unused.** The `app` export in
   `firebase.ts` is used solely by `notify.web.ts`. Grep across `.ts` *and*
   `.tsx` and typecheck before believing the report.
3. **"Unused dependency" ≠ removable.** `@sentry/react` (used by `sentry.web.ts`),
   `react-native-worklets` (babel plugin + reanimated peer) and `playwright`
   (drives the e2e) all showed as unused because their consumers were invisible.

**`@sabeel/shared` is deliberately absent from `functions/package.json`** —
esbuild inlines it, and declaring it makes Cloud Build fail with
*"404 not in this registry"*. The root `package.json` declares it instead
(`devDependencies`, as in the sibling apps), which knip counts for every
workspace, so it needs no `ignoreDependencies` entry and nobody "fixes" it.

Exported **types** are kept even when only used in their own file: each names the
parameter or return of an exported function, i.e. it documents a public surface.
That is what `ignoreExportsUsedInFile` encodes.

One judgement call knip cannot make: **some unused code marks a missing feature
rather than cruft.** If deleting it would erase the only trace of a user-facing
gap, fix the gap instead.

**`npm run knip` is a SEPARATE CI step — `npm run lint` does not include it.**
On 2026-07-22 CI sat red for many commits (since the Option-1 migration added an
unused `useTheme` export) because local validation ran lint/typecheck/test but
not knip, and CI status wasn't re-checked after those pushes. Guard against the
whole class: **run `npm run verify` before pushing** (lint + typecheck + knip +
unit), and don't assume green — check the actual CI run.

## `scripts/lib/e2e-stack.mjs`

Both browser suites need the same bring-up — build the shared lib and functions,
export the web bundle in emulator mode, free the emulator ports, start
auth/firestore/functions, wait for a callable to be *registered*, serve
`dist-web` on an ephemeral port, launch a browser, do the dev sign-in. That was
`web-e2e.mjs`'s private preamble until `screens-e2e.mjs` needed it too;
duplicating it would have meant two copies of every guard below, drifting apart.

One deliberate change came with the extraction: **the browser is Playwright's own
Chromium, not `/usr/bin/google-chrome`.** `playwright` was already a
devDependency (it drives the e2e — see the knip notes above); pointing at a
system Chrome was the only thing keeping a browser suite off a CI runner.

**Ports, the project, Java and the sweep come from ci-tools.** The emulator
ports are `ports(config(ROOT))` (`@sabeel-institute/ci-tools/lib/ports.mjs`
and `lib/config.mjs`, from this app's `ci-tools.json`), the demo project is
`emulatorProject(config(ROOT))` (`demo-sabeel-time-tracker`, from its `name`),
JDK 21 is `npx --no sabeel-ci jdk21`, and the
ports are freed with `npx --no sabeel-ci free-emulator-ports`. Nothing in
`scripts/` states a port of the block, comments included: `sabeel-ci
check-app` refuses one, because a copy is a copy that drifts.

**A dead emulator CLI fails the run at once.** `startEmulators` races each
readiness wait against `firebase emulators:start` exiting, and rejects with its
exit code or signal and the path of this run's log. On 2026-10-23 the CLI
crashed ("An unexpected error has occurred.") while downloading the Emulator
UI, after the auth, firestore and functions ports had answered; the harness
then waited 180 s for `setUserAccess` and failed with "never registered",
which hid the cause.

## `scripts/screens-e2e.mjs` — the layout sweep

`npm run test:screens`. Every screen, five accounts, five viewport widths, looked at
**and checked**; `SWEEP_WIDTHS=320 npm run test:screens` runs one width for a
tight loop.

**Review a sweep in its report.** The sweep writes its screenshots and every
check (`results.json`) to `shots/screens/`, emptied at the start of each run;
`sabeel-ci screens-report` turns them into one page: every screen at every
width side by side, the failed checks beside the screenshot they are about,
and what changed against a baseline sweep as before / after / difference. A
filter narrows it to a screen or a width, or to what failed or changed.
`manifest.json` beside the page holds the same data for an agent.

```bash
npx sabeel-ci screens-report shots/screens --baseline-from-main   # → shots/screens-report/index.html
npx sabeel-ci screens-report shots/screens --baseline <dir of screenshots>
```

`--baseline-from-main` compares with the report of the latest successful CI
run on main (it needs `gh`). CI builds the report on every sweep, pass or
fail, and keeps it for 30 days as the run's `screens-report` artifact; the run
page's summary lists the failed checks and the changed screens and gives the
command that downloads the page: `gh run download <run id> -n screens-report`.

It exists because this repo had no multi-width coverage at all: `web-e2e.mjs`
proves the flows but looks at one 420x860 viewport, so every layout decision on
the other side of the 700px breakpoint shipped unphotographed. It found a real
bug on its first run — at 320px the Add-hours **date field was squashed to
"08"**, and at 390px and above it was perfect. That is the whole argument for
straddling the breakpoint rather than picking one width that looks reasonable.

**A tour that cannot fail is a screenshot generator.** So it asserts and exits
non-zero, and `functions/test/unit/ci-coverage.test.ts` fails if CI ever stops
running it. What it checks, and the failure each one is for:

| Check | The failure it exists for |
|---|---|
| the page never scrolls sideways | the classic responsive failure a top-of-page screenshot never reveals |
| nothing extends past the right edge | react-native-web's vertical ScrollView sets `overflow-x: hidden`, so an over-wide row is sliced off silently and the page width never moves |
| no two same-layer controls overlap | crowding that appears at one width and not another |
| every screen has a way out | a pushed screen with no header Back is a dead end on a phone browser — there is no hardware Back there; the root answers with Sign out |
| a native field fits its own value | a field squashed by a flex row neither bleeds nor overlaps, so nothing else can see it |
| the width produced the layout it should | buttons stretch below the breakpoint and hug their label above it; card grids stack below and flow above |
| visible mini-bars scale to the visible window | one off-screen tall week in the oldest month flattens every visible bar; every bar also stays inside its own track |
| targets under 44px | **reported, never failed** — informational |

Design decisions worth not undoing:

- **The breakpoint is read from `app/src/theme/layout.ts`**, never copied — and a
  regex that stops matching *throws* rather than falling back to a default,
  because a silent fallback is the same drift wearing a default.
- **Widths straddle it** (320, 390, 700, 1024, 1440) rather than looking
  thorough. A bug on one side of a breakpoint is invisible from the other.
- **Seeding is Admin SDK, provisioning is not.** Data goes in directly —
  deterministic, seconds not minutes, and rules would refuse most of it from a
  client. Accounts still sign in through the UI, because `onUserCreate` is the
  sole provisioner and a hand-written user doc is a shape production never makes.
- **The seeds are the shapes that BREAK layouts**: the longest realistic activity
  name, a note longer than its row, a rejection reason of real length, an
  overlapping pair, a week with nothing in it, and a very tall week in the
  oldest month Hours reaches (off screen at the strip's recent end).
- **The interesting weeks live in the previous month, always, and are its
  INTERIOR ones.** The month strip shows one month, so a tour wanting three past
  weeks in the current one would break on the 1st — a harness that fails on some
  days of the year for reasons unrelated to layout teaches everyone to ignore it.
  Interior, because only a month's first and last period are clipped and the last
  can be a **single day**: a week seeded across it spills its later entries into
  the next month, out of the timesheet they belong to and — sharing a day now —
  into accidental overlaps the conflict check would report as real. Reaching them
  also exercises the month arrows, which nothing else touches.
- **A picker is its own screen.** It is a modal with a text field over a capped
  list, and no structural check can see a dialog that is never opened. Clicks
  inside one are scoped to `role="dialog"`: the field that opened the picker
  carries the same text as the selected row inside it, and an unscoped click
  lands on the field, which the backdrop is covering, and hangs.
- **Every sign-in settles before it is measured** (`settle`, in
  `scripts/lib/e2e-stack.mjs`, used by both browser suites): the account's own
  first screen, or the app's "Still setting up your account", answered with
  the app's own Try again (a page reload on the web), once, and counted. Every
  account here exists and has a profile, so that screen means the page's
  database connection delivered nothing. On a freshly started emulator stack
  the first sign-in has done exactly that, often: the profile made in a second,
  the Listen channel open and silent until the page reloaded (2026-10-16,
  reproduced with a stand-alone script; closing and reopening the connection
  did not cure it, and waiting does not either). Any throw outside the tour
  also tears the emulators down, so a failed run leaves nothing holding the
  ports.
- **Five accounts, because gated screens have no other coverage.** The admin
  sees every screen; the member's Home and the non-admin manager's read-only
  Users are layouts the person who owns the app never renders; the pending gate
  and the institute's rules (an approved account that never taps I agree) are
  screens with no navigator, where Sign out is the only way out. The other
  three accounts are seeded as having accepted the rules, as `acceptRules`
  records it; `web-e2e.mjs` drives the real acceptance.

**It is not part of `sabeel-ci release`, deliberately.** The release's AVD step
exists to check the one thing CI cannot — that the APK Play signs from the
bundle boots and is not an emulator-mode bundle. The sweep checks the *web*
layout, which CI has already run on every push; re-proving it would add ~2.5
minutes to every release for a result that is already green. The commit a
release ships is the merged release pull request, whose diff is a version, a
build number, the manual and the deploy-log entry — nothing that can move a
layout — and CI has swept it too.

Two checks in the sibling kanban's version were deliberately **not** ported, and
both times for the same reason — *a check that fires on correct code is worse
than no check*:

- **generic "is any text truncated"**: every `numberOfLines` in this app is an
  intentional clamp (the picker field, an entry note, a rejection reason), so it
  would fire at every width on correct code. The one place truncation is never
  intentional — a native `<input>` — gets its own narrow check instead.
- **"no interactive content nested inside a `<button>`"**: this app sets no
  `accessibilityRole`, so react-native-web emits `<div tabindex>` and never
  `<button>`; the one nesting it does have (the picker backdrop wrapping the
  sheet and its TextInput) is the correct dismiss pattern, not the invalid-HTML
  bug that check is for.

**Two holes this harness had before anyone watched it fail**, both found by
deliberately breaking a screen and confirming it went red — do that again after
changing a check:

1. The right-edge check looped over *controls that still had visible area*
   (kanban's shape, correct there because its board pager lays whole columns
   off-screen by design). Here, a control pushed **entirely** past the edge had
   no visible area left and was skipped — a card widened to 520px at 320px wide
   was toured, screenshotted, and passed. It now walks every element and reports
   only the outermost offender.
2. The squashed-field check compared `scrollWidth` to `clientWidth`. A
   `type="date"` clips its segments rather than scrolling them, so the obvious
   test passed on the exact bug it was written for. It now clones the field
   outside the flex row and measures what it would take naturally.

## `scripts/web-e2e.mjs`

Beyond the flows themselves, the harness encodes:

- **Frees emulator ports first** (above).
- **Waits for a callable to EXIST, not for the port to answer**
  (`waitForFunctionRegistered`). Port-open is not function-ready.
- **Truncates `shots/emulator.log` per run.** A stale log from days earlier
  once produced confident, wrong conclusions.
- **Captures failing responses from the functions, Firestore and Auth emulators
  with their response bodies**, and dumps them plus console errors on failure.
  This replaced hand-writing a one-off repro script to see a server error.
- **Saves each open page's screenshot and visible text on failure.** All three
  browser suites wire `scripts/lib/failure.mjs`: `watchPage` registers every page
  (including popups and provisioning pages), and the suite catch or process hook
  writes `shots/<suite>-FAIL[-<label>].{png,txt}` before the browser closes,
  logging the original error first. `functions/test/unit/failureShots.test.mjs`
  holds the wiring and the capture behavior.
- **Records every console error with its URL.** Chromium words a failed request
  as "Failed to load resource: ... status of 400" and nothing else, so the URL
  is what says which request it was.
- **Excuses one console error on every page: a 400 on a Firestore
  `Listen/channel` or `Write/channel` URL.** The emulator answers a request for
  a session it has already closed with 400 "Unknown SID", and the SDK
  reconnects. Every other 400 fails the suite, now with its URL.
- **Injects latency** around week switching — the stale-week bug class only
  appears when snapshots lag (see `POSTMORTEM-2026-07-16-stale-week.md`). The
  Timesheet tab is moved to another week (its chip, paging the month first
  when the week is in the previous one: `goToWeek`) while every Firestore
  request is held for 2.5 s; the previous week's rows must be gone, and "Loading
  this week…" drawn, inside 1.5 s, and the empty-week text only once the new
  week's entries have arrived.
- **Proves no list says it is empty while it loads** (`loadsWithoutClaimingEmpty`):
  Today's activities, Approvals, Needs attention, a week under review and
  People are each opened with every Firestore request delayed 2.5 s, and every
  frame is sampled until the screen's loading line has shown and gone. One
  frame of the empty message ("No activities yet", "Nothing waiting for", …)
  fails the suite, and so does a load that never showed its loading line. A
  live list hook's `undefined` is that loading moment (`useActivities`,
  `useEntriesRange`, `useApprovalQueue`, `useRejectedSheets`, `useUsers`),
  never `[]`.
- **Reaches screens the way a person does.** A tab is pressed by its test id
  (`tab-today`, `tab-timesheet`, `tab-approvals`, `tab-reports`, `tab-more`),
  never by its text, which includes the icon's glyph. A press resets the stack
  (to Today under the tab), so the suite never walks back through tabs. The
  Timesheet tab's week is the checked radio chip named by its period
  (`expectWeekShown`); Review timesheet steps weeks with its own arrows. More,
  and every picker, is a `role="dialog"`, and a More row is pressed inside it
  (`more`). A week's entries are the buttons named "<activity>, <times>. Edit
  this entry." (`entryRow`), and a Reports figure is read together with the
  words under it (`statTile`). A tab is
  pressed once the screen that saved has closed onto what it saves to, as a
  person does. The notification route
  (`/?screen=Timesheet&periodKey=…`) is what the checks of that route load,
  and it is also how a check reaches a past week, or the admin's own week for
  review, in one step; the reopen check on someone else's week clicks its way
  there. Once the app has acted on the route the address is the screen's own
  (`/timesheet?initialPeriodKey=…`), with the route's keys gone, and a reload
  stays on that week.

Actions that have a check of their own, so that a change to how a screen looks
can be shown not to have changed what its controls do:

- **Copy last week's hours** on an empty started week: declined copies nothing,
  accepted copies every entry a week on (days, times, notes) and leaves the
  source week alone.
- **Reopen (admin)** on two screens. On the admin's own approved week (the
  Timesheet tab): one press, no question, and the week is a draft that saves
  an edit again. On another person's approved week, reached the way an admin
  does (Reports, their Payroll row, the week, Review timesheet): one press, no
  question, no sheet left on the server, the hours untouched, Add hours for
  them offered again, and the person's own Today no longer locked.
- **Delete entry** asks first: declined, the entry is still there on the
  screen and on the server; accepted, it is gone from both. Deleting an
  archived activity asks too, naming the activity.
- **Submit is gated on an approver**: with none chosen the Timesheet's
  Approver picker shows its placeholder, the screen says to choose one, and
  Submit timesheet is disabled; a rejection needs a reason, so Reject
  timesheet in the reject sheet is disabled until one is typed.
- **People**: Role, Admin and Active each ask first, on a person's page;
  declined changes neither the page nor the server, accepted changes the
  server and the person's own session (the manager tabs and More's rows grow
  and shrink live), and a fresh page still shows it. An admin's own page has
  all three disabled, and pressing them anyway asks nothing. A disabled
  person waits in the list's closed Disabled section.
- **Account disabled**: the disabled person's open session shows the screen
  with Sign out, signing in again meets it from the profile alone, and
  re-activating un-gates the same session with no rules to accept again.
- **Sign in with email**: an unknown address and a wrong password both get the
  one refusal sentence; the password account signs in, accepts the rules and
  is only a member, with no manager tab and nothing of People or Activities in
  More (`expectMemberTools`, which every member is held to).
- **Enable notifications / Not now** on Today's nudge.

The mechanics behind them:

- **Every `window.confirm` is answered on purpose** (`tapAndAnswer`).
  Playwright dismisses a dialog nobody listens for, which makes Cancel and
  "never asked" the same thing. The listener goes in before the tap, so a tap
  that asks nothing fails and the question asked is asserted.
  `confirmsRaisedBy` is the converse, for a press that must ask nothing.
- **The server's copy is read, not just the screen** (`storedAccess`,
  `storedEntries`, over the Firestore emulator's REST API), because "declining
  changed nothing" has to mean the database, and an optimistic screen can
  agree with itself.
- **The nudge is pressed against a stand-in permission** (`askableNotifications`).
  Headless Chromium reports notification permission as `denied`, a full
  browser as `default`, and the nudge is drawn only for `default`; an init
  script reports `default`, counts `requestPermission` and answers granted.
  Under the emulators no push token is minted, so the card then says the
  device cannot show notifications.
- **The password account is made with the Admin SDK** (`adminAuth`), as
  production's was: the sign-up gate refuses every public sign-up. Its
  password is an emulator-only constant. Auth answers each refused sign-in
  with a 400, which Chromium logs as a console error; it is excused for that
  page and that Auth URL, like the set-up checks' own.

Two races in it were fixed on 2026-08-27, both **reproduced on clean `HEAD`** —
they predate the `e2e-stack` extraction and had been failing this suite roughly
one run in two. Both are stack behaviour, so the *why* lives in
ci-tools' `docs/stack/browser-tests.md` ("The screen underneath is still in the DOM…" and
"A fire-and-forget write, then a navigation…"); what this repo did about it:

- **Every positional text locator in the file goes through `firstOnScreen` /
  `lastOnScreen`**, which filter to `{ visible: true }`. That is a property of
  the file, not a patch at the two sites that happened to bite — a bare
  `.first()`/`.last()` anywhere here is the same bug waiting for a different day.
  `screens-e2e.mjs` needs none of this because it navigates by ROLE, and role
  selectors skip hidden subtrees the way a screen reader does.
- **The notification toggle waits for the switch to read OFF before navigating.**
  The switch is driven by the profile listener, so it flipping is proof the write
  round-tripped — without that wait the reload read the pref unchanged, which
  looks exactly like the bug the check exists to catch.

**When this suite fails, check which of the two it is before believing the
step.**

The shared-machine hazard behind them is closed: this checkout owns its own
port block, and `sabeel-ci free-emulator-ports` stops nothing outside that
block or outside this checkout. With shared ports and a sweep that killed
whatever held them, a run in one repo SIGTERMed the other's Firestore (`exited
with code: 143`) — or, worse, silently cost it a write. See **"Emulator ports
are this checkout's own"** below.

## The help films

**More → Help** lists the films in `HELP_VIDEOS` (`packages/shared/src/help.ts`):
who each is for (everyone, managers, admins), and the two cuts of each, a phone
and a computer. The app plays them from the help site,
`https://sabeel-time-tracker-help.web.app`, never from its own bundle, so a film
changes without a release and the app's deploys never carry video.

ci-tools makes them (`sabeel-ci films`, its README, "Help films"); this repo
holds what is particular to the app, named by `films.module` in
`ci-tools.json`:

| File | What it holds |
|---|---|
| `scripts/films/films.mjs` | the module ci-tools reads: the catalogue, the stack (the emulators and the web build the browser suites use), the off-camera sign-in through the dev row, the screen a film starts on, the app's own moves (`tabOf`, `moreRow`, `inSheet`, `entryRow`), and what the camera must not see (the dev row, the build stamp) |
| `scripts/films/scripts.mjs` | one script per film, in the catalogue's order: each step a line of narration and what happens on screen while it is said |
| `scripts/films/world.mjs` | the guide world: made-up people (an admin, a manager, two members, one account waiting), activities and weeks, built fresh for every film so no film inherits what the last one did |

```bash
npx sabeel-ci films tts --wav <dir>                 # the narration, one WAV a line (resumes)
npx sabeel-ci films asr --wav <dir>                 # transcribe it and compare with the script
npx sabeel-ci films record --wav <dir> --out <dir>  # every film, both cuts (--only a,b; --variant phone)
npx sabeel-ci films publish --from <dir>            # the whole set to the help site
```

The narration is written as a colleague talking someone through the screen:
contractions, "you", whole sentences, never a label read out. A reworded line
is rendered again; `record` refuses a WAV of other words. The narration model
and the speech check are heavy (they peak near 11 GB and 4 GB), so each runs
alone: `films tts` and `asr` refuse beside a phone, the emulators or each
other, unless the user has asked for that (`--user-override`). Recording
runs in real time against the emulators. The clock card shows the real time of day, so outside working
hours run `record` and `manual:shots` under a `TZ` where it is daytime (`TZ=UTC
npx sabeel-ci films record …`): Node, which writes the guide world, and
Chromium both take it, so every time is real and every entry agrees, and the
card says "Since 11:33" rather than "Since 01:17". Pick a zone whose date is
still today's, or the world's weeks move.

**A film follows the screen.** A change to a screen a film shows changes its
script in the same pull request, and the films are recorded and published
again with the release that ships it; a step that cannot find what it names
fails the recording, with a screenshot of what the page showed beside the
films.

## `scripts/manual-shots.mjs` — the manual's screenshots

`npm run manual:shots`, or `npm run manual:shots -- today review` for some.
Every image in `docs/manual/img/`, taken on the web build at 420x860 in the
films' guide world, so the manual shows the same made-up people as the films
and never anyone's real hours. Each screenshot gets a world of its own and
waits for what proves its screen is the right one; one that does not show it
fails the run instead of landing in the manual. It brings up the films' stack,
so nothing else heavy runs beside it. Then `npx sabeel-ci render-manual` for
the PDF.

## `sabeel-ci native-e2e` — Maestro flows on the Android emulator

`npx sabeel-ci native-e2e` runs the Maestro flows in `maestro/` against the
debug build: it builds and installs the APK, starts the emulators, makes the
account the flows sign in as (`scripts/seed-emulators.mjs`, the seed every
app's flows have), serves the JavaScript from Metro on 8081 with
`EXPO_PUBLIC_USE_EMULATORS=1`, and runs every flow, or the one you name (`npx
sabeel-ci native-e2e maestro/timesheet.yaml`). It needs one booted emulator
(`npx sabeel-ci emulator headless`) and installs the pinned Maestro itself
(`sabeel-ci install-maestro`). Screenshots, Maestro's JUnit report and the
emulator, Metro and seed logs land in `shots/native/`, with the device's log
when a flow failed. It refuses a held 8081, since that port is shared with the
sibling apps. Given `--build <dir>`, it installs the debug app `npx sabeel-ci
native-build` made there instead of building one, which is how CI runs it.

- **The account is the dev row's own address.** The dev sign-in row ("Dev
  sign-in (emulator only)", testID `dev-sign-in`) on a phone is filled with
  `volunteer@oursabeel.com` and refuses an address with no
  account, so `seed-emulators.mjs` makes that account the way the row would (an
  unsigned Google token, which the Auth emulator accepts), waits for
  `onUserCreate`'s profile, and makes it an admin. It has not accepted the
  rules, so the flow meets that screen. A flow never edits the field: Maestro's
  `eraseText` deletes back from wherever the tap put the cursor.
- **`maestro/timesheet.yaml`**: the rules and I agree, an activity made from
  More → Activities (its name read back before Add), clocked in and out on
  Today, then the Timesheet and Reports tabs (on Android, a CSV saved
  through the share sheet), Approvals and More → People,
  each checked by text only that screen shows, and last a help film's
  player (expo-video, a native module of its own).
- **A busy simulator drops taps.** The iPhone simulator holds a CI Mac's load
  average past 300, and a tap or a keystroke that lands before a screen takes it
  is lost. So every step that moves the app on goes through ci-tools' shared
  steps, `ci-tools/tap-until.yaml` (tap until the next screen shows) and
  `back-until.yaml` (Back until the screen being left is gone). Each takes a
  step again only while its screen is still showing, so a real failure still
  fails. Each screen's title is the row that opened it, so Back waits for
  something only the screen being left shows to go. `native-e2e` copies the
  shared steps, with `back.yaml`, into `maestro/ci-tools/` for each run; Git
  ignores the copy.
- **A debug build's warning toast takes taps.** "Open debugger to view
  warnings" sits over the tab bar whenever the app logs a warning, so the
  runner starts Metro with `EXPO_PUBLIC_E2E=1` and `app/index.ts` then tells
  LogBox to ignore warnings; they still reach `logs/metro.log`.

**On the iOS simulator**: `npx sabeel-ci native-e2e --ios` (macOS) builds the
debug app for the simulator with `sabeel-ci native-build ios` (a prebuild
scoped to iOS, the committed `Podfile.lock`, `xcodebuild` for
`iphonesimulator`), boots the iPhone simulator it built for, installs the app
and runs the same flows. Each flow
takes the installed app's id as `${APP_ID}`, since the Android and iOS builds
differ. Two iOS differences shape the flows: a pressable card's texts are one
accessibility label on iOS, and Maestro matches a label whole, so texts inside
a card or a row are matched as part of one (`"Pick an activity[\s\S]*"`); and
back is the edge swipe there.

**A failed flow runs once more, on its own,** before the run fails, along
with any flow a run that ended early never reached. A tap that lost a race
with an animation, a debug build that died in React Native's
`MountingCoordinator::pullTransaction` as it loaded from Metro, or Maestro's
iOS driver losing an element passes then: the run passes and names the flow
flaky (`shots/native/flaky.txt`, and a warning on the GitHub job). A broken
screen fails both times. The second try's report and screens are
`report-retry.xml` and `retry/`; the first try's logcat is
`logs/logcat-first-try.txt`, and Maestro's view of the screen is kept from
each failure (`logs/hierarchy-at-first-failure.json`,
`logs/hierarchy-at-failure.json`), the labels to match against. A flaky
flow is a flow to fix, not one to leave: wait for what the tap needs
(`ci-tools/tap-until.yaml`) rather than adding retries inside it.

The **Native** workflow runs the same command on GitHub's emulator
(`sabeel-ci ci-avd`) on every main push, every pull request to main, and by
hand, and keeps `shots/native/` as the `native-<sha>` artifact. Its `ios` job
runs `--ios` on a macOS runner on every main push, which is the release gate
(`release --ship` refuses a commit whose iPhone flows did not pass), and on a
pull request only when a native dependency moved or it has the `ios` label;
it keeps the same folder as `native-ios-<sha>`. A release's own pull request
and a documentation-only one run neither. To try one flow on one phone:

```sh
gh workflow run native.yml --ref <branch> -f platform=ios -f flows=maestro/timesheet.yaml
```

## Emulator ports are this checkout's own

**This repo owns the block 61000–61099** (`emulators.base` in
`ci-tools.json`); Kanban owns 61200+, LMS 61300+, and 61100+ is the legacy
recording app's. Every service sits at the same offset in every block (ci-tools'
`lib/ports.mjs`; `npx sabeel-ci ports` lists this app's):

| port | service |
|---|---|
| 61000 | firestore |
| 61001 | firestore websocket |
| 61002 | auth |
| 61003 | functions |
| 61004 | emulator UI |
| 61005 | hub |
| 61006 | logging |
| 61008 | tasks (Cloud Tasks) |
| 61009 | eventarc |

The apps share this machine, and with Firebase's default ports
(8080/9099/5001) whichever suite started second killed the other's Firestore.
`61003` also reads as "this project, functions" at a glance, and `61303` as
"LMS, functions" — which is the diagnostic that was missing when one session
killed another's emulator after misreading a truncated `ps` line.

**Why 61000+, and not some other free-looking numbers.** The ephemeral range on
this box is 32768–60999 (`/proc/sys/net/ipv4/ip_local_port_range`), so anything
above it is never handed out at random; and Firebase's own defaults top out at
9499 (`firebase-tools/lib/emulator/constants.js`), so the block cannot collide
with something the CLI picks for itself.

**Two files state these numbers, because they cannot read ci-tools** —
`firebase.json` (what the emulators bind) and `app/src/env.ts` (inlined into the
client bundle). Everything else reads them: shell through `npx sabeel-ci ports
<name>`, Node through `ports(config(root))`, and the demo project through
`emulatorProject(config(root))` (shell: `npx sabeel-ci ports --project`).
`sabeel-ci check-app`, in CI, holds the two
files in step with `ci-tools.json`, and refuses a port of the block, a Firebase
default or another app's port stated anywhere in `scripts/` or `package.json`,
comments included. A disagreement fails a pull request rather than surfacing
when an emulator answers on a port nobody expected.

**Two ports nobody asked for.** The functions emulator starts the Eventarc
and Cloud Tasks emulators beside itself, used or not, on 9299 and 9499 unless
`firebase.json` pins them. Unpinned, every checkout's functions emulator wants
those two, and the second to start logs `EADDRINUSE` twice as "An unexpected
error has occurred", never brings Auth up, and the suite dies with "timeout
waiting for auth emulator". Seen 2026-10-16 with a sibling's sweep running:
indistinguishable from a broken diff until the debug log names the port. Both
are pinned inside this block.

**Two ports are easy to move wrongly:**

- `firestore.websocketPort` is a **nested** key under `firestore`, defaults to
  **9150**, and is *not* derived from `firestore.port`. Left unset it silently
  **increments** on collision instead of erroring
  (`controller.js` sets `portFixed = !!wsPortConfig`), so moving `firestore.port`
  alone would leave every checkout still sharing 9150.
- `ui`, `hub` and `logging` have `FIND_AVAILBLE_PORT_BY_DEFAULT = true` — they
  drift silently rather than failing. Pinning them turns a collision into a hard
  error, which is what you want.

**The ports are source literals, never `EXPO_PUBLIC_*`.** On a native debug build
those come from the environment that started *Metro*, and one Metro serves every
Sabeel project here — an env-driven port would make the app's backend address a
property of an unrelated process's environment. An env-with-default is worse
still: it fails *toward* the collision, since an unset or mistyped var falls back
to the old shared port and connects to a sibling.

**Metro (8081) is not in the scheme and cannot be.** The AVD reaches the host
directly at `10.0.2.2:8081`, so `adb reverse` does not redirect it and the port
cannot move without rebuilding the native app. One Metro serves one
checkout's JavaScript to every phone, so concurrent *web* work is fine and
*native* work is one app at a time; ci-tools' README, "This machine", has the
one-phone rule beside it.

### The Metro transform cache is repo-local for the same reason

Ports were not the only thing three checkouts were sharing. Expo's default
transform cache is `os.tmpdir()/metro-cache` — **one directory for every Expo
project on the machine** — and Expo overrides `FileStore.clear()` so that a root
inside `os.tmpdir()` is `renameSync`d away wholesale and deleted in the
background (`@expo/metro-config/build/file-store.js`). Every e2e entry point here
passes `--clear`, and each one is documented as load-bearing, because
`EXPO_PUBLIC_*` is inlined at bundle time and a stale cache serves a bundle built
under different env.

So `--clear` did not clear *this project's* entries. It deleted all three
projects' — a full cold transform of an Expo + RN monorepo for whoever ran next,
and any Metro already running elsewhere kept writing into shard directories that
no longer existed.

`app/metro.config.js` now points `cacheStores` at `app/.metro-cache`
(gitignored). It is set as a **function**: Metro calls it with the `metro-cache`
module (`metro-config/src/loadConfig.js`, `mergeConfigObjects`), so the config
does not have to `require('metro-cache')` — which would mean declaring a
dependency whose version is pinned transitively by `@expo/metro`, free to drift
from it, and flagged by knip. Being repo config rather than a wrapper-script env
var, it also covers a hand-run `npx expo start`, which no script sets `TMPDIR`
for.

## The iOS commands

The iPhone build has its own runbook, `docs/IOS-BUILD.md`. What each command is
for, in one line:

- `sabeel-ci check-ios-config` (`npm run check:ios`) — the iOS settings live in
  two files that must agree (`app/app.json`, `app/GoogleService-Info.plist`),
  and every mismatch it catches surfaces otherwise at upload, at review or at
  runtime.
- `sabeel-ci build-ios` (`npm run build:ios`) — the gates first (a locked
  keychain is found in a second, not twenty minutes into an archive), then
  prebuild, the pods held to `app/Podfile.lock`, archive, export. Automatic
  signing on a Mac, manual with `IOS_PROFILE_NAME` on GitHub. It reads the
  build machine's values from the gitignored `app/.env.sentry-build-plugin`,
  parsed rather than sourced.
- `sabeel-ci testflight-check` — before an upload: is this commit the
  `v<version>` tag on GitHub, and has Apple not taken the build number.

`sabeel-ci free-emulator-ports` and `sabeel-ci preflight-metro` find port owners
with `ss` and `/proc` on Linux and with `lsof` on a Mac.

## The iPhone app on Linux

The iPhone debug build runs on this machine's x86Sim phone, `sabeel`, shared
by every app. ci-tools' README, "An iPhone on Linux", has the install, the
commands, the timings, building the app here, and where it differs from a
phone; "This machine" has which phones and tools may run together. What is
the Time Tracker's own:

```sh
scripts/dev.sh ios                        # doctor, then emulators + seed + Metro
npx sabeel-ci iphone-linux start          # the phone
npx sabeel-ci iphone-linux app            # HEAD's debug app from the Native workflow, or:
npx sabeel-ci iphone-linux build          # built here (only a native change needs it)
x86sim --phone sabeel launch com.sabeelinstitute.timetracker
npx sabeel-ci iphone-linux tap "Dev: sign in"        # volunteer@oursabeel.com, filled in
```

- The app reaches the emulators at `127.0.0.1` (`EMULATOR_HOST` in
  `app/src/env.ts`), so nothing needs forwarding.
- The dev row is filled with the seeded admin's address; the row on a phone
  refuses an address with no account, which is why the seed makes it.
- The phone app opens no links (`linkingFor` in `app/App.tsx` is the web's).
  A tapped notification is what reaches a screen: `x86sim --phone sabeel push
  com.sabeelinstitute.timetracker payload.json` with `apnsPayload`'s shape
  (`functions/src/apns.ts`), `{"aps":{"alert":{"title":"…","body":"…"}},
  "body":{"screen":"Timesheet","periodKey":"<a day of the week>"}}`
  (`NotifRoute` in `@sabeel/shared`), sent with the app in the background
  (`x86sim --phone sabeel press home`) after the app was allowed
  notifications, then the banner tapped at (201, 92) in points.
- Re-seeding (`scripts/dev.sh ios` again) empties Auth, so the phone's saved
  session names an account that is gone: sign in again.

## Releases: `sabeel-ci release`

One command, because a hand-run release lets the version and the build stamps
drift apart. It runs in two steps, because main takes changes only by pull
request.

1. `npx sabeel-ci release X.Y.Z --notes <entry>` works from origin/main in a
   worktree of its own, leaving the checkout it runs in alone. It writes the
   version in `app/app.json` (the only copy) and the iOS build number that
   follows from it, moves the manual's "For app version" line, renders the
   manual PDF (`npx sabeel-ci render-manual`, which needs `uv` and
   `google-chrome`), adds `<entry>` to the deploy log in
   `docs/PHASE_STATUS.md`, commits that as `chore(release): vX.Y.Z` on
   `release/vX.Y.Z`, pushes the branch and opens the pull request, titled and
   described by the entry. `--dry-run` shows the change and leaves nothing
   behind.
2. After Faisal merges it, `npx sabeel-ci release --ship` on main waits for the
   Android workflow's bundle of that commit (signed in `release-build`,
   cold-started five times on an emulator) and refuses one that failed, has
   Publish Android check it and Play's permission and then put it on Play
   internal testing, downloads the universal APK Play generated from it
   (`sabeel-ci play-apk`) and cold-starts it on the AVD, and last publishes the
   GitHub release with that APK and the manual, which creates the tag. It
   builds and signs nothing locally, and ends by printing the two runs that
   put the same commit on the web (Deploy Web, with that commit's Web build)
   and on iPhones (the iOS workflow on the tag).

The entry is the version's deploy-log entry, heading first: `### <YYYY-MM-DD> —
<summary> — vX.Y.Z`, then the notes. The version scheme is ci-tools': X.Y.Z,
and Android's versionCode and the iOS build number are both `major * 1000000 +
minor * 1000 + patch`.

Guards worth keeping:

- **Every channel ships the one verified build**: Play internal testing gets
  the bundle CI built from the release commit, and the GitHub release the
  universal APK Play generated from that bundle, signed as Play installs it,
  so a sideloaded install and a Play install update each other. Never attach
  an APK to chat.
- **The universal APK, never arm64-only.** arm64-only crashes on an x86_64
  emulator with "Unexpected CPU variant" — which is what verification runs on.
  Play makes one universal APK from the bundle, and that is the release's.
- **The production check is the ABSENCE of the dev sign-in row.** An
  emulator-mode bundle looks identical otherwise, and Metro will serve a cached
  bundle built under different `EXPO_PUBLIC_*` env. The AVD step is
  `sabeel-ci check-release` on Play's universal APK, the check the Android
  workflow runs on every bundle: five cold starts, each failing the release if
  that row is present, the label is not `v<version> · <commit>`, or the device
  log shows a crash. With no device attached it boots the AVD itself.
- **`versionCode` must increase**, or installs silently refuse to upgrade:
  step 1 refuses a version not above main's and every released tag's.
- **Ships only main's merged head.** `--ship` refuses unless the checkout is a
  clean main identical to origin/main, and takes the Android workflow's bundle
  of that commit, which stamped `app/src/build-info.ts` from it. Play's APK
  carries that stamp and the Web build of the same commit stamps the same — so
  the sign-in footer (`v<version> · <hash>`) is identical on the APK and the
  web.
- **Tags the built commit by name, last**: `gh release create --draft --target
  <sha>`, then `gh release edit --draft=false`, which creates the tag. Without
  a target the tag lands on whatever the remote branch head is, which is how
  v0.26.0 and v0.27.0 tagged their predecessors. The tag comes last because
  Play's APK exists only once Play holds the bundle: a tagged release always
  holds its APK and manual and names a version testers have. A failure before
  it leaves no tag; rerun `--ship`, which does not upload Play's held bundle
  twice and replaces a draft left behind. If only publishing the draft fails,
  `--ship` prints the `gh release edit` that finishes it.

### Android distribution

Testers install through Play internal testing:
https://play.google.com/apps/internaltest/4701451587936876375

`sabeel-ci release --ship` attaches Play's universal APK and the manual to the
versioned Institute GitHub release; it and a Play install update each other.
It does not publish to a personal site or Pages repository.

## Working with the Firebase emulators generally

- **The emulator enforces no composite indexes.** A query that passes every
  local test can fail for the first real user. Probe production with
  `probeQueries` after any index or query-shape change.
- **`EMULATOR_HOST` is the literal `127.0.0.1`**, never `localhost`: the
  emulators bind IPv4-only, and `localhost` can resolve to IPv6 `::1` first.
- Secret Manager 403s in emulator logs are expected noise (`secrets: [...]`
  makes the emulator reach for real Secret Manager); they are not the failure
  you are chasing.
