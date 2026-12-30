# Plans: adapt, show where you stand, pay off (2026-12-09)

Status: direction accepted by the owner's brief (Dec 2026); phase 1 built.
Owner: `src/contracts/plans`. Builds on [PROGRAMMING.md](PROGRAMMING.md)
(the evidence and the numbers), [PROGRESSION.md](PROGRESSION.md) (plateaus,
fixes, autonomy), [PEOPLE.md](PEOPLE.md) (coaching others),
[ROUTINE-CHANGES.md](ROUTINE-CHANGES.md), [CHARACTER.md](CHARACTER.md).

**The problem.** A program today is a grid of Week 1..N. It cycles silently
past its end, a missed day just turns into a grey dot, and nothing tells you
whether the block is working. The user wants Plans to "feel meaningful and
contribute to help the user": adapt to the person, show where they stand,
pay off at the end, and later let them run someone else's training.

**The bet.** Everything a plan needs to say is already in synced data: the
program, its slots, the active-program anchor and the logged sets. So the
indicators are *derived*, never stored, and one contract computes them for
the app, web, MCP, Ask and (later) a coach looking at a friend. New stored
fields are only the things a person decides: goal, end date, lift targets.

Evidence grades as in PROGRAMMING.md: **A** meta-analysis / position stand,
**B** trials, **C** consensus, coaching convention or app practice.

## 1. Naming

- **Plans** in every user-facing string: the Workouts tab segment, the plan
  screen, toasts, empty states, web nav, Ask and MCP descriptions.
  **Routines** stay routines: a plan is weeks of routines.
- Code, tables, routes and MCP tool names keep `program` (`list_programs`,
  `edit_program`, `/program/[id]`, `user_programs`). Renaming them would
  break synced rows, deep links and connected AI clients for no user gain.
  Tool descriptions say "plan (program)" so Claude uses the user's word.

## 2. Structure: goal, end, phases

| Piece | Now | Direction |
|---|---|---|
| Length | `weeks`, cycles forever from the activation day | Ends. After the last week the plan is **finished** (the report shows, Home stops scheduling it) until "Run it again" |
| Phases | None ("Week 1..N") | Named per week: **Base, Build, Peak, Deload** (§2a). Derived, so every existing plan gets them |
| Goal | Only in the AI builder's prompt | `goal` on the plan: hypertrophy / strength / general (the PROGRAMMING goals) |
| End date | Implied by weeks | `ends_on` follows from activation + weeks; a person may set a date instead ("by 1 March") and the builder fits the weeks |
| Key lifts | None | Up to 3 `key_lifts` with an optional target (e1RM or a load × reps). Picked by default from the plan's `main` slots |

### 2a. Phases are the effort ramp, named

PROGRAMMING §3 already prescribes the ramp: a block starts about 3 reps in
reserve and ends about 1 short, then a reduced deload week (§4). The phase
names are that ramp in plain words, so they cost no new rule:

| Phase | Week inside a block | Target effort | Copy |
|---|---|---|---|
| **Base** | first week (≈3 RIR) | stop ~3 reps short | "Settle in: learn the weights" |
| **Build** | middle weeks (≈2 RIR) | stop ~2 short | "Add a little each week" |
| **Peak** | last hard week (≈1 RIR) | stop ~1 short | "Hardest week of the block" |
| **Deload** | the reduced week | half the sets, 3+ short | "Lighter on purpose: recover to train again" |

- A week is a **deload** when every session in it is a deload routine (the
  builder names them "… (Deload)", the Adjust screen's lighter day too).
- Blocks run between deloads. A one-week block is Build.
- Linear-to-peak naming over block periodization is a simplification; the
  evidence for any one periodization model over another is weak once volume
  is equated (Moesgaard 2022, **A**: periodized vs non-periodized similar
  for hypertrophy, small edge for strength). The names are for orientation,
  not a claim of a superior model.

## 3. Opening view: this week, today first

The plan screen opens on **where you are**, not on the whole grid:

1. Header: name, **phase + week** ("Build · week 2 of 6"), and the plan's
   end ("ends 20 Jan").
2. **Today** first: today's session with Start, or "Rest day" with what's
   next. Then the rest of this week, each day marked done / missed / coming
   up. Done days show the routine you actually did.
3. **This week's numbers**: sessions done of due, and sets per muscle vs the
   target band (§5).
4. The full schedule below, grouped by phase ("Weeks 1–3 · Base → Peak").

Content is full-bleed (`Bleed` / `FlushGroup`), no card per day (SYSTEM.md).

## 4. Adapting

### 4a. Missed sessions shift instead of piling up (shipped: plans-shift)

The plan is the person's (or coach's) week; the calendar bends around life.
All of it is derived in `contracts/plans/plan-shift.ts` from the slots, the
finished workouts and a small `adjustments` record, so app, web, MCP and Ask
say the same thing. Days are day numbers (no timezone maths inside).

- **Start day.** Weeks anchor on the day the plan starts: today, or a day
  the person picks in the next week ("Weeks run Wed to Tue"). Stored as
  `starts_on` (date) beside `started_at`, so servers in UTC never read the
  start a day early. Before it starts, Home and the plan say "Starts Wed".
- **Matching.** A finished workout counts for a session by routine first,
  then by being on the session's planned day; anything else is extra.
- **Shift.** Undone sessions this week keep their order and are placed from
  today, at most one a day, pushing later ones ("Moved from Mon").
- **Never stack, 48 h.** A moved session never lands the day after one
  that works the same primary muscles (PROGRAMMING §2). What can't fit
  before the week ends is `wont_fit` with a quiet note ("Legs won't fit:
  the week moves on"); it is never doubled up.
- **Person-driven.** On today's session: *Not today* (moves to tomorrow,
  the rest shift behind) and *Skip this week* (with *Put back*). Each is a
  toast with Undo. A suggestion engine (plans-adapt) can later propose the
  same operations; the person always applies them.
- **A whole missed week** (0 done in a completed week) **pauses** the plan:
  the plan week repeats and the end date moves. *Keep dates fixed* turns
  this off for people training to a date.
- **Two or more weeks away**: "Welcome back" with *Pick up at week N* or
  *Restart*; from four weeks it suggests a lighter first week (strength is
  largely kept for about 4 weeks off, Bosquet 2013, **A**). Picking up
  dismisses the offer for that run.
- **Storage**: `adjustments` JSON on the active plan (`{v:1, skips,
  postpones, keepDates?, pickedUp?}`, session key = week-start date + index,
  pruned after 28 days), synced with `user_active_program`. Pauses are
  derived, not stored; slots are never rewritten. The catch-up card is gone.

### 4b. Plateaus, readiness and deloads

- **Plateaus** come from PROGRESSION §1–2 unchanged. Inside a plan they get
  context: a stall in **Peak** is expected fatigue ("deload is next week,
  hold"), a stall in **Base/Build** goes to the normal fix card. Program-wide
  fatigue (fix #1) proposes **pulling the deload forward** instead of
  inserting one.
- **Readiness** (Health / "Go lighter") adjusts *today*, never the plan:
  low readiness offers today's session at deload volume (same exercises,
  half the sets). Session-aware adaptation is PRODUCT-STRATEGY §3.
- **Autonomy** reuses `progressionAutonomy` (PROGRESSION §6): Ask first /
  Auto-apply small fixes / Off. Shifts in §4a are "small" (reversible,
  same sessions); pulling a deload forward or dropping a session asks first.
  Coach and AI proposals always ask.

Shipped (plans-adapt, `contracts/plans/plan-adapt.ts`): "Take a lighter
week" when several lifts stall together (program-wide fatigue) and the
deload isn't next week; "Hold until the deload" when it is; "Make today
lighter" after "Go lighter" on Home (app only, the choice lives there).
Lighter = same exercises, half the working sets (rounded up), applied when
the session starts. It's stored in the plan's adjustments (`light`,
`dismissed`), so app and web agree. Stall context in Peak or just before a
deload is shown on the stalled-lift screens. Every suggestion is applied by
the person (Apply, or Not now; both have Undo). Autonomy (auto-apply) is not
wired yet: the `plan_suggestion` events (shown/applied/dismissed) show
which rules people take before any of them runs on its own. Note: app
builds before this drop `light`/`dismissed` when they write adjustments.

## 5. Indicators

All derived by `src/contracts/plans/plan-overview.ts` from synced data.

| Indicator | Rule | Why |
|---|---|---|
| **Adherence** | Sessions done of sessions due so far; this week and whole plan. Any finished workout on a scheduled day counts; extra days are shown, never penalised | Doing it beats optimising it (ACSM 2026, **A**) |
| **Sets per muscle vs band** | This plan week's fractional working sets (primary 1, secondary 0.5) per major muscle, against the PROGRAMMING §2 band for the person's experience (beginner 6–10, intermediate 10–16, advanced 12–20). Planned sets shown beside done | Volume dose-response (Pelland 2024, **A**) |
| **On track vs target** (phase 2) | Key-lift e1RM trend over the plan vs the target, needing ≥3 sessions of the lift. "On track", "Behind: about X kg short at this rate", never a prediction past the end date | Explainable, no invented numbers |
| **Phase completion** | All due sessions of a phase done or shifted | Marks progress without a daily streak |

Wording rules: below the band says "below the usual range", not "bad";
a deload week shows "Deload: lighter on purpose" instead of the band;
missed is muted, never red (as `PlanProgressCard` already does).

## 6. Incentives (no dark patterns)

What exists: week dots, a session streak and best streak (#340).

Add:
- **Phase completion**: a one-line moment when a phase ends ("Base done:
  4 of 4"). Tilt reacts (happy; excited when a phase had a PR). One face,
  glyph-sized, never in the gym loop (CHARACTER.md).
- **End-of-plan report** (§8): the payoff, and "Run it again" / "Next plan"
  (the builder seeded with what this one did).
- **Fresh starts**: a new plan or phase is a natural restart point (the
  fresh-start effect, Dai, Milkman & Riis 2014, **B**). Missed weeks show
  "pick up where you left off", not a broken chain.

Rules:
- **A missed day never resets more than the streak**, and the streak counts
  scheduled sessions, not calendar days. Habit research found a single
  missed opportunity did not derail habit formation (Lally et al. 2010, **B**).
- **No loss framing, no countdown pressure, no push to buy.** Encouragement
  supports autonomy and competence, which predicts lasting exercise
  (self-determination theory, Teixeira et al. 2012, **A**). Copy follows
  MacroFactor's "adherence-neutral" stance: the numbers describe, they don't
  scold (**C**, app practice).
- Behaviour-change evidence for apps is thin for resistance training
  specifically (mHealth RT meta-analysis 2025, **A**, adherence rarely
  measured), so incentives stay light and optional (Focus mode hides them).

## 7. Different crowds

Same engine, different defaults (the builder and the plan screen):

| Crowd | Default | Evidence |
|---|---|---|
| **Beginner** | 2–3 full-body days, 4 build weeks, no deload under 6 weeks, adherence and "sessions done" headline; sets band 6–10; plateau cards quieter (stalls are rare early) | ACSM 2026 novice guidance **A**; PROGRAMMING §4 |
| **Intermediate / advanced** | Upper/lower or PPL, 3+1 blocks, sets band and phases headline, key-lift targets on | Pelland 2024 **A** |
| **Time-poor** | "Minutes per session" drives set budget (exists); offer a 2-day or 30-min plan; supersets of non-competing muscles later | Single-set and minimal-dose strategies are effective for strength (Iversen et al. 2021, **A**; minimal-dose overview 2024, **A**) |
| **Returning after a break** | "Restart from Base" or "Pick up": loads start from the last logged sets minus ~10% for gaps over 4 weeks, one Base week before Build | Strength largely kept up to ~4 weeks off, losses after (Bosquet 2013, **A**) |
| **Hypertrophy vs strength** | Goal sets rep ranges and rest (PROGRAMMING §2); strength plans headline key-lift e1RM, hypertrophy plans headline sets per muscle | Schoenfeld 2017 **A**; Robinson 2024 **A** |

Shipped (plans-crowds, `contracts/plans/crowds.ts`): the builder's "Made
for" row (Just starting: 3 full-body days, beginner; Short on time: 2 × 30
min; Coming back: 3 days, moderate) fills length, days, session time and
level, all still editable. Comeback loads apply everywhere, not only in
plans: a lift not done for 4+ weeks starts ~10% under its last weight,
rounded down (2.5 kg steps from 20 kg). When a plan ends, the report offers
"Run it again" or a new plan, and suggests the short-on-time preset when
under half the sessions got done. `plan_built` events record which presets
people start from.

How good apps do it (for orientation, **C**):
- **Hevy / Strong**: routines and folders, no plan state; Incline's edge is
  that the plan knows the calendar and the evidence.
- **Boostcamp**: program week view and a weekly report (workouts, volume,
  PRs, week streak, muscles).
- **JuggernautAI**: readiness check-in adjusts the day; adapts session to
  session and block to block.
- **RP Hypertrophy**: per-muscle feedback (pump, soreness, workload) sets the
  next week's volume. Incline uses logged sets and RPE instead of extra
  questions, and keeps the user's or coach's plan intact.
- **Fitbod**: per-muscle recovery picks the day's work; useful, but it
  replaces the plan, which is not what Incline wants.
- **MacroFactor**: "adherence-neutral" coaching, no scolding, numbers that
  explain themselves.

## 8. Analytics: the plan report

Shown at the end of a plan (and as "So far" from week 2), app + web, and as
an MCP/Ask tool output:

- **Key lifts, start vs end**: best e1RM in the first vs last two weeks of
  the plan, change in kg and %, with the sessions behind it.
- **Volume per muscle**: average weekly sets vs the band, per phase.
- **Adherence**: done / scheduled, per phase, shifted and skipped counts.
- **Records** set during the plan; bodyweight change if logged.
- One sentence summary from the contract (Ask may reword it, never the
  numbers; AI-ARCHITECTURE).

Shipped (plans-report): `contracts/plans/plan-report.ts` on the app plan
screen, the web plan page, MCP `get_plan_report` and Ask. Records count a
lift whose in-plan best e1RM beat its pre-plan best; deload phases aren't
judged against the band. Thresholds live in `REPORT_RULES` (versioned, the
report carries `rules_version`). Still to do: phase-completion moments with
Tilt, and "Run it again" / "Next plan" at the end (with plans-crowds).

## 9. Coaching others (PEOPLE.md)

Design so the coach view falls out of the same data:

- A coach **proposes** a plan (`coach_proposals.kind = plan_new | plan_edit`,
  payload = the plan contract: name, goal, weeks, key lifts, slots with
  routines). The friend accepts (or has auto-apply on); it lands through
  `mutate()` like any local edit, with `author` credit.
- The coach's person page (web first) and MCP `get_person_summary` run the
  **same `planOverview`** on the friend's synced rows: phase, this week,
  adherence, sets vs band, key-lift trend, open stalls. Nothing new to sync.
- **Concerns** (PEOPLE §4) can attach a plan or a plan day as context
  ("Report a problem" on today's session).
- A coach sees indicators only with the `view_training` scope; plan edits
  need `edit_plans`. Server reads check the relationship row.
- Group plans (one plan, many people) are a proposal fan-out later; the
  overview per person is the same function.

## 10. Parity: what lives where

| In `src/contracts/plans` | Used by |
|---|---|
| `plan-overview.ts`: phases, this week, adherence, sets vs band, the tool shape | App plan screen, web plan page, MCP `list_programs` (active plan), Ask's `list_programs` |
| `rules.ts`: `TARGET_SETS` band beside `WEEKLY_SETS` floor/cap, `weekPlan` ramp | Builder, validator, overview |
| `program-list.ts`: schedule lines | MCP, Ask |
| `plan-shift.ts`: the shifted calendar, adjustments, start day, pauses, away offer | everything above, plus Home's next workout and web/MCP `next_workout` |
| later: `plan-report.ts` | all surfaces |

## 11. Build order (each an OTA-able PR unless marked)

1. **`plans-overview`** (this PR): rename to Plans in copy; plan screen opens
   on this week with today first; phases (derived); adherence; sets per
   muscle vs band; same overview on web and in MCP/Ask `list_programs`
   (MCP version bump). No schema change.
2. **`plans-goal-end`**: `goal`, `body_goal`, `key_lifts` columns (SQLite
   migration + `user_programs` columns, sync). The end is derived (start +
   weeks), so no `ends_on` column; "by 1 March" sets the weeks. Builder and
   plan editor ask for them; the plan ends instead of cycling ("Run it
   again"); key-lift "on track" on the plan screen, exercise page and
   summary. Edge redeploy.
2b. **`plans-arcs`**: arc presets in the builder (Build muscle, Cut, Get
   strong, Winter arc, Comeback), `body_goal` + bodyweight trend on the plan
   screen, optional steps habit from Health Connect (§12).
2c. **`plans-nudges`**: plan-day local notification, weekly check-in and
   phase-change inbox items, all opt-in and capped (§12).
3. **`plans-shift`** (shipped): missed sessions shift (§4a) from an
   `adjustments` record plus a chosen start day (`starts_on`); pause on a
   missed week, keep-dates option, welcome-back offer; replaces the
   catch-up card. App, web, MCP and Ask.
4. **`plans-report`**: end-of-plan report + phase completion moments (Tilt),
   app + web + MCP `get_plan_report`.
5. **`plans-adapt`**: plateau-in-phase context, deload pulled forward,
   readiness → today at deload volume; autonomy modes apply.
6. **`plans-crowds`**: builder presets (time-poor, returning, beginner
   defaults), restart-from-Base flow.
7. **`coach-link` plan pieces** (PEOPLE step 7): proposals carry the plan
   contract; person page and `get_person_summary` show `planOverview`.

Native build needed only for: an Android home-screen widget showing today's
plan session (widget layouts are native), and a lock-screen "plan day"
notification action. Neither blocks the list above.

## 12. Arcs: goals people actually say (owner, 2026-12-10)

People don't ask for "a 4-week upper/lower"; they say "winter arc", "build
muscle", "cut without losing strength", "get back into it". A plan carries
that intent, and the app uses it everywhere instead of being a schedule you
forget about.

**Two fields, not a zoo of plan types.**
- `goal` (training): `muscle` | `strength` | `general`. It picks rep ranges,
  rest and the headline metric (PROGRAMMING §2).
- `body_goal` (optional): `gain` | `lose` | `maintain`. It adds the
  bodyweight trend (body_measurements, or Health Connect weight) and changes
  what "on track" means.
- An **arc** is a named preset over those two plus a length and optional
  habits: the plan name and its template, no extra column.

| Arc | goal + body_goal | Length | Headline on track | Extra |
|---|---|---|---|---|
| **Build muscle** | muscle + gain | 8–12 wk | sets per muscle in band; bodyweight up ~0.25–0.5%/wk | key lifts trending up |
| **Cut** | muscle or strength + lose | 6–12 wk | key-lift e1RM held (within ~5%); bodyweight down ~0.5–1%/wk | volume not raised; deload as planned |
| **Get strong** | strength + maintain | 6–12 wk | key-lift e1RM vs target | peak week, test day |
| **Winter / Summer arc** | any + any | 8–12 wk (a season) | sessions done, streak | optional daily habit: steps (Health Connect), check-in |
| **Comeback** | general + maintain | 4–6 wk | sessions done | Restart from Base, loads −10% after 4+ wk off (§7) |

Evidence for the bodyweight rates and strength retention while cutting is
in PROGRAMMING (refs to add with `plans-arcs`); the app shows a range, never
a single "should".

**Where the plan shows up (involved, not nagging).** Each touchpoint uses
data we already have; the column says what it needs.

| Place | What it says | Data | Slice |
|---|---|---|---|
| Home Today card | today's session, phase, "2 of 4 this week" | exists | done (#499) |
| Plan screen | this week, sets vs band, key lifts on track, arc habits | goal, key_lifts | `plans-goal-end` |
| Exercise page | a key lift shows "Target 140 kg by 5 Jan · on track" | key_lifts | `plans-goal-end` |
| Workout summary | "Build week 2: 3 of 4 done; bench +2.5 kg toward target" | exists + key_lifts | `plans-goal-end` |
| Local notification | plan day reminder at the person's usual time; no remote push needed | exists (local notifications) | `plans-nudges` |
| Inbox | weekly plan check-in, phase change, missed-week offer to shift | inbox contract | `plans-nudges` |
| Tilt | phase moments (Peak week, deload, plan done), arc badge | mascot | `plans-report` |
| Ask / MCP | knows the arc and what's on track | plan contract | each slice |
| Feed (later) | "Finished Winter Arc: 34 of 36 sessions" card, opt-in | report | `social-feed` |
| Coach (later) | the friend's arc and on-track state on their person page | same contract | `coach-link` |

**Rules.** Nudges are opt-in per kind and capped (one plan nudge a day at
most); missed days are information, never red; every indicator says what it
is measured against.


## Sources

See PROGRAMMING.md for the volume, effort, load and deload sources (ACSM
2026, Pelland 2024, Robinson 2024, Schoenfeld 2017, Bell 2023, Coleman 2024).
Added here:
- Bosquet L et al. Effect of training cessation on muscular performance: a
  meta-analysis. *Scand J Med Sci Sports* 2013;23(3):e140–e149.
- Iversen VM et al. No time to lift? Designing time-efficient training
  programs for strength and hypertrophy: a narrative review. *Sports Med*
  2021;51:2079–2095.
- Resistance exercise minimal dose strategies for increasing muscle
  strength in the general population: an overview. *Sports Med* 2024
  (PMID 38509414).
- Moesgaard L et al. Effects of periodization on strength and muscle
  hypertrophy in volume-equated resistance training programs: a systematic
  review and meta-analysis. *Sports Med* 2022;52:1647–1666.
- Lally P et al. How are habits formed: modelling habit formation in the
  real world. *Eur J Soc Psychol* 2010;40(6):998–1009.
- Dai H, Milkman KL, Riis J. The fresh start effect: temporal landmarks
  motivate aspirational behavior. *Manage Sci* 2014;60(10):2563–2582.
- Teixeira PJ et al. Exercise, physical activity, and self-determination
  theory: a systematic review. *Int J Behav Nutr Phys Act* 2012;9:78.
- Effects of mHealth interventions to prescribe resistance training: a
  systematic review and meta-analysis of RCTs, 2025 (PMC12836956).
- App practice (grade C): JuggernautAI help centre, "How JuggernautAI is
  individualized"; RP Hypertrophy App Store listing (pump/soreness/workload
  feedback); Boostcamp "Weekly report" feature page; MacroFactor's published
  adherence-neutral coaching stance.
