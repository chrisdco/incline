# Profile: identity page and visibility (accepted 2026-12-08)

Status: **accepted** by the owner 2026-12-08 (visibility defaults §3 and
@handle rules §2 as written). First build shipped: contracts
(`src/contracts/social/`), `supabase/profile.sql` (live), SQLite migration
030, the new Profile tab, Edit profile, Privacy, View as, web `/profile`, and
`get_profile` identity/visibility for MCP and Ask. What's left is in
WORK-QUEUE "People, access and social" (`profile-*` items).

The Profile tab today is a settings-style list: avatar, name, goal, Edit
profile, three stat boxes, then a seven-row "Training" menu. This turns it
into an identity page (Hevy / Instagram shape) that is ready for social, with
the person in control of what others see. It is groundwork for WORK-QUEUE
"People, access and social" step 9 (`social-profiles`); it does not ship
following, a feed of other people, or anything another account can read.

Related: [FRIENDS.md](./FRIENDS.md) (following and who sees what, live), [ACCESS.md](./ACCESS.md) (feature keys `social.*`),
[PEOPLE.md](./PEOPLE.md) (`relationships`, coach scopes),
[PRODUCT-STRATEGY.md §3b](./PRODUCT-STRATEGY.md) (public/private profiles,
per-workout overrides, Focus mode), [CHARACTER.md](./CHARACTER.md) (Tilt),
[design/SYSTEM.md](../design/SYSTEM.md).

## 1. Header

Top to bottom, own view:

| Piece | What | Notes |
|---|---|---|
| Banner | 3:1 strip behind the top of the header | Default: neutral `surface-2` with the incline mark, faint. Or a photo: pick from your own workout/progress photos (Hevy-style grid, reuses the workout-page photo queries) or from the library. |
| Photo | Avatar, 80 px, overlapping the banner | Tap: change; long-press: peek (as today). |
| Display name | `Title` weight | Free text, 1–40 chars, not unique. |
| @handle | Muted, under the name | §2. "Claim your @handle" chip until set. |
| Tilt | 20 px glyph after the name | Mood by meaning (below). Own view only; Off falls back to nothing. |
| Bio | Up to 150 chars, 3 lines | Plain text, links not clickable (abuse). |
| Goal chip | `Chip` with the goal label | Same labels as onboarding. |
| Actions | Edit profile · Share (later) · View as | One outline row; no accent fill. |

**Banner from a photo never exposes the original.** Choosing a workout
photo makes a cropped copy for the banner (`profile-media/<user>/banner.jpg`);
the source photo keeps its own visibility. The picker says "Your banner is
shown to anyone who can see your profile."

**Avatar and banner move to Storage** (not built yet: WORK-QUEUE
`profile-media`; both are device files for now). Today `avatar_url` is a device file
path that syncs as text, so a second phone or the web shows nothing. Both
upload to a private `profile-media` bucket (same blob-queue pattern as
workout photos: SQLite keeps the local file, the queue uploads, the row
stores the storage path). Readers get signed URLs; once `social-profiles`
lands, the read policy follows §3.

**Tilt's mood on the profile** (one pure function in the contract, picked
by meaning, never random): trained today → `happy`; a PR in the last 7 days →
`excited`; streak at risk this week → `concerned`; planned rest day →
`sleep`; otherwise `idle` (blinks and glances as usual). Tapping it shows
the mood word ("celebrating: new bench PR on Tue").

## 2. @handle

| Rule | Decision |
|---|---|
| Characters | `a–z`, `0–9`, `_` and `.`; starts with a letter; no `..`, no trailing `.` |
| Length | 3–20 |
| Case | Stored and shown lowercase; typing `Chris_D` saves `chris_d` |
| Uniqueness | Case-insensitive, unique across all accounts, including handles on hold |
| Reserved | A contract list: route and system words (`admin`, `api`, `app`, `help`, `incline`, `inbox`, `me`, `official`, `profile`, `root`, `settings`, `staff`, `support`, `u`, `www`, …), plus anything starting `incline` |
| Changes | 2 per 14 days. The old handle is **held for 14 days** (nobody else can take it; links to it still resolve to you), then released |
| Required? | No for solo use. Required before the profile can be anything but "only me" (i.e. before turning social on). Suggested from the display name on first edit |
| Shown | Profile header, Edit profile, share card / link, people search, follow requests, and later feed rows and mentions. Never in exports for others or AI output about other people unless they're visible to the reader |

**Stored and synced differently from other profile fields.** The outbox is
last-write-wins and works offline; uniqueness can't be. So a handle is
claimed online through one RPC, `claim_handle(p_handle)` (security definer,
checks the contract rules again, takes a row lock, enforces the change
limit, writes `handles(handle PK, user_id, held_until)` and
`profiles.handle`). On success the phone writes the handle to SQLite through
`mutate()` with no outbox enqueue (the server already has it), and the next
pull confirms it. Offline: the field shows "Needs a connection to claim".
Validation (format, length, reserved) runs in the contract on every surface
first, so most mistakes never reach the server.

## 3. Visibility

### Audiences

Three levels, used for every setting: **Everyone** (any signed-in Incline
account), **Followers** (approved follows), **Only me**. No logged-out public
pages in this step.

Two layers, the stricter one wins:

1. **Account:** Private (default) or Public, as PRODUCT-STRATEGY §3b. Private
   caps every setting at Followers: Everyone acts as Followers, and
   non-followers see only the header (photo, name, @handle, bio) plus
   "Private account · Request to follow". Public lets Everyone settings
   through and turns follow requests into instant follows.
2. **Per section, with per-item overrides** where items exist.

### Sections and defaults

| Section | Default | Per-item override |
|---|---|---|
| Header (photo, name, @handle, banner, bio) | Everyone (always; it's how people find you) | none; the banner photo is a copy (§1) |
| Goal chip | Followers | none |
| Workouts (feed, workout pages, counts) | Followers | each workout: Everyone / Followers / Only me |
| Stats (weekly chart, totals, streak) | Followers | none |
| PRs and pinned lifts | Followers | none |
| Routines (for copy, `share.copy`) | Followers | each routine |
| Workout and progress photos | **Only me** | each photo; sharing a workout never shares its photos unless you tick them |
| Body weight | **Only me** | none |
| Measurements | **Only me** | none |
| Follower / following lists | Followers | none |

Workout notes follow their workout. Weights inside workouts are part of the
workout (no separate "hide weights" in v1; named as a limit below).

### Who isn't governed by this

- **You**, on every surface: app, web, Ask and your own Claude/MCP read
  everything of yours, whatever the settings. A "View as" toggle is a
  preview, not a filter on your data.
- **Coaches** see only what their accepted coach scopes grant
  ([PEOPLE.md](./PEOPLE.md) §2: `view_training` …). Visibility settings
  neither widen nor narrow a coach link; ending the link ends the access.
- **Staff/owner** get no read of others' training from these settings
  (PEOPLE.md: access only through granted scopes).

### What I see vs what others see

Own profile shows everything, with a small lock or people glyph on each
section that isn't Everyone, so you always know what's hidden. **View as**
(header action) switches the page to Followers or Everyone: the same
screen rendered through the same contract with a banner "Viewing as
Followers · Done". Settings → Privacy and Edit profile → "Who sees what"
are the one place to change the table above.

### Where the rules live

`src/contracts/social/visibility.ts` (pure, synced to Deno, imported by web):

- `Audience = 'everyone' | 'followers' | 'only_me'`, `Viewer = 'self' |
  'follower' | 'signed_in'`, `SECTION_KEYS`, `DEFAULT_VISIBILITY`.
- `effectiveAudience(account, section, itemOverride?)` and
  `canSee(viewer, account, section, itemOverride?)`, one truth table, unit-
  tested over every combination.
- `projectProfile(profile, viewer)` returns the profile with hidden sections
  removed (not blanked), so app "View as", web, MCP and Ask all show the
  same thing to the same viewer.
- `src/contracts/social/handle.ts`: `normalizeHandle`, `validateHandle`
  (reasons as codes + copy), `RESERVED_HANDLES`, change-limit constants.

**Server first, app second** (ACCESS.md rule): when `social-profiles`
ships, RLS and the read function call the same rules (as SQL mirroring the
contract, with a test that runs the contract truth table against the
policy). Until then nobody else can read anything, so this step only stores
settings and previews.

### Storage

- `profiles` (+ SQLite `user_profile`): `handle`, `bio`, `banner_path`,
  `avatar_path`, `account_visibility` (`private` | `public`), `visibility`
  (JSON of section → audience; missing keys mean the default), `pinned_lifts`
  (exercise ids, up to 3). All sync through the outbox except `handle`.
- `workout_logs.visibility`, `workout_photos.visibility`,
  `user_templates.visibility`: nullable text, null = section default.
- `handles` table (server only), `claim_handle` RPC.
- Migration is additive and nullable, so current apps keep syncing.

## 4. Body (below the header)

1. **Counts row:** Workouts · Followers · Following. Follow counts are not
   shown until `social.follow` is on for the account; before that the row
   is Workouts · This week · Streak (weeks, from the shared streak rule,
   `trainingStreakWeeks` in the contract, not a second copy).
2. **Weekly chart:** last 12 weeks, segmented Volume / Duration / Sessions,
   the one chart language (bars, older at 45%, this week in accent with its
   value). One grouped SQL query by week, no per-week reads.
3. **Pinned lifts:** up to 3 exercises you choose; each shows best e1RM and
   best set with date. Default until you pick: none, with "Pin your top
   lifts" (never auto-picked for others to see).
4. **Streak strip:** last 12 weeks as small squares (week goal met / partly /
   none), current week outlined. Tap opens Calendar.
5. **Workouts:** your recent workouts as feed cards (the workout-page
   session's card component, newest first, 10 then "See all" → Workouts tab).
   This is WORK-QUEUE step 8 (`feed-mine`) on the profile.

Empty account: header + "Your first workout shows up here" with Tilt
(`idle`), no zero-filled charts.

## 5. The Training menu

Options weighed:

- **A. Keep everything on Profile as an icon grid.** Shorter, recognizable,
  but Profile stays a toolbox and grows with every tool.
- **B. Move each tool to where it's used.** Cleanest IA; risk that people
  lose things they knew were on Profile.
- **C. B, plus one compact icon row on your own Profile.** (Recommended.)

**Recommendation: C.** Each tool gets a real home, and Profile keeps one
row of six labelled icons (own view only, hidden in View as) so muscle
memory still works:

| Tool | Home | Also reached from |
|---|---|---|
| Records | Progress (already a section there) | icon row, PR badges, exercise page |
| Milestones | Progress, next to Records | icon row, milestone toasts |
| Measurements | Progress → Body (with body weight) | icon row |
| Progress photos | Progress → Photos (already there) | icon row, workout photos |
| Calendar | Streak strip tap | icon row, Progress history |
| Calculators | Session: exercise menu "Plates for this weight" and "1RM"; exercise page | icon row |
| Exercises | Workouts tab (already linked there) | Ask, search |

Findability: Settings search gets "On other screens" entries for all seven
(`src/features/settings-search`), the help contract already lists their
routes for Ask (its answers say "Profile → Measurements" etc. and get
rewritten to the new homes in the same PR), and the web command palette already has Measurements,
Exercises and Progress (Records/Milestones/Calendar join it with the web
profile). Custom icons for the row can come later; lucide for now.

## 6. Surfaces (parity)

- **App:** the profile tab, Edit profile (handle, bio, banner, pinned lifts),
  Settings → Privacy (the table in §3), View as.
- **Web:** new `/profile` page with the same header and body, Edit, Privacy
  and View as; banner/avatar via signed URLs.
- **MCP:** `get_profile` gains `handle`, `bio`, `goal`, `account_visibility`
  and the effective visibility table, so Claude can answer "who can see my
  workouts?". Output from `src/contracts/mcp/shape.ts`; version bump.
- **Ask:** the same shape through the Ask profile tool; Ask can explain
  settings and open Settings → Privacy, never change them silently.

## 7. Build order

1. Contracts (`social/visibility.ts`, `social/handle.ts`) + tests + sync.
2. Migration: profile columns, item `visibility` columns, `handles` +
   `claim_handle`, `profile-media` bucket. SQLite migration to match.
3. App: new Profile (header, counts, chart, pinned, streak, workouts, icon
   row), Edit profile fields, banner picker, Privacy screen, View as.
4. Web `/profile` + MCP/Ask shape.
5. Settings search entries; SYSTEM.md "Profile" section updated.

All OTA + edge. No native build: image picking and the photo blob queue
already exist.

## Future limits (named, not built)

- Per-field hiding inside a workout (weights, notes): needs the card to
  render partial workouts; wait for a request.
- Logged-out public web profiles (`incline.app/@handle`): needs rate limits,
  bot rules and OG images; handle rules already allow the URL.
- Verified handles / impersonation reports: ride on `concerns` (step 6).
- Handle history beyond the 14-day hold isn't kept.
- Close friends / custom lists: a fourth audience later; the contract's
  `Audience` union is where it would go.
