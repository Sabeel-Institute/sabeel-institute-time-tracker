# Sabeel Institute Time Tracker: rules for agents

Hours tracking for Sabeel Institute, a small nonprofit: clock in and out, manual
entries against activities, timesheets and reports. In production, and the team
uses it. One Expo codebase (`app/`) for Android, iPhone and web; Firebase
(`functions/`, Firestore) behind it; shared types and rules in
`packages/shared`. Faisal is the developer; the staff are its admins and
managers.

These rules always hold. The rest is in `docs/`, one file per kind of job:
**read the file for your job before you start it.**

## Read first

| Before you | Read |
|---|---|
| Change what the product does, who may do it, or what is stored | `docs/INVARIANTS.md` (its entry), `docs/PRODUCT_BRIEF.md` |
| Run, build or test anything | `docs/DEVELOPING.md` |
| Write a test, or say that something works | `docs/VERIFYING.md` |
| Land a change, or write the manual | `docs/CONVENTIONS.md` |
| Debug anything on this stack (Expo, react-native-web, Firebase, push, builds, emulators) | `node_modules/@sabeel-institute/ci-tools/docs/README.md`, then the one guide it names |
| Change sign-in, accounts, what people post, privacy or signing | `node_modules/@sabeel-institute/ci-tools/docs/stores/decisions.md`, `docs/STORE-RELEASE.md` |
| Change colours, type or icons | `docs/BRAND.md` |
| Release or deploy | `docs/DEPLOY.md`, `docs/GITHUB-ACTIONS.md`; iPhone: `docs/IOS-BUILD.md` |
| Use a script, debug the harness, or set up a machine | `docs/DEV-TOOLING.md` |
| Handle a key or a password | `docs/SECRETS.md` |
| Ask what is done, decided or left | `docs/PHASE_STATUS.md`, `docs/PRODUCTION-REVIEW.md`, `TODO.md` |

## Real people's hours

- **Production holds the team's real hours.** Test on the emulators, never there.
  A change to what is stored needs a migration, and one that breaks an older
  installed app needs a release people can get.
- **This repository is public.** No keys and no personal data.
- **Never ask for, accept or echo a real key, DSN or token in chat, and never
  hardcode one.** Give Faisal the exact `firebase functions:secrets:set NAME`
  command. The Firebase web config is committed by design; client DSNs go in
  the gitignored `.env.local`.

## What must stay true

One line each; `docs/INVARIANTS.md` has the whole of each, with why. Do not
change one silently.

- A general time tracker: nothing about volunteers in the data model.
- Sign-in is Google on `@oursabeel.com`, checked on the server; a new account
  waits, and only admins approve, disable or change roles.
- One email-and-password account exists, an ordinary member, for store reviewers.
  Nothing on a screen mentions reviewers.
- **The phone apps never create an account, and no screen in them says where to
  get one.**
- The institute's rules are agreed to before anything can be posted; reports go
  by email; no blocking between members.
- Honor system: entries count at once; managers may correct them.
- **An entry belongs to the timezone where the work happened** (`timeZone` and
  `dayKey`), never the viewer's. All timezone maths is in `@sabeel/shared`.
- Phone-first for everyone, managers included.
- Brand colours are fixed, one light theme, no dark mode, no colour hardcoded.

## Writing code

- **Converge on the best whole solution; do not accrete.** Prefer deleting and
  replacing to layering a patch; where Kanban already has the clean pattern,
  take it.
- Live reads go through `useLiveQuery`/`useLiveDoc`. Test asynchronous screens
  once with injected latency, not only at localhost speed.
- The version is `expo.version` in `app/app.json`, never bumped by hand; ports are
  in `ci-tools.json`. State neither elsewhere.
- Never a bare `npx expo prebuild`: it deletes the committed `android/`.
- CI, release and device tooling is ci-tools'. Change it there by pull request,
  then move the pin. `.github/workflows/` is rendered: never edit it here.
- What is learned about the stack goes into ci-tools' guides, in the same batch
  as the fix; what is true only here, into `docs/`.
- A user-visible change ships with its documentation, the manual's pictures and
  PDF included. Never commit an APK.

## Proving it

- **Never say a screen works because the code looks right.** Look at a rendered,
  signed-in screenshot.
- **The browser is the default place to check** (`npm run test:e2e`, `npm run
  test:screens`, five widths). The Android emulator and the iPhone simulator are
  for what a browser cannot show: native layout, keyboard, gestures, push.
- A check that cannot fail proves nothing. A rules test that asserts a refusal
  must be seen to fail with the rules open.
- **One phone at a time on this machine**, started with `npx sabeel-ci emulator`
  or `iphone-linux`, never directly. What runs may be another session's: ask
  first.
- When a suite fails, first ask whether it fails without your change: a leftover
  emulator is the usual cause (`npm run emulators:free`).

Before pushing a branch:

```sh
npx sabeel-ci check-app && npm run verify && npm run test:emulator && npm run test:screens
```

## Landing and shipping

- **`main` takes pull requests only**, with CI green: check the actual run.
  Faisal merges a release's.
- **Shipping to people waits for Faisal's go-ahead**: `npx sabeel-ci release
  --ship`, every deploy, TestFlight. Nothing deploys on its own.
- Work ships as numbered releases. Ask before a significant install (global,
  system, a major framework).
- **Yours:** code, rules, indexes, tests, emulator runs, CI, click-by-click
  checklists for a console, reading pasted logs.
- **Faisal's:** third-party consoles, OAuth and signing registrations, anything
  with a production secret. It is tracked in `TODO.md`; keep it current.
