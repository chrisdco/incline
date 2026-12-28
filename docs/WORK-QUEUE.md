# Work queue — the only pickup list

> **GitHub milestones P0–P4 are the source of truth** for *what* is open
> (~105 open issues). This file is the *grouping + order + rules* so a
> pickup from any milestone still lands in a PR-sized slice with a known
> verification story. State lives in [HANDOFF.md](./HANDOFF.md).
>
> Replaces `REVIEW-BATCHES.md` (batches A–J), `AUDIT-2026-09.md` (84-item
> source critique, archived with its detail at
> [`archive/AUDIT-2026-09.md`](./archive/AUDIT-2026-09.md)), and the agent
> slices from `archive/SPRINT-2026-08.md`. Nothing was dropped: resolved
> audit decisions are kept at the bottom under “Resolved — no action”.

Feature ranking follows [decisions/PRODUCT-STRATEGY.md](./decisions/PRODUCT-STRATEGY.md) (how Incline beats incumbents and AI-first entrants).

Solo-dev rule: no parent issues. The project board (#2) is an optional view,
not a second tracker — milestones stay canonical. Batches are PR-sized: same
files, one verification story each. **Pick top-down (A → J).**

Deferred verification (Tier 3, later): Maestro E2E on an emulator in CI
(user flows plus kill-and-resume). Unit tests stay local-fast
(`pnpm test`); integration tests (`*.integration.test.ts`) run via
`pnpm run test:integration` in CI only. Hardware behaviors (haptics,
notifications, camera) stay manual gym-smoke.

## Test week: what is open and what is fixed (from 2027-01-04)

One list for everything found while getting ready and during the week. No new
features until it is over, unless the owner asks.

**Fixed**
- [x] A new install felt stuck: Finish and taps waited while the exercise
  library was saved line by line, and every open screen reloaded meanwhile.
  This is also why the tap-throughs failed.
- [x] A workout left open past the 4-week line changed its target after the
  weights were filled in.
- [x] "Tired" was forgotten when a workout ran past midnight, so its targets
  went up halfway.
- [x] The keyboard covered the row being typed in on Android.
- [x] A finished exercise you opened could not be closed again.
- [x] Home's recent workouts are full cards again; routine rows say less.

**Open**
- [ ] Days at the top of Home: keep, move or replace. Waits for the owner's reference.
- [ ] A number pad of our own (next set, plates): decide after the week.
- [ ] Exercise filters: look at how other apps do it, after the week.
- [ ] Notifications: one plan for who sends what, and when, before push is switched on.
- [ ] Redeploy `ai-chat`, `incline-mcp`, `ai-task` together with the next phone update.
- [ ] Before the week: feature switches, speed on the A33, security report, daily checklist.

## Now: finish, then one pass at a time (owner, 2026-12-22)

In this order; nothing new starts before 1 is done. Tick a line in the PR
that finishes it.

1. **Finish what is open**
   - [x] Training rules (#543) and widgets (#542) merged; `incline-mcp` and `people` redeployed.
   - [x] Progress (one number, the running week against the same days last week)
     and workout summary (best result first, short sessions not compared).
   - [x] Design pass: every app screen in `design/history/screens.json`, Tilt, and the web.
     - [x] Light mode: exercise pictures are drawn in the text color.
     - Coach plan screens: not photographed yet, they need a second person
       (`coach-screens-shots`).
     Picks from the owner's references ([REFERENCES.md](design/REFERENCES.md)):
     - [x] Workouts list: routine row with muscle picture, last done and play (Nodge).
     - [x] Logging: exercise name and "Set 2 of 3" stay in view; a finished
       exercise folds to the sets you did (Rilke). Its next target is only
       known once the workout is saved, so that stays on the summary.
     - [x] Web routines list: "last done" and usual time on each row, same words as the app.
     - [x] Home, app and web: today's workout as one sentence (Fold), without
       chips: the title and the picture already open the workout.
     - [x] Web: Tilt peeks over search and Ask (arene).
     - `nodge-steps`: "2,760 to go" wording for steps, a square per plan day.
     - Every pass is kept with before and after pictures, what moved where and
       how to undo it: [design/history](design/history/README.md).
2. **Checks that save time**
   - [x] `pnpm build:emulator -- --js-only`: new app code in the last APK, no full build.
   - [ ] `dev-app`: live development app, so an edit shows in seconds.
   - [ ] `replay-check`: made-up lifters (beginner, back from a break, trains to
     failure) as a test; a rule change shows which suggestions and warnings moved.
   - [ ] `order-check`: trial of TLA-ts on the sync queue: "a saved set is never
     lost", in any order of events. Keep it only if it finds something real.
   - [x] `flows`: [docs/flows](flows/README.md), every flow and case with its proof; `pnpm walk` taps the real
     screens in a browser (log, add an exercise, finish, reopen halfway and more), before a phone update.
   - [ ] `maestro-few`: the same on an emulator, for what a browser cannot show: keyboard, alerts, native sheets.
3. [ ] **One week as the user** (`pnpm flows phone` prints what only a phone can show): start, log, add, skip, finish, summary, next day.
   Look on a device for what the design pass changed but nobody has seen running (`design-unseen`): Home after
   training ("Done for today", then the next session), Tilt's flag on a finished plan, Tilt's pencil while a plan
   is drafted, Ask in light mode.
4. [ ] **Advice**: every tip, warning and insight: true, useful, worth its space?
   Built on [TRAINING-RULES.md](decisions/TRAINING-RULES.md).
5. [ ] **Phone speed**: app start, opening a workout, long lists; measured.
6. [ ] **Security and privacy**, before other people join.

Then the arc below continues (coach plans, feed, profiles).

Also open:
- `smaller-apk` (from #404): `useLegacyPackaging` for a smaller download, with
  Build 4. The rest of #404 is already on main.
- `mcp-config`: add `incline-mcp` and `send-push` with `verify_jwt = false` to
  `supabase/config.toml`, so a plain deploy can't change how they check logins.
- `duplicate-lifts`: lookalike exercises keep separate histories; offer to merge.
- `exercise-names`: other names and languages from MoveKit's open data
  (CC BY 4.0, credit needed), for search and `duplicate-lifts`.
- `voice-cues`: optional spoken cues with the phone's own voice; Caramel-2 clips
  as a later trial.
- `equipment-stills`: trial of Gym3D stills in our colours.

## Next arc: plans that pull you in, then friends, then social (owner, 2026-12-10)

Order agreed with the owner. Worked in one session, one slice at a time
(parallel sessions cost more and fought over the emulator). Each line is a
PR unless marked.

**A. Plans** ([decisions/PLANS.md](./decisions/PLANS.md) §11–12)
1. ✅ `plans-goal-end` (#503): goal, body_goal, key lifts; plan ends; on-track on the
   plan screen, exercise page (summary line is a follow-up). Schema: SQLite migration +
   `user_programs` columns (live, additive).
2. ✅ `plans-arcs`: Build muscle / Cut / Get strong / Season arc / Comeback
   presets in the plan editor (contracts/plans/arcs.ts); bodyweight trend vs
   the goal's weekly range on the plan screen, web and `list_programs`
   (`goal.body_trend`, MCP 1.7.0); `steps_goal` habit (steps shown in the
   app only, from Health Connect). Follow-ups: arcs in the AI builder;
   Comeback's −10% loads (`plans-crowds`).
3. ✅ `plans-nudges`: opt-in Plan reminders (Settings → Notifications):
   session days at the reminder time, the first session of a new phase, a
   Sunday check-in; one a day, replaces the weekday reminder while a plan
   runs (contracts/plans/plan-nudges.ts). App-only by nature. Follow-up:
   server-written inbox items for check-ins (needs a scheduled job), and
   the web key-lift query should skip sets from deleted workouts.
4. ✅ `plans-shift` (#523): sessions shift (in order, one a day, 48 h rule,
   never stacked), Not today / Skip / Put back, pause on an empty week, Keep
   dates fixed, Welcome back after 2+ weeks, chosen start day (`starts_on`),
   reminders follow the shifted calendar. App, web, MCP 1.8.0, Ask.
5. `plans-report`, `plans-adapt`, `plans-crowds` as in PLANS §11.

**B. Tilt, bigger where there's room** ([decisions/CHARACTER.md](./decisions/CHARACTER.md))
- [x] `tilt-empty-fill` (owner chose small Tilt): 32 px Tilt + ambient dot
  field on every empty state; first-run Routines/Plans list ways to start
  (app and web). Home's "No workouts yet" uses the same steps.
- [x] `tilt-splash`: logo → eyes morph overlay after the native splash (OTA,
  no native build). Check smoothness on a low-end phone.

**C. Friends you coach** ([decisions/PEOPLE.md](./decisions/PEOPLE.md))
Steps 2–7 of "People, access and social" below, in order:
`access-app` → `profiles` → `access-invites` (a friend can join here) →
`people-web` → `concerns` → `coach-link`. Overlap rules (coach × follow ×
block × Focus × notifications): PEOPLE.md "Where coaching and social meet";
each slice implements the rows it touches. Plus two pieces PEOPLE.md lacks:
- `coach-signals`: with the friend's consent (scope `view_training`), the
  coach sees friction, not just results: exercise searches that ended with
  no pick, custom exercises created because search failed, workouts started
  and discarded, sets edited after finishing. A small local event log
  (`app_events`, synced, 30-day retention), counted on the person page and
  in `get_person_summary`. Also fixes our own search gaps (owner sees
  aggregate misses for every consenting account).
- `push-remote` (**native build + FCM credentials in EAS**): coach replies,
  proposals and nudges as real push. Until then they arrive as inbox items
  and local notifications on next sync.

**C2. Spaces** ([decisions/SPACES.md](./decisions/SPACES.md), proposed): `spaces-model` →
`projects-home` → `lens` → `coach-cues` → `progress-score`. Switching is
C + D + B, with other modes kept behind a feature key (SPACES §2).

**Polish toward premium** ([design/REFERENCES.md](./design/REFERENCES.md)):
`motion-tokens` (SYSTEM.md durations + one ease-out curve), `ask-tilt`
(keep the floating bar; the Ask button becomes Tilt's eyes, breathes while
thinking, and proactive notes grow out of it for a moment: ASK-UI.md
"Where Ask sits"). Now: chat icon ↔ Tilt crossfade while thinking. Later experiment: rich notes grow into a wide card above the bar (`ask-wide-note`). Shipped on Android (#514, #515). `ask-tilt-ios` (iOS-only, run native-sim): the native Ask tab can't host a custom view, so use what UIKit gives: swap the tab icon while thinking (a Tilt-eyes template image, or an SF Symbol with its built-in pulse), a tab badge when an answer is waiting, and a local notification if the answer finishes while the app is in the background, plus the Ask note card (today Android-only; iOS gets a local notification instead). `ask-notes` shipped on Android (contracts/coaching/ask-notes.ts): one note a day on Home growing from the Ask button: a missed session (last 2 days) > a new phase > the longest open stall; 14-day cooldown. Seen on the emulator 2026-12-10 (docs/design/img/ask-note-emulator.png). Nits found then, fixed in #517: the card is now a step brighter and docks into the bar's slot when the bar hides (docs/design/img/ask-note-dock-emulator.png); Ask's composer rides above the Android keyboard and no longer clips its first line. Still open: the emulator build carries an unmerged expo-updates cache patch (e13abdb, not on main). Ops: EAS free CI minutes are used up until 2027-01-01, so `deploy-alpha` fails, and alpha OTAs are manual until then (memory: ota-publish). Follow-ups: `ask-notes-web` (same contract on web Home, reading the plan overview and progression review it already has), a Settings switch for notes, and AI-written wording once the rules have proven which notes people tap, `recovery-map` (three tints, staggered fade), then a
per-screen detail checklist. iOS checks run on native-sim at the checkpoints.
Parked by the owner (2026-12-10, "looks very nice anyway"; come back later): `color-unify`: the web hard-codes Tailwind teal
(about 10 shades, 200–950) and ignores the user's accent; six web screens mix
in emerald; the app's muscle radar is sky blue (#38bdf8/#0284c7) beside a teal
body map. Fix: one accent token on web read from the profile, the map's
three strengths (45/72/100%) as named tokens, radar on the accent.
Experiments are played in-chat first, then built behind a feature key.

**Later (owner, 2026-12-10):** make the agent / MCP layer easy to build on
(slot-in tools, shared shapes); extract the reusable pieces (SPACES §5).

**D. Social** (PRODUCT-STRATEGY §3b): `feed-mine` → `social-profiles` →
`social-feed` → `share-copy`. Plans feed it: an opt-in "finished an arc" card.

Native-build bundle (do together, one build): `tilt-splash`, `push-remote`,
plan-day widget (PLANS §11), widget follow-ups (dark mode, midnight
rollover).

## How to pick up work (one slice per session)

Rules for every slice:

- Take **one** slice. Name it in the first message (`Slice: rest-deeplink`).
- Do not expand into Week-2 Track A Live Activities, #126 volume rewrite, #83, or social.
- Do not rewrite `src/sync/engine.ts` unless the slice is a **matrix bugfix** with a failing case.
  (The Batch C protocol rewrite was an owner-approved exception; the rule stands again.)
- Session logging must never await network / AI / upload.
- Prefer a focused PR. Do not mix docs-only with behavior changes.

Safe anytime (lean / docs / copy):

| Slice | Why | Stay inside |
|----|-----|-------------|
| `lint-warnings` | Drive down pre-existing lint warnings without behavior change | One directory per session (`src/lib` or `src/app`) |
| `dead-exports` | Remove unused exports / imports in one module | One folder; no “while I’m here” refactors |

Build (only after a Week-2 track is picked — see bottom):

| Slice | Track | Stay inside |
|-------|-------|-------------|
| `abandoned-session` | A | New notif type + scheduler; Settings opt-in; no set-logging from the shade |
| `rest-lock` | A | Native rebuild required; gate on Rest timer alerts |
| `volume-definition` | B | #126; Progress / recap / ghost |
| `narrate-live` | C | #99 follow-up; never call from session complete |

Matrix bugfix (outranks everything): if Device B restore fails, open a
slice named after the failing row (`matrix-photos`, `matrix-programs`,
…). Fix only that path. Re-run the matching matrix row before merging.

Explicitly not slices: #94 measurement goals, #112 Google sheet, #78 / #125
signed public photos, #83, chat coach, program generation, logging a set
from a notification. (Social is planned now: see “People, access and social” below.) (Android home-screen widgets shipped separately; they
are a surface, not a queue slice.)

## Ask memory — remaining (Phase 3, AI-CHAT §5)

Shipped: synced `coach_memory`, `remember` (Ask) + `get_memory` (Ask and
MCP), facts in the Ask prompt, "Saved to memory · Undo", What Incline knows.

- [x] `memory-web`: What Incline knows page on web (read, edit, delete) from
  `src/contracts/ai/memory.ts`.
- `memory-extract`: end-of-thread extraction proposing ADD / UPDATE / DELETE
  as `suggested` facts (one cheap call after a quiet thread).
- [x] `memory-temporary-chat`: "Temporary chat" chip on a new Ask thread;
  saved as the thread's `memory_off`, so memory is neither read nor saved.
- `memory-feedback`: rejecting the same exercise twice suggests "avoids X".
- `memory-decay`: "still true?" for goals/constraints after 8 weeks.

## Training rules — remaining (2026-12-22)

Rules, reasons and sources: `src/contracts/coaching/training-rules.ts` → [TRAINING-RULES.md](decisions/TRAINING-RULES.md).

- `effort-without-rest`: the effort question sits in the rest bar, so someone with rest off is never asked. Give it another spot, or drop it for them.
- `rules-in-ask`: let Ask and MCP quote a rule with its grade and source (`trainingRule(id)`), and show the list on the web.
- `rule-sources`: read the papers marked "summary only" and confirm or change their grades.
- `suggestion-tuning`: once there is data, compare suggested and used weight (`suggestion_override`) per rule.

## Dumbbell weight — remaining

Shipped: per-exercise "Each / Total" (session ⋯ menu), account default in
Settings, `KG EACH` / `KG TOTAL` column header, `weight_is` in MCP / Ask
exercise history (`src/contracts/coaching/dumbbell-load.ts`).

- [x] `dumbbell-web`: show "per dumbbell" / "both dumbbells" next to weights on
  web exercise and workout pages (read the same `user_preferences` payload).
- [x] `dumbbell-workout-tool`: add `weight_is` to MCP / Ask `get_workout` sets for
  dumbbell exercises (history already has it).

## Routine changes + skip today — remaining

Shipped:
- Finishing asks Update / Save as new / Keep when a workout changed its routine's shape.
- Rest-only tweaks apply silently, with Undo.
- Version history with restore on the routine screen.
- **Skip today** on the exercise ⋯ menu.

See [decisions/ROUTINE-CHANGES.md](decisions/ROUTINE-CHANGES.md).

Remaining:
- `routine-versions-sync`: sync `template_versions` (Supabase table plus a pull/push spec) so web, MCP and a second device see earlier versions. Today they're device-local. Web and MCP already see the updated routine.
- `skip-in-history`: record skipped exercises on the log (a synced field) so Ask, MCP and web can say "skipped Bench, did Dips instead". Today a skip leaves no trace once finished.
- `routine-versions-ai`: AI template edits (`template-actions.ts`) save a version too, so every routine change lands in one history.

## Release cadence (from 2026-12-01)

- **Phone builds go through EAS** (cloud), about once per native release.
- **Everything else builds on the dev PC**: emulator and test builds are local
  (`expo run:android` on emulator-5580), never EAS. Skip a build when an OTA
  or a JS check covers it.

- **OTA (JS-only):** collects on `main`; sent to the phone when the owner asks
  ([RELEASES.md](./decisions/RELEASES.md) "Shipping to alpha"), never per merge.
- **Native build:** about **weekly**, whenever `release/build-N` holds native
  work worth a phone install. Cycle, ~7 days:
  1. Days 1–4: features and fixes land (native on `release/build-N`, OTA on `main`).
  2. Days 5–6: freeze. Polish and nitpicks only; walk the gym loop as a user
     (AGENTS "Finish like a user would"); the emulator build from the release
     branch is the check.
  3. Day 7: merge `release/build-N` → `main` (with the user's OK), EAS build,
     install on the phone, open `release/build-N+1`.
- **Slots stay open:** a build's list is filled as work shows up. Anything
  not ready at freeze moves to the next build rather than holding it.
- **Buds app:** builds for it are occasional and don't change this cadence;
  never share the emulator (see the shared-emulator rule).

### Build 4 — next native build (opened 2026-11-30)

Native work collects on `release/build-4` (cut from `main` at 51badbe) and
merges to `main` once, which triggers one alpha build. Only the user merges
it. OTA work still lands on `main`; pull `main` into the branch as it moves.
Test APKs are local (`pnpm build:emulator`), not EAS cloud builds (free
quota spent until Dec 1).

**On the branch**
- [x] **Smaller update cache** (#430, folded in): expo-updates' OkHttp cache
  drops from 50 MiB to 4 MiB (`patches/expo-updates@58.0.18.patch`), with a
  one-time background `evictAll()` when an existing cache is over the cap.
  Emulator check on #430.
- [x] **Music mini-bar (Android, opt-in)**: local module
  `modules/incline-media-session` (native name `InclineMediaSession`;
  NotificationListenerService + MediaSessionManager). Settings → During a
  workout → Music controls, off by default; plain-words dialog before the
  system notification-access screen; bar in the session dock with art,
  title, artist, play/pause/skip; hidden when nothing plays (a pause keeps
  it 10 min, `src/features/music/visibility.ts`). iOS: setting hidden.
  What's new `music-controls-v1`. MCP/web/Ask: n/a, device playback only.

- [x] **Inbox push** (`feat/inbox-push`): per-device Expo tokens
  (`push_tokens`, RPC register/forget), `send-push` edge function fed by an
  `inbox_items` trigger with outbox, retries and receipts (deployed), per-kind
  toggles under Notifications → Inbox. Android delivery waits on
  `inbox-push-fcm`. Web/MCP/Ask: n/a (same rows, no push surface).
  #489; walk fix #492: a blocked device shows "Blocked in system settings"
  and the Settings chip, not "Sign in".

- [x] **Rest on the lock screen** (`feat/rest-lock`): the ongoing rest
  notification (#284) now follows Settings → Rest timer alerts (off = none;
  off mid-rest takes it down) and is public on a locked screen (expo-widgets
  patch: `VISIBILITY_PUBLIC` while counting down). iOS Live Activity: #282.
  Web/MCP/Ask: n/a (device display only). #490; walk fix #492: turning
  alerts off from Settings mid-rest now clears it at once (app-level gate),
  back on reposts. Walked on emulator-5580 release build 2026-12-08.

**Left for this build**
- [ ] iOS music bar (Apple Music via MediaPlayer; Spotify needs its SDK):
  decide whether it's worth a module.
- [ ] Build 4 cover card in What's new when the branch is ready to merge.

**Gate:** merge `release/build-4` → alpha build → upgrade install over
Build 3 → update cache ≤ 4 MiB → music: grant, deny, revoke, music stops
mid-session, app killed and reopened → offline / empty account.

### Next native build — home-screen widgets (logged 2026-12-09, widgets cleanup PR)

Layouts, copy and data ship by OTA; these need the expo-widgets patch or
config plugin, so they wait for a binary:

- **Follow dark mode without opening the app.** Widgets repaint only when the
  app posts a snapshot, so a system theme switch leaves them in the old
  scheme. Fix in the patch: emit day/night `ColorProvider`s (or reload all
  widgets on `ACTION_CONFIGURATION_CHANGED`).
- **Roll over at midnight / Monday.** "Today", the week dots and the month
  stay on yesterday until Incline is opened. Needs a native daily refresh
  (AlarmManager at local midnight → run the JS snapshot builders, or a
  `updatePeriodMillis` fallback).
- **Map `weight`, `border` and `spaceBetween` in the renderer**
  (`ExpoWidgetEmittableTree.kt`: `defaultWeight()`, a border via nested
  background). Today they are silently dropped; layouts work around it with
  explicit widths (docs/design/SYSTEM.md → Home-screen widgets). Optional.
- **Widgets step 2** ([docs/design/WIDGETS.md](design/WIDGETS.md); step 1, the
  restyle, is in code): names and previews for Today and Week, Today at 2x2,
  the Key lift widget, Streak and Volume out of the picker (say so in the
  changelog: it removes placed ones), and opt out of the lock screen.
- **Refresh picker previews** (`plugins/widget-previews`): still the old
  layouts (indigo, "workouts", rolling 7-day volume, outlined routine tiles).
- **Allow Streak / Quick start to resize vertically** (`resizeMode: both`) once
  the layouts' short and tall variants have had a walk.

## MCP / Connected AI — follow-ups (2026-12-01)

Shipped: activity log + Undo, Connected AI page (app + web), read-only
tokens, outputSchema on every tool, tool-choice eval set, OAuth one-click
connect (server side, dormant). Rules: [MCP-PRACTICE.md](decisions/MCP-PRACTICE.md).

- `mcp-oauth-enable`: user switches on OAuth in the Clerk dashboard (steps in
  MCP-PRACTICE "To switch OAuth on"), then set `MCP_OAUTH_ISSUER` and verify a
  claude.ai custom connector end to end (connect, read, edit preview → apply,
  undo in Connected AI, disconnect → blocked, allow again).
- `mcp-oauth-readonly`: per-client access for OAuth rows (Clerk has no custom
  scopes); a read-only toggle on the Connected AI row.
- [x] `mcp-activity-retention`: rows past 90 days are pruned on each write
  (`ACTIVITY_KEEP_DAYS`).

## Ask — images and more providers (logged 2026-12-01)

- [x] `ask-images`: photo/screenshot input in Ask (app + web). Shipped
  2026-12-03: "+" → Photo / Camera in the app, an image button on web; the
  gateway sends photo turns only to `chat_vision` rows (Groq Qwen 3.8 27B,
  then Gemini Flash-Lite) and says `no_vision` when none is free. See
  AI-CHAT §3.6.
- `ask-images-byok-caps`: with BYOK, a model that can't see fails and Ask
  shows the "couldn't read the photo" line. Next: read the provider's
  `/models` modalities where it reports them and grey out Photo up front.
- Design notes kept from the plan:
  - Contract: `content` becomes string or parts, with an image part sent as an
    OpenAI `image_url` data URL. Downscale on device (long edge ≈1024 px,
    JPEG). Groq needs at least 32 px per side.
  - The model list knows which models can see. When the chosen one can't,
    the attach button says so instead of failing.
  - Vision model on the gateway: `qwen/qwen3.8-27b` on Groq (free tier, image
    input checked 2026-12-01). It is used only for turns that carry an image.
  - Free BYOK options: Groq Qwen 3.8 27B; Gemini Flash-Lite (preset already
    exists); OpenRouter `:free` vision models (Gemma 4, Nemotron VL; the list
    changes, so read `/models` `input_modalities` rather than hardcoding).
  - Images aren't stored in the thread past the turn unless a decision says
    otherwise (privacy and data-use copy in AI-CONSENT).
  - Parity: app and web Ask. MCP is n/a (the client's own model sees the
    user's images).
- `byok-anthropic`: a Claude preset (Sonnet 5.5 `claude-sonnet-5-5`, Haiku
  5.5 `claude-haiku-5-5`), using a native Messages API adapter next to
  `openai-compat.ts`, not an OpenAI shim. Until then Claude works through the
  OpenRouter preset (`anthropic/claude-haiku-5.5`, `anthropic/claude-sonnet-5.5`)
  with a paid OpenRouter key.

## Ask — app help (logged 2026-12-03)

Adopted from the Subito assistant study, kept usage-light.

- [x] `ask-help`: `get_help` (app, web Ask, MCP) answers "how do I…" from
  `src/contracts/help/help.ts`: top 3 short entries, "I don't know" outside
  them, no help text in the system prompt. Help answers carry an **Open**
  button (app screen; web link when the web app has it), derived on the
  client from the tool result. Settings search with no match offers "Ask how
  to do it" with the Settings screen attached. 3 help questions in
  `ai-check suite`. See AI-CHAT §3.7.
- [x] `ask-help-misses`: unanswered help questions (words only) on web
  /admin/usage → Help misses. Shipped 2026-12-07.
- `ask-help-entries`: grow HELP from Help misses (aim 40–50);
  every new screen or moved setting updates its entry in the same PR.
- `ask-screen-anywhere`: Ask opens only from the four tabs today, and the
  Ask screen already tailors its doors to the tab. If Ask gets an entry on
  pushed screens (Settings, Health…), attach `kind: 'screen'` there the same
  way Settings search does, via `screenForPath`.
- `ask-permission-modes`: let the user pick how much Ask may do, like
  Claude's modes: *Suggest* (today: every change is a card you apply),
  *Auto* for low-risk edits (rename, reorder, swap with undo), *Manual*
  (read-only). Test with the eval suite first; Ask stays Suggest until then.
- `ask-highlight`: point at the button to tap next on the current screen
  (registry of highlightable ids per screen, model picks only from that
  list). Parked: worth it only once help questions show people get lost.

## AI usage and limits — follow-ups (2026-12-02)

Shipped: per-person meters, limit cards, **Request more**, usage recording
(stopped answers included), the owner dashboard at web `/admin/usage`,
temporary boosts with lengths, the 80% heads-up and "used · %", a provider
test, and inbox notifications for requests, approvals and boosts
([AI-USAGE.md](decisions/AI-USAGE.md)).

- `ai-provider-registry`: only two provider slots (primary and fallback env
  sets). To add a third, store slot keys per `ai_models` row (secret names,
  not values) and let `upstreams()` read them. Do this before a third
  provider.
- `ai-consent-router-copy`: consent copy says requests are "routed through
  Cloudflare AI Gateway". The Gemini fallback calls Google directly. Either
  route it through the gateway or adjust the copy.
- Prices in `ai_prices` are list prices entered by hand; check them when a
  provider changes pricing. Gemini free-tier calls are recorded at $0 until a
  paid price row is added.
- Telemetry and terminal checks are live ([AI-MODELS.md](decisions/AI-MODELS.md)):
  `ai_trace`, `scripts/ai-check.mjs`, and Model calls on `/admin/usage`.
  All model IDs and Decision 1 were checked 2026-12-02. Hydrogen and Flash
  answered 503 "high demand" from Google, so routing fell through. After a
  week of use, read `ai_trace` detail and tune `PICK_TOOL_THRESHOLD` and the
  model order.
- [x] `ai-chat-eval`: Ask loop eval (`evals/ask-loop`): 24 cases through the
  real prompt, loop and tools on a test account, code-graded, pass^k with
  `EVAL_TRIALS`. Shipped 2026-12-08.
- [x] `ai-eval-data`: eval runs stored in Supabase, flips against a
  baseline, `/admin/evals` and `ai-check evals`, candidates from real Ask
  turns, `EVAL_GATE`, web Ask cases, Decision 1 trimming (`EVAL_DECISION`),
  grounding share, and code guards (read before change). Shipped 2026-12-08
  ([AI-EVALS.md](decisions/AI-EVALS.md)).
- `ai-eval-baseline`: a full 24 on chat-5 with `EVAL_TRIALS=3 EVAL_UPLOAD=1`
  on gpt-oss-120b (one free day of its quota), then `ai-check baseline` it.
  Same for `EVAL_SURFACE=web` and `EVAL_DECISION=1`.
- `ai-eval-models`: the other Ask models (Gemini Flash Lite, Qwen) once
  their keys are in `.env.local`.
- `ai-eval-judge`: an answer judge for tone and helpfulness, only after it
  agrees with hand labels on stored transcripts.
- `voice-live`: voice mode in Ask on Gemini Live (`gemini-3.8-live`).
  Plans can work with it too: a `submit_plan` tool whose arguments follow the
  plan schema (AI-MODELS.md, "Live models").
  - It returns audio plus a text transcript (`output_audio_transcription`).
  - Function calling is async, using Ask's own tools.
  - The client connects with an ephemeral token from `POST /v1beta/auth_tokens`,
    so no key goes to the device.
  - Limits: no JSON output, about 15-minute sessions, 65K TPM. Its own pool.
- `decision-more`: use Decision 1 (10K a day, no output tokens) in more places:
  - matching exercise names on import and in Ask edits;
  - flagging typo or outlier sets ("100 kg on a 40 kg lift?");
  - choosing between progression fixes;
  - skipping the workout note when there is nothing to say;
  - choosing which intent chips to show in Ask.
- [x] `byok-opencode-zen`: shipped as the OpenCode Zen preset (default
  `deepseek-v4.1-flash`, paid key; Zen's free models only work inside OpenCode).
- `sign-in-with-chatgpt`: let people use their ChatGPT plan in Ask. It needs
  OpenAI app registration, OAuth with PKCE, and a Responses API adapter.
  Claude subscriptions can't be used in-app (Anthropic terms); they work
  through MCP.
- `escalate-chip`: Decision 1's reasoning score is in every Ask trace.
  When nobody has a deep row (non-owner, or BYOK), show a chip on hard
  questions instead, for example "Think harder?", or suggest a stronger BYOK
  model.
- [x] `helper-mascot`: shipped as an icon-sized character with four looks
  (Eyes default, Pill, Notch, Squiggle) plus Off, 11 moods, synced pref,
  app + web ([MASCOT.md](design/MASCOT.md)).
- `mascot-squiggle-range`: give the Squiggle look more range (the user wants
  it to carry more emotion than eyes alone): per-mood wave shapes beyond
  amplitude (a dip for concerned, a spike for a record), maybe a mouth.
- [x] `mascot-more-places`: named **Tilt** (`MASCOT_NAME`) and placed on the
  Home greeting (28 px), Progress headline, Milestones, deload, inbox digest,
  Ask's empty chat and the remaining empty states, with web parity for the
  greeting, Progress line and inbox ([CHARACTER.md](decisions/CHARACTER.md)).
- `mascot-web-progress-facts`: the web Progress line has sessions, the top
  muscle and the week so far (2026-12-22). Still missing: records in the
  last 30 days (one query, no per-row reads).
- [x] `tilt-gaze-props`: Tilt looks (9-way gaze), points and holds one prop
  (magnifier, pencil, bulb, flag, envelope, camera, wrench, ruler, mug), with
  still poses and abrupt 1–3 frame acts; placed on search empties, inbox,
  Ask's working line, photos, measurements, milestones, deload, progression
  detail, sync error and sign-up ([CHARACTER.md](decisions/CHARACTER.md)).
- [x] `tilt-exercise-progress`: on the rebuilt exercise detail Progress tab
  (`src/app/exercise/[id].tsx`), put Tilt beside the tab's headline
  sentence (the e1RM/best-set line), 20 px, `gaze="down"` toward the chart;
  `act="idea"` (bulb) when a plateau finding or fix exists for the lift,
  `excited` when the latest session set a record, else idle. One face on
  the tab; web has no exercise detail Progress tab yet.
- `tilt-web-parity`: web screens for photos, milestones, deload and the
  progression detail don't exist yet; when they land, use the same poses
  (snap, flag/cheer, mug, idea). Also the pencil on AI plan drafting
  outside Ask and the flag on program completion.
- `mascot-pull-to-refresh`: Tilt thinking while a list refreshes, if it can
  stay icon-sized inside the native refresh control (probably not on
  Android; check before building).
- `landing-showcase`: the web landing page (`web/src/lib/landing.ts`) needs
  real product screenshots or a short screen recording once the UI settles,
  an app-store / alpha sign-up link when there is one, and Open Graph images.
- Food: Health Connect nutrition (kcal and protein, yesterday and the 7-day
  average) already reaches Ask through `get_readiness`. Meal logging inside
  Incline is not built, and is not planned until someone asks for it.

## Inbox and notifications (2026-12-02)

Shipped: `inbox_items` with app (`/(app)/inbox`, Profile bell, Ask drawer)
and web (`/inbox`) screens ([INBOX.md](decisions/INBOX.md)).

- [x] `inbox-push`: built for Build 4 (see INBOX.md "Push"). Server live.
- `inbox-push-fcm` (user): create the Firebase project, set the EAS file
  variable `GOOGLE_SERVICES_JSON` in every environment and upload the FCM V1
  key to EAS credentials. Until then Android shows "can't get pushes yet".
- `inbox-mutes`: per-kind and per-person mutes (`inbox_mutes`) checked in
  `inbox_notify`, so the owner can get requests only from chosen people.
- `inbox-social`: `social.*` kinds and a "Friends" group when following
  ships (`actor_id` is already stored).
- `inbox-mcp`: a `get_inbox` tool for Claude/Ask, only if a real need shows
  up. Today inbox items are account notes, not training data.
- iOS tab: the Ask drawer's scrim covers the screen but not the iOS tab bar
  (the drawer lives inside the Ask tab now, no Modal). Check on the next iOS
  run.

## Build 3 — next native build (planned 2026-11-27)

Native work collects on branch `release/build-3` and merges to `main` once,
so the deploy workflow builds one APK, not one per piece. OTA work lands on
`main` as usual and is checked on the current build. Lanes in one phase
touch different files and can run in parallel.

**Phase 0 (first):** create `release/build-3`; `app.config.ts` (Clerk ID,
per-profile `buildArchs`). Every native lane edits config, so this lands first.

**Phase 1: OTA, now**
- **1a. Settings:** the gear on Profile is the only way in; Profile keeps
  only your things; Appearance moves into Settings; Delete account goes to
  Settings → Account. **Search:** one static registry (title, keywords,
  synonyms, section, path) that both renders Settings and feeds search, so
  they never drift. In-memory filtering per keystroke, synonym and fuzzy
  matches ("kg" finds Units, "dark" finds Appearance), opens the row and
  flashes it.
- **1b. About + version:** done (#416); on `release/build-3` tap Version
  copies the details (`expo-clipboard`), as does Connect AI's setup.
- **1c. What's new v2** (#410). **Shipped:** levels (`note` / `announce` /
  `must-read`) in the contract, per-card in-app art at 2:1, changelog screen
  (Settings → About → What's new) with the low-noise New dot, web cards +
  recent changes. Fallback: `WHATS_NEW_STYLE = 'classic'` in
  `src/components/whats-new/whats-new-sheet.tsx`. MCP/Ask `get_changelog` shipped too. (c) build cover card done on `release/build-3` (`build-3`). (b) dropped:
  the app already maps its update date to items, and signing the post would
  need the webhook secret in EAS env for little gain.
  Original plan: levels (silent / line / card / must-read),
  changelog screen, update id recorded by the deploy workflow, web + Ask/MCP.
  Cards: one illustration or feature crop per card with a fixed aspect, so
  the carousel never jumps; images stay remote (cached) or SVG so OTAs stay
  small; accent tint; plain fade. **New dot without noise:** only items from
  the newest update, cleared on first open, gone after 7 days, at most 2 at
  once, never on the tab bar. Build cover card titled with the build name
  (decide naming with the first cover card).
- **1d. Health visible:** done: `healthStatusLine()` on Home, in Ask's
  readiness result, and per-type arrival on the Health screen. Plan was: Home says "Health connected, learning your
  baseline (n/5 days)" or "No sleep data from Samsung Health yet" in place of
  saying nothing; the Health screen lists which record types actually arrive.
- **1e. Polish:** rest-on-lock notification and widget alignment (user
  checked 2026-11-27; needs screenshots), the JS loading hand-off (done:
  splash held until Home's first data or the gate's route, 2.5 s safety),
  abandoned-session ping (done: scheduled on leaving the app, settled on return;
  existing digests channel, no native change).

**Phase 2: native, on `release/build-3`**
- **A. Health, both ways:** done on `release/build-3` (95bcb29): opt-in
  Save workouts (ExerciseSession, keyed by workout uuid, cursor over
  `updated_at`, last 30 days then each change, deletes follow) and nutrition
  read (yesterday + 7-day logged-days average on the Health screen and Ask).
  MCP/web n/a: health stays on the phone. **Left:** the sleep/nutrition vs
  performance insight ("after <6 h sleep your top sets ran ~4% lighter") as a
  contract in `src/contracts/coaching/`, needs ~4 weeks of paired nights and
  sessions per lift before it says anything; app + Ask.
- **B. Music mini-bar (optional, off by default, Android):** moved to
  Build 4 (`release/build-4`, see that section).
- **C. Build polish:**

Things that need a new binary anyway; fold them into the next build, never
into an OTA (they change the runtime fingerprint, so OTAs stop reaching
installed builds).

    - **Smaller APK** (user, 2026-11-25: alpha APK is 134 MB). It's universal
  (arm64, arm32, x86, x86_64) with minify and shrink off. In `expo-build-properties`:
  `buildArchs: ['arm64-v8a']` for the sideloaded APK profiles (emulator keeps
  x86_64; production's AAB is already split by Play), plus
  `enableMinifyInReleaseBuilds` and `enableShrinkResourcesInReleaseBuilds`.
  Arch per profile needs an `app.config.ts` reading the profile (pairs with the
  Clerk item below). Check widgets, Health Connect and Clerk still work after
  R8 (keep rules), and note the size before and after.

  - **Fingerprint ignores `package.json` scripts.** Add `fingerprint.config.js` with `sourceSkips: SourceSkips.PackageJsonScriptsAll`. Then point `lint` / `typecheck` at oxlint and TS 7 (docs/decisions/LINT.md). Until then the scripts stay byte-identical.

  - **Clerk Google client ID in app config.** Add an `app.config.ts` that sets
  `extra.EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID` from env, then delete the
  runtime hand-over in `src/auth/use-google-sign-in.ts` (#393). The hand-over
  works; this is the documented way and drops a mutation of Constants.
  - **Better loading screen** (user ask, 2026-11-18). Two halves: the native
  splash (`expo-splash-screen` config: logo, background per theme, dark
  variant) needs this build; the JS hand-off after it (DB open, migrations,
  first query) can ship by OTA. Goal: splash → content with no blank frame or
  bare spinner; hold the splash until the first screen's data is ready
  (`SplashScreen.preventAutoHideAsync` + hide on first render), then a short
  fade. Reference first: Apple/Material launch-screen guidance, Hevy/Strong
  cold starts. Measure cold start before and after.

  - Alpha build number auto-increments, so "Build 3" means something in About.
  - Sentry source maps on (Sentry is installed; uploads are off via
    `SENTRY_DISABLE_AUTO_UPLOAD`, needs an auth token from the user).
  - Edge-to-edge audit: done on `release/build-3`: pushed screens get the
    bottom inset from the stacks (3-button nav hid ~16 dp + pinned CTAs);
    tabs, Ask, session, auth keep their own. Check on device in Phase 3.

**Phase 3: gate.** Merge `release/build-3` → workflow builds → fresh install
and upgrade from Build 2 → offline / empty account / Health read+write /
music / lock-screen rest / splash → size before/after → cover card ships.

## Workout page + feed card — follow-ups (#487, 2026-12-08)

The summary leads with photos and stats, then sets in columns (Set | kg | Reps | e1RM, record set marked ↗); the
feed card shows best sets and a cover photo. Best-set rule: `src/contracts/coaching/best-set.ts`.
Screens: `docs/design/screens/before-pr487/`, `after-pr487/`.

- `mcp-workout-best-set`: add `best_set` and the record set per exercise to MCP `get_workout`
  (`shapeWorkoutDetail`) from the shared contract. Bump the version and add an eval fixture (MCP-PRACTICE).
  Ask reads the same shape. Today Claude gets every set and works it out itself.
- `web-workout-parity`: the web workout page has the e1RM column and best set (#487). Still missing there: photos
  (needs signed Storage URLs), the records list, muscles, the recap line, and the app's order.
- [x] `feed-thumbs-contrast` (2026-12-22, tinted in light mode): catalog thumbs are pale line drawings on a light disc, so they read as faded in light
  mode. Try a darker stroke or a `surface-2` disc at 32 px.
- `web-local-dates`: Connected AI, account deletion and the usage pages write dates in the browser's own style and
  timezone while the server wrote its own, so the two can differ (seen and fixed on the web Inbox, 2026-12-23).
  Work the label out on the server with `localToday().tz`, as `web/src/app/inbox/page.tsx` does.
- `seed-ppl-copy`: the built-in "Push / Pull / Legs" plan says "6-day split" but has 3 days (`src/db/seed.ts`).
- [x] `section-label-inset` (2026-12-22, no inset any more): `SectionLabel` added `px-1`, so labels sit 4 px further in than the cards and stat strips
  under them. This shows on every screen, so fix it app-wide and check each screen.
- `photo-viewer`: tapping a summary photo does nothing yet. Open it full screen with swipe (and later share).
- [x] `ui-pass-cards` (2026-12-22, passes `home-logging`, `workout-page` and `app-polish` in the design history): the Home feed cards
  after #487 feel bigger and less subtle, with a weaker hierarchy than before; the workout detail feels
  compact. Not wrong, to be revisited together. Before/after: `before-pr487/`, `after-pr487/` and
  `docs/design/screens/before/` (Nov 4). Pulso notes: [design/REFERENCES.md](design/REFERENCES.md).
  Hevy/Strong refs to come from the owner.

## Exercise Progress + arrangeable sections — follow-ups (2026-12-09)

The exercise Progress tab is one range (1M/3M/1Y/All) over sections: overview, the three trend charts, best
weight by reps and records on by default; sets per week and rep ranges off until turned on (Customize).
Maths: `src/contracts/progress/exercise-progress.ts` (MCP `get_exercise_history.progress`, web exercise page).

- `sections-more-screens`: offer Customize on Home and the main Progress tab (same hook and pref).
- `web-exercise-charts`: the web exercise page shows overview, rep bests and records in the saved order;
  it has no range control, and no e1RM/volume/frequency/mix charts yet.
- `exercise-history-limit`: the History tab reads only the last 10 sets (`getExerciseHistory` default), so it
  shows two or three sessions. Page it by session in a virtualized list.
- `progress-utc-day`: MCP and web group sets by the UTC day of the workout start; the app uses the local day.
  A late-evening session can land on the next day there.

## Web pass (docs/design/WEB-PASS.md, agreed 2026-12-10)

Build in order without asking; each slice updates FLOWS.md and runs the
screen catalogue (`web/e2e/catalogue.spec.ts`, CATALOGUE=1) before and after.

1. ✅ `web-shell`: sidebar with Today, nesting, rail, inbox count, account
   menu; phone bottom bar + More sheet.
2. ✅ `web-language` (2026-12-22): `PageHeader` (title, plain-words line, action),
   sentence-case section headings, content treatment (stats/charts in
   cards, lists plain); Home first, then every page.
3. `web-states`: first-run / filtered / error / loading on every route;
   Getting started card on Home that ticks itself off.
4. `web-ask-panel`: Ask as a side panel with page context, IndexedDB
   thread history (search, rename, delete), dictation.
5. Screen passes in WEB-PASS §6 order (Workouts month groups + heat strip,
   Exercises search-first, Body = bodyweight + measurements + plan trend…).
6. Later, opt-in: synced chat threads (`web-ask-threads`).
7. `web-perf` (measured 2026-12-10, `pnpm perf`, throttled mid-range phone).
   Server is fast (TTFB 0.1–0.26 s); the cost is client JavaScript.
   - Home: LCP 4.5 s, TBT 0.7 s. Progress: TBT 0.9 s, 415 KB JS. Ask: LCP
     3.8 s.
   - The largest text only paints after hydration. Ask's consent gate
     renders after a localStorage read: move consent to a cookie so the
     server renders the right state.
   - Trim client components in the shell (palette, sidebar, mascot) and on
     Progress (charts behind interaction or viewport).
   - Goal: LCP ≤ 2.5 s, TBT ≤ 300 ms, then tighten the error budgets in
     `web/lighthouserc.cjs` to match.
   - Done: long link lists no longer prefetch every row (#507). Body map
     is a cached sprite: Home HTML went from 63 KB to 18 KB gzipped. The
     landing page loads only when signed out. The training calendar is one
     grid, so Progress HTML went from 269 KB to 154 KB and TBT from 937 to
     683 ms.
   - Next, in order:
     1. **Motion.** It's 104 KB on every signed-in page. Use `LazyMotion`
        + `m` in ui-stacks, with features loaded after hydration (domMax
        for `layoutId`). Swap the `animate()` count-ups for a small rAF
        tween that starts from the server-rendered final value, so no "0 kg"
        shows before JS runs.
     2. **Home paint.** The headline text is in the DOM at 0.18 s but paints
        at 1.2 s, behind hydration's long tasks (4× CPU). Less startup JS
        (item 1) is what moves it.
     3. **Clerk in production** (owner, 2026-12-10: low priority while the app is in early use). Demo mode doesn't measure it: production
        also loads clerk-js from Clerk's CDN. Check the bundle with a
        Vercel preview + Speed Insights, and consider rendering
        ClerkProvider only around what needs it (account menu, Ask, export).
     4. **Ask.** Move consent to a cookie, so the server renders the right
        state instead of a blank gate.
     5. **Root layout.** It awaits auth() then the mascot lookup before any
        byte. Pass the mascot as a promise.

Known: the sidebar's live parts load with the layout, so they refresh on
reload or a server action, not on every client navigation.

## Web — remaining (2026-11-30)

- `landing-v3-followups` (2026-12-07, docs/design/LANDING-V3.md §4):
  - ~~Privacy policy page~~ shipped at `/privacy` (2026-12-07), with
    `#delete` for Play's deletion URL. Left: link it from the app
    (Settings, About) and from web Settings, and put both URLs in Play
    Console. When account deletion goes live, rewrite its "Deleting your
    account" section.
  - **Terms.** Needs owner decisions on liability and governing law.
  - **"Scan to install" QR** next to the Android button. It's blocked on
    approving a QR generator (the `qrcode` package, used once to write a
    static SVG).
  - ~~**Changelog page**~~ shipped: public `/changelog` (UI Stacks
    `changelog-entry`), items carry `kind` (new, improved, fixed) in the
    whats-new contract; the app's changelog shows Improved/Fixed, and
    `get_changelog` (MCP, Ask) returns `kind`. Linked from the landing
    footer and the dashboard's What's new.
  - **FAQ**, true today only.
  - **Pricing line**, the owner to decide.
  - **More demo scenes:** Ask (typed question, then a streamed answer) and
    import from Hevy/Strong.

- `search-relevance` ([#448](https://github.com/chrisdco/incline/issues/448)):
  step 1 shipped (one ranker in `src/contracts/search` for app, web, MCP and
  Ask; vocabulary like abs→core; golden tests on the real catalog). Next:
  catalog tier/aliases for staple lifts, popularity, zero-result logging, and
  clearer tool output and prompt direction for small models.
- `model-choice` ([#449](https://github.com/chrisdco/incline/issues/449)): the
  gateway picks the model with no user choice; BYOK (app only) takes a free-text
  model id. Show the model used, BYOK model lists with a tool-support check,
  capability profiles, then decide gateway tiers and web BYOK.
- `web-ask-threads`: Ask on the web (`/ask`) runs the shared loop
  (`src/contracts/ai/runtime`) with the MCP read handlers via incline-mcp
  `/ask`. Its thread lives in the browser tab only; app threads are on the
  device. Sync threads (and "AI data use" records) if people use both. The
  web can't propose changes, use memory or read Health; it says so.
- `edit-routine-parity` (what's left): routines and programs are editable
  on web, by Claude (MCP `edit_routine` / `edit_program`: preview, then
  `apply: true` after a yes; same contracts as the web editor) and from app
  Ask (`propose_routine_change` / `propose_program_change` cards that open
  the screen's review-then-apply). Still open: web Ask can only describe a
  change (no apply path on the web); no surface can start/stop a program
  except the web and app UI; supersets and custom exercises are app-only
  edits; bundled (seed) programs and templates aren't on the server, so web
  and MCP can keep or remove those slots, not pick them.

## People, access and social (planned 2026-11-30)

Decisions: [decisions/ACCESS.md](./decisions/ACCESS.md),
[decisions/PEOPLE.md](./decisions/PEOPLE.md),
[PRODUCT-STRATEGY.md §3b](./decisions/PRODUCT-STRATEGY.md). All OTA + edge;
no native build needed. Pick in order; each step is usable alone.

1. ~~`access-contract`~~ done 2026-11-30 (#431): `src/contracts/access/features.ts`,
   `account_access` live (owner row, from `ai_user_tiers` staff ×10), checks in
   `ai-task` / `ai-chat` / `incline-mcp` (minting tokens too). Refusals are
   503 `{ error: 'disabled', access: 'paused' | 'feature_off' }`, so current
   apps stay quiet. Not yet: `ai.memory` has a key but no server check (Ask
   memory rides on `ai.ask`); `ai_user_tiers` table can be dropped next.
2. [x] `access-app`: `people` function `GET /me`, `src/lib/access.ts`
   (`useFeature`), AI plans / MCP / Ask hidden when off, "Access paused"
   screen.
3. [x] `profiles`: `access_profiles` + `account_access.profile_id`
   (`supabase/access-profiles.sql`), resolution in the contract. A profile
   can't grant owner or staff. `defaults` are stored, applied with step 4.
4. [x] `access-invites`: Clerk is Invite-only (2026-12-15); `/admin/people`
   on web sends, shares and cancels invites; `/join` creates the account,
   `/welcome` hands over to the app; the profile is claimed on the first
   request (`_shared/edge/access.ts`) and its `defaults` fill in onboarding.
   Check: `node scripts/people-check.mjs self-test`. Follow-ups: one real
   join end to end (needs a second email); Clerk is still a development
   instance (`clerk-production` before more than a few friends join).
5. [x] `people-web`: `/admin/people` lists accounts; a person page sets
   profile, single switches and pause; switches for everyone; the web hides
   what is off. Rules in `src/contracts/access/people.ts`. Check:
   `node scripts/people-check.mjs self-test` (and `try-edit <test account>`).
   Follow-ups: more than 200 accounts needs paging; plan status and open
   concerns on the list come with steps 6 and 7.
6. [x] `concerns`: Settings → Messages and "Report a problem" (workout,
   exercise, plan) with context; `supabase/threads.sql`; `/messages` and
   `/admin/messages` on web; a reply is an inbox item. Replaces feedback.
   Checks: `supabase/tests/threads-access.sql` (access, rolls back) and
   `node scripts/people-check.mjs messages <test thread>`.
   Surfaces: app and web done; Ask and MCP explain it through `get_help`
   (`contact`), but can't read or send messages.
   Follow-ups: a push for replies comes with Build 4; the owner answers on
   the web only; block and report come with step 7, before two people can
   write to each other.
7. [x] `coach-link`: ask to coach from a person's page on the web; the friend
   accepts, picks what is shared, changes it or ends it (app and web); the
   coach sees training and stuck points on the person page.
   `supabase/relationships.sql`, `src/contracts/people/coach.ts`.
   Checks: `supabase/tests/coach-access.sql` (access, rolls back) and
   `node scripts/people-check.mjs coach <user id>`.
   Surfaces: app and web done; Ask and MCP explain it through `get_help`
   (`coach`), and read other people's training only in 7b.
   Follow-ups: `coach-hide-workout` (hide one workout from a coach, needs a
   synced column); last trained and plan status on the people list.
7b. `coach-plans` (**next**): `coach_proposals`, proposal review on the phone,
   per-friend auto-apply, web plan editor, messages between coach and friend
   with block and report, MCP `list_people` / `get_person_summary` /
   `propose_plan_for`. Adds the `edit_plans` and `message` scopes.
8. `feed-mine`: Recent workouts as a feed (newest first, type filters), own data only.
9. `social-profiles`: public/private profile, follow + requests (`follow`
   relationships), block, RLS. **Groundwork done 2026-12-08**
   ([decisions/PROFILE.md](./decisions/PROFILE.md)): visibility + @handle
   contracts (`src/contracts/social/`), `profiles` columns, `handles` +
   `claim_handle` / `handle_available` (`supabase/profile.sql`, live), new
   Profile tab, Edit profile, Privacy, View as, web `/profile`, `get_profile`
   identity for MCP/Ask. Still for this step: read policies for followers
   that mirror `canSee` (with a test running the contract truth table
   against them), follow counts in the counts row, people search by handle.
   Profile follow-ups (do before or with step 9):
   - `profile-media`: upload avatar + banner to a `profile-media` bucket via
     the photo blob queue (today both are device files, so web and a second
     phone show initials / plain banner).
   - `profile-item-visibility`: `visibility` on `workout_logs`,
     `workout_photos`, `user_templates` + the per-item picker (summary screen
     belongs with the workout-page work; photos never shared unless ticked).
   - `profile-tools-homes`: Calculators in the session exercise menu and on
     the exercise page (gym-loop surface: Hevy/Strong side-by-side first).
   - `profile-mood-inputs`: rest-day input for Tilt (active program), and
     the recent-PR input on web (`profileMood` gets `recentPr: false` there).
   - `profile-web-edit`: banner, photo and pinned lifts editable on web
     (handle, bio and privacy already are).
10. `social-feed`: Following / All filters, reactions, Focus mode toggle.
11. `share-copy`: copy a visible workout or routine, with credit.
12. Later: comments (after report/block), mobile people inbox, group
    programs, curated catalog, paid listings.

## Verify-to-close (merged code, proof still owed)

Do not close these on merge alone. Proof is the two-device matrix
(Device A logs → sync → Device B fresh install, same Clerk user pulls)
or the stated smoke.

Deploy first (both still required):

- Re-run full `supabase/sync-schema.sql` (idempotent). **Blocking since #259:**
  it creates the `sync_push` RPC; until it is deployed every sync stops with
  “Sync server is out of date” and edits wait in the outbox.
- The same re-run adds `synced_at` (2026-12-23), which lets a second device get
  workouts logged offline on the first. Matrix row to add: A logs offline, B logs
  online and syncs, A comes back online, B syncs: B shows both.
- Check who sees what after any policy change: `supabase/tests/sync-access.sql`.
- Confirm tables: `body_measurements`, `user_programs`,
  `user_program_workouts`, `user_active_program`, `user_preferences`,
  `workout_photos` (+ private Storage bucket `workout-photos`).
- Confirm live `set_entries` has `set_type` / `rpe` / `superset_group`.
- Set the `ai-task` secrets: `CLERK_FRONTEND_API` (so Clerk tokens verify) and
  `GROQ_API_KEY` (or `AI_API_KEY` + `AI_BASE_URL`). Without a key it serves the stub
  narration; `aiExplanationsEnabled` stays default off.

| Issue | Pass if |
|-------|---------|
| [#119](https://github.com/chrisdco/incline/issues/119) RPE / set type / supersets round-trip | B shows the same sets |
| [#120](https://github.com/chrisdco/incline/issues/120) Circumference via outbox + LWW | Measures match |
| [#121](https://github.com/chrisdco/incline/issues/121) Custom programs + active program (UUID or seed id) | B follows the same week/day |
| [#122](https://github.com/chrisdco/incline/issues/122) Account prefs (theme, rest defaults, ghost — not haptics/reminders) | Theme/rest match; reminders stay per device |
| [#213](https://github.com/chrisdco/incline/issues/213) Snackbar feedback with undo | Gym-smoke: undo restores, no collision with rest timer |
| [#214](https://github.com/chrisdco/incline/issues/214) Share capture outside native modals | Share works from modal-hosted screens |

Buffer rule: whatever the matrix finds (RLS, blocked pull cursor, photo
queue, account-switch wipe) outranks new features — file it as
`matrix-*` and fix only that path.

## Build 2 — next native build (planned 2026-11-13)

Goal: a fresh install on a real phone that feels clearly different. Over-the-air
work lands first; native pieces ship together in one build.

1. [x] **Ask Phase 2, rest (OTA):** "Ask about this" on cards across the app
   (Home, Progress, workout summary) opening a thread with the card attached;
   proposal cards from chat applied with one tap; the idle brief reuses the
   answer-card components. Done: exercise + workout summary + insight tiles
   (#371), proposal cards (#373), Home + Progress section links and brief
   answer cards.
2. [ ] **Native Google + Apple sign-in** (Clerk `useSignInWithGoogle` from
   `@clerk/expo/google`, `useSignInWithApple` + `expo-apple-authentication`).
   Needs Google Cloud OAuth clients (user): Android (package + SHA-1 of the EAS
   signing cert), iOS (bundle id), web (what Clerk verifies against). Browser
   SSO stays as fallback; email code stays.
   Android code merged (#379, `src/auth/use-google-sign-in.ts`), gated on
   `EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID`, now set in every eas.json
   profile (OAuth clients + Clerk done 2026-11-16). Apple: iOS phase.
3. [x] **Voice in Ask:** hold-to-talk, `expo-speech-recognition`, on-device
   where supported (ASK-UI.md "Voice"). Mic replaces send while the input
   is empty; `src/ai/voice.ts`. Lands with the Build 2 APK.
4. [x] **Health Connect, read only** — [HEALTH.md](decisions/HEALTH.md):
   `HealthPort` + Health Connect adapter, sleep/RHR/HRV/weight/steps,
   readiness on Home and an Ask read tool. Samsung Health via its Health
   Connect sync. Code merged; needs the Build 2 APK to run (native module,
   minSdk 26). Verify on the phone after step 6.
4b. [x] **Share fixes (Build 2):** Download saves to Photos
   (`expo-media-library`, write-only), image + caption + optional app link
   (`react-native-share`, `EXPO_PUBLIC_APP_SHARE_URL`), square export
   (#377, #378).
4c. [x] **Build 2 polish:** resizable widgets (size passed to layouts via
   the expo-widgets patch), monochrome notification + themed icon,
   launcher shortcuts (`plugins/with-app-shortcuts.js`).
5. [x] **G2 attestation** (FOUNDATION-REVIEW.md): Play Integrity token + one-time
   nonce on every managed-AI call (`src/ai/integrity.ts`); the edge grades it
   (`_shared/edge/integrity.ts`, policy in `src/contracts/ai/integrity.ts`) and
   halves the quota for unverified calls, testers exempt, never a hard block.
   Off until the user adds the secrets: enable the Play Integrity API in Cloud
   project 693170623852, create a service account, set
   `PLAY_INTEGRITY_SERVICE_ACCOUNT` + `PLAY_INTEGRITY_CERT_SHA256` (EAS
   signing cert, base64url) as function secrets. iOS App Attest: iOS phase.
5b. [x] **Settings + Profile order:** appearance first (mode inline), then
   basics, rest timer, in-session, linked screens; Profile gains Records,
   Progress photos, Appearance and Settings rows.
5d. [x] **Surface parity:** muscle review moved to `src/contracts/coaching`;
   MCP/Ask `get_training_summary` returns it, web Progress shows it. Rule in
   AGENTS.md. Open: period headline and the full-range volume chart on web.
5e. [x] **Always-latest share link** ([RELEASES.md](decisions/RELEASES.md)):
   `EXPO_PUBLIC_APP_SHARE_URL` → `app-release` function, fed by the EAS build
   webhook. **User:** add repo secrets `EXPO_TOKEN` + `EAS_WEBHOOK_SECRET` so
   `release-mirror.yml` keeps a permanent copy (EAS artifacts expire ~14 days).
5f. [x] **Plateau fixes on every surface** ([PROGRESSION.md](decisions/PROGRESSION.md)):
   app (Progress, fix screen, workout summary, home insight, lift page,
   Settings → Coaching), MCP (review + propose), Ask (review + propose card),
   web (Progress section, Send to app / Not now / Withdraw, Settings).
   Verify on device after the next OTA: Claude proposal → inbox → Apply →
   next session load → Undo.
5g. [x] **What's new:** one pack (`src/contracts/releases/whats-new.ts`):
   app carousel sheet on Home (replaces the Ask sheet; swipe, dots, fixed
   height, Try it / Later, seen per item), web dashboard cards, and each
   build's notes in `app_releases` filled from the pack by the webhook.
   Update-available card done (runtime compare, RELEASES.md "Update available").
5h. [ ] **Abuse layers 6-8** ([ABUSE.md](decisions/ABUSE.md)): new-account
   quota ramp, anomaly alert, cost ledger.
5c. [ ] **Later (user call):** the teal/blue gradient background theme as an
   Appearance preset (presets list in `appearance.tsx`).
6. [x] **Build + install:** EAS preview build on the user's phone (Build 2,
   alpha, Nov 18; runtime f2a3b84), full gym smoke ongoing
   (installed directly, not through Play). User-owned before it: Google
   OAuth clients (2). The Play Console Health Connect declaration is only
   needed before the first upload to a Play track.

7. [x] **Warm-ups saved to the routine** (user, Nov 25; MCP `create_routine` can't set warm-ups yet): a routine row gets a
   warm-up count (`template_exercises.warmup_sets`, local + Supabase + sync
   mapper), starting a workout creates those warm-up rows first (seeded from
   last time's warm-ups), the routine editor edits it, and the finish diff
   treats a warm-up count change like a set-count change (contract:
   `src/contracts/templates/session-changes.ts`; drop sets stay per-day).
   Today warm-ups vanish next time and the working sets sit in their place.
   Parity: MCP `get_routine` + web routine view show warm-ups.
8. [ ] **Fatigue-aware load suggestions** (later): a suggestion from last
   time ignores order and fatigue. Adjust for position in the workout,
   earlier exercises hitting the same muscles, and a lift done after its
   usual slot. One small, explainable factor per cause, tunable in
   `src/contracts/coaching/`, never a black box.
9. [ ] **Home suggestion card repeats** (bug): it can suggest an exercise or
   routine already done that day or last session. Exclude same-day and the
   last session's routine before ranking; month-long arcs come with plans.
10. [ ] **Try agent-driven E2E** (`e2e` by e2e-inc, Apache-2.0): its MCP
   server gives the coding agent an accessibility-tree view of the emulator
   (cheaper than screenshots), and recorded steps replay in CI with no model
   call. Candidate to replace the deferred Maestro plan above; try it on one
   flow (start routine → finish → routine updated) before adopting.

## P0 — Complete & trustworthy (work top-down)

### A. Units and denominators (decisions everything assumes)

Verify in session plus charts. Related: #126.

Decided: canonical kg/cm storage, convert at the edges, optional per-exercise
display unit ([TECH-DECISIONS §15](./decisions/TECH-DECISIONS.md)). Deploy
`supabase/units-canonical.sql` once with the app update.

- [#136](https://github.com/chrisdco/incline/issues/136) unit toggle relabels instead of converting — **addressed** (§15); close after an imperial gym-smoke
- [#144](https://github.com/chrisdco/incline/issues/144) bodyweight chart ignores unit changes — **addressed** (§15); close after a toggle check
- [#165](https://github.com/chrisdco/incline/issues/165) warm-ups inflate displayed volume and counts
- [#190](https://github.com/chrisdco/incline/issues/190) exercise history counts warm-ups as work

### B. Write-path durability

Verify: kill the app mid-anything, no half-states, no lost edits.

Foundation landed: `mutate()` (`src/db/write.ts`, #260) runs each write plus
its outbox enqueues in one transaction and rethrows enqueue failures. Session,
template, exercise and measure writes use it; profile/program/notes/photos
are migrating next. #142 and #197 belong to the session-engine work.

- [#137](https://github.com/chrisdco/incline/issues/137) outbox coalesce non-atomic, crash loses mutations
- [#138](https://github.com/chrisdco/incline/issues/138) background enqueues swallow errors — **addressed** where writes use `mutate()`; close when profile/programs migrate
- [#141](https://github.com/chrisdco/incline/issues/141) finish / discard / remove not transactional — **addressed** (#260); close after a kill-mid-finish smoke
- [#142](https://github.com/chrisdco/incline/issues/142) duplicate open logs + double-tap finish guards
- [#197](https://github.com/chrisdco/incline/issues/197) duration edit can implicitly finish a workout

### C. Sync convergence

Verify with the two-device matrix. Related: #83.

Protocol rewrite landed (batched `sync_push` RPC, server-side LWW, per-table
cursors; see [TECH-DECISIONS §13](./decisions/TECH-DECISIONS.md)). It needs
`supabase/sync-schema.sql` deployed first, then the two-device matrix run on
the new protocol before #139/#140/#201 close.

- [#139](https://github.com/chrisdco/incline/issues/139) push batch head-of-line blocking + poison rows — **addressed** (per-row status, quarantine at 8 attempts, keyset paging past 200); close after the matrix
- [#140](https://github.com/chrisdco/incline/issues/140) shared pull cursor stalls / under-pulls big restores — **addressed** (per-table `(updated_at, id)` cursors, page until exhausted, transactional pages, blocked-row retry set); close after the matrix
- [#143](https://github.com/chrisdco/incline/issues/143) two-device concurrent edits silently lose one side — **fixed in code** ([SYNC-MERGE](./decisions/SYNC-MERGE.md)); needs `supabase/sync-schema.sql` run again on the server, before the app update. Left: app settings still merge as one row
- [#199](https://github.com/chrisdco/incline/issues/199) outbox write amplification per keystroke — **addressed** (one transaction per committed field, volume recomputed at finish, #260); close after a session smoke
- [#201](https://github.com/chrisdco/incline/issues/201) wrong-audience JWT retries forever — **addressed** (local aud/role/exp/sub pre-flight, auth errors stop the run and never bump attempts); close after the matrix

### D. Trust and visibility

Verify: stolen-device scenario, prod signal.

- [#145](https://github.com/chrisdco/incline/issues/145) sign-out leaves full DB on disk
- [#146](https://github.com/chrisdco/incline/issues/146) account reset has two paths, different completeness
- [#191](https://github.com/chrisdco/incline/issues/191) error-boundary leaks and loops
- [#154](https://github.com/chrisdco/incline/issues/154) no crash reporting / production monitoring

### E. Session state

Verify: gym loop, no lost edits.

- [#156](https://github.com/chrisdco/incline/issues/156) rest-time edits are memory-only — needs a store design
- [#168](https://github.com/chrisdco/incline/issues/168) rest seeding skips the second session
- [#157](https://github.com/chrisdco/incline/issues/157) new exercises show no assist until remount
- [#164](https://github.com/chrisdco/incline/issues/164) optimistic set toggles can race
- [#167](https://github.com/chrisdco/incline/issues/167) set undo holds only one delete
- [#169](https://github.com/chrisdco/incline/issues/169) replaced exercise can land in wrong slot
- [#170](https://github.com/chrisdco/incline/issues/170) workout-notes draft lost on navigate-away
- [#171](https://github.com/chrisdco/incline/issues/171) pause state is memory-only
- [#172](https://github.com/chrisdco/incline/issues/172) empty workouts can be finished

### F. Dead-ends and states

Verify: no stuck screens, every tap lands somewhere sane.

- [#155](https://github.com/chrisdco/incline/issues/155) failed reports spinner forever, no retry
- [#158](https://github.com/chrisdco/incline/issues/158) nested hero pressable double-navigates
- [#159](https://github.com/chrisdco/incline/issues/159) preview Start button scrolls away
- [#185](https://github.com/chrisdco/incline/issues/185) calendar stats failure shows empty calendar
- [#174](https://github.com/chrisdco/incline/issues/174) exercise detail retry noop for catalog ids
- [#151](https://github.com/chrisdco/incline/issues/151) cold-start notification tap never routes
- [#152](https://github.com/chrisdco/incline/issues/152) rest tap after finish hits a dead session
- [#188](https://github.com/chrisdco/incline/issues/188) weekly digest quotes a stale week (coach-owned, P0-listed)

### P0 — remaining open (ungrouped, still P0-owned)

Forms/editors, measures, tools, photo quota, template identity, infra,
a11y/sweeps:

[#247](https://github.com/chrisdco/incline/issues/247) (Expo SDK 58 upgrade — **landed in #249**; Android widgets + `alarmClock` rest delivery adopted from it; device/release smoke still owed),
[#160](https://github.com/chrisdco/incline/issues/160),
[#161](https://github.com/chrisdco/incline/issues/161),
[#162](https://github.com/chrisdco/incline/issues/162),
[#163](https://github.com/chrisdco/incline/issues/163),
[#150](https://github.com/chrisdco/incline/issues/150),
[#176](https://github.com/chrisdco/incline/issues/176),
[#179](https://github.com/chrisdco/incline/issues/179),
[#182](https://github.com/chrisdco/incline/issues/182),
[#183](https://github.com/chrisdco/incline/issues/183),
[#184](https://github.com/chrisdco/incline/issues/184),
[#186](https://github.com/chrisdco/incline/issues/186),
[#193](https://github.com/chrisdco/incline/issues/193),
[#195](https://github.com/chrisdco/incline/issues/195),
[#196](https://github.com/chrisdco/incline/issues/196),
[#203](https://github.com/chrisdco/incline/issues/203),
[#204](https://github.com/chrisdco/incline/issues/204),
[#207](https://github.com/chrisdco/incline/issues/207),
[#208](https://github.com/chrisdco/incline/issues/208).

## P1 — Habit loops

- [#122](https://github.com/chrisdco/incline/issues/122) account prefs sync (verify-to-close, see top)
- [#24](https://github.com/chrisdco/incline/issues/24) workout duration target per template
- [#71](https://github.com/chrisdco/incline/issues/71) high-ROI clean additions backlog (ranked)
- [#94](https://github.com/chrisdco/incline/issues/94) body measurement goals — keep open; build only with regular Measures use
- [#175](https://github.com/chrisdco/incline/issues/175) onboarding goal required
- [#177](https://github.com/chrisdco/incline/issues/177) bodyweight dead-ends + silent load failure
- [#178](https://github.com/chrisdco/incline/issues/178) muscle filter omits five groups
- [#180](https://github.com/chrisdco/incline/issues/180) photo compare empty state has no next step
- [#187](https://github.com/chrisdco/incline/issues/187) 1RM calculator needs too many taps
- [#205](https://github.com/chrisdco/incline/issues/205) charts + toasts a11y batch
- [#215](https://github.com/chrisdco/incline/issues/215) tokenized search with typo tolerance + recency

## AI track ([AI-ARCHITECTURE.md](decisions/AI-ARCHITECTURE.md), platform: [AI-PLATFORM.md](decisions/AI-PLATFORM.md))

AI proposes, rules verify, the user applies. Work the steps in order; each
step's issue is opened when it starts. Evals live in [evals/](../evals/README.md).

- [x] **0. Write-up + evals:** decision doc, [resources](ai/RESOURCES.md), the
  narrate eval (runnable), and the voice and template fixtures.
- [ ] **1. Foundations + AI UI kit:**
  - `src/ai/`: adapters, router, tasks, guardrails, proposals/undo.
  - `src/components/ai/*`.
  - [x] `ai_feedback` and `ai_activity`, the UI kit, AI settings (#307–#310).
  - [x] Platform prep (AI-PLATFORM §10): `src/contracts/` boundary + Deno
    sync (#312), action registry, `ai_activity.actor` / `device_id`, remote
    kill switches (`ai_flags`).
  - [x] `ai-task` edge function (deployed; `supabase/ai-task.sql` applied):
    task table, per-user cache + quota, kill switch, Groq primary with an
    optional fallback upstream. Cloudflare AI Gateway = set `AI_BASE_URL`.
  - [x] `ai-task` secrets set (`CLERK_FRONTEND_API`, `GROQ_API_KEY`, 2026-11-04).
  - Picks up #148 and #189.
- [x] **2. Templates AI:** `TemplateDiff` to create, modify, duplicate, or
  build a template from a workout; editor chips (#330–#333).
  - [x] MCP v1 (#242): `incline-mcp` live, 10 tools, personal tokens from
    Settings → AI → Connect AI apps. OAuth and `propose_*` tools come later.
- [ ] **3. Plans + challenges:**
  - [x] AI plan builder (#335): Workouts → "Build a plan with AI". Length
    presets (1–12 wk), days, goal, level, time, equipment + free text
    ("Winter Arc"). Code owns the skeleton (docs/decisions/PROGRAMMING.md);
    the model picks exercises; saved as routines + program, one undo.
    `plan_build` task, 10/day.
  - [x] Eval set for plan drafts (#339, `evals/plans`, Groq 91%).
  - [x] Check-ins / streaks for the active plan (#340): week dots, streak,
    best, "Run it again".
  - [x] Change a plan by asking: `plan_edit` task, ops move/remove/add day,
    weeks, swap exercise, rename; preview + one undo. `evals/plan-edit`.
  - [ ] Device test of the builder, check-ins and plan edits.
  - [ ] Community/marketplace plans (later).
  - [ ] **Plans direction** ([decisions/PLANS.md](decisions/PLANS.md) §11), in order:
    - [x] `plans-overview`: Programs → Plans in copy; plan screen opens on
      this week, today first; phases (Base/Build/Peak/Deload, derived);
      adherence; sets per muscle vs the PROGRAMMING band. App, web plan page,
      MCP/Ask `list_programs` (`plan`, MCP 1.4.0).
    - [x] `plans-goal-end`: `goal`, `body_goal`, `key_lifts` (SQLite + `user_programs`;
      the end date is start + weeks, no column). A finished plan schedules
      nothing (Home, Ask, web, MCP say so) and offers Run it again; editor sets
      goal, bodyweight goal, key lifts with targets; the builder sets the goal
      and its main lifts; key lifts show on track on the plan screen, the
      exercise page, the web plan page and MCP/Ask `list_programs` (`goal`,
      MCP 1.6.0). Bundled plans get default goals in code.
      - [ ] Follow-ups: goal and key lifts in the web plan editor and MCP
        `edit_program`; key-lift line on the workout summary; "by date" in
        the editor (`weeksUntil` is in the contract). MCP reads key lifts
        from the recent-sets window (last 150 workouts).
    - [ ] `plans-shift`: missed sessions move to the next open day, a missed
      week pauses (`shift_days` on the active plan); replaces the catch-up card.
    - [ ] `plans-report`: end-of-plan report + phase completion (Tilt), app,
      web, MCP `get_plan_report`.
    - [ ] `plans-adapt`: plateau-in-phase context, deload pulled forward,
      readiness → today at deload volume, autonomy modes.
    - [ ] `plans-crowds`: builder presets (time-poor, returning, beginner),
      restart from Base.
    - [ ] Coach view: proposals carry the plan contract; person page and
      `get_person_summary` run `planOverview` (PEOPLE step 7).
    - Known limits of `plans-overview`: web and MCP count days in UTC (no
      viewer timezone), as `next_workout` already does; bundled (seed)
      plans have no server overview (not synced); Home's Today card still
      cycled a finished plan until `plans-goal-end` (fixed).
- [ ] **4. Smart surfaces + personalisation:**
  - [ ] **Ask chat** — design in [AI-CHAT.md](decisions/AI-CHAT.md): device-side
    agent loop (own OpenAI-compatible adapter), `ai-chat` streaming proxy,
    local threads, memory facts.
    - [x] Phase 0.5 contracts + runtime (#355), `ai-chat` gateway + model
      catalog G8 (#356), the 9 read tools on SQLite shared with incline-mcp (#357).
    - [x] Phase 1 core: threads (`023_chat`), Ask composer + recent chats,
      thread screen with streaming, tool activity line, source chips, stop;
      each turn recorded in AI data use.
    - [ ] Phase 1 device test against the live gateway (signed in, real key).
    - [ ] Phase 2 data cards → 3 memory → 4 in-session sheet.
  - [ ] **Foundation review** — [FOUNDATION-REVIEW.md](decisions/FOUNDATION-REVIEW.md):
    [x] G1 consent (#353), [x] G9 data use (#354), [x] G8 catalog (#356).
    G2 attestation with the next native build; G3/G7 before Health Connect;
    G5/G6/G11 with nutrition; G10 with MCP OAuth.
  - Context chips, the Ask sheet, and voice logging (gym loop: Hevy/Strong
    side-by-side check before PR).
  - `coach_memory` learning, the "What Incline knows about you" screen, and
    the activity log.
- [ ] **5. Health Connect:** read activity, sleep, HRV, weight and nutrition;
  write workouts; readiness rule (#7).
- [ ] **6. Nutrition logging:** grounded in Open Food Facts and USDA;
  two-way sync with Samsung Health through Health Connect.
- [ ] **7. On-device:** `expo-ai` adapter (0.3.0 builds on Expo 58; no
  SDK 59 wait). Steps: (a) notes and summaries offline; (b) offline Ask
  with a small read-only tool set; plans later. It needs a native build slot
  and a real supported phone (no Gemini Nano on the emulator). Caveats are
  in AI-MODELS.md, "AI on the phone itself".

## P2 — Coaching & intelligence

- [#126](https://github.com/chrisdco/incline/issues/126) reconcile stored `total_volume` vs working-set volume — one written rule, no silent history rewrite (Track B)
- [#27](https://github.com/chrisdco/incline/issues/27) AI workout suggestion from history
- [#40](https://github.com/chrisdco/incline/issues/40) coaching insights engine
- [#73](https://github.com/chrisdco/incline/issues/73) advanced analytics (deferred, scope TBD)
- [#148](https://github.com/chrisdco/incline/issues/148) narrate auth falls back to audience-less verify
- [#153](https://github.com/chrisdco/incline/issues/153) custom exercise names reach the LLM unsanitized
- [#189](https://github.com/chrisdco/incline/issues/189) client and edge number-gates drifted
- [#192](https://github.com/chrisdco/incline/issues/192) program-day math breaks on DST
- [#194](https://github.com/chrisdco/incline/issues/194) home PR count is all-time, misleads narration
- [#202](https://github.com/chrisdco/incline/issues/202) summary narration effect thrashes
- [#206](https://github.com/chrisdco/incline/issues/206) cache, milestones + month fallback batch
- [#239](https://github.com/chrisdco/incline/issues/239) satellite: incline-insights (plateau, strength trends)
- [#240](https://github.com/chrisdco/incline/issues/240) satellite: incline-coach rules pack
- [#243](https://github.com/chrisdco/incline/issues/243) ecosystem: multi-vendor training contexts

## P3 — Social & platform growth (after P0 proven)

- [#78](https://github.com/chrisdco/incline/issues/78) public workouts / friends / shared sessions
- [#125](https://github.com/chrisdco/incline/issues/125) signed URLs for shared/public views (after #78)
- [#109](https://github.com/chrisdco/incline/issues/109) session photo upload for backup (private first)
- [#123](https://github.com/chrisdco/incline/issues/123) / [#124](https://github.com/chrisdco/incline/issues/124) photo bucket + durable queue
- [#7](https://github.com/chrisdco/incline/issues/7) Apple Health / Google Fit sync
- [#25](https://github.com/chrisdco/incline/issues/25) smart rest timer (HealthKit — needs P3 platform)
- [#30](https://github.com/chrisdco/incline/issues/30) template marketplace
- [#181](https://github.com/chrisdco/incline/issues/181) share cards export one slide silently
- [#244](https://github.com/chrisdco/incline/issues/244) ecosystem: importer coverage parity

## P4 — Target architecture (document patterns, don't build)

- [#83](https://github.com/chrisdco/incline/issues/83) sync/platform evolution (GC, conflicts, API boundary)
- [#112](https://github.com/chrisdco/incline/issues/112) native Google account picker
- [#198](https://github.com/chrisdco/incline/issues/198) UUID backfill scans every launch
- [#216](https://github.com/chrisdco/incline/issues/216) pnpm workspaces migration
- [#241](https://github.com/chrisdco/incline/issues/241) satellite: export bridges
- [#242](https://github.com/chrisdco/incline/issues/242) satellite: incline-mcp + CLI

## Week-2 track choice (pick exactly one when P0 prove passes)

- **Track A — Session alerts** (recommended if gym use is daily): rest
  remaining on lock (needs native build), one abandoned-session ping
  (~20–30 min, tap → session), rest-tap deep-links to the live session.
  Out of scope: log-set from notification, extra nags. Home-screen widgets
  and `alarmClock` rest delivery already shipped; Track A builds on that.
  SDK 58 supplies the native path for `rest-lock` (Android ongoing
  notification via `expo-widgets` `createCustomNotification`, iOS Live
  Activity + `delivery: 'alarmClock'`) — see
  [#247](https://github.com/chrisdco/incline/issues/247) before designing it.
  **Rest on lock/shade: built (Android); gated on Rest timer alerts and
  public on the lock screen in Build 4.** Ongoing
  `RestTimer` custom notification (`src/widgets/rest-notification.tsx`,
  `src/lib/rest-ongoing/`): native header chronometer via the expo-widgets
  patch, "Until …" + "Next: Set 3 · 80 kg × 8", Skip / +30s mirrored into
  `rest-timer-store`. With the app dead, presses update only the
  notification; the rest-complete alarm is not moved. iOS → #282.
- **Track B — Analytics honesty** ([#126](https://github.com/chrisdco/incline/issues/126)):
  stored vs working volume, one definition across Progress / recap / ghost.
- **Track C — AI narrations live**: only with a real key deployed; prove
  Edge Function + stub safety, wording never invents loads.

GitHub hygiene: Track A → open 2 issues (lock/shade rest, abandoned
ping); Track B → work #126; Track C → comment on #99. Close children
#119–#124 when the matrix row passes, not on merge.

## Deferred / needs-decision (do not pile up again — each needs a decision + issue before work)

- #136 convert-vs-freeze for unit conversion
- #156 rest-persistence store design
- Picker unification for edit-workout
- Webhooks for out-of-band Clerk deletes
- Streak grace definition
- History pagination rework
- Sentry sourcemaps (needs tokens)
- Playwright `data-testid`s + build-start CI
- Web a11y batch (44pt, labels, table scroll)
- Seed-template names; dupe-tolerant custom matching
- Tx-read interleaving note (Batch C)
- Reduced-motion gating
- GestureDetector press refactor (+ ground-truth shared values)
- Home feed FlatList→FlashList (+ HistoryRow memo, getItemType)
- NativeTabs migration; measureLayout→onLayout cache;
  SafeAreaView→contentInset; fonts config plugin (needs rebuild)
- Monorepo React version split (accepted: pinned per runtime)
- Session-set virtualization; useTransition refactors (manual busy states are fine)
- Serialization micro-cuts

Rule going forward: a deferred item re-enters only via a tracked issue
linked from its milestone — never as an untracked bullet in a new doc.

## Resolved — no action (kept so they are never re-litigated)

- **A6** volume tap flips units — kept deliberately (visible toast,
  display-only). Ruled irrelevant 2026-09-29.
- **A1** no steppers — decided: no steppers (Hevy/Strong don't; clutter);
  tap-prev-to-copy everywhere instead. Live session wired; edit-workout
  NOT wired (`edit-workout/[id].tsx`).
- **A7** Add Exercise only at top — decided: mirror CTA at bottom of
  scroll (sticky bar would collide with RestTimer/undo pill). Shipped via
  set-row ergonomics.
- **B2** new routine drops duration — verified in code; fixed via
  routine-duration branch (persist on create/duplicate/from-log).
- **C1** warm-ups inflate volume — verified root cause; owned by #165 /
  #126 (working-only everywhere).
- **D4** account-switch reset incomplete — fixed via sync-loss-guards
  (device vs account prefs partition).
- **#158** done. **#224** (this tracker's meta-issue): close when this
  queue merges — milestones + this file replace it.
- Second-pass 2026-09-25 fixes (web purge, storage purge, pagination,
  unit normalization, aggregates, import guards, outbox dedup, write
  queue, deletion states, edge parity, etc.) — all landed; see
  `archive/` for the original lists.
