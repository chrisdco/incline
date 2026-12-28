# Thinking biases, and how Incline can be fair about them

**One-line answer:** the biggest risks are a streak that turns a rest into a loss, and one good or bad day read as a trend.

## In short

- Anchoring, confirmation and false consensus have good support. Defaults matter, but the size is argued over.
- Streaks, goal gradient and "tracking kills fun" rest on fewer studies. We found no independent repeat of them.
- Incline already does much right: nudges are off by default, fixes ask first, and "Why this weight?" shows its evidence.
- **Our rule:** never use a bias against the person.

## What is known, and where it shows up

Few studies used lifters; the links to Incline are our reading. Brackets point to Sources.

| Bias, in one line | How well it holds up | In Incline today | Honest answer |
|---|---|---|---|
| **Anchoring.** The first number seen pulls the next. | Strong for factual guesses: repeated across 36 samples. Mixed for prices. [1] | Last time's sets sit beside today's, and one tap copies them (`exercise-block.tsx`). | Keep it: it is real data. Show the range of recent sessions too, not one number. |
| **Loss aversion.** Losing hurts more than an equal gain pleases. | The wider theory repeated well: 4,098 people, 19 countries. Money choices, not training. [2] | "Streak on the line... ends Sunday" (`nudges.ts`). | Say what is planned, not what will be lost. |
| **Broken streaks.** Seeing a broken run makes people do less, whatever they really did. | Seven studies, one team. Weaker when a streak can be repaired. No outside repeat found. [3] | An empty week ends the run (`computeWeeklyStreak`). | Let a planned break pause it. Show total weeks too. |
| **Peak-end.** We remember the high point and the end. | Large pooled effect (r = 0.58), but the plain average does about as well. In 35 new lifters, sets that got lighter felt better than sets that got heavier. [4, 5] | The finish screen: record, confetti or "Workout saved." (`finish-message.ts`). | End on one true, useful line. |
| **Goal gradient.** Effort rises near the finish. | Seen in the lab, in small samples. We found no pooled review for exercise. [6] | Achievement bars at 10, 50 and 100 workouts (`achievements.ts`). | Show true progress only. No fake head start. |
| **Planning fallacy.** We expect to do more, sooner, than we do. | Students finished about 68% of past projects late. Gym-goers over-predict their visits. [7, 8] | You pick days per week when building a plan (`plan-builder.tsx`). | Show "you averaged 2.6 days a week" next to the choice. |
| **Survivorship.** We hear from those it worked for. | Sound logic, but no good measure found for fitness advice. In 34 trials with cancer survivors, dropouts differed from finishers. [9] | Popular plans and outside advice. | Say who a rule was tested on. |
| **Regression to the mean.** A very good day is usually followed by a more normal one. | A fact of statistics, not a quirk of mind. Max tests vary by about 4.2% (median) between tries. [10] | "Volume -12% vs last time" compares two days (`insights.ts`). | Compare with a usual range. After a record, say a lighter day is normal. |
| **Confirmation.** We look for what agrees with us. | Moderate: d = 0.36, 91 studies. It can flip when the other view helps a goal. [11] | Asking the coach "is my plan good?" | Give the best fact against as well as for. |
| **Default effect.** We keep what is already set. | Large on average (d = 0.68, 58 studies) but very uneven. Nudges as a whole may be near zero once unpublished studies are allowed for. [12, 13] | Nudges off; fixes "Ask first" (`settings-store.ts`). | Keep both. |
| **Automation bias.** We trust the machine over our own good sense. | Seen across 74 studies, mostly in health care. In one, wrong advice replaced a right answer in 6% of cases. [14] | Suggested weights; "Auto-apply small fixes". | Show the reason and how sure we are. Make saying no easy. |
| **Measuring what is easy.** What is counted becomes the goal. | Six experiments: tracking raised output but cut enjoyment. One author; activities were colouring, reading and walking. [15] | Volume, records and streaks are easy. Form, pain and joy are not. | Name what a number misses. Let people hide it. |
| **Novelty.** New things get used, then fade. | Small study: 23 tracker users, a novelty stage of about 3 months. [16] | Any new feature looks loved in week one. | Judge a feature after 12 weeks, not one. |

## Noise deserves its own note

The stall rule waits for four sessions without progress, which is good. But any gain above 0.5% counts as progress (`training-rules.ts`), well inside the 4.2% test noise. One lucky set could hide a stall. Test this on real logs; it is not proof the rule is wrong.

## Biases of the builder

Incline is built by one person who trains, in their own gym. That finds real bugs fast, but bends judgement:

- **False consensus.** We overrate how many people agree with us. This repeated in a large multi-lab project [17].
- **One gym.** Its plates, signal, noise and machines look normal.
- **Knowing the way.** They can never see a screen for the first time again.
- **Survivorship.** The builder still trains and still logs. People who quit leave no bug report.
- **Sunk cost.** A feature that took a week is hard to remove.
- **An AI helper can echo all this.** Its agreement is not a second user.

**What helps:** watch three people who are not friends of the project log one workout, and stay silent. Write the guess before looking at the data. Tag each request "me", "one other" or "several". Try a second gym.

## Ideas

| # | Idea | Why | Size | How we would know |
|---|---|---|---|---|
| 1 | **DO FIRST: reword the streak nudge and let a planned break pause the streak.** For example: "No workout yet this week. Want to plan one, or take the week off?" | Loss framing may push tired people. Repair softens a break. | S words, M pause | More people return within two weeks of an empty week |
| 2 | Compare with the usual range of the last 4-6 sessions, not only last time | One day is noise | M | People can say if a dip matters |
| 3 | One calm line after a record: "Next time may be lighter. That is normal." | Regression to the mean | S | Fewer sudden jumps after records |
| 4 | Show real days per week when choosing a plan | Planning fallacy | S | More plans still followed at week 6 |
| 5 | Coach adds "the case against" | Confirmation | S | Check 20 answers by hand |
| 6 | Hide any number: volume, streak or records | Tracking can cost joy | M | People who hide numbers keep logging |
| 7 | Watch three outside people log a workout | Builder bias | S | At least one surprise each |

## What would prove this wrong

- People with the calmer message come back less often.
- Real logs show that small dips do predict stalls.
- Outside testers hit only known problems.

With one user, treat early results as hints.

## Connected

habit.md (streaks), progression.md (records, stalls), volume.md (what it misses), coach-trust.md (automation bias), logging-ux.md (last time's numbers).

## Sources

All are **summary only**: seen in search results, not opened in full. Check before quoting.

1. Klein et al. 2014, Many Labs, as described in a [2019 anchoring paper](https://dlab.sauder.ubc.ca/sjdm/journal/19/190426/jdm190426.html)
2. Ruggeri et al. 2020, [prospect theory in 19 countries](https://www.nature.com/articles/s41562-020-0886-x)
3. Silverman and Barasch 2023, [On or Off Track](https://udspace.udel.edu/items/42ce576b-8e1f-429a-8541-e29e48dbcfbb)
4. Alaybek et al. 2022, [peak-end meta-analysis](https://ideas.repec.org/a/eee/jobhdp/v170y2022ics0749597822000334.html)
5. Hutchinson et al. 2023, [lighter or heavier as you go](https://sportrxiv.org/index.php/server/preprint/view/210)
6. Devine et al. 2025, [goal gradient in a thinking task](https://otto.lab.mcgill.ca/papers/devine_et_al_2025.pdf); [Durham paper, 40 people then 42](https://durham-repository.worktribe.com/OutputFile/2163855)
7. Buehler et al. 1994, [planning fallacy](https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf); no direct repeat found in our search
8. Acland and Levy, [gym visits](https://personal.lse.ac.uk/levymr/papers/AclandLevy.pdf)
9. POLARIS study 2024, [dropout from exercise trials](https://dspace.library.uu.nl/handle/1874/451332)
10. Grgic et al. 2020, [repeat max tests, 32 studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC7367986)
11. Hart et al. 2009, [selective exposure](https://pubmed.ncbi.nlm.nih.gov/19586162/)
12. Jachimowicz et al. 2019, [defaults](https://collaborate.princeton.edu/en/publications/when-and-why-defaults-influence-decisions-a-meta-analysis-of-defa/)
13. Maier et al. 2022, [nudges after adjusting for bias](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9351501/); about nudges in general, not defaults alone
14. Goddard et al. 2012, [automation bias review](https://pmc.ncbi.nlm.nih.gov/articles/PMC3240751)
15. Etkin 2016, [hidden cost of tracking](https://scholars.duke.edu/publication/1134328)
16. [Beyond novelty effect](https://pubmed.ncbi.nlm.nih.gov/31984346), 23 Fitbit users
17. Ross et al. 1977, repeated in Many Labs 2 (2018): [replication record](https://forrt.org/flora-replication-atlas/doi/10.1016/0022-1031(77)90049-x/)

The builder points other than false consensus are our own reasoning, not cited findings.
