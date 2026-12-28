# The stack, and the loops that test it

What each script guards against, and setting up a machine:
[DEV-TOOLING.md](DEV-TOOLING.md); read it before debugging the harness or cutting
a release.

## Shared tooling

**CI, release and device tooling is shared**: the `Sabeel-Institute/ci-tools`
package, pinned to a commit in `package-lock.json` and run as `npx sabeel-ci
<command>` (its README lists them). What differs for this app is said once, in
`ci-tools.json`. The workflows in `.github/workflows/` are rendered from it
(`npx sabeel-ci workflows`), never edited here, and `npx sabeel-ci check-app`
(in CI) fails on drift and on anything else ci-tools assumes of the app. A
change to a shared tool lands in ci-tools by pull request; this repo then moves
its pin (`npm install --save-dev github:Sabeel-Institute/ci-tools#<commit>`)
and re-renders.

## Converge on the optimum; do not accrete

At every step — bug fix or feature — target the **globally-optimal** solution for
the current understanding of the product: architecture, UX, data model, all of
it. As the vision evolves, converge the whole solution on the new optimum rather
than layering a patch on top. Prefer deleting and replacing over accreting; where
the sibling kanban app already has the clean pattern, converge onto it. The goal
is that this does not quietly become a legacy codebase.

**What that does and does not license.** There is no public API and no public
store listing, so internal refactoring is cheap and should be taken. But the
team is *on this app*: Firestore holds their real hours, and they have APKs installed. So
a change to stored shapes needs a migration, and a change that breaks an older
installed build needs a release they can actually get. "Breaking is free" was
true before the first deploy and has not been true since.

## Stack (locked)

- One Expo codebase (`app/`): Android (local Gradle builds, committed `android/`)
  + iOS (`expo prebuild --platform ios` into a gitignored `app/ios/`, pods pinned by
  `app/Podfile.lock`; signed builds on GitHub's macOS runners or by hand on a Mac;
  the debug simulator build also runs locally on Linux through x86Sim — `docs/DEV-TOOLING.md`
  "The iPhone app on Linux" and ci-tools' README "An iPhone on Linux"; `docs/IOS-BUILD.md`)
  + web via react-native-web (`expo export --platform web` → Firebase Hosting).
  **NO EAS.** Never a bare `npx expo prebuild`: it deletes the committed
  `android/`. Platform seams as `.web.ts(x)` siblings, plus `.ios.tsx` where iOS's
  native control behaves differently from Android's (`DateTimeField`).
- Firebase **JS SDK on all surfaces** (not react-native-firebase — no web support).
- Backend: Cloud Functions (TS, nodejs22, us-central1) + Firestore. No Storage.
  One email path: Report a problem, sent as `apps-noreply@oursabeel.com` through
  Gmail by keyless domain-wide delegation (`functions/src/gmail.ts`). Sentry on
  web/native/functions.
- Monorepo (npm workspaces): `app`, `functions`, `packages/shared`.
- Config-as-code: rules and indexes deploy from the repo, never console-edited.
- **The version is three integers and lives only in `app/app.json` →
  `expo.version`.** Gradle derives `versionName` and `versionCode` from it — never
  add a second copy. Android's versionCode and the iOS build number are both
  `major * 1000000 + minor * 1000 + patch` (0.29.1 is 29001); `sabeel-ci
  release` writes `expo.ios.buildNumber` with the version, and `sabeel-ci
  check-app` fails when the two disagree. `sabeel-ci check-version` enforces
  store legality from lint/CI, `web:export`, the Play bundle and the release. A
  published version is spent forever — never reuse one. The rule and the traps
  behind it are in ci-tools' `docs/stack/builds.md` ("The version number is a store
  contract"). Every
  version goes to TestFlight once, from its own tag.

## Dev & test loops

- `npm run verify` — lint + typecheck + knip + unit, the fast CI gates in one
  shot. **Run it before pushing.**
- Unit: `npm test` (Vitest: functions + shared).
- Rules/integration: `npm run test:emulator` (`sabeel-ci test-emulator`; needs
  JDK 21, which `npx sabeel-ci jdk21` finds). `npm run emulators` leaves the
  emulators running for a dev server.
- **This checkout owns the emulator block 61000–61099** (`emulators.base` in
  `ci-tools.json`); Kanban owns 61200+ and LMS 61300+. The apps share this
  machine, and with Firebase's default ports whichever suite started second
  killed the other's Firestore. Scripts read ports and the demo project from
  ci-tools (`npx sabeel-ci ports <name>`, `ports(config(root))` in Node) and
  state none; `firebase.json` and `app/src/env.ts` state them, and `sabeel-ci
  check-app` holds both in step. `npm run emulators:free` stops only this
  checkout's leftovers on the block. Details in `docs/DEV-TOOLING.md`.
- Browser e2e: `npm run test:e2e` — the full product LIFECYCLE against the
  emulators, at a 420x860 viewport. In CI, beside the sweep.
- Web push taps: `npm run test:e2e:push` — every kind of notification delivered
  to the real service worker in Chromium, tapped, and followed to its screen,
  in the open tab and in a new one. In CI.
- Layout sweep: `npm run test:screens` — every screen, five accounts, five widths
  straddling the breakpoint, **asserted**. In CI. `SWEEP_WIDTHS=320` runs one
  width for a tight loop. See `docs/DEV-TOOLING.md`.
- Dead code: `npm run knip` (a **separate** CI step; `npm run lint` does not
  include it). Its false positives in this stack are documented in
  `docs/DEV-TOOLING.md` — check there before deleting anything.
- Web: `npx expo start --web` in `app/` (emulator-backed via env flag).
- Native flows: `npx sabeel-ci native-e2e` — the Maestro flows in `maestro/`
  on the emulator against the debug build, the same command the Native workflow
  runs; `--ios` runs them on an iPhone simulator (macOS). Android's flows gate
  every pull request. The iPhone's gate a release: they run on every main
  push, and `release --ship` refuses a commit whose iPhone flows did not pass
  there. A pull request runs them too when a native dependency moved, or with
  the `ios` label (adding it starts them): put it on anything that changes a
  native module or an iPhone-only layout. A failed flow runs once more on its
  own and is reported flaky if it passes then. `docs/DEV-TOOLING.md`.
- Android: `npx sabeel-ci emulator headless` (AVD `tb_emu`), then `npx
  sabeel-ci run-android` (never `expo run:android`: it takes the first device
  adb lists, a tablet on the Wi-Fi included). Firebase emulators from the AVD = `10.0.2.2`. There are
  NO physical devices. The dev sign-in row on a phone refuses an address with no
  account, as production does; create the account with the web dev row first.
- iOS: the project has no Mac of its own. GitHub's macOS runners build, sign and
  upload every release (`.github/workflows/ios.yml`; `testflight=true` on a
  release tag uploads) and run the simulator flows. The debug simulator app also
  runs locally on Linux through x86Sim: `scripts/dev.sh ios`, `npx sabeel-ci
  iphone-linux doctor|start|app|build|tap`, `npx sabeel-ci native-build ios` —
  `docs/DEV-TOOLING.md` "The iPhone app on Linux" and ci-tools' README "An
  iPhone on Linux" / "This machine". On a Mac, the simulator loop in
  `docs/IOS-BUILD.md` — Metro on its own port (8081 is every Expo project's
  default), the app pinned to it with `RCT_jsLocation`, emulators at
  `127.0.0.1`. `npm run check:ios` checks the iOS config; `npm run build:ios`
  builds a signed `.ipa` on a Mac.
- Releases, in two steps because main takes changes only by pull request:
  `npx sabeel-ci release X.Y.Z --notes <entry>` writes the version and the iOS
  build number, renders the manual PDF, adds the deploy-log entry (`<entry>`,
  headed `### <YYYY-MM-DD> — <summary> — vX.Y.Z`) and opens the release pull
  request; after Faisal merges it, `npx sabeel-ci release --ship` on main
  publishes the bundle CI built from that commit to Play internal testing,
  cold-starts the universal APK Play signs from it on the AVD, and last
  publishes the GitHub release, tagged on that commit, with that APK; it builds
  and signs nothing locally. **Never hand-bump versions.** The web deploy
  follows it (`docs/DEPLOY.md`); the iPhone build of that release is the iOS
  workflow run on its tag, `gh workflow run ios.yml --ref vX.Y.Z -f
  testflight=true` (`docs/IOS-BUILD.md`, "Releasing to TestFlight").
- CI (GitHub Actions): lint + typecheck + knip + unit + emulator tests + the
  three browser suites on every push; a pull request that changes
  documentation alone runs the fast checks only (ci-tools' README,
  "Documentation-only pull requests"). Keep it green, and **check the actual
  run** — don't assume. Nothing deploys on its own: Deploy Web, Deploy Functions and
  Publish Android run only when started by hand. `functions/test/unit/ci-coverage.test.ts`
  fails if a browser suite on disk stops being run by CI.
- **If a suite fails, first ask whether it fails on stashed changes too.** A
  clean-HEAD repro means the cause is environmental — usually a leftover emulator
  (`npm run emulators:free`) — not your diff.
