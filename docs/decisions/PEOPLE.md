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

### 2. Relationships (one table for coaching and social)

`relationships` (id, from_user, to_user, kind `coach` | `follow`, status
`pending` | `active` | `ended`, scopes text[], created_at, ended_at).

- Coach scopes: `view_training` (summaries, workouts, PRs), `edit_plans`
  (send plans and changes), `message`.
- The friend accepts a coach link and sees its scopes; either side can end it.
  Ending removes access at once; data already on their phone stays theirs.
- The owner does **not** see a person's training by default, even as the
  app's owner. Access is only through granted scopes. Server reads check the
  relationship row, never just "is owner".
- `follow` rows serve the social slices; organisations (a gym with several
  coaches) later add a membership table and reuse `coach` rows.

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
