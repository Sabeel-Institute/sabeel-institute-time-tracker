# Sabeel Institute Time Tracker — User Manual

*For app version 0.36.0 · July 2026*

Welcome! This guide explains everything you can do in the Sabeel Institute Time
Tracker — from logging your first hour to approving your team's timesheets. It is
organized by role: **everyone** starts with Part 1; **managers/approvers** add
Part 2; **admins** add Part 3. Part 4 is a quick "How do I…?" index you can skim
any time.

The app works the same on the website
(https://sabeel-institute-time-tracker.web.app), the Android app and the iPhone
app — same account, same data, live everywhere.

**Getting the phone app.** Android: [Google Play](https://play.google.com/apps/internaltest/4701451587936876375),
by invitation from your administrator. iPhone: TestFlight, by invitation from
your administrator.

---

## The big picture (2 minutes)

1. **You log hours** against an *activity* — either by clocking in and
   out while you work, or by adding hours manually afterwards. Every hour
   belongs to a **week** (Sunday to Saturday, never crossing a month boundary —
   so the first or last week of a month can be short).
2. **At the end of the week you submit a timesheet.** That freezes the week and
   sends it to your **approver** — a manager you pick once, in the app.
3. **Your approver approves it** (it becomes official and counts in reports) or
   **rejects it with a reason** (it comes back to you to fix and resubmit).
4. **Official reports count approved timesheets only.** Until a week is
   approved, its hours exist but aren't part of the official record.

That's the whole system. Everything below is detail.

---

# Part 1 — For everyone

## 1.1 Signing in

![Sign-in screen](manual/img/signin.png)

Open the app or website and tap **Sign in with Google**. Google's account
chooser appears — pick your account (or "Use another account" to switch).
There are no passwords to remember; access is entirely through your Google
account. (**Sign in with email**, under the Google button, is not for staff
accounts: always use Google.)

**The very first time, sign in on the website**
(https://sabeel-institute-time-tracker.web.app) with your `@oursabeel.com`
account. That is what creates your account. The phone apps only sign in
accounts that already exist: until you have signed in on the website once, they
say *"This account isn't set up for the app yet. Contact your administrator."*

The **Privacy policy** link under the sign-in card (and in **More**) says what
the app stores and how to ask for your account to be deleted.

### First time? You'll wait for approval

![Pending approval](manual/img/pending.png)

New accounts land on an **"Almost there"** screen. An administrator has to
approve your account before you can use the app — this screen updates by
itself the moment they do, no refresh needed. If you seem stuck here, contact
your admin.

The very first sign-in can show **"Setting up your account…"** for a few
seconds while the account is made. If that takes unusually long, the app says
**"Still setting up your account. Try again in a minute."**: wait a minute and
tap **Try again**. **"Can't sign in"** appears only for an address outside
`@oursabeel.com`, which the app does not accept.

### Then, once: the institute's rules

![The institute's rules](manual/img/rules.png)

Once you are approved, the app shows the institute's rules before anything
else: what you post is seen only by members of your team, post only what
belongs to your work, and nothing abusive, harassing, hateful, sexual or
otherwise objectionable. Read them and tap **I agree**. You see them once: not
again on this device or any other, and not after signing out and in. Until you
agree, nothing else in the app opens (**Sign out** is there if you would rather
not continue).

## 1.2 Finding your way around

![Today](manual/img/today.png)

The app has **tabs**: along the bottom on a phone, down the left side on a
computer. They are on every screen, so you are never more than one tap from
where you started.

- **Today** — where the app opens: your clock, **Add hours**, and **So far**,
  your hours today and this week with the week's status (*Not submitted*,
  *Submitted*, *Approved* or *Rejected*). Tap **This week** to open it.
- **Timesheet** — your weeks, day by day, and where you submit them.
- **More** — everything else: **Notifications**, **Help**, **Report a
  problem**, the **Privacy policy** and **Sign out**, with the app's version at
  the bottom.

If a timesheet of yours was rejected, a **red notice** sits at the top of
Today — tap it to fix things (see 1.7).

Weeks you have submitted that are waiting for approval are listed at the
bottom of Today, under **Waiting for approval**, folded away until you tap it.
Each one says who has it and since when (see 1.6).

![Waiting for approval, unfolded](manual/img/today-waiting.png)

Managers and admins also get **Approvals** and **Reports** tabs, and **People**
and **Activities** in More — covered in Parts 2 and 3.

Going back works as you'd expect: the arrow at the top left of a screen, your
phone's back gesture, or the browser's Back button. From any tab, Back returns
to Today.

## 1.3 Logging hours

### Clocking in and out (live tracking)

![Clocked in](manual/img/clocked-in.png)

1. On **Today**, tap **Pick an activity**, search or scroll, tap one.
2. Tap **Clock in**. The raspberry card shows what you're working on and how
   long you've been at it.
3. When you finish, tap **Clock out**. The session becomes an entry, and
   **So far** counts it.

Good to know:

- You can only have **one running session** at a time.
- Clocking in and out works without a connection too; the app sends it when
  you are back online. If the same timer was already stopped on another
  device, the app says so and keeps that one.
- Forgot to clock out? Sessions are **automatically closed after 12 hours**
  and marked "closed automatically" — edit the entry afterwards to correct the
  times.
- The card reminds you once a session passes 8 hours.

### Adding hours by hand

![Add hours](manual/img/add-hours.png)

For work you didn't clock (yesterday's event, off-site work):

1. **Today → Add hours**, or the **+** at the top of **Timesheet**.
2. Pick the activity, the day (**Today** and **Yesterday** are one tap, or use
   the date box for any other day), and the from and to times.
3. Watch the **"That's 8h 00m"** line under the times — it shows the length
   you're about to save, so AM/PM slips jump out before you save.
4. Add a note if it helps your approver, then **Save hours**.

Opened from a past week on Timesheet, Add hours starts on that week's first
day, so the hours land where you were looking.

### Copying last week

If your weeks look alike: open an **empty** week on Timesheet and tap **Copy
last week's hours**. Every entry from the previous week is copied to the same
weekday and time, ready to adjust. (Only offered while the week has no entries
yet.)

## 1.4 Your timesheet week by week

![Timesheet](manual/img/timesheet.png)

The **Timesheet** tab, top to bottom:

- **The month**, with arrows to step to the month before or after.
- **A chip for each week** of the month; tap one to open that week. The dot on
  a chip says where the week stands, and the legend under the chips says the
  same in words:
    - **taupe** — hours logged, not submitted yet (in progress)
    - **gold** — submitted, waiting for your approver
    - **green** — approved
    - **red** — rejected, waiting for you to fix it
    - **no dot** — nothing logged
- **The week's status and total**, under the title.
- **The days**, each with its total and its entries: activity, times and note.
  **Tap an entry to change or delete it** (activity, date, times, note). Times
  you leave alone stay exactly as they were clocked. On a session that ran past
  midnight, a **To** earlier than **From** is the next morning. Deleting asks
  first. If someone else changes the entry while you are editing, tap the
  notice to load the latest version before saving or deleting.
- Weeks not yet begun are dimmed. Wandered off? **Back to this week** returns
  you.

You can **Copy last week’s hours** into an empty draft. If hours appear in the
destination before the copy finishes, review the hours that appeared in Timesheet.

### Overlapping entries

![Overlapping entries](manual/img/overlap.png)

Overlapping entries are **shaded red** and say "Overlaps another entry".
Fix overlapping times before submitting or approving a week. This includes
overnight entries that overlap hours in a neighboring week. Back-to-back
entries are fine. One can end at 2:00 PM and the next can start at 2:00 PM.

## 1.5 Choosing your approver

Before your first submission, tell the app who approves your hours: on
**Timesheet**, under **Approver**, tap the box and pick from the list of
managers. It sticks: it applies to every submission until you change it.

Changing it also moves every week still **waiting for approval** to the person
you choose, and they get a notification (unless you chose yourself). Weeks
already approved or rejected stay as they are; a rejected week goes to your new
approver when you resubmit it.

If you are a manager or an admin yourself, your own name is at the bottom of the
list as **"(myself)"** — managers and admins may approve their own hours. You
still submit first and approve after: a submitted week is locked to you like
anyone else's, so withdraw it if you need to make a change.

Until an approver is chosen, Timesheet says *"Choose who approves your hours
above, then submit."* and Submit stays unavailable.

## 1.6 Submitting your week

![Submitted week](manual/img/submitted.png)

1. Open the week on **Timesheet** and give it a once-over.
2. Tap **Submit timesheet**. If any hours are flagged, the app shows them
   together with the reason for each flag. Tap an entry to edit it, or tap
   **I’ve checked these entries — submit** if the hours are correct. If the
   hours change while you submit, check the updated week and try again.
3. The status turns **Submitted** and the week locks while your approver has it.
   **Withdraw submission** unlocks it until approval.

A submitted week says who has it and since when they have had it: *"With
Aisha since Nov 18."* To send it to someone else, pick them under
**Approver** on the same week; it moves to them in a moment, without
withdrawing it.

If your approver can no longer approve timesheets (they left, or their role
changed), the week says *"Your approver can no longer approve timesheets.
Choose a new approver below, and this week goes to them."* A notice on Today
says the same, and you get a notification. Pick someone, and every waiting
week goes to them. (If they get the role back before you choose, the weeks are
theirs to approve again.)

![Checking flagged hours before submitting](manual/img/timesheet-review-prompt.png)

By default, the app highlights entries under 3 minutes or over 8 hours,
days totaling more than 12 hours, and auto-closed entries still at 12 hours.
For the daily flag, overnight hours count on the local days they were worked,
and a day is checked on the timesheet of the week it falls in. The entries
that make up a flagged day are highlighted too ("Part of the 13h total on
…"), so you can tap one to fix it.

Submitting needs a connection. If it drops while a week is open, the week
keeps showing its hours and says *"Checking for the latest hours before you
can submit…"* until it reconnects.

Rules of thumb:

- You can submit the **current week early** (say, Friday) — but you can't log
  more hours into it afterwards without withdrawing first. If you're clocked
  in, clock out before submitting.
- **Overlapping entries block submission** (see 1.4) — fix them first.
- **Past weeks can be submitted any time, in any order.** No deadlines.
- **Empty weeks can be submitted too** ("Submit timesheet (no hours)") — useful
  to close out a week you were away.
- Weeks not yet begun can't be submitted.

## 1.7 When a timesheet is rejected

![Needs attention list](manual/img/needs-attention.png)

If your approver rejects a week, a **red notice appears at the top of Today**.
Tap it to open **Needs attention** — one list of every rejected week (even from
months back), each with the approver's reason, who rejected it, and when.

![Rejected week](manual/img/rejected-week.png)

Tap a row and you land on that week on Timesheet, with the reason at the top:

1. Fix the entries the reason points at (tap to change them, add what's
   missing).
2. Tap **Resubmit timesheet**. It goes back to your approver, and the week
   leaves Needs attention.

## 1.8 After approval

![Approved week](manual/img/approved.png)

An approved week shows **Approved** and is locked for everyone — that's what
makes it official. Its entries can no longer be opened to change. Spot a
mistake after approval? Ask an **admin** to reopen the week; it returns to
draft and goes through submit and approve again.

## 1.9 Notifications

![Notification settings](manual/img/notification-settings.png)

The app sends push notifications so nothing sits unnoticed:

- **Your timesheet was rejected** (with the reason) or **approved**.
- *Approvers:* someone **submitted or resubmitted** a timesheet to you.
- *Admins:* a **new account** is waiting for approval.
- A **submit reminder** — if last week has logged hours that were never
  submitted (or a rejected sheet), you get a nudge on **Tuesday morning** in
  your local timezone, and then **daily** until you submit it. Weeks with
  nothing to submit don't nag.

**Tapping a notification opens the screen it is about**, not just the app: a
decision on your timesheet opens that week on Timesheet; a submission opens that
person's week ready to review; a new account request opens People. This works
from a closed app too — the app finishes signing you in first, then goes there.
In a browser it opens in the tab you already have open, or in a new one.

Push notifications need the device's own permission. The app never asks by
itself: it offers to set it up once, with an **Enable notifications** card on
Today after you sign in — or open **More → Notifications** any time and use
**Enable notifications**. The phone's own question appears only when you tap
one of those (on an iPhone it can be asked only once, so answer **Allow**). If
they have been blocked, that button becomes **Open settings** on a phone; in a
browser, allow them from the site settings behind the icon in the address bar.
Under **Tell me when**, a switch for each kind turns it off everywhere; the
**weekly reminder has its own switch**, so people who don't submit every week
can silence the nagging and keep the important notifications on.

On Android these all arrive under one entry in the phone's own notification
settings — **Timesheet alerts and reminders**. Turning that entry off silences
every kind at once, whatever the switches inside the app say.

Notifications follow the account signed in on the device: signing out stops
this phone or browser from receiving that account's notifications.

## 1.10 Switching accounts / signing out

**More → Sign out.** Signing out fully clears your Google session in the app, so
the next sign-in always shows Google's account chooser — that's how you switch
between accounts.

## 1.11 Reporting a problem

![Report a problem](manual/img/report-problem.png)

If something in the app breaks the institute's rules (a note, an entry, a
rejection reason) or someone is behaving badly, or anything else is wrong, open
**More → Report a problem**. Say what or who you are reporting and what is
wrong, in your own words: name the week, the entry or the person, so an
administrator can find it. Then tap **Send**.

- **"Sent. An administrator will reply by email within a day."** Your report
  has gone to the institute's administrators, with your name and email
  address. They reply to you by email, and act on it by correcting or removing
  the content or disabling the account.
- **"Your report was saved but the email did not go out; it will be looked
  at."** The report is kept in the app, and the administrators will see it
  there. You need not send it again.
- If you go **Back** before sending, what you typed is still there when you
  come back.
- You can send up to five reports an hour.

## 1.12 Help films

![Help](manual/img/help.png)

**More → Help** has short narrated films of the app at work: signing in,
clocking, adding and fixing hours, your timesheet, submitting, a rejected
week, notifications and reporting a problem, then managers' and admins' work.
Each film comes in two versions, on a phone and on a computer; it opens on the
one for the screen you're watching on, and the other is a tap away. On the
website the films have captions.

---

# Part 2 — For managers & approvers

Managers get two extra tabs, **Approvals** and **Reports**, and in **More**,
**People** (to set approvers) and **Activities**.

## 2.1 Approving timesheets

![Approvals](manual/img/approvals.png)

The **Approvals** tab. The number on it says how many submissions are waiting
for *you* — the sheets whose submitters picked you as their approver. When
someone changes their approver to you, their waiting weeks come to you too,
with a *"Timesheet passed to you"* notification.

Approvals lists only the weeks waiting for you. Who has every other week, and
the weeks nobody can approve, are on **Reports → Payroll** (2.4).

A week whose approver can no longer approve it says **Needs a new approver**.
Open it (Payroll → the person's card → the week), and pick who approves that
person's timesheets under the notice: the week, and any others they have
waiting, go to that person. An admin can also approve such a week directly. A
manager can choose the approver too, for anyone who is not an admin.

Only the one who has a week, or an admin, can approve, reject or correct it. A
manager who opens someone else's submitted week sees who has it instead of the
buttons.

![Reviewing a timesheet](manual/img/review.png)

Tap a submission to review it:

- **Approve timesheet** and **Reject timesheet…** sit right under the week, with
  every day of the week below, Sunday to Saturday, empty days included — so a
  missing day is as visible as a logged one.
- **Tap any entry to correct it** (times, activity, note) — your change is
  marked "corrected" on the entry.
- **Add hours for {name}**, at the bottom, logs hours on the person's behalf
  (they forgot their Saturday setup, say). **Times are read in *their*
  timezone, not yours** — enter the hours as that person worked them; if their
  timezone differs from yours the form says so. That way an entry always means
  what the person actually did, whoever typed it in.
- Then either:
    - **Approve timesheet**. If there are flags, check the highlighted hours and
      tap **Confirm approval**. A running timer has to close first. The approved
      week becomes official and locks, or
    - **Reject timesheet…** — it asks what they need to fix, then returns the
      week to them with your reason word for word. A reason is required; "fix it"
      helps nobody.

The arrows at the top step through the person's other weeks — you can review or
correct any week not yet approved, not just the submitted one.

![Confirming approval of flagged hours](manual/img/approval-review-prompt.png)

## 2.2 Browsing someone's timesheets (before they submit)

**Reports** → tap the person's name → tap a week. The same week-by-week view —
handy mid-week to see how someone's week is shaping up, or to add hours they
forgot, without waiting for a submission.

## 2.3 Activities

![Activities](manual/img/activities.png)

**More → Activities.** Create the activities people log hours against — a name
is all it takes, whether it's an ongoing program ("Tutoring") or a one-off event
("Food Drive").

**Archive** an activity to take it out of the pickers. Archived activities wait
at the bottom under **Archived**, closed until you open it, and keep their
history in every report. **Restore** brings one back.

An admin can also **Delete** an archived activity. It asks first, can't be
undone, and the hours already logged under it keep its name.

## 2.4 Reports & exports

The **Reports** tab has two tabs of its own. **Payroll** is one month, ready
for paying people. **Hours** adds up any run of weeks, for everyone or one
person. Both count **approved** hours only: hours from weeks nobody has
approved yet are always shown beside the total, never in it.

Hours in Reports are decimal, as payroll systems want them: **7.25** is
7 hours 15 minutes.

### Payroll

![Payroll](manual/img/reports.png)

- **The month** — opens on last month; the arrows step through months.
- **Ready or not** — the box at the top says whether every timesheet in the
  month is approved, and if not, how many are not. A month that is still going
  says so. Hours a disabled or removed account never sent, or never fixed, do
  not hold a month up: nobody else can send them, so they stay "not approved
  yet". When weeks from earlier months are still waiting, a line at the bottom
  of the box says how many ("2 weeks from October still waiting"); tap it to
  step back to the oldest.
- **What the colours mean** — the key, above the people.
- **Everyone's weeks** — a card for each person with hours that month (on a
  computer, a row), a box for each week, their approved total and the hours
  not approved yet. A person whose month is not done wears a coloured tab and
  outline naming their most urgent week, and comes first:
    - **Needs a new approver** (solid red) — a submitted week whose approver can
      no longer approve it. An admin or manager chooses who does.
    - **Rejected** (red outline) — back with the person to fix.
    - **Not submitted** (taupe) — a finished week with hours nobody sent.
    - **Submitted** (gold) — waiting for a decision.

    A line on the card says which weeks, and with whom since when ("Nov 15–21
    rejected by Omar: “Tuesday is missing” · Nov 22–28 not submitted"). People
    whose month is all approved have no tab. Tap a card for all that person's
    weeks, opened at this month, and a week there to open its timesheet. People
    with no hours that month are named underneath.

![Download for payroll](manual/img/reports-download.png)

**Download for payroll** makes a CSV file. Choose one line for each:

- **Person** — their total for the month. What most payroll systems want.
- **Person and week** — each week on its own line, with its state.
- **Person and activity** — for grants or programmes paid by activity.
- **Every entry** — each entry's day, times, timezone and note, for checking
  a total.

The first lines of the file show before you download it. Approved hours only,
unless you turn on **Also include hours not approved yet**: those go in a
column of their own (in **Every entry**, a last column gives each entry's
week's state), and the file's name ends in `-unofficial` so nobody mistakes it
for the official figures. On a phone, **Download CSV** opens the share sheet:
save the file to Files or Drive, mail it, or open it in a spreadsheet.

### Hours

![Hours](manual/img/reports-hours.png)

- **Weeks** — what is chosen, in words ("From the second week of October to
  the third week of November"), with its dates. **Change** (on a computer, the
  strip of weeks) chooses: tap the first week, then the last, or a month's name
  for all of it. **This month**, **Last month**, **Last 4 weeks**, **Last 3
  months** and **This year** are one tap. Hours reaches back twelve months.
- **Person / Activity** — searchable filters; the default is everyone and
  every activity.
- **The figures** — approved hours, hours not approved yet, a full week on
  average (only whole seven-day weeks count, so a two-day week at a month's
  edge does not pull it down), and how many people had approved hours.
- **Hours each week** — a bar for each week: approved in raspberry, not
  approved yet in gold on top. A short week at a month's edge is drawn
  narrower. Tap a bar for its figures.
- **By activity** and **By person** — the approved hours split each way. Tap
  an activity to see only its hours; tap a person for all their weeks.
- **Download these hours** — the same file choices as Payroll, for the weeks,
  person and activity chosen.

### One person

![One person's weeks](manual/img/person-detail.png)

Tapping a person anywhere in Reports, or **Timesheets and hours** on their page
in People, opens **all their weeks**, month by month, newest first: each
week's hours, its state, and what happened to it ("Approved, by Omar, Nov 24",
"Submitted, with Omar since Nov 29", "Needs a new approver, with Bilal, who no
longer approves"). From Payroll it opens at that month; otherwise at the
newest. Tap a week to open its timesheet. **Not approved** shows only the
weeks someone still has to act on. At the top: their approved hours this year
and their hours not approved yet, with their role and approver. **Download
CSV** is every week they have, with its state.

### A note on timezones

Every entry remembers *where* it happened. Someone working 9:00–17:00 in
Singapore shows 9:00–17:00 on the correct day for every viewer — reports never
shift hours into the viewer's timezone.

---

# Part 3 — For admins

Admins manage people: **More → People**. Admins also have Approvals, and can
approve or reject *any* submitted timesheet, including their own.

## 3.1 Approving new users

![Approving a new user](manual/img/people.png)

When someone signs in for the first time they appear at the top of **People**
under **Waiting for approval**, with their name and email.

Everyone else is listed below with their role as a coloured tag: **Admin**
filled in raspberry, **Manager** tinted, **Member** outlined. A red **No
approver** tag marks someone whose timesheets nobody may approve: none chosen
yet, or their approver has lost the role. The **More** tab
carries a number while requests are waiting, and admins get a push
notification. Tap **Approve** and their screen unlocks live, wherever they are.

## 3.2 Managing a user

![A person's page](manual/img/person.png)

Tap someone on **People** to open their page. Under their name are the
account's state and their role, and **Timesheets and hours**, which opens all
their weeks (2.4, "One person").

- **Approver** — who approves their timesheets. Set it here, or let them pick
  their own on Timesheet. (Managers can set this for non-admins too; the rest
  of the page is admins'.) A manager or admin may be their own approver.
  Changing it moves their weeks waiting for approval to the new approver.
  **Changing someone's role, or disabling them, clears every approver
  pointing at them**: those people are asked to choose a new approver. Weeks
  that person was holding show as **Needs a new approver** on Payroll until
  someone chooses for their owners. (An
  admin's own weeks come back to them instead.)
- **Role: Member | Manager** — managers get Approvals, Reports and Activities.
- **Admin** — the full-control switch (see below).
- **Active** — turn off to disable an account: they're locked out immediately
  and can't log hours. Turn back on to restore. Nothing is ever deleted.
  Disabled accounts are listed at the bottom of People under **Disabled**.

Every change asks first, so a stray tap can't promote or disable anyone. You
cannot demote, disable or un-admin **yourself** — so the institute can never
lock itself out.

**Grant admin sparingly.** As its question says: an admin can approve, disable
and manage *any* user, grant admin to others, change roles, and reopen approved
timesheets. Admin is different from manager — a manager runs the work
(activities, reports, approvals); an admin controls the people.

## 3.3 Reopening an approved timesheet

Approved weeks are locked for everyone — except that an admin can **reopen**
one: open the person's week (Reports → the person → the week, or your
own on Timesheet) and tap **Reopen (admin)**. The week returns to draft; the
owner fixes it and it goes through submit and approve again. Use it for genuine
mistakes discovered after the fact.

## 3.4 Timesheet review settings

In **More → Timesheet review settings**, admins can set the minimum minutes
per entry, maximum hours per entry, and maximum total hours per day. Enter a
fractional hour as a decimal, such as 8.5 for 8 hours and 30 minutes. The
daily maximum can't be lower than the maximum per entry.

![Timesheet review settings](manual/img/timesheet-review-settings.png)

Changes apply to drafts and returned sheets. On a submitted sheet, the member
keeps the review they confirmed and the approver sees the current thresholds.
The review points out hours flagged or changed since submission, including
any hours added to a week that was submitted empty. Approved
sheets keep their approval review and use current settings if reopened.

## 3.5 Odds and ends

- **Reports from "Report a problem"** arrive by email at
  `apps-reports@oursabeel.com`, not in the app; nobody reviews them inside it.
  Each says who sent it (name, email, role), when, from which app version, and
  what they wrote. **Reply** to the email to answer them (it goes to the
  person), and act through the app's ordinary screens: correct or delete the
  entry, or disable the account (3.2), which signs them out and keeps them
  out. The rules promise a response **within 24 hours**.
- **First admin** of the system is created once during deployment; every
  further admin is granted in the app with the Admin switch.
- **Error notice**: if a red notice about live data ever appears at the top of
  a screen, the app couldn't load live data (permissions or connectivity).
  It's also reported automatically to the error dashboard — tell the developer,
  mentioning what you were doing.

---

# Part 4 — "How do I…?" quick answers

**…log the hours I worked right now?**
Today → pick the activity → Clock in → work → Clock out.

**…log yesterday's hours?**
Today → Add hours → Yesterday → set the times → Save hours.

**…fix a wrong entry?**
Timesheet → the week's chip → tap the entry → change it → Save changes.

**…delete an entry?**
Tap the entry, then **Delete entry**, and confirm.

**…submit my week?**
Timesheet → check the week → Submit timesheet. (Clock out first; choose an
approver once if you haven't.)

**…submit a week I missed a while ago?**
Timesheet → the arrow back to its month → its week's chip → Submit. Old weeks
have no deadline. Empty weeks can be submitted as "(no hours)".

**…add more hours after I submitted?**
Withdraw submission (while it's still waiting for approval) → add hours →
Submit again. If it was already approved, ask an admin to reopen it.

**…see why my timesheet was rejected, and fix it?**
Tap the red notice on Today → tap the rejected week → read the reason → fix
the entries → Resubmit timesheet.

**…change who approves my timesheets?**
Timesheet → Approver → pick someone else. Weeks waiting for approval move to
them too.

**…see who has my submitted weeks?**
Today → Waiting for approval → each week says who has it and since when.

**…sign in with a different Google account?**
More → Sign out → Sign in with Google → the account chooser appears.

**…use the phone app when it says "This account isn't set up for the app yet"?**
Sign in once on the website (https://sabeel-institute-time-tracker.web.app)
with the same account; that creates it. Then sign in on the phone.

**…report something or someone?**
More → Report a problem → say what or who, and what is wrong → Send. An
administrator replies by email within a day.

**…stop the weekly reminder without losing other notifications?**
More → Notifications → switch off **Weekly submit reminder**.

**…watch how something is done?**
More → Help → pick a film.

**…approve or reject someone's week?** *(managers)*
Approvals → tap the submission → Approve timesheet, or Reject timesheet… and
say what to fix.

**…add hours for someone who forgot?** *(managers)*
Approvals → their submission → Add hours for {name}. Or before they submit:
Reports → the person → the week → Add hours for {name}.

**…create a new activity?** *(managers)*
More → Activities → type its name → Add.

**…get the hours for payroll?** *(managers)*
Reports → Payroll → the month → Download for payroll → Person → Download CSV.

**…get official hours for a grant report?** *(managers)*
Reports → Hours → Change the weeks, choose the activity → Download these
hours → Person and activity.

**…let a new team member in?** *(admins)*
They sign in once with Google → More → People → Approve on their row.

**…make someone a manager / an admin?** *(admins)*
More → People → their name → Role: Manager, or the Admin switch → confirm.

**…disable someone who left?** *(admins)*
More → People → their name → Active off → confirm. Their history stays.

**…fix an already-approved week?** *(admins)*
Open that week → Reopen (admin) → the owner fixes it and resubmits.

---

## Troubleshooting

| What you see | What it means | What to do |
|---|---|---|
| "Update needed" when the app opens | This version of the phone app is too old to keep working | Tap **Open Google Play** (or **Open TestFlight** on an iPhone) and install the update; nothing you recorded is lost |
| "Almost there" screen after signing in | Your account awaits admin approval | Ask your admin; the screen unlocks by itself once approved |
| "Still setting up your account. Try again in a minute." | Your new account is taking longer than usual to be made | Wait a minute and tap **Try again** |
| "Can't sign in" | The address is not an `@oursabeel.com` account | Sign out and sign in with your `@oursabeel.com` Google account |
| "Before you continue" screen | The institute's rules, shown once to every account | Read them and tap **I agree** |
| "Your report was saved but the email did not go out" | The report is kept, but its email failed | Nothing: the administrators will see it; no need to send it again |
| "Choose who approves your hours above, then submit." | No approver chosen yet | Timesheet → Approver → pick one |
| "This week is submitted, so it is closed for new hours" on Today | The current week is locked | Withdraw the submission on Timesheet (or ask an admin to reopen an approved week) |
| "Clock out before you submit this week." | A session is still running | Clock out on Today, then submit |
| "Checking for the latest hours before you can submit…" | The device is offline, or the week is still loading | Reconnect; Submit comes back on its own |
| An entry is shaded red: "Overlaps another entry" | Two entries have overlapping times | Tap one and fix its times; submission unlocks once no entries overlap |
| No push notifications arriving | Permission not granted on this device, or that kind is switched off | Allow notifications when the app asks (or in system settings), and check More → Notifications |
| A red notice about live data at the top of a screen | The app couldn't load live data | Check connectivity; if it persists, tell the developer — it's also auto-reported |
| A week's chip has a red dot | That week was rejected | Tap the red notice on Today → fix → resubmit |

*Manual source: `docs/USER-MANUAL.md` (images in `docs/manual/img/`). PDF:
`docs/USER-MANUAL.pdf`. Update both together when the app changes.*
