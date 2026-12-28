# Rest between sets
**One-line answer:** Two minutes is a good starting point for most hard sets, longer is fine for heavy lifts, and the app should time rest only when the screen says it will.

## In short
- For muscle, resting over 60 seconds looks a little better. Past about 90 seconds, no clear extra gain was found.
- For strength, older reviews favour over 2 minutes in trained people. A newer review finds no clear proof. Treat longer rest as a sensible default, not a law.
- People left to choose can do fine, but often spend more time.
- Heart rate is not ready to decide when a set starts.
- **Found in today's code:** set rest to Off while a rest is running and the old countdown keeps going. That is still "it said Off and it ran".

## What is known

| Claim | Strength | Source |
|---|---|---|
| Over 60 s has a small muscle benefit; no appreciable difference seen past 90 s | Moderate to low: 9 studies pooled, results varied and overlapped | [1] |
| 3 min beat 1 min for squat and bench strength, and for muscle | Low alone: 21 young trained men, 8 weeks | [2] |
| Trained people may need over 2 min for most strength; 60-120 s seems enough for untrained | Moderate at the time: systematic review | [3] |
| Longer rest does **not clearly** give more strength | Mostly low certainty: 21 randomised studies, only 10 in any pooled result | [4] |
| Self-chosen rest matched a fixed 75 s for strength; fixed was 37% more time-efficient | Low: 33 trained men, 8 weeks, upper body | [5] |
| Self-chosen rest averaged 3.7 min against 2.4 fixed; sessions ran 70 against 55 min, with no likely performance gain | Low: 40 trained people, two sessions, conference abstract | [6] |
| Self-chosen rest was shorter than a fixed 120 s, about 97 s after set one | Low: 13 trained people, one-off test | [7] |
| Supersets gave similar reps, strength and muscle in less time | Moderate: 19 studies, 313 people | [8] |
| Supersets of big lifts held back strength somewhat | Low: one 10-week trial, disagrees with [8] | [9] |

**Where they disagree.** [3] and [4] read the strength evidence differently. "No clear proof" is not "proved equal". Self-chosen rest runs long in one study and short in another, so there is no one habit to correct.

**Supersets.** Opposite muscles (push, then pull) keep the work up better. Two moves for the same muscle cut it [8].

**Heart rate (issue 25).** One study tested rest set by heart rate against 60 s, in 34 trained men [10]. Its result was not visible to us, so we do not count it for either side. An older comparison, reported second-hand, found a fixed 3 minutes the best way to recover, ahead of a heart rate target [11]. Our inference: pulse shows how hard the heart is working, not whether a muscle is ready. The app should not call someone "recovered" or "safe" from a pulse.

**Trust.** In an experiment, an unreliable notification system led people to abandon it, and they stayed away **after it was made reliable** [12]. Alarm research also links false alarms to people ignoring later alarms [13]. Neither tested a gym timer, so this is a careful borrowing.

## What Incline does today
Read from the code, not tested on a phone.

- **Times it by default.** Ticking a set starts the countdown. Each exercise shows its rest time or Off. `toggleComplete` in `src/features/session/engine.ts`; `restPill` in `src/lib/format-rest.ts`.
- **The Off fix.** Unread rest times now show a dash, and unknown never starts a timer. A test covers it: "never runs a timer the screen shows as Off" in `src/features/session/__tests__/engine.test.ts`.
- **A gap remains.** `setRest` and `setRestForAll` change the number but never stop a running rest. Pick Off mid-rest and the bar, and its alert if on, carry on.
- **The opposite mismatch.** With auto-start off, the header still shows, say, 1:30, but no timer runs. No button in the session starts one by hand.
- **"Default rest" does little.** Settings says "Used for newly added exercises". But an added exercise takes its own stored default (usually 90 s) in `getRestDefaultsForSession`, `src/db/queries/sessions.ts`. The setting is only a fallback when a routine is saved.
- **Two defaults.** "Set as exercise default" does not change today's timer, and a routine's own time beats it next time. Someone can save Off there and still get a timer. (Changes made in the main list are handled when a workout is finished.)
- **Supersets are handled well.** Rest waits for the round to finish, and drop sets do not start it. `src/lib/superset-rest.ts`.
- **It stores the plan, not the rest taken.** `set_entries.rest_seconds` is the header's number, saved even if no timer ran. There is no "set finished at" column in `src/db/schema.ts`.
- **Heart rate:** only resting heart rate is read, for readiness (`src/health/types.ts`). Nothing live.

## Ideas

| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: Off means off, now.** Picking Off for the exercise that started the rest stops the countdown and its alert. "Off for all" stops any rest | Closes a remaining way to see Off and still hear a timer | S | Tests for both paths; no timer or alert after Off on a phone |
| Make the header honest when auto-start is off: tap to start, or show "Manual" | A time on screen looks like a promise | S | A person can say what will happen before ticking a set |
| Make "Default rest" real, or remove it | A setting that does nothing costs trust | S | Set 120, add a fresh exercise, see 2 min |
| "Set as exercise default" also changes today, and says when a routine's own time will win | Today it saves quietly and the header stays as it was | S | Set Off as default: header shows Off at once |
| Save when each set was ticked | Shows real gaps between ticks, without guessing from the plan | M | Gaps match a stopwatch on ten sets; late ticks are left out |
| Quiet mode: count up from the last set, no sound | Fits people who choose their own rest | M | People keep it on after two weeks |
| Suggest, never switch: "Reps fell after short rests. Try 2 min?" | Uses the person's own sets; needs saved tick times | M | Suggestions accepted, and reps hold up better after |
| Heart rate as a small number beside the timer, never a trigger | Meets issue 25 without a false claim | L | Trial shows it beats a plain timer; otherwise do not ship |

**Starting numbers (our judgement):** 2 min for most working sets, 3 min for heavy big lifts, 60-90 s for small moves or short sessions. Offer them for new exercises only. Never change a time someone chose.

## What would prove this wrong
- A large trial showing 60 s equals 3 min for heavy lifts in trained people: drop the longer default.
- Live heart rate beating a plain timer for reps or time across several studies: revisit issue 25.
- Most people turning auto-start off: quiet should be the default.
- The Off gap failing to reproduce on a phone: then the owner's bug had another cause, so keep looking.

## Connected
- effort.md: the effort question sits in the rest bar, so rest Off hides it.
- progression.md: short rest can look like lost strength.
- volume.md: rest trades against sets per hour.
- logging-ux.md: ticking a set starts the clock.
- coach-trust.md: suggest, explain, do not surprise.
- biases.md: planned rest is not proof of rest taken.

## Sources
All are **summary only** (search results) unless marked.
1. Singer et al., 2024. [Give it a rest](https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full).
2. Schoenfeld et al., 2016. [Longer interset rest periods](https://pubmed.ncbi.nlm.nih.gov/26605807/).
3. Grgic et al. (year from memory, check: 2018). [Rest interval and strength, systematic review](https://www.pubmed.gov/28933024/).
4. News-Medical, December 2026, reporting a Frontiers in Physiology review; authors not seen. [Does resting longer make you stronger?](https://news-medical.net/news/20261209/Does-resting-longer-between-sets-really-make-you-stronger.aspx).
5. Authors not seen, 2020, J Strength Cond Res. [Fixed and self-selected rest](https://pubmed.ncbi.nlm.nih.gov/32185108/). Matched to this link by us; check.
6. Authors and year not seen. [Rest to Impress?](https://digitalcommons.wku.edu/ijesab/vol15/iss8/23).
7. Authors not seen, 2024. [Fixed vs. self-selected rest](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11503322/).
8. Zhang et al., 2025. [Superset versus traditional](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12011898/).
9. Iversen et al., 2024. [Superset trial](https://pubmed.ncbi.nlm.nih.gov/39072654/). Matched to this link by us; check.
10. Buskard et al., 2017. [Heart rate determined rest intervals](https://www.asep.org/asep/asep/JEPonlineFEBRUARY2017_Andrew_Buskard.pdf). Design only; the site was blocked.
11. Larson and Potteiger, 1997, as cited in [a later paper](https://ajol.info/index.php/sajrs/article/view/65480/53170).
12. Counts, Cutrell, Czerwinski and Hoffman, 2001. [Effective notification systems depend on user trust](https://www.microsoft.com/en-us/research/?p=152004). **Read** (abstract page, not the paper).
13. Breznitz's 1984 "cry wolf" work, described in later papers; the search did not tie the claim to one link. **From memory, check.**
