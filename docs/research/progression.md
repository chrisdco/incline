# When to add weight, add reps, hold or go lighter
**Add reps first, then the smallest weight step. Hold when the last workout says too little. Go lighter after a long break. Do not react to one bad day.**

## In short
- Adding reps and adding weight work about equally well over 8 to 10 weeks. Incline's "reps first" rule is sound.
- One rep up or down is often just noise. A trend over several workouts means more.
- **Under half the sets done: yes, hold the weight.** Already built, and the edge is in the right place.
- **More than twice the recent weight: yes, treat it as a typo, but ask.** Already built for the next target. Nothing asks the person, and the stall check still believes the typo.
- Best next step: ask "Did you mean 80?" when the set is logged.

## What is known
| Claim | Strength | Source |
|---|---|---|
| Adding reps or adding weight gave similar growth. Weight had a slight edge for max strength. | Fair: one trial, 43 trained people, 8 weeks, legs only | [1] |
| Same answer in beginners: no difference in strength or muscle size. | Fair: 39 untrained young adults, each leg on a different plan, 10 weeks | [2] |
| Repeat max tests differ by about 4% (middle value; range 0.5 to 12%). | Good: review of 32 studies, 1,595 people | [3] |
| Reps to failure a week apart: typical error 0.7 reps at 90% of max, 1.1 reps at 70%. | Fair: one study | [4] |
| A full week off mid-plan did not help growth, and strength rose less than with no break. | Fair: one trial, 39 trained people, 9 weeks. It tested *no training*, not a lighter week | [5] |
| Coaches value deloads, but there is little direct research. | Weak: expert agreement (34 coaches at the start, 21 at the end) | [6] |
| Strength mostly holds for about 4 weeks off, then falls faster. | Good for the direction (103 studies pooled). The 4-week line comes from a second-hand summary | [7] |
| After 10 weeks off, 5 weeks of training brought people back to their old level. | Fair: 42 finished, none had trained regularly before | [8] |
| Gains slow a lot after 1 to 2 years. | Fair: 14,690 gym members, once a week, no control group | [9] |

**Where it is unclear.** One search excerpt of [2] seemed to favour adding weight, but the abstract and conclusion say no difference. We could not open the paper.
The common advice "add 2 to 10% once you beat the target by 1 or 2 reps" is linked to the American College of Sports Medicine's 2009 guidance (from memory, check). We searched twice and could not confirm the wording.

## What Incline does today
The rules are in `src/contracts/coaching/set-targets.ts` (`nextSetTargets`). The numbers are in `training-rules.ts` beside it.

- **Add reps** until every set at that weight reaches the top of the range.
- **Add weight**, one smallest step, after that.
- **Hold** after dirty reps, a last set at effort 9 or more out of 10, or a workout cut short.
- **Go lighter** by about 10% after 28 days away (`plans/crowds.ts`, `comebackLoad`), or by one step when tired.
- **Stall:** 4 workouts in a row with no progress (`coaching/progression.ts`, `detectPlateau`).
- **Deload:** offered after 4 straight weeks, about 60% of the sets (`src/coaching/deload.ts`).

## The two open questions
Both rules are in the code, dated 2026-12-24, graded C: common sense, no study. We found no study that tests either one. We ran the real function to check the cases below (range 4 to 8 reps).

### 1. Hold when less than half the sets were done? Yes, keep it.
One good set is fresh. It says little about sets two and three, and one rep is within normal noise. Holding costs one workout. Adding too soon risks a miss.

| Sets done | What happens |
|---|---|
| 1 of 3 at the top | Hold |
| 2 of 5 at the top | Hold |
| 1 of 2, or 2 of 4, at the top | Add weight (exactly half counts as enough) |
| 1 of 3, not at the top | Still asks for one more rep |

That last row is right: the rule blocks weight, not effort.

**Weak spot:** someone who always does 1 of 3 sets can never add weight. After three short workouts in a row, the plan is wrong, not the person. Offer fewer sets.

### 2. More than twice the recent weight is a typo? Yes, but ask.
Real strength does not double between two workouts. The rule compares with the *heaviest* recent weight and needs 2 earlier workouts. It also catches pounds typed as kilos (2.2 times): 176 for 80 was caught.

| Case | What happens |
|---|---|
| 800 after 80 | Left out, target stays 80. Good |
| 45 after two workouts at 20 | Called a typo, target goes back to 20. **Wrong for a beginner who started light** |
| 8 after 80 (missing zero) | Not caught. Next target is 10 |
| 800 typed again next workout | Believed, because the first 800 is now "recent". Next target is 802.5 |
| 80, then 800, then 80 up to 87.5 | `detectPlateau` reports a 4-workout stall, though the person is improving |

So keep the factor of 2, but do not decide in silence. If the person says "yes, I lifted that", believe them. If not, fix the log, which fixes every later sum too. The stall check should also skip typos; we tested the function alone, not the whole screen.

## Ideas
| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: ask when a set is logged.** Over 2 times, or under half, the recent weight: "Did you mean 80?" with Fix and Keep. Never block the set | Fixes the cause and spares the true jump | M | Most prompts end in Fix. If over a third end in Keep, loosen it |
| Use the typo check in the stall check, and leave old typos out of "recent" | One typo can fake a stall or hide the next typo | S | Tests for the last two cases above pass |
| Remember "Keep" as a real weight | The 20 to 45 beginner is not sent back to 20 | S | No typo message after Keep |
| After 3 short workouts in a row, offer fewer sets | Ends the endless hold | S | More planned sets get done |
| Say "one workout is not a trend" when reps dip by 1 | One rep is within the usual error | S | Fewer weight cuts after one bad day |
| After a long break, build back over a few workouts, not one | 10% is a guess. A 5-week and a 5-month break get the same cut | M | Fewer missed reps in the first 2 weeks back |
| Offer a deload for signs of tiredness, not only 4 weeks on the calendar | A full week off did not help in [5] | M | More offers accepted, no drop in lifts after |
| Slower stall alarm for people with years of training | 4 workouts is short when gains take months | M | Fewer stall notes dismissed |

## What would prove this wrong
- Logs show people who did under half their sets add weight next time and still hit their reps. Then holding is too careful.
- Most "typo" prompts are answered Keep. Then 2 times is too tight.
- A longer trial finds adding weight clearly beats adding reps. The two trials here last 8 and 10 weeks.
- A trial of *lighter* weeks, not full rest, shows a clear gain. Then the calendar deload deserves more trust.

The app should not claim that a deload prevents injury, or that a stall means something is wrong with the body.

## Connected
effort.md (how hard the last set was), volume.md (how many sets), rest.md (short rest costs reps), logging-ux.md (the typo prompt), coach-trust.md (saying why), biases.md (reading too much into one day), habit.md (coming back).

## Sources
All are "summary only": we saw search results, not the full papers.
1. Plotkin et al. 2022, PeerJ. https://peerj.com/articles/14142
2. Chaves et al. 2024, Int J Sports Med. https://pubmed.ncbi.nlm.nih.gov/38286426/
3. Grgic et al. 2020, Sports Medicine - Open. https://pubmed.ncbi.nlm.nih.gov/32681399/
4. Mitter et al. 2022, PLOS ONE. https://pmc.ncbi.nlm.nih.gov/articles/PMC9070879 (link matched from the results list; check it opens this paper)
5. Coleman et al. 2024, PeerJ. https://peerj.com/articles/16777
6. Bell et al. 2023, Sports Medicine - Open. https://pmc.ncbi.nlm.nih.gov/articles/PMC10511399/
7. Bosquet et al. 2013, Scand J Med Sci Sports. https://pesquisa.bvsalud.org/bvsms/resource/pt/mdl-23347054. The 4-week line most likely comes from https://www.strongerbyscience.com/detraining/ (check)
8. Halonen et al. 2024, Scand J Med Sci Sports. https://pubmed.ncbi.nlm.nih.gov/39364857/
9. Steele et al. 2022, Research Quarterly for Exercise and Sport. Seen in search results; no direct link confirmed.
