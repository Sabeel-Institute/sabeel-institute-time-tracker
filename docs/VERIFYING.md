# What counts as evidence

Before writing a test, choosing where to check a change, or saying that
something works.

**Never claim a screen works because the code looks right.** Look at a rendered,
authenticated screenshot. Correct hex values in `palette.ts` survive right up
until you look at the rendered screen; contrast misuse and layout gaps pass every
code-level check.

**A check that cannot fail is a screenshot generator.** A tour wrapped in a
try/catch that logs and continues reports success either way.

## The browser is the default surface for verification

**Prove a change on the web app unless it touches a seam a browser cannot
reach.** `npm run test:e2e` drives the real web build at a phone-width viewport
and `npm run test:screens` sweeps every screen at five widths — between them they
cover almost everything, and they are faster and far more repeatable than a human
on an emulator. That is the default for layout, flows, rules, data and copy.

**`npm run test:screens` is the multi-width version, and it is the one to reach
for on any layout change.** Every screen, five accounts, five widths straddling the
700px breakpoint — asserted rather than merely screenshotted, and non-zero on any
failure. It found a real bug on its first run: at 320px the Add-hours date field
was squashed to `08`, and at 390px and above it was perfect. **That is why one
viewport is not enough** — a bug on one side of a breakpoint is invisible from
the other. The checks, the design decisions and the two holes it had before
anyone watched it fail are in `docs/DEV-TOOLING.md`.

Both browser suites share their bring-up (`scripts/lib/e2e-stack.mjs`) and both
run on Playwright's own Chromium, so neither needs a system browser. They drive
the web export `sabeel-ci build-web --emulators` makes: tree-shaken exactly as
the site is, so a module wrongly shaken out fails a suite rather than the live
site.

## The Android emulator is reserved for the seams a browser cannot reach

Not for routine layout work. Use it for:

| Seam | Why the browser cannot cover it |
|---|---|
| **Flex shrink / wrap / overflow** | Yoga ≠ CSS — Yoga defaults `flexShrink` to **0** |
| **Keyboard / IME** | Emulators misreport IME insets; edge-to-edge makes `Keyboard` events no-ops |
| **Gestures** | Long-press and swipe have no web path |
| **Native modules** | FCM/push, pickers, sharing |
| **Safe area / insets** | No browser equivalent |

Plus **before a release is tagged** — `npx sabeel-ci release --ship` already
cold-starts the APK Play signs on the AVD (`sabeel-ci check-release`), and that
gate is mandatory — and whenever Faisal asks.

**One phone at a time on this machine.** Every app's sessions share it, and
`tb_emu` is the one AVD all three repos default to. `npx sabeel-ci emulator
headless` (and `window`) refuses while any Android emulator, an iPhone
simulator or the films' narration runs, and names what runs and the
directory it was started in; `npx sabeel-ci emulator list` shows the same
without booting anything. What runs may be another session's: use it, or ask
before stopping it. Pass `--user-override` only when the user has asked, in
this conversation, to run more than one at once. Start an emulator through
`sabeel-ci emulator`, never with the `emulator` program directly, which skips
the check. A live adb server does **not** mean an emulator runs: `adb
devices` starts one as a side effect. The machine's memory, earlyoom and the
rest of the rules: ci-tools' README, "This machine".

**Why this is safe, and exactly where it is not.** react-native-web resolves
flexbox through the browser's engine, so a narrow viewport tests *your layout
intent* but not *Yoga's behaviour*. The one documented native-only layout bug in
this family was precisely that — a button shrinking below its basis, which "never
reproduced under react-native-web at any width" (sibling recording app,
`docs/PHASE_STATUS.md` 2026-07-24). That is the gap, and it is narrow enough to
name rather than to fear.

**Two traps when you do run native:** `BUILD SUCCESSFUL` is not proof the APK
installed — if the AVD drops mid-run, yesterday's build stays on the device and
every screenshot after it is a lie, so confirm `versionName` with `adb shell
dumpsys package`. And a native debug build takes `EXPO_PUBLIC_*` from the
environment that started **Metro**, not from the APK; if a flag looks unset,
restart Metro with `--clear`.

**The AVD needs hardware virtualization and a VM may not have it.**
`emulator -accel-check` is authoritative; without it the AVD still boots in
software at ~805 s and ~14 s per screenshot, which retires the screenshot loop
while leaving input usable. Builds are unaffected — Gradle needs no KVM.
`check-host.sh` in ci-tools' `tools/` gives the verdict.

**A rules test that only asserts denials must be shown to fail when the rules are
opened.** `assertFails` passes when an operation fails for *any* reason, including
a broken connection — so flip the rule to `if true`, watch the suite go red, and
flip it back.
