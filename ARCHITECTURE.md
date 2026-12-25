# Architecture

Training Planner is a client-only React single-page app backed by Firebase.
The browser talks to Firebase Auth and Firestore directly, and access is
enforced by Firestore security rules. Callable Cloud Functions handle the few
writes the client may not make itself: creating orgs, invites and
memberships, and setting the custom claims the rules check.

```mermaid
flowchart LR
  Browser["React SPA<br/>(Vite build)"] -->|sign-in| Auth["Firebase Auth"]
  Browser -->|reads / writes| Firestore["Cloud Firestore"]
  Hosting["Firebase Hosting<br/>+ GitHub Pages"] -->|serves build/| Browser
  Rules["Security rules<br/>(dragonbeat repo)"] -.->|enforce| Firestore
  Browser -->|callables| Functions["Cloud Functions<br/>(australia-southeast1)"]
  Functions -->|members, invites| Firestore
  Functions -->|custom claims| Auth
```

## External interfaces and dependencies

| Dependency | Used for |
| --- | --- |
| Firebase Auth | Email/password and Google sign-in |
| Cloud Firestore | All app data (see [Data model](#data-model)) |
| Cloud Functions | Org, invite and membership management; custom claims (see [Organisations](#organisations)) |
| Firebase Hosting / GitHub Pages | Serving the static build (see [DEPLOYMENT.md](DEPLOYMENT.md)) |
| `@dyordsabuzo/ui-components` | Shared UI library (GitHub Packages, needs `PACKAGES_READ_TOKEN`) |
| `@tanstack/react-query` | Data fetching and caching, persisted to IndexedDB |

**Firestore security rules are not in this repo.** They live in the
[`dragonbeat`](https://github.com/dyordsabuzo/dragonbeat) repo, which also
holds the Regatta app's rules for the same Firebase project
(`training-planner-387200`) and deploys them from CI. Never deploy rules from
here.

## Source layout

| Path | Contents |
| --- | --- |
| `src/context/` | App state providers: auth, settings, content (`SourceDataContext`), the running session (`SessionContext`), user management |
| `src/pages/` | Routed screens: home, training flow (`train/`, `timer/`), history, sharing |
| `src/management/` | Admin "Manage" screens: listings, relationship map, users |
| `src/forms/` | Create/edit forms for exercises, supersets, sessions, plans, users |
| `src/common/` | Pure helpers: Firestore access (`utils.ts`), references (`refs.ts`), plan cycles, stats, caching |
| `src/routes/` | Route table and app shell |
| `functions/` | Callable Cloud Functions for orgs, invites, members and claims |
| `scripts/` | One-off Admin SDK data migrations |

Providers are nested in `src/App.tsx`: Theme → Sidebar → Auth → AppSettings →
Session → SourceData → UserManagement → routes.

## Data model

Content is a hierarchy: **plan → sessions → supersets / exercise groups →
exercises**.

| Collection | Doc | Key fields |
| --- | --- | --- |
| `orgs/{orgId}/exercises` | one per exercise | `name`, `supersets[]`, `alternatives[]`, targets, `bilateral` |
| `orgs/{orgId}/supersets` | one per superset | `name`, `exercises[]`, `sessions[]`, targets |
| `orgs/{orgId}/sessions` | one per session | `name`, `supersets[]`, `groups[]` (inline exercise groups, each with a stable `id`, optional `priority` and `notes`), run settings `lockTargets`, `promptTargets`, `groupRest`, `autoPlayVideo`, share snapshot |
| `orgs/{orgId}/plans` | one per plan | `name`, `sessions[]`, `weeks{}`, cycle settings, `personalisedFor` (client uid, on a personalised copy) |
| `users` | `users/{uid}` | profile and access request |
| `userdata` | `userdata/{uid}` | `inProgress` for a run underway |
| `userdata/{uid}/plans` | `plans/{planId}` | `orgId` of the plan, plus that plan's logged progress |
| `settings` | `settings/app` | admin contact email (the "Contact us" link and the suspended-org notice on Home) |
| `settings` | `settings/platform` | billing guard state: `functionsSuspended`, `costAmount`, `allowedCost` |
| `orgs` | `orgs/{orgId}` | `name`, `code`, `ownerUid`, `status` (`active` / `suspended`), `contentVersion` |
| `orgs/{orgId}/members` | `members/{uid}` | `uid`, `role` (`owner` / `trainer` / `client`), `assignedPlanIds[]`, `trainerUids[]` (clients), `email`, `displayName` |
| `orgs/{orgId}/invites` | `invites/{token}` | `role`, `expiresAt`, `usesLeft` |
| `orgs/{orgId}/publicPlans` | one per public link, id is its token | `planId` (the plan or session it copies), `name`, `open`, `weeks`, `sessions[]`, `alternatives`, `publishedAt`; anyone holding the token can read it, signed out too |
| `orgs/{orgId}/public` | `public/profile` | `name`, `contentVersion`, `status` (set by `suspendOrg`), readable by anyone signed in (for orgs linking to this org's items) |
| `orgs/{orgId}/links` | `links/{linkId}` | `srcOrgId`, `collection`, `srcId`, `linkedAt`, `linkedBy`: a live link to another org's item |
| `orgs/{orgId}/trainingGoals` | one per goal | `name`, `reps`, `sets`, `rest` (each `{kind, min, max, work, rest, note}`), `load` (`{basis, range, note}`), `notes`; members read, trainers write |

All four content collections also carry the sharing fields `visibility`
(`private` / `orgs` / `public`, missing means private), `sharedWithOrgIds[]`
and `sharedWithOrgs[]` (`{id, name, code}`, for display), and, once shared:
`source` (`{orgId, id, mode, copiedAt}` on a copy), `linkCount` (how many
other orgs link to it, kept by Cloud Functions), `archived`, and
`moderation` (`{blocked, reason, at, by}`, set by the platform admin). See
[Sharing library items](#sharing-library-items).

Before orgs, content lived in top-level collections and roles in
`users/{uid}.role` / `plans[]`. `scripts/migrate-orgs.ts` copied it all into
`orgs/default`, and `scripts/cleanup-top-level.ts` removes the old copies
and fields.

### References are ids, the UI uses names

Every reference between content items, and every key in logged progress, is
stored as a **Firestore doc id** (exercise groups use their stable group id).
Renaming an item therefore never breaks a reference or orphans history.

The UI works with names. `src/common/refs.ts` is the single translation
point:

```mermaid
flowchart LR
  FS["Firestore<br/>(id references)"] -->|getFromDB| Cache["Query cache<br/>(stored form)"]
  Cache -->|contentView / userdataView| UI["Screens and forms<br/>(names)"]
  UI -->|toStoredEntity / progressKeys| Save["saveToDB / SessionContext"]
  Save --> FS
```

- `SourceDataContext` reads the stored caches and exposes a name view.
  Content saves go through `toStoredEntity`.
- `SessionContext` writes progress with keys converted by `progressKeys`. Each
  finished run also saves `meta.labels` (id → name), so history can still
  name items that were since deleted.
- Lookups pass unknown values through and also match a name an item used to
  have (`previousNames`), so data saved before the id migration
  (`scripts/migrate-ids.ts`) still reads correctly.

Names stay unique within a collection (`src/common/nameValidation.ts`), which
keeps the mapping exact.

### Progress shape

```
userdata/{uid}
  inProgress { plan, week, session, data, savedAt?, moodBefore? }
userdata/{uid}/plans/{planId}
  orgId               org the plan belongs to (never changes)
  {week}              "Week 1" ... or "Open" for open plans
    {sessionId}
      {unitId}        superset id or exercise-group id
        {exerciseId}
          {set}       { targetRep, targetWeight, ... }
      mood, meta { completedAt, startedAt, labels, incomplete?, skipped?, skippedAt? }
userdata/{uid}/checkins/{YYYY-MM-DD}
  orgId, updatedAt    org it was saved in
  mood?, sleepHours?, sleepQuality?, energy?, soreness?   ratings 1-5
userdata/{uid}/events/{eventId}
  orgId, createdAt    org it was created in (never changes)
  name, weekdays[]    0 = Sun .. 6 = Sat
  startDate, endDate  YYYY-MM-DD, inclusive
  startTime?, location?, notes?
  attendance? { [YYYY-MM-DD]: "attended" | "missed" }
```

`meta.incomplete` marks a run ended early from the between-unit summary
("End session"): the sets logged so far are kept and the run still counts
as done; history shows it as "Incomplete".

"Mark complete" (`completeSession` in `SessionContext`) saves a run with
`meta.completedAt` and no units, for a session trained without logging. No
flag is stored: it counts as done and appears in History and momentum like any
run, its results reading "Nothing was recorded", and it clears an earlier skip.
A fixed plan's week comes from `resolveSessionWeek` when none was chosen.

Starting a session writes nothing. Each finished set updates `inProgress`, and
the pre-session mood is saved with the run, so a session that's started and
abandoned stays To do. Finishing, ending or cancelling a run clears the slot.
If the app closes or crashes first, the slot stays filled and
`UnsavedRunBanner.tsx` (Home and Train, via `unsavedRun.ts`) offers Finished,
Stopped early or Discard. Stopped early saves it with `meta.incomplete`.
Opening an incomplete run from History offers Mark as finished, which removes
that flag (`markRunFinished`).

History (`HistoryPage.tsx`) opens with totals (sessions, last 7 days, time)
over the runs grouped by plan (`HistoryRunList.tsx`, shared with the client
page). Opening a run shows `SessionStats.tsx`: the run's date and totals
(time, sets logged of planned, volume, sets improved), then one card per unit
with each set as a chip of its value, green with ↑ when it beat the same set
last time and dashed when not logged. The Train page's Up next, Home's hero
and these summaries share one style: a primary gradient tile with white chips
and a white Start.

The app opts in to the library's soft style with `UiStyleProvider` in
`src/index.tsx`: rounder surfaces and controls, and pill buttons. Storybook's
`preview.ts` does the same. The profile and ⋮ menus share `menuStyles.ts`.
The ⋮ menu (`EntityActions.tsx`) is portaled with fixed positioning and opens
above its button when there's no room below, so the last row's options stay
on screen.

Home opens on a gradient hero (`HomeHero.tsx`) with the date and a greeting.
For a client it always shows today, whichever day is selected below: the next
session with Start and Complete (`upNext` in `dayAgenda.ts`, also used by the day card so
they can't disagree) or, without one, a single line (all done today, then N
missed to catch up, then rest day). No granted plans means greeting only. Stat
tiles follow: week streak, sessions this week, logged and average mood. Streak
and this week come from `trainingMomentum.ts`, derived from logged runs, so
nothing extra is stored. Weeks run Monday to Sunday, and a current week with
no run yet doesn't break the streak. A coach's hero has the plan, exercise,
user and admin counts instead. Quick actions follow as compact rows, then for
a client the plans as cards tappable as a whole (`PlanProgressCard.tsx`).

Below the hero and check-in, client Home has a day strip (`DayStrip.tsx`, one
week on phones, two from 768px up) with today selected.
Tapping a day fills the card under it (`DayAgendaCard.tsx`) with the plan
sessions whose `date` falls on it and the runs whose `meta.completedAt` does.
`src/common/dayAgenda.ts` derives this from the same data, so nothing extra
is stored; sessions without a date don't appear on the strip. Each day gets
one dot (`dayStatus`), first match wins: amber overdue, primary planned, red
missed (a session only skipped, or an event marked missed), green done. The
card reads top to bottom by what needs doing:

- a progress ring over the day's training and events, and a past day's
  check-in as chips;
- **Training**: what's still to do (Start when due today or overdue; today's
  next session is left out, since the hero shows it), then
  what's done, each with its time and a link to History. A run of a session
  scheduled that day shows once, as its done row;
- **Catch up** (today only): every missed session (dated before today and
  not done), newest first, each with Start and a check button that marks it
  complete. Home has no Undo; the run is deleted in History. More than three start collapsed
  behind Show, with the count still in the heading;
- **Events** (`DayEvents.tsx`, below).

Tapping a training item (its row, or Start here or on the hero) opens the
Train page on that session, passed as router state (plan, session, and the
run's week for done ones): a "Ready" tile with Start session, or View results
and Run again when it has a run. Rows share `AgendaRow.tsx` (icon tile, title, trailing
actions).

The Train page (`SessionPage.tsx`) uses the same style. Plan cards sit at the
top with progress ("3 of 8 weeks done"); choosing one folds the others away
(CSS `grid-rows` transition) and its ✕ clears the choice. Below is the Up
next tile, or a picker with week pills and the sessions split into **To do**
(soonest first, with Today / Overdue chips) and **Completed** (newest first,
three shown until "Show all"). A chosen session becomes a "Ready" gradient
tile. Up next has Complete and Ready has Mark complete; on Train, a banner
offers Undo after a skip or a mark complete. A header Back steps up one level (Ready → list or Up next → plans), and
History has a Back to where it was opened from (Train if opened directly).

A run alternates between the summary page (`SummaryPage.tsx`) and the
exercise screen (`train/ExercisePage.tsx`), both in the same style; the
gradient tile and pill styles are shared from `others/HeroTile.tsx`. Before
the run and between units, the summary shows the next unit as a "First up" /
"Up next" tile listing its exercises. Below it is a compact progress outline
(`SessionProgress` with `compact`: one line per unit, exercises on tap,
finished units folded into "N done · M skipped"). The Start / Next / Finish
button is pinned to the bottom of the screen. On phones, run buttons are
enlarged (`MOBILE_BIG` in `HeroTile.tsx`; Targets START and Complete workout
larger still). On the exercise screen, the
Targets prompt before each exercise's first set sets weight, reps (or
distance) and the unit's sets. Tapping "Set N of M" changes the sets
mid-unit, but never below the set in progress. These changes last for the
run only. Next to that badge, one bar per set shows sets done, the set in
progress and sets to go. A unit with no sets set runs as 3 (`setsOrDefault`).
Skip exercise, Skip group and Cancel session sit in one row of
pills. On phones the bottom menu is hidden during a run and opened from a menu
button at the top right, so nothing floats over these bottom actions.

Exercise groups can be flagged **priority** in Manage. Groups run in session
order, so optional groups can sit between priority ones. When any group is
priority and the next unit is optional with priority groups still ahead, the
summary offers **Skip <group> (optional)** (shown as skipped). Once the last
priority group is done and optional ones remain, the summary offers
**Complete workout** (saved as a normal completed run, the remaining groups
shown as skipped) or **Continue optional groups**. A warm-up group (name
matching `isWarmup`) with more than 4 exercises opens `WarmupPickPrompt` at
its start: do 4 random exercises (`pickRandom`, with Reshuffle) or the full
list. The pick lasts for the run only.

A group's optional **notes** (added via "Add notes" in the group editor) are
passed through `resolveSession` as `unit.notes`; during a run a Notes button
beside the tempo badge opens them in a modal.

**Bilateral exercises.** An exercise marked `bilateral` (Manage → exercise
form) is done left then right, with the unit's target split across the two
sides: 10 reps runs as 5 a side (`perSide` rounds up, so 9 is 5 a side). It
applies to reps, time and distance, in groups and supersets. `splitsSides`
decides it: a bilateral exercise in a unit not already marked "Left & right".
A group's "Left & right" toggle means the full target on each side, so it
wins and nothing is halved. The run shows the per-side value and turns an
edit back into the combined target. Logged sets keep the combined target, so
history totals stay right. The session preview shows a "5 reps / side" chip.

**Session run settings** (session form):

- **Rest between groups** (`groupRest`, seconds, 0 = off). When a unit is
  finished, the summary becomes a rest screen: "<group> finished", a
  countdown, the next group's card and **Skip rest · start <next>**. When the
  countdown ends, the next unit starts. It's skipped after the last unit,
  while the priority prompt waits for a choice, and in public runs.
- **Auto-play exercise videos** (`autoPlayVideo`). See the video
  mini-player below.
- **Lock targets** (`lockTargets`). Weight, sets, reps, time and distance
  are shown but can't be changed. The set badge isn't tappable. Skipping and
  alternatives still work. A zero weight shows as **BODYWEIGHT**. Public
  runs (`limitedRun`) are always locked.
- **Prompt for targets** (`promptTargets`, off by default). Only offered
  while targets aren't locked, and saved as false otherwise. When on, the
  **TARGETS** popup (`TargetWeightPrompt`: weight, plus reps or distance)
  opens at the start of each exercise in a group. Warm-up, time-based and
  unmeasured groups skip it.

`ExercisePage` reads these from `sourceData.sessions[sessionData.session]`
when it renders, so a change applies to a run already in progress.

A run's units and targets are resolved (`resolveSession`) when the session
is picked. Until the run starts, they're resolved again whenever library
content changes. That covers Train's picker and ready screen
(`SessionPage.tsx`) and Simulate's ready screen (`SimulateSessionPage.tsx`),
so an edited superset's reps or sets show up without picking the session
again. Once a run starts, it keeps the targets it began with. Units take
their own reps and sets when set, then the plan week's, then 1 rep / 3 sets.
An exercise's own Target Rep and Target Set aren't used in runs.

**Exercise page walkthrough.** `ExerciseTour.tsx` uses `SpotlightTour.tsx`,
a reusable tour built here with no extra library. It dims the page and
highlights one part at a time with a tip card: Skip tour, Back, Next / Got
it, the arrow keys and Escape. Parts are tagged with `data-tour` attributes
(progress, groups, sets, exercise, video, notes, sides, targets, action,
skip, help). A step is left out when its part isn't on screen, e.g. no video
or not left/right. Tips adapt to time-based units, locked targets and public
runs. It opens by itself the first time the exercise page is clear: no
targets prompt, warm-up pick or rest. That first run is remembered per
device in `localStorage` (`tp.exerciseTourSeen.v1`). The header's **?**
button replays it anytime.

**Video mini-player.** **Watch video** opens the exercise's video in a
floating panel (`VideoPanel.tsx`) docked bottom-right, so targets and Done
stay usable. It can move to the top, open in a new tab or close. Links
`videoEmbed.ts` can embed play in the panel: YouTube (privacy-enhanced
domain), Vimeo and direct .mp4/.webm/.mov files. Other links open in a new
tab as before. With **Auto-play exercise videos** on, the panel opens muted
as each exercise comes up. Browsers only allow auto-play when muted.

Timers (`components/others/Timer.tsx`) draw their own SVG ring and avoid
waking the phone every frame, to save battery. JavaScript wakes once per
second for the digits and cues. The ring drains through a CSS animation
(`ring-drain` in `tailwind.config.js`) and steps once a second under reduced
motion. A timer that runs out plays a synthesised whistle
(`playWhistleSound`), queued with the voice clips so the next announcement
plays after it rather than over it. Decorative pulses and bounces run a few
times and then stop (`pulse-hint`, `bounce-hint`). They aren't infinite.

Tapping Start on a time-based exercise first runs a 5-second **GET READY**
countdown (`GET_READY_SECONDS` in `ExerciseDetails.tsx`) with a beep each
second. Its end whistle is the "go" cue for the exercise timer. The right
side of a left/right exercise skips it, as the switch-sides countdown
already leads in.

Manage (`ListingPage.tsx`) is a setup view: plan cards show sessions, dates
and Optional, never a client's done/skipped/overdue. That progress appears
only on the user's own Home, Train and History. `ManageHero.tsx` is its section
nav, with counts from `setupSummary.ts` that match the list headers. The unused
hint links to `/manage/exercises?unused=1`, and the list reads that filter from
the URL. Lists render as `AgendaRow`s; the table view is desktop-only.

In the session form, each superset and each group exercise is shown as a
pill (`OpenItemPill.tsx`, through the lists' `renderItem`, ui-components
0.1.18+). The superset form does the same for its exercises. Tapping a pill
opens that item's own form on top. This stacks up to session → superset →
exercise. Closing it, or pressing Escape, closes only the top form and
returns to the one below with its edits intact. A rename saved there updates
the parent's reference (`onSaved`). Items linked from another org stay plain
text.

Exercise lists work the same way: session group exercises
(`SessionGroupEditor.tsx`), plus a superset's exercises and an exercise's
alternatives (both `ExercisePicker.tsx`). Each is a searchable dropdown,
then the reorderable list. When a search
matches nothing, the dropdown offers **Create new exercise**. That opens
the add-exercise form on top, pre-filled with the search text, and adds the
new exercise to the list. The search box (and so creating from the list)
only appears with more than 7 options. With fewer, exercises are created in
Manage → Exercises.

Existing supersets and exercises autosave like sessions (`useAutosave.ts`).
They save 800ms after the last change, and on Done, close, unmount or the
page being hidden. **Done** replaces Save/Cancel. A taken name shows its
error and blocks saving and closing. Text left in the tag box is added on
Done or close. Exercise names are stored sentence-cased; the field keeps
what was typed. New items still wait for Save.

The session form's **Simulate** button (beside Done, once the session is saved)
saves pending edits, closes the form and opens
`/training-planner/manage/simulate/:sessionName`, the same as Simulate in the
session's ⋮ menu.

The session form (`SessionForm.tsx`) saves an existing session on its own, 800ms
after the last change and straight away on close, unmount or the page being
hidden. There's no revert: Done just closes. It writes only what changed, and
nothing while the form is invalid. New sessions and clones wait for Save; the
modal then stays open as the new session's edit form and autosaves from there. Its
Plans field edits the plans' own `sessions[]` (`setSessionPlans`), one batch of
array operations by session id, so a rename or a stale cached plan can't undo
another edit. Plan changes reach assigned clients as soon as they save.

Clients can add their own regular events (e.g. on-water training every
Tue/Thu) from the Events section's "+ Add" (`RecurringEventForm.tsx`,
validated with Zod in `src/common/recurringEvents.ts`). An event shows on each
matching weekday in its date range. On today or a past day the client marks
it attended (✓) or missed (✕), and Undo clears it; an unconfirmed one on a
past day makes that day overdue on the strip, today's counts as planned and
a missed one marks the day missed.
The strip shows for a client with plans or with events. A client in an org
with neither still gets the card, with just the Events section and its add
button. In "View as" the section is read-only.

A session can be marked optional (`optional: true`, set in the session form,
off by default). It shows only on its date, labelled "Optional", and is never
overdue or missed: `sessionDueStatus` skips it, and once its date passes Up
next on the Train page moves past it (`isLapsedOptional`).

Above the strip sits an optional daily check-in (`DailyCheckInCard.tsx`), a
slim row that expands into the questions when tapped:
mood, hours slept, sleep quality, energy and soreness, all optional, validated
with Zod (`src/common/checkins.ts`). Only today's can be edited. The client
page shows the last 14 days to the client's assigned trainers
(`members.trainerUids`), with warnings from `readinessFlags` (short on sleep,
low energy, very sore over the last 3 days). The dragonbeat rules let nobody
else read them, not even org owners, and an assigned trainer's list query
must filter on `orgId`.

Each plan's progress is its own doc, tagged with its org, so a trainer can
read a client's progress for their org only. The app reads the active org's
plan docs (`where orgId ==`) and `assembleUserdata` (`refs.ts`) joins them
with `inProgress` into the single-doc shape the screens use. Before Phase 3a
all of this lived in `userdata/{uid}`; `scripts/split-userdata.ts` moved it.

## Access model

Everything is scoped to the user's **active org** (see
[Organisations](#organisations)). In the UI, an owner or trainer of the
active org has the `admin` role and a client has `user`
(`AuthContext.tsx`, from `useOrgMembership.ts`).

- Members of the org can read its exercises, supersets and sessions.
- Trainers see every plan. Clients query plans by `documentId() in` their
  member doc's `assignedPlanIds`.
- A user reads and writes only their own progress. A new plan doc must be
  tagged with an org they belong to, and its `orgId` can't change.
- Owners and trainers of an org can read (never write) their clients' plan
  docs tagged with that org. A list must filter on `orgId`. The root
  `userdata/{uid}` (`inProgress`) stays private to the user and the platform
  admin.
- Recurring events follow the same rule as plan docs: only the user writes
  them (tagged with an org they belong to, `orgId` fixed), and trainers of
  that org read them with an `orgId` filter.
- "View as" shows the app as a member sees it, read-only. It uses the same
  per-org progress read, so it works for any trainer of the org.
- Trainers write content. Roles and plan assignments change only through
  Cloud Functions. App settings are for the platform admin.
- Content shared beyond the org is read-only to others: public items to
  anyone signed in, `orgs` items to every member of the listed orgs.
- Only Cloud Functions change `moderation`, and an item with
  `moderation.blocked` can't be made public.
- An item other orgs link to (`linkCount > 0`) can't be deleted, only
  archived, and only Cloud Functions change `linkCount`. Members read their
  org's `links`; only Cloud Functions write them. Any signed-in user reads an
  org's `public/profile`, and its trainers bump only its `contentVersion`.
- **Public links** (`PublicPlanActions.tsx`, the ⋮ menu on plans and sessions)
  publish a copy to `orgs/{orgId}/publicPlans/{token}` and open at
  `/training-planner/public/{orgId}/{token}` without signing in
  (`PublicPlanPage.tsx`). `buildPublicPlan` copies only listed workout fields;
  a session is published as a one-session open plan. The copy is
  rebuilt about 2 seconds after a trainer's content edit (`syncPublicPlans`,
  from `SourceDataContext`), or by hand with Update public link. Stop public
  access or deleting the source removes it. The rules allow `get` to anyone but `list` and writes only to
  trainers, so the token is the access. Runs use the normal workout screens
  with `limitedRun`: a plain Rest screen the visitor times themselves replaces
  the rest timer, targets are read-only, skipping and mood check-ins are off,
  and nothing is saved. Items personalised for one client can't be published.
- A shared session (`isShareable`) opens without signing in, through its
  self-contained `sharedSnapshot`. Share links are
  `/training-planner/share/{orgId}/{sessionId}`. Older links without an org
  id open from `orgs/default`.

### Organisations

Each user's ID token carries a custom claim `orgs: {[orgId]: role}` (and
`superAdmin` for platform admins). Only `functions/src/claims.ts` sets it,
rebuilding it from the user's member docs whenever a membership changes.
Suspended orgs are left out. The app reads the claim on sign-in, refreshing
the token once if it has no orgs yet. It remembers the active org on the
device, and the profile menu offers a switcher when there is more than one.
Home also shows which org's plans are on screen, with one-tap buttons for
the others.

A suspended org drops out of its members' claims. The app compares the claim
with the roles it remembered on the device: an org that disappeared and whose
`public/profile.status` is `suspended` is remembered too, and Home shows
"<Org> is suspended" with the admin contact email until it's active again
(`src/context/suspendedOrgs.ts`).

The **Platform** page (`/training-planner/platform`, in the profile menu) is
for super admins, whatever their role in the active org, and isn't hidden by
preview or "View as". Its Organisations tab lists every org (`listOrgs`) with
member and item counts, and suspends or reactivates them. Its Requests tab
lists accounts that asked for access (`users` where `accessRequested`), to
dismiss or add to any active org with a role. Its Marketplace tab lists every
public item and every blocked one (`listMarketplace`, paged), to block (with
a reason) or unblock. Blocking makes the item private and keeps it out of the
marketplace until it's unblocked; who it's shared with stays as it was. The
org sees "Blocked from marketplace" on the item, and Visibility offers no
Public. Sharing a session or plan publicly with its dependencies leaves a
blocked dependency as it was. Its Settings tab
edits the admin contact email.
Under `orgs/{orgId}`:

How people get into an org:

- **Trainers** start their own from Home ("Start my organisation", which
  calls `createOrg`). Anyone signed in who isn't in an org sees it.
  Trainers and owners already in an org use **New organisation** in the
  account menu (same form, in a popup) and are switched to the new org.
- **Clients and trainers** join through an invite link (with a QR code) made
  on the Clients screen: `/training-planner/join/{orgId}/{token}`
  (`acceptInvite`). Trainers can invite clients; only the owner invites
  trainers.
  A link opened while signed out is remembered, and Home returns to it
  after sign-in or sign-up.
- **The platform admin** adds an existing account that asked for access to
  any active org (`addMember`, from Platform → Requests).

Rules under `orgs/{orgId}`:

- Members read exercises, supersets and sessions. Owners and trainers write them.
- Clients read only the plans in their member doc's `assignedPlanIds`.
- Members and invites are written only by Cloud Functions. Owners change
  roles and assign trainers to clients. Trainers invite clients and assign
  plans. Anyone signed in can create an org.

| Callable | Who | Does |
| --- | --- | --- |
| `createOrg` | any signed-in user | creates an org, caller becomes `owner` |
| `findOrgByCode` | owner or trainer of any org | `{id, name, code}` of the active org with that code, to share with it |
| `listLibrary` | owner, trainer | items shared with the org, or public ones, with their owner org's name |
| `copyToOrg` | owner, trainer of the target org | copies a shared item and everything it uses into the org |
| `linkToOrg` | owner, trainer of the target org | links a shared exercise, superset or session, and everything it uses |
| `convertLinkToCopy` | owner, trainer | replaces a link (and links to what it uses) with copies under the same ids |
| `unlink` | owner, trainer | removes a link that nothing in the org uses |
| `createInvite` | owner (any role), trainer (`client` only) | invite token (expiry, max uses) |
| `acceptInvite` | any signed-in user | joins the org with the invite's role |
| `addMember` | owner, or super admin | adds an existing account as `trainer` or `client` (Clients screen, Platform → Requests); refused for suspended orgs |
| `setMemberRole` | owner | `trainer` ↔ `client` |
| `removeMember` | owner, or the member themselves | removes the membership |
| `setAssignedPlans` | owner, trainer | sets a member's `assignedPlanIds` |
| `setClientTrainers` | owner | sets a client's `trainerUids` (each must be a trainer or the owner) |
| `listOrgs` | super admin | every org (up to 200) with owner email, members by role, items per collection, public items and links |
| `listMarketplace` | super admin | every public item (paged, suspended orgs' included) and every blocked one, with owner names |
| `moderateItem` | super admin | blocks an item from the marketplace (private, with a reason) or unblocks it |
| `listPublicCatalog` | anyone, signed out too | public sessions and plans for the landing page, with owner names and counts (cached ~5 min) |
| `getPublicPreview` | anyone, signed out too | one public session or plan, trimmed to names and targets |
| `suspendOrg` | super admin | suspends or reactivates an org, and writes the status to its public profile |

`billingGuard` isn't callable. It runs on Cloud Billing budget notifications
and closes the callables to the public once the project starts costing
money (see [DEPLOYMENT.md](DEPLOYMENT.md#cost-controls)). The app reads
`settings/platform.functionsSuspended` and shows "temporarily unavailable"
on the Clients screen instead of calling them.

### Trainers managing clients

- **Clients screen** (`/training-planner/admin`, `UserListing.tsx`): the
  active org's roster, filtered to Clients (optionally "My clients", from
  `trainerUids`), Trainers or All. Edit changes role, plans and, for the
  owner, a client's trainers (`UserForm.tsx`).
- **Client page** (`/training-planner/admin/clients/{uid}`,
  `ClientDetailPage.tsx`): assigned plans with progress (done and overdue
  sessions for open plans, completed sessions otherwise), recent sessions
  (`HistoryRunList.tsx`, read-only) and a "View as" shortcut. Progress comes
  from `useClientUserdata` (`SourceDataContext.tsx`), which shares the cache
  with "View as".
- **Personalise** (client page): copies an assigned plan and its sessions
  for that client (`personalisePlan` in `cloneEntity.ts`, saved by
  `SourceDataContext`), names them "… (Client)", tags the plan copy with
  `personalisedFor`, and assigns it in place of the original. Supersets and
  exercises stay shared. Sessions already logged stay with the original plan.
- Assigning trainers only labels the roster. Every trainer of the org can see
  every client.

### Sharing library items

Phase 4a of the multi-tenant plan: an item's owners and trainers choose who
else can see it, from **Visibility…** in its ⋮ menu (`VisibilityModal.tsx`,
via `EntityActions`). Shared items show a globe (public) or group icon.

- **Private** (default): only the org.
- **Specific orgs**: added by their org code (`findOrgByCode`). There is no
  directory of orgs.
- **Public**: any signed-in user, for the marketplace.
- "Also share the N items it uses" applies the same setting to everything the
  item depends on (`dependenciesOf` in `refs.ts`: plan → sessions →
  supersets and group exercises → exercises → alternatives). A dependency's
  access is only ever widened (`widenSharing` in `common/sharing.ts`).
- `setSharing` (`SourceDataContext`) writes only the sharing fields, in one
  batch, and bumps the org's `contentVersion`.
- A plan personalised for a client (`personalisedFor`) is never shared. The
  menu hides the action and the rules reject it.
- Rules (dragonbeat `tpSharedRead` / `tpValidSharing`) allow direct reads of
  shared items and the collection-group "marketplace" query
  (`visibility == "public"`). They can't prove a "shared with my orgs" list
  query, so the Library lists come from a Cloud Function (below).
- The public share page (`isShareable`) is separate and unchanged.

### Library and copying

**Manage → Library** (`LibraryBrowser.tsx`) has two views: **Shared with
me** and **Marketplace** (public). Both come from `listLibrary`, which runs
the collection-group queries server-side and adds each owner org's name,
since other orgs' docs aren't readable from the app. You can search by name,
tag or org, and filter by type.

**Copy to my org** calls `copyToOrg` (`functions/src/library.ts`, with pure
helpers in `functions/src/sharing.ts`):

- It copies the item and everything it uses, including dependencies the
  owner left private, because the item is unusable without them.
- Each copy gets the id `x_{srcOrgId}_{srcId}` (`copyId`), so copying again
  reuses what an earlier copy created instead of duplicating it.
- References are remapped to the copies, and references to deleted items
  are dropped. Back-links (`exercise.supersets`, `superset.sessions`) are
  kept only within the copied set. An item copied earlier gains back-links
  to the new copies that use it.
- Share and history fields (`visibility`, `isShareable`, `sharedSnapshot`,
  `previousNames`, `personalisedFor`, ...) are stripped. Each copy records
  `source: {orgId, id, mode: "copy", copiedAt}`.
- A name the org already uses becomes "… (copy)".
- It writes everything in one batch and bumps the org's `contentVersion`.
  The app then refetches its content (`reloadContent`).
- Editing a copy never touches the original.

### Live links

**Link** in the Library (`linkToOrg`) uses another org's exercise, superset
or session read-only, following its owner's edits. Plans can only be copied,
because clients are assigned plans by id.

- Linking an item links everything it uses too. Each linked item gets a
  link doc `orgs/{orgId}/links/{linkId}`, and its source item's `linkCount`
  goes up. The link id is the id a copy would get (`copyId`), and the org's
  own sessions and plans reference that id.
- Everything it uses must be shared with the org, because its members (and
  their clients) read the items directly from the owner's org. Otherwise the
  call names what's missing: "Ask Org A to also share: …".
- **In the app** (`SourceDataContext`): the org's links are loaded with its
  content. For each source org, the app reads its `public/profile`, then
  each linked doc (rules can't prove a shared list query). The result is
  cached under the profile's `contentVersion`, so linked items are re-read
  only after their owner edits something. `withLinked` (`refs.ts`) merges
  them into the org's collections under their link ids, named "Squat · Org A"
  and marked `linked: {orgId, ownerName, srcId, name}`. References to items
  the org hasn't linked are dropped. Resolvers, pickers and progress keys
  then work unchanged.
- Linked items are read-only. They don't open a form, and their ⋮ menu
  (`EntityActions`, `LinkedItemModal.tsx`) has Details, **Convert to copy**
  and **Unlink**. `save` refuses them, and the back-link updates skip them.
- **Convert to copy** (`convertLinkToCopy`) copies the item and everything it
  uses under the link ids, so sessions, plans and clients' progress (keyed
  by id) don't change. The copied items' links are removed.
- **Unlink** is refused while any of the org's own items, or another linked
  item, still uses it.
- **For the owner:** an item other orgs link to shows "Used by N orgs".
  Deleting it archives it instead (`archived: true`). Archived items are
  hidden from the owner's listings (`isListed` in `common/sharing.ts`) and
  the Library, but keep working for the orgs linking them.
- Every content change bumps both `orgs/{orgId}.contentVersion` and
  `public/profile.contentVersion` (`markContentChanged`, and
  `bumpContentVersion` in the functions). Link changes bump the owner's too,
  so its link counts stay current.

### Landing page

Signed out, `/` is the landing page (`src/pages/landing/`); signed in, it's
Home. `/login` and `/signup` show the same page with that tab of the auth
panel open, and protected routes send signed-out visitors to `/`. It has no
menus (`isChromelessRoute` in `src/routes/authRoutes.ts`).

- From `lg` up, the hero sits beside the Log in / Sign up panel. Below
  that, the hero fills the screen and a bottom CTA slides the panel in.
- The hero shows public sessions and plans (`listPublicCatalog`): public,
  not archived, blocked or personalised, from active orgs. A card opens a
  preview (`getPublicPreview`) with a "Sign up to use" button. If the owner
  also published a public link, the preview offers "Start workout", which
  opens that link to run it signed out.
- Both callables read with the Admin SDK and send only the fields picked in
  `functions/src/publicCatalog.ts`: names, tags, counts, sets/reps/time/
  distance and week targets.

Signed in, Home shows the same catalog (`HomePublicWorkouts.tsx`) without
sign-up buttons; a preview without a public link is preview only. Items
the user can already open in the active org are left out: the org's own
(as loaded for this user, so a client only skips what's assigned), and
items linked or copied into it. Other orgs the user belongs to aren't
checked.

### Training guide

Manage → **Guide** (`src/management/TrainingGuidePage.tsx`) is a per-org
reference matrix of training variables by goal (e.g. muscular endurance:
reps 12+, sets 2–3, ≤ 67% 1RM, rest ≤ 30 s). Trainers add, edit and delete
goals; validation is the Zod schema in `src/common/trainingGoals.ts`.

- Reps, sets and rest are a minimum, a range, a maximum or a note; rest can
  also be a work:rest ratio. Load is measured as % of 1RM, % of HRMax
  (each with the same range choice, or a note), bodyweight at max effort,
  or a note.
- The guide is reference only: a **Training guide** link in the exercise
  group editor and the superset form opens it read-only
  (`src/components/guide/`); nothing is applied to targets. The link is
  hidden while the org has no goals.
- Rules for `orgs/{orgId}/trainingGoals` live in dragonbeat.

## Caching and offline use

- React Query keeps fetched data in IndexedDB for up to 7 days
  (`src/common/queryCache.ts`), so the app opens instantly and works offline.
- Content queries are keyed by org (`["sourceData", collection, orgId, ...]`)
  and never go stale on their own. Each trainer edit writes a new
  `orgs/{orgId}.contentVersion`, and clients refetch that org's content only
  when the value changes. This costs no extra reads, since the org doc is
  read at startup anyway.
- Links are org content (`["sourceData", "links", orgId]`). Linked items are
  cached per source org under its public `contentVersion`
  (`["linked", srcOrgId, version, linkIds]`), and its profile is rechecked
  every 5 minutes.
- Progress is keyed by user and org (`["sourceData", "userdata", uid, orgId]`)
  and refetches every time the app opens, so an unfinished workout is found;
  switching org shows that org's progress only.
- Firestore keeps its own cache in IndexedDB (`persistentLocalCache` in
  `firebase.ts`), so sets logged with no signal survive the app closing and
  are sent the next time it opens online. Clearing the React Query cache on
  sign-out doesn't clear this one.
- The last known memberships are kept in localStorage, so a cold start
  offline still opens the right org's cached content.
- The cache is cleared on sign-out. Bump `CACHE_BUSTER` whenever the cached
  data's shape changes.
