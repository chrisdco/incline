# Training rules

<!-- Written from src/contracts/coaching/training-rules.ts. Do not edit; run UPDATE_RULES=1 pnpm vitest run training-rules -->

What the app tells people about weights, reps, stalls and records, and why. The code reads its
numbers from the same file this page is written from.

Grades: **A** strong evidence, **B** some trials, **C** convention or observation.
Fixes for stalled lifts: [PROGRESSION.md](PROGRESSION.md). Plan volume and effort: [PROGRAMMING.md](PROGRAMMING.md).

## Next time

### Each set aims from the same set last time (B)

A heavy first set and a lighter second set stay that way: each weight progresses on its own. Extra sets repeat your lightest one.

- **Why:** Lowering the weight to stay in the rep range is a normal way to train, so the target must not flatten it to the heaviest set.
- **Source:** [16-week trial of constant load vs 5% and 10% lighter each set (arm exercises: similar growth)](https://pubmed.ncbi.nlm.nih.gov/29584518/) (summary only, paper not read)
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `same-set` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-22

### Reps first, then weight (B)

Add a rep until every set at that weight reaches the top of the range, then add the smallest step. A back-off weight never climbs to the heavier one.

- **Why:** Double progression. Adding reps and adding load both build muscle, so the smaller step comes first.
- **Source:** [Plotkin et al. 2022, PeerJ (8 weeks, trained lifters: adding reps or adding load both worked)](https://peerj.com/articles/14142) (summary only, paper not read)
- **Source:** Coaching convention (no study claimed)
- `reps-then-load` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-22

### Light dumbbells go up in smaller steps (C)

Dumbbells up to 10 kg go up by 1 kg (2.5 lb up to 20 lb), everything else by 2.5 kg or 5 lb, or what the gym’s plates allow. If the light weights logged only fit a rack that goes by 2.5 kg, that is used. A step picked for an exercise always wins.

- **Why:** 2.5 kg is about 4% on a 60 kg squat and 50% on a 5 kg lateral raise, a jump few people can make while keeping their reps.
- **Source:** Common dumbbell racks: 1 to 10 kg by 1 kg, then by 2 or 2.5 kg (no study claimed)
- **Revisit if:** Suggested vs used weight (suggestion_override) on light dumbbell lifts.
- `step-size` · `coaching/load-step.ts loadSteps` · since 2026-12-30

### After adding weight, aim for the reps you can expect (C)

The new rep target comes from your estimated 1RM at the new weight, kept inside the range. It is not always the bottom of the range.

- **Why:** Going from 8 reps to 4 for one small step is far easier than what was just lifted.
- **Source:** Epley estimate (no study claimed)
- **Revisit if:** Suggested vs used weight (suggestion_override) shows people regularly go lower.
- `reps-after-jump` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-22

### Dirty reps: same again, but clean (C)

A weight with a dirty set repeats the same weight and reps until the sets are clean.

- **Why:** The reps were not fully earned, so neither more weight nor fewer reps makes sense.
- **Source:** Coaching convention (no study claimed)
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `dirty-repeat` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-22

### Very hard last set: hold the weight (C)

If the last set at that weight was RPE 9 or more, repeat the weight and reps before adding load. Sets with no rating are ignored.

- **Why:** No reps left in reserve means the next step up will probably miss the range.
- **Source:** Coaching convention (no study claimed)
- **Revisit if:** PROGRAMMING.md allows 0–3 reps in reserve, so RPE 9 may be too strict for someone who always trains that hard.
- `hard-last-set` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-22

### Workout cut short: same weight again (C)

With fewer than half of the planned sets done, the weight stays, even if those sets reached the top of the range.

- **Why:** One good set says little about three. The rest of the sets still have to be done at this weight.
- **Source:** Coaching convention (no study claimed)
- `cut-short` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-24

### A weight that looks like a typo (C)

A set at more than 2 times the heaviest weight of your recent sessions is left out of the target, once there are 2 earlier sessions. The reason names it, and the log keeps it until you change it.

- **Why:** An extra zero (800 for 80) must never become the weight to load next time. Nobody doubles a lift between two sessions.
- **Source:** Coaching convention (no study claimed)
- **Revisit if:** Someone who moves from a very light start to real weights gets this message for a true lift.
- `typo` · `coaching/set-targets.ts nextSetTargets` · since 2026-12-24

### Back after 4 weeks: start lighter (A)

A lift not done for 28 days starts about 10% lighter, with the same reps.

- **Why:** Strength mostly holds for about 4 weeks off, then falls.
- **Source:** Bosquet et al. 2013 (see PLANS.md) (summary only, paper not read)
- `comeback` · `plans/crowds.ts comebackLoad` · since 2026-12-22

### Your usual reps set the range (C)

With no routine range, take the middle rep count of the heaviest set in your last 5 sessions of the lift, plus and minus 2. Saving a workout as a routine uses the middle rep count of that workout’s sets.

- **Why:** An average lets one heavy single drag the range down. The middle value does not.
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `usual-range` · `coaching/set-targets.ts usualRepRange` · since 2026-12-22

## During a workout

### Dropping the weight is not a problem (B)

Lowering the weight between sets never causes a warning by itself, whatever the reps were.

- **Why:** That drop keeps the next set in the range. It is good training, not junk volume.
- **Source:** [16-week trial of constant load vs 5% and 10% lighter each set (arm exercises: similar growth)](https://pubmed.ncbi.nlm.nih.gov/29584518/) (summary only, paper not read)
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `planned-drop` · `coaching/fatigue.ts detectSetFatigue` · since 2026-12-22

### Reps falling off (C)

Say something only when a set loses 3 or more reps and at least a third of an earlier set at the same or a heavier weight. A set still inside the rep range is always fine.

- **Why:** Losing a rep or two between hard sets is expected. A bigger fall is when going lighter or stopping helps.
- **Source:** Coaching convention (no study claimed)
- **Revisit if:** A source for the usual loss per set to failure. A search summary gave about 30% by set 2; the paper is not confirmed.
- `reps-falling` · `coaching/fatigue.ts detectSetFatigue` · since 2026-12-22

## Stalls

### What counts as progress (C)

A better estimated 1RM, or more total reps at the same top weight, or the same reps with fewer dirty sets.

- **Why:** Looking only at the best set misses a second set that caught up and reps that became clean.
- **Source:** Coaching convention (no study claimed)
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `progress` · `coaching/progression.ts sessionsWithoutImprovement` · since 2026-12-22

### When a lift has stalled (C)

4 sessions in a row with no progress.

- **Why:** Reps vary from day to day, so fewer sessions would flag noise.
- **Source:** Coaching convention (no study claimed)
- `plateau` · `coaching/progression.ts detectPlateau` · since 2026-11-17

### A break explains a stall before fatigue does (C)

After 10 or more days without a workout in the last 28, a stall is put down to the break, and no deload is suggested for it.

- **Why:** A deload is for weeks of straight training. Someone who just had time off has already rested.
- **Source:** Coaching convention (no study claimed)
- **Source:** Pattern in one experienced lifter’s log (one person, not proof)
- `break-first` · `coaching/progression.ts findPlateaus` · since 2026-12-22

### Several lifts stalled: lighter week (C)

3 or more stalled lifts after 4 straight weeks, with no break, suggests a deload. On its own, a run of 4 training weeks suggests one too, unless one of the last three had only 1 workout.

- **Why:** One stalled lift is about that lift. Several at once usually is not.
- **Source:** Bell et al. 2023 (see PROGRAMMING.md) (summary only, paper not read)
- `program-fatigue` · `coaching/progression.ts findPlateaus, coaching/deload.ts` · since 2026-12-22

## Records

### A record is a set you did (C)

The heaviest weight is shown with the most reps done at that weight. It is never paired with reps from another set.

- **Why:** The heaviest set and the best estimated 1RM are often two different sets.
- **Source:** Coaching convention (no study claimed)
- `real-set` · `coaching/pr.ts, mcp/shape.ts` · since 2026-12-22
