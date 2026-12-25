# What must stay true

The product's rules, each decided, with its reason. Do not change one
silently: read its entry before changing anything it touches, and change it in
the same batch as the code. `AGENTS.md` lists them in a line each; this is the
full statement. The decisions and the data model: [PRODUCT_BRIEF.md](PRODUCT_BRIEF.md).

- **General-purpose time tracker** — nothing volunteer-specific in the data model.
- **Google sign-in, restricted to `@oursabeel.com`**, server-enforced: the
  `onUserCreate` function deletes non-org accounts and rules block non-org
  self-register. The client `hd` hint is UX only. Every new org account lands
  `pending`; **only admins** approve/disable users or change roles.
- **One email-and-password account, and only one**: `PASSWORD_ACCOUNT_EMAIL`,
  an ordinary member made by an admin, so an App Store reviewer can sign in.
  The server holds it there (blocking functions refuse every password sign-up
  and any other address's password sign-in; rules and callables never give a
  password session a manager or admin role, and treat any other address's as
  signed out). The sign-in screen says only "Sign in with email": nothing a user
  sees mentions reviewers. `docs/STORE-RELEASE.md`, "Review access".
- **The phone apps never create an account, and must not learn how** (iOS and
  Android alike). Both stores require in-app account DELETION only if an app
  supports account CREATION, and Play also if it merely points at a sign-up
  elsewhere. So `accountExists` gates `signInWithCredential` on native, accounts
  are made on the web, and **no screen in the app names the website as somewhere
  to get an account**: the refusal says "Contact your administrator."
  `docs/STORE-RELEASE.md` is the decision record.
- **The institute's rules, and Report a problem; no blocking** (the store
  decision, `docs/STORE-RELEASE.md` 4). An active account sees the rules once,
  before anything it could post with (`App.tsx` renders them instead of the
  navigator), and only the `acceptRules` callable records the acceptance.
  Report a problem, in More, keeps `reports/{id}`, which no client reads or
  writes, and emails `apps-reports@`. No blocking between members and no word
  filter: administrators remove content and disable accounts.
- **Honor system** — entries count immediately; managers may edit/correct. (The
  Phase 7 submit/approve workflow layers on top of this; it does not replace the
  principle.)
- **Work-local timezones** — entries bucket and display in the timezone where the
  work happened (`timeZone` + `dayKey` on each entry), never the viewer's. This is
  deliberate and is why this project has **no org timezone at all**, unlike the
  sibling kanban. ALL timezone math lives in `@sabeel/shared` — never do ad-hoc
  date math elsewhere.
- **Phone-first for everyone**, managers included; web is the big-screen and print
  surface.
- **Brand colours are fixed** — the designer's Option 1 palette, shared exactly
  with the sibling kanban. Single light theme, no dark mode. Never hardcode a
  colour.
