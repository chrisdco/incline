# How hard was that? Effort ratings and one-rep max estimates

**One-line answer:** An effort rating is good to about a rep near failure and poor far from it. Ask once per exercise, on the last set, and let it hold a weight back, never set the weight by itself.

RPE is a 1-10 effort score. RIR is "reps in reserve": how many more you could have done. RPE 9 is about 1 left, RPE 8 about 2 left.

## In short
- People usually think they are closer to failure than they are. The pooled miss is about 1 rep, but studies differ a lot.
- Ratings get better near failure, with heavier loads and in later sets. Years of training help less than you would expect.
- Failure is not needed for strength. For muscle, closer may help, but how much is unclear.
- Incline asks after every working set, but its rules use only one or two of those answers per exercise.

## What is known

| Claim | Strength | Source |
|---|---|---|
| People guess too few reps left, by 0.95 on average (95% range 0.17 to 1.73). | Moderate: many studies pooled, but they disagree strongly (I² 97.9%) | [1] |
| Closer to failure is better. In one squat set at 70% of max, the miss was 5.2 reps at "RPE 5", 3.7 at 7 and 2.1 at 9. | Fair: one study, trained lifters, one long set | [2] |
| On bench at 75% of max, trained people missed by 0.65 reps on average, about as well at 3 left as at 1 left. | Fair: 24 people, one lift | [3] |
| Across a full-body session of single sets, the typical error was 2.6 to 3.4 reps. | Fair: 141 people | [4] |

**Experience: studies disagree.** Steele [4] saw a tendency to improve with experience. The review [1], squat [2], bench [3] and Remmert's curl, pushdown and row study [5] found no clear effect. So "beginner" is a weak reason to ignore a rating.

**Exercise: mixed.** The review [1] saw no upper/lower body difference. Casanova [6] saw small differences between exercises, and better ratings at 1 left than 3 left, and at 75% of max than 50%. Long, light sets are the weak spot.

**Failure or not.** Robinson [7] found similar strength gains across a wide range of reps left, and more muscle growth as sets ended closer to failure. Refalo [8], 15 studies, found no evidence that full failure beats stopping short for growth. Our reading: close may be enough. Robinson's team estimated reps left in the studies it pooled, so the exact curve is unsure.

**One-rep max formulas.**
- Fewer reps give a better estimate: 5-rep tests beat 10 and 20 (70 adults, chest and leg press) [9]. A bench study in women also did better under 10 reps [10].
- In 67 untrained students every formula guessed the deadlift too low, by roughly 9 to 14% [11, from a later paper].
- Reps possible at a given percent differ by person and by exercise: leg press allows more than bench (269 studies, 7,289 people) [12]. One formula cannot fit every lift.
- A 2026 preprint by a Fitbod author says a formula that changes with the weight was 17-22% more *consistent* than classic ones [13]. That is not proof it is closer to a tested max.

**Our arithmetic, not a study:** with Epley (`weight x (1 + reps / 30)`), 100 kg for 8 gives 126.7 kg. If 2 reps were left, the same formula gives 133.3 kg. Two hidden reps move the estimate about 5%.

**Asking cheaply.** In diary-style phone studies, more questions per prompt lowered replies, while more prompts per day did not (152 students) [14]. But a review of 488 studies linked more prompts in total to fewer replies [14]. None of this was tested in a gym.

## What Incline does today
- **Asks after every completed set** except warm-ups and dirty reps, in the rest bar: `rpeSet` in `src/app/session/[id].tsx`. Chips 6-10, with 1-5 folded away: `src/components/workout/rpe-chips.tsx`. On by default, optional, never blocks a set.
- **It also asks after a set marked "To failure"**, where the answer is already known.
- **No rest bar, no question.** Already noted as `effort-without-rest` in `docs/WORK-QUEUE.md`.
- **Next weight:** only the last working set at each weight counts. RPE 9 or 10 holds the load; no rating is ignored: `nextSetTargets` in `src/contracts/coaching/set-targets.ts`.
- **Failure sets are left out** of that rule: `workingSets` in `src/db/queries/coaching/suggestions.ts` keeps only type "working". So a last set to failure cannot trigger the hold.
- **Tiredness check:** RPE 9+ on the top set in 2 of the last 3 sessions: `isFatigued` in `src/contracts/coaching/progression.ts`. When sets tie on weight it takes the rating of the one with most reps (`src/contracts/mcp/shape.ts`), often not the last.
- **Max estimate:** Epley everywhere (`src/db/calc.ts`). Set tables hide it above 12 reps (`displayE1rm`, `best-set.ts`), but records do not: `detectSetRecords` in `src/coaching/pr.ts` can award an "estimated 1RM" record for a set of 20.

## Ideas

| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **1. DO FIRST: ask once per exercise, after the last planned set.** Keep the others one tap away in the set menu. Make the tiredness check read that same set. | Later sets are rated better, and it is the answer the weight rule uses. For 4 sets, 1 question instead of 4. | S-M | Share of last sets rated goes up; next-time weights stay the same on old logs |
| 2. Treat "To failure" as RPE 10: do not ask, and let it hold the load. | The app already has the answer and drops it. | S | A test: last set to failure at the top of the range gives a hold |
| 3. Use the 12-rep cut for estimated-max records and "reps to beat" too. | One rule everywhere; long sets are weak evidence. | S | No estimated-max record above 12 reps; rep records still show |
| 4. Ask in words: "How many more could you do?" 0, 1, 2, 3, 4+. Store as RPE 10 to 6. | Plain, and matches what the studies measured. "4+" admits that far-off guesses are rough. | S-M | More ratings than with 6-10 chips, over 4 weeks each |
| 5. Show the max as "about 125 kg", rounded, with "from 8 reps" beside it. | 126.67 looks more exact than it is. | S | Fewer "why did my max drop?" questions |
| 6. Quiet check: when someone rates "2 left", then does more than 2 extra reps at that weight next time, count it. Show nothing at first. | Finds each person's lean without a test. Progress and good days blur it. | M | The lean stays steady over 6+ pairs; if not, drop it |

Do not build: automatic mid-set weight changes from one rating, or a push to train to failure. The evidence does not support either.

**What the app should not claim:** that a rating shows injury risk, illness or overtraining, or that an estimated max is safe to attempt.

## What would prove this wrong
- Old logs show early-set ratings predict next session better than last-set ones. Then keep asking on every set.
- Asking once gets fewer last-set answers, because the habit of tapping is lost.
- People who rate RPE 9 and still add weight hit their reps as often as others. Then the hold at 9 is too strict and should move to 10. `training-rules.ts` already flags this doubt.

## Connected
progression.md (who decides the next weight), rest.md (the question lives in the rest bar), logging-ux.md (tap cost), biases.md (guessing low), volume.md (which sets count as hard), coach-trust.md (saying "about").

## Sources
All are **summary only**: seen as search results on 24 Dec 2026. The full papers could not be opened here, so check numbers before quoting them publicly.

1. Halperin et al. 2022, Sports Medicine, review and meta-analysis. https://pubmed.ncbi.nlm.nih.gov/34542869/
2. Zourdos et al. 2021, J Strength Cond Res. https://pubmed.ncbi.nlm.nih.gov/30747900/
3. Refalo et al. 2023, J Strength Cond Res, bench press accuracy; 24 people. Abstract seen on a mirror site. https://biomed.reviewer.ly/app/publication/14f03b0a-84d1-4eb6-aa85-f644598af4af
4. Steele et al. 2017, PeerJ. https://peerj.com/articles/4105
5. Remmert, Laurson, Zourdos 2023, Perceptual and Motor Skills. Seen in search; exact link not confirmed, look up by authors.
6. Casanova et al. 2025. https://www.rdpc.uevora.pt/rdpc/bitstream/10174/39787/1/2025%20Casanova%20et%20al.%20Accuracy%20in%20predicting%20repetitions%20in%20reserve%20during%20resistance%20training.pdf
7. Robinson et al. 2024, Sports Medicine. https://dx.doi.org/10.1007/s40279-024-02069-2
8. Refalo et al. 2023, Sports Medicine, failure and growth. https://pubmed.ncbi.nlm.nih.gov/36334240/
9. Reynolds, Gordon, Robergs 2006, J Strength Cond Res. https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf
10. Mayhew et al. 2008, J Strength Cond Res. https://pubmed.ncbi.nlm.nih.gov/18714230/
11. LeSuer et al. 1997, known only through later papers in the search; original not seen, no link.
12. Nuzzo et al. 2024, Sports Medicine. https://pmc.ncbi.nlm.nih.gov/articles/PMC10933212
13. Marzagao 2026, preprint, not shown as peer reviewed. https://arxiv.org/abs/2603.17495
14. JMIR 2024, e50275 (authors not shown), whose background describes both the 152-student study and the 488-study review; we did not see the originals. https://www.jmir.org/2024/1/e50275
