# Conventions

How a change lands and what ships with it.

- All eight phases are complete; work now ships as **numbered releases**. Commit
  at the end of a coherent change and work autonomously within one.
- **Production hardening backlog lives in `docs/PRODUCTION-REVIEW.md`** — a tracked
  checklist (H/M/L findings + emulator-verification list) worked across sessions;
  update its Status and Changelog as items land.
- Before ANY significant install (global/system/major framework), ask first;
  routine project-local npm deps of the locked stack are fine.
- All repo artifacts (docs, plans, protocols) live in this repo.
- **User-visible changes ship with their documentation in the same batch as the
  code** — update `docs/USER-MANUAL.md`, regenerate the affected
  `docs/manual/img/` screenshots and the PDF via `npx sabeel-ci render-manual`
  (needs `uv` and `google-chrome`), and update PRODUCT_BRIEF/PHASE_STATUS.
  Never let the manual lag a release.
- **Live Firestore reads in `app/src` go through `useLiveQuery`/`useLiveDoc`**
  (`app/src/liveQuery.ts`) — never hand-roll `onSnapshot` state (lint-enforced;
  see `docs/POSTMORTEM-2026-07-16-stale-week.md`). Both take `make` then `deps`
  first, the shape `react-hooks/exhaustive-deps` checks, so a subscription
  input missing from `deps` fails lint. Async UI must be e2e-tested at least
  once under **injected latency**, not just localhost speed.
- **Android distribution:** Play internal testing. `sabeel-ci release --ship`
  attaches Play's universal APK and the manual to the versioned Institute app
  release; it and a Play install update each other. Never commit APKs or
  publish to a personal Pages repository.
