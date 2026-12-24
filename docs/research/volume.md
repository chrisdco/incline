# How many weekly sets matter, and how to count them

**One-line answer:** count hard sets per muscle per week, 1 for the main muscle and half for helpers, never warm-ups. More sets help, but each extra one helps less. Kilos lifted is a fun number, not a growth score.

## In short

- About 4 hard sets per muscle a week is a sensible floor. 10 to 20 is a common growth range, not a cliff on either side.
- For the same weekly sets, how you split the days matters little for size. More days may help strength.
- **Incline counts sets in two ways.** The phone's muscle screen counts warm-ups and ignores helper muscles. The web, Ask, connected AI apps and plans leave warm-ups out and count helpers as half. The same week can get two verdicts.
- A set marked "failure" adds nothing to the volume total, though it is the hardest set there is.

## What is known

"Summary only" means seen in a search result. No paper could be opened from this session, so check details before quoting them in the app.

| Claim | Strength | Source |
|---|---|---|
| Size keeps rising with weekly sets, with smaller returns each time. Strength flattens much sooner. | Good: 67 studies, 2,058 people pooled | Pelland et al. [1] |
| Counting a helper set as half fits the results better than counting it as 1 or 0. | Fair: best model, not proof that every helper gets exactly half | Pelland et al. [1] |
| 12 to 20 weekly sets may suit growth. | Fair: one review; a range, not a personal target | Baz-Valle et al. 2022 [2] |
| Hard sets are a fair volume count from about 6 to 20+ reps, if near failure and other things are equal. | Fair; the authors hedge | Baz-Valle et al. 2021 [3] |
| Light and heavy loads grow muscle alike when taken to failure. Heavy is better for max strength. | Good: meta-analysis | Schoenfeld et al. 2017 [4] |
| With equal weekly sets, frequency makes no clear difference to size. | Fair: 25 studies | 2019 meta-analysis [5] |
| When short on time, aim for at least 4 weekly sets per muscle, big lifts, 6 to 15 reps. | Expert review, not a trial | Iversen et al. 2021 [6] |
| One third, or even one ninth, of earlier training kept muscle for 32 weeks in people aged 20 to 35, but not in those aged 60 to 75. Strength held better. | One trial, 70 adults | Bickel et al. 2011 [7] |
| Drop sets grow muscle about as well as normal sets, in half to a third of the time in some setups. | Fair: small studies, methods vary | Sødal et al. 2023 [8]; Coleman et al. 2022 [9] |
| Half reps in the stretched position gave results similar to full reps. | One 8-week trial, 30 trained people, arms | Wolf et al. 2025 [10] |

**Where it is unsettled**

- *Frequency.* A 2016 review by Schoenfeld's group favoured twice a week over once [11]. The 2019 one did not. Pelland found a clear link with strength, but little for size.
- *The top end.* Few studies test very high volumes. In one per-session preprint, extra sets stopped showing a detectable gain near 11 half-counted sets per muscle for size, and near 2 direct sets for strength. The authors do not call these limits [12].
- *Personal history.* In 16 trained people, 1.2 times their own usual sets beat a flat 22 sets a week [13]. Small study, but it says "compared with you" may beat one range for all.

**Why total kilos misleads.** Example: 3 x 10 at 60 kg is 1,800 kg. 3 x 5 at 80 kg is 1,200 kg. Both are three hard sets, but the chart drops by a third. Leg press swamps lateral raises. A new exercise, a lower rep range or a bodyweight lift can all look like lost progress.

## What Incline does today

- **Muscle screen counts warm-ups.** `getPeriodStats` in `src/db/queries/progress.ts` uses `COUNT(s.id)` over all completed sets, by primary muscle only. The kilos beside it do exclude warm-ups. `getProgressStats` does the same.
- **Those counts drive advice.** `src/app/(app)/muscle-distribution.tsx` passes them through `src/coaching/muscle-review.ts` to `reviewMuscleSets` (`src/contracts/coaching/muscle-review.ts`), which judges 10 to 20 sets, under 4, and push against pull.
- **The web, Ask and connected AI apps count differently.** The web (`getMuscleSplit` in `web/src/lib/queries.ts`) leaves warm-ups out and counts helpers as half. `isWorkingSet` in `src/contracts/mcp/shape.ts` says it applies "everywhere (app, web dashboard, MCP, Ask)". The phone screen does not use it.
- **Plans also use halves**: `fractionalSets` in `src/contracts/plans/plan-overview.ts`.
- **Drop and failure sets.** `docs/decisions/TECH-DECISIONS.md` section 4 says they count toward volume. The code does not: `ghostWorkingSql` (`src/lib/session-ghost.ts`) and `isWorkingSet` both accept only `working`. The phone's muscle count includes them.
- **Bodyweight.** `ghostWorkingSql` needs weight above 0, so unweighted pull-ups add no kilos.
- **Half reps** have no field. "Dirty" (`src/contracts/coaching/rep-quality.ts`) means broken form at the limit, which is different.
- **Issue 126** (one written volume rule, no silent change to history) is still listed in `docs/WORK-QUEUE.md`. The kilos part is mostly done: `getWorkingVolumes` drives displays, stored `total_volume` keeps every set. The *set count* part is not.
- **Issue 239** is a coaching rules pack in `docs/ECOSYSTEM.md`, but "incline-insights" in `docs/WORK-QUEUE.md`. The two notes disagree. Live issues were not opened.

## Suggested counting rule

| Set | Counts as |
|---|---|
| Working or failure | 1 main muscle, 0.5 each helper |
| Warm-up | 0 |
| Drop | Part of the set it follows: the group is 1. A judgement call; studies do not settle it |
| Half reps | 1 if hard, with a label. Do not compare with full-rep records |
| Bodyweight | Same as any working set |

## Ideas

| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: one shared set-counting function for phone, web, Ask and plans** | Same week, same number, same advice | M | One test log with warm-ups, helpers, drops and failure gives equal counts on every surface |
| Count failure sets; settle drops in writing | The hardest set now adds nothing in some places | S | Tests match the written rule; decision note updated |
| Say what changed when counts move | Dropping warm-ups will lower some totals | S | No "my sets vanished" reports; stored sets untouched |
| Lead Progress with hard sets per muscle per week; move kilos lower | Sets fit the evidence better | M | Changing rep range no longer looks like a loss |
| Show "7 direct + 3 from other lifts" on tap | Half sets look odd without a reason | S | The owner can explain any number from the screen |
| Busy-week mode: about 4 hard sets per muscle, big lifts first | A small week still counts | M | Fewer skipped weeks after a missed session |
| Compare with your own last 4 to 8 weeks beside the 10 to 20 range | History may matter more than one range | M | Fewer warnings on weeks that are normal for the user |
| Show kilos only within one lift, next to reps and best set | The comparison is fairer there | S | No whole-body "volume down" warning after an exercise swap |

**Charts to trust:** weekly hard sets per muscle; best set or estimated max for one lift at similar reps. **Charts to treat as fun:** total kilos, all muscles in one bar, and any half-finished week beside a full one.

**What the app should not say:** that a set number guarantees growth, that 21 sets is harmful, or that a small week "keeps" muscle for everyone. The older group in Bickel lost size.

## What would prove this wrong

- Real logs show few completed warm-ups, so the two counts barely differ. Check this before building much.
- A larger study finds helper sets worth much more or less than half, or that kilos predict growth better than hard sets.
- The user's lifts track their kilos chart better than their set chart over several months.
- Helper muscle tags in the exercise list are poor. Then half-counting adds noise, not truth.

## Connected

effort.md (what makes a set hard), progression.md (when to add sets), rest.md (short rests can cost reps), habit.md (small weeks), biases.md (why big totals feel good), logging-ux.md (marking warm-ups and drops), coach-trust.md (two answers break trust), products.md, market.md.

## Sources

All **summary only**.

1. Pelland et al., *The Resistance Training Dose-Response*, Sports Medicine 56(2), 2026. Preprint 2024: https://sportrxiv.org/index.php/server/preprint/view/460
2. Baz-Valle et al. 2022, J Hum Kinet: https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877 (link matched by number, check)
3. Baz-Valle et al. 2021, J Strength Cond Res, total sets as a volume measure: https://lup.lub.lu.se/record/6cb0e0c3-8f08-4b59-842f-89d5dd1b3198 (link matched from the result list, check)
4. Schoenfeld, Grgic, Ogborn, Krieger 2017: https://pubmed.ncbi.nlm.nih.gov/28834797/
5. Frequency meta-analysis 2019 (authors believed to be Schoenfeld, Grgic, Krieger; check): https://www.pubmed.gov/30558493/
6. Iversen, Norum, Schoenfeld, Fimland 2021: https://link.springer.com/article/10.1007/s40279-021-01490-1
7. Bickel, Cross, Bamman 2011: https://pubmed.ncbi.nlm.nih.gov/21131862/
8. Sødal et al. 2023: https://link.springer.com/doi/10.1186/s40798-023-00620-5
9. Coleman et al. 2022: https://vuir.vu.edu.au/46296/
10. Wolf et al. 2025, PeerJ: https://peerj.com/articles/18904
11. Schoenfeld et al. 2016, frequency: https://pubmed.ncbi.nlm.nih.gov/27102172/
12. Remmert et al., per-session volume, preprint: https://sportrxiv.org/index.php/server/preprint/view/537
13. Scarpelli et al. 2022: https://pubmed.ncbi.nlm.nih.gov/32108724/
