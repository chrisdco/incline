# People: profiles, coaching, concerns (accepted 2026-11-30)

How the owner looks after the friends Incline is shared with: give each a
tailored experience, build and adjust their plans without them having to
manage it, and hear about problems in one place. Builds on
[ACCESS.md](./ACCESS.md) (tiers + features) and shares its relationship
model with social ([PRODUCT-STRATEGY.md](./PRODUCT-STRATEGY.md) §3b).

## Why

Handing the app to a friend today means they get everything, alone. The
owner wants to:

- switch features and content per person or per group of people;
- create and modify plans for them, so they just train;
- let them raise concerns that land on the owner's dashboard (web first);
- keep room for later: coach tier, gyms, a public feed, paid coaching.

## The model: five pieces

### 1. Profiles (presets over access)

A profile is a named bundle an account points at: `tier`, `features_on`,
`features_off`, and `defaults` (JSON: Focus mode, hidden tabs or Home cards,
Ask tone, unit hint). Examples: "Owner", "Lifter friend", "Beginner friend".

- `access_profiles` (id, name, tier, features_on, features_off, defaults,
  note), service-only. `account_access.profile_id` points at one.
- Resolution order: profile, then the account's own overrides
  (`features_on` / `features_off` / `ai_multiplier` on `account_access`),
  then global `ai_flags`. One pure function in
  `src/contracts/access/features.ts` (extends `resolveAccess`).
- Editing a profile changes everyone on it; an override changes one person.
- `defaults` are starting values the person can still change on their phone,
  except where a feature key turns a surface off.

**Joining (built 2026-12-15).** Sign-up is Clerk's Invite-only mode, so the
phone has no sign-up form: accounts are made on the web from the invitation
link. The invitation's public metadata holds the profile id and nothing else
(never a tier), and only our server can write it. The first request from an
account with no `account_access` row turns it into one; a failure leaves no row
and tries again next time. Invites live in Clerk, not in a table of ours.
`defaults` keys today: `unit`, `experience`, `showRpe`, `weeklyGoal`,
`restSeconds` (`parseStartingDefaults`); read once, in onboarding.

### 2. Relationships (coaching)

`relationships` (id, from_user, to_user, kind `coach`, status
`pending` | `active` | `ended`, scopes text[], created_at, ended_at).

- Coach scopes: `view_training` (summaries, workouts, PRs), `edit_plans`
  (send plans and changes), `message`, `view_friction` (where they got stuck;
  off by default).
- The friend accepts a coach link and sees its scopes; either side can end it.
  Ending removes access at once; data already on their phone stays theirs.
- The owner does **not** see a person's training by default, even as the
  app's owner. Access is only through granted scopes. Server reads check the
  relationship row, never just "is owner".
- Follows have their own table and rules ([FRIENDS.md](./FRIENDS.md)): both sides can read this one, and a no or a block must not be readable; organisations (a gym with several
  coaches) later add a membership table and reuse `coach` rows.

**Live since 2026-12-17: asking, accepting, sharing and ending**
(`supabase/relationships.sql`, rules in `src/contracts/people/coach.ts`).

- Four scopes: `view_training` (on to start with), `view_friction`,
  `edit_plans` and `message` (each off until switched on). One switch is sent
  at a time, so an older app never removes a scope it doesn't know.
- One coach per person. A second may ask, and can be accepted once the first
  has stopped.
- What a coach reads goes through a list of allowed fields
  (`shapeCoachTraining`), so body weight, notes and steps can't leak when the
  training summary grows. Each read checks the link again.
- The friend answers on the phone or the web. The coach's side is
  Coaching on the web (`coach.others`, the owner's only for now). Both sides write through functions that check who is asking.
- After a no, or after the friend ends it, the coach can't ask again for 7 days.
- Not yet: hiding a single workout from a coach. It needs a synced column, so
  the invite doesn't promise it.

### 3. Plans for others arrive as proposals

Each phone's SQLite is the source of truth and syncs through its outbox, so
the server never writes into someone else's plans (that would race their
offline edits).

- The coach builds or edits a plan (web, app, or Claude via MCP). It is
  stored as a proposal: `coach_proposals` (id, relationship_id, to_user,
  kind `plan_new` | `plan_edit` | `routine_edit` | `progression`, payload
  using the existing plan / template contracts, status, created_at).
- The friend's phone pulls proposals and shows "From Chris: updated Push
  day" with a diff (the routine-changes UI, ROUTINE-CHANGES.md).
- Per relationship toggle, **"Apply Chris's changes automatically"**: the
  phone applies on the next open, through `mutate()` like any local edit,
  and keeps Undo. Default: off (they accept); one tap to turn on.
- Plans the coach made carry `author` credit; the friend may edit them
  freely (then later coach changes arrive as a proposal against their copy).
- `propose_progression_change` (MCP today) becomes one kind of this.

### 4. Concerns (an inbox with context)

- From the app: "Message Chris" (general) and "Report a problem" on a
  workout, exercise, plan or the app itself. Context is attached
  automatically: the object, app version, build, last sync, OS.
- `threads` (id, user_id, coach relationship or `support`, subject,
  context JSON, status `open` | `answered` | `closed`, updated_at) and
  `thread_messages` (thread_id, author_id, body, created_at). RLS: the
  person sees their own threads; coach/staff read via the service function.
- Replies reach the phone as a notification and a thread view. No chat
  beyond this (no attachments, reactions or typing indicators) until needed.
- Concerns without a coach go to `support` (owner/staff).

### 5. People dashboard (web first)

`web/` route for owner/staff, checked server-side, data from one
service-role edge function (`people`), never elevated keys in the browser.

- List: name, profile, status, last sync, AI use (today / week), open
  concerns, plan status (last proposal and whether accepted).
- Person page: change profile or overrides, suspend, resend invite; if
  scopes allow, training summary and plan editor that sends a proposal;
  their threads.
- Mobile gets the same later, starting with the concerns inbox.

## Surface parity

- MCP (Claude as the coach's assistant): `list_people`,
  `get_person_summary` (needs `view_training`), `propose_plan_for` (needs
  `edit_plans`, sends a proposal, never applies). Same shapes from
  `src/contracts/mcp/shape.ts`.
- Ask: a friend can ask "what did Chris change?"; the owner's Ask can use
  the same people tools.
- Web: the dashboard. App: proposals, concerns, profile defaults.

## Where coaching and social meet (proposed 2026-12-10)

A friend you coach may also follow you, be followed by you, block you, or
switch on Focus mode. These rules keep each surface honest about it. Each
is one function in `src/contracts/` with a truth-table test, so app, web,
MCP and Ask answer the same way.

| Situation | Rule |
|---|---|
| Coach who also follows | Two separate grants; neither widens the other. The feed shows only what the follow allows. The person page shows what the coach scopes allow. `canSee` stays social-only; a sibling `coachCan(scopes, read)` decides coach reads. |
| Item set to "Only me" | Hidden from followers. A coach with `view_training` still sees it in training summaries: the friend granted that scope knowingly. The scope screen says "includes workouts marked Only me", and each workout can opt out ("Hide from my coach"). |
| Block | Ends every relationship row between the two (follow both ways, coach) at once. Pending proposals are withdrawn. Threads close but stay readable to each side. Unblocking restores nothing. |
| Coaching ends | Access stops at once. Plans the coach made stay with the friend, still credited ("by Chris"), and become ordinary plans. Pending proposals are withdrawn with a note. Auto-apply switches off. The follow is unchanged. |
| Focus mode | Hides every social surface: feed, counts, reactions, people search. It never hides coaching: proposals, threads and the coach's replies still arrive, because the friend asked for them. |
| Notifications | One budget across plan reminders, coach items and social: at most one push a day that isn't a reply to the friend's own message. Order: coach reply, proposal, plan reminder, social. Social never pushes by default; it goes to the inbox. |
| Inbox | Groups: From your coach · Plan · Friends. Coach items are never batched with social ones. |
| Sharing and copying | Copying a coach-made plan or routine credits both: "by Chris, shared by Sam". A friend can share a coach-made plan only if they own their copy, which they always do once it's applied. |
| Coach signals | Friction counts (abandoned searches, discarded workouts) are coach-only, never social, never shown on the profile, and off unless `view_friction` is granted. |
| "View as" | Adds "as your coach" next to "as a follower" and "as anyone". It shows exactly what each scope reveals. |
| Ask and MCP | People tools go through `coachCan` and `canSee`, never a raw query. Ask can say "Chris changed Push day yesterday" but not "Chris also follows 40 people". |
| Access profiles | `social.*` and `coach.*` feature keys are independent. A beginner friend can have coaching with social off. |
| Export and delete | Export includes relationships, threads, proposals received and plans with their credit. Deleting the account ends every relationship and anonymises the person's messages in others' threads ("Former member"). |

### Screens (owner approved 2026-12-15, then refined)

[people-dark.png](../design/img/people-dark.png),
[people-light.png](../design/img/people-light.png), source
`docs/design/people.html`. The three open rules are settled: the scope wins
over "Only me" (with a per-workout opt-out); body weight, photos and Ask chats
are never shared with a coach; one push a day across everything.

Refined after approval:
- Coach signals get their **own switch, off by default** ("See where you got
  stuck"), instead of riding on `view_training`. New scope: `view_friction`.
- A change to today's workout shows **inside** today's card, not as a second
  card about the same routine. For another day it is its own row.
- The auto-apply switch lives on the coach settings page, not on the review.
- A single change can be left out before applying.
- App version and sync details go only with problem reports to support.

### Tilt here

Tilt explains what the app worked out; it **never speaks for a person** and
never appears inside a message thread between two people.
- Review: one line on the combined effect ("One set less, one lift more.
  About 4 min longer"), computed in a contract, not written by AI.
- People: one line on who is waiting.
- Empty states (no people yet, no messages) and the paused screen (asleep).
- Not beside a message about pain or an injury.

### Threads: build on our own tables (decided 2026-12-15)

**Live since 2026-12-16 for support threads** (a person and Incline):
`supabase/threads.sql`, rules in `src/contracts/people/threads.ts`.
People write through `thread_send` (30 messages an hour); only the `people`
function can reply, list everyone's threads or close one. No client writes to
the tables directly.

- **Our tables, not a chat service.** A hosted one would put a second copy of
  private messages, accounts and deletion elsewhere, and its free tier ends
  as social grows. Revisit only for group chat, typing or presence at scale.
- **v1:** text only, append-only, on opening the thread plus after sending.
  The message is saved on the phone first (outbox) with a client-made id, so
  a retry can't send it twice. Reply → inbox item → later push.
- **Live updates later:** Supabase Realtime, broadcast from a table trigger
  on a private channel, only while a thread is open.
- **Shared, small and separate:** `threads`, `thread_members`,
  `thread_messages`, with a `subject` (type + id). Coach threads, support and
  comments on a post can share them. **Reactions, follows and feed posts are
  not messages**: own tables, so counts and paging stay cheap.
- **Safety before strangers can write to each other:** block, report, a
  rate limit and a review queue (App Store 1.2, Google Play UGC). Invited
  coach and friend pairs need block and report from the first version.
- **Upkeep:** messages are kept until the account is deleted, then go with
  it. `supabase/tests/threads-access.sql` runs the access truth table against
  the real policies and rolls back.

## Ideas to fold in (owner references, X, 2026-12-10)

Repzy, Rivals and the growth table: [REFERENCES.md](../design/REFERENCES.md)
and SPACES.md "How it grows". New ideas are stored there first.

## Decisions taken (owner can revisit)

- Coach changes are proposals; auto-apply is a per-friend opt-in.
- Training visibility only through granted scopes, never blanket.
- Friends see the coach by name ("Chris"), with "Incline support" for
  threads that have no coach.

## Future limits (named, not built)

- Many coaches per person (a gym): needs conflict rules for proposals.
- Paid coaching: tier on the coach side; payouts out of scope.
- Group programs (one plan, many people): a proposal fan-out, same table.
- Attachments in threads (form videos): storage + moderation first.

## Order (all OTA + edge, no native build)

See WORK-QUEUE "People, access and social". Each step is usable alone; a
friend can be onboarded after `access-invites`.
