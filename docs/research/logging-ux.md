# Logging a set: ten seconds, one thumb, no lies

**One-line answer:** ask for one big tap, show which numbers are still only guesses, make every tap reversible, and never show a setting that differs from what the app is doing.

## In short
- The tick is a good size. The row it sits in is shorter than the size a thumb study recommends, and the effort chips are much smaller.
- Prefilled numbers save time, but a wrong one looks exactly like a right one.
- The first rest bug has a guard in the code now. A close relative remains: picking **Off** while a rest runs changes the label, not the timer.
- Undo suits a set better than "Are you sure?". People stop reading questions they see often.
- No study found here tested sweaty lifters logging sets. What follows is borrowed from nearby work.

## What is known
| Claim | Strength | Source |
|---|---|---|
| For one-handed thumb use, 9.2 mm targets were enough for single taps and 9.6 mm for runs of taps. | Fair: a direct lab study, but old devices and dry hands | [1] |
| Wet fingers confuse touchscreens. A software fix improved touch accuracy by 47.9% in one study. | Fair for water. Sweat was not tested, and this is the gain from the fix, not the harm from wetness | [2] |
| Walking and carrying things reduce tapping accuracy. | Fair, seen in a thesis summary; not gym work | [3] |
| Wrong defaults get through. A US safety body found 324 hospital reports tied to default values; one summary puts 40% down to user error, such as forgetting to change the default. | Shows it happens, not how often. Hospital staff, reports only | [4] |
| Defaults set too low on tax forms led to significant drops in compliance. | Fair: online experiment. People there may gain by leaving the error | [5] |
| Repeated dialogs get ignored. More habituation meant three times fewer people responded to a change in the dialog; a later study confirmed the effect. | Good for security dialogs; applying it to gym dialogs is our guess | [6][7] |
| Interruptions of 2.8 s doubled mistakes about which step came next; 4.4 s tripled them. Other mistakes did not rise. | Good lab evidence; a computer task, not lifting | [8] |
| People who stopped tracking activity often named its cost, and called it tiresome. | Fair: 193 surveyed and 12 interviewed, across activity, money and location | [9] |
| Tracking too many things led some keen trackers to quit. | Weak to fair: 52 recorded talks by enthusiasts | [10] |
| Watch-face glances averaged about 3.8 s. | Weak: 12 people, 1,009 uses, watches not phones | [11] |

**Where evidence pulls both ways:** defaults cut effort, which helps people keep going, but they also hide errors. So keep the prefill and mark it. No direct test of undo against confirmation was found.

## What Incline does today
Main files: `src/app/session/[id].tsx`, `src/features/session/engine.ts` and `src/components/workout/`. This was read, not run on a phone.

**Already good**
- The tick saves a half-typed number first (`set-row.tsx`, `commitOpenNumber`).
- A second tap within 500 ms cannot untick a set (`toggleComplete`).
- Unticking stops the rest that tick started.
- Removed sets get Undo. A failed set save shows a message and reloads the row.
- An unread rest time shows a dash, not Off (`restPill`). The engine reads it again before starting a timer (`fillRest`). Tests cover this.

**Size.** Using the usual 160 dp to an inch, 9.2 mm is about 58 dp.
- The tick is 44 dp (7 mm), plus 8 dp of invisible edge. Rows are only 48 dp tall (7.6 mm), so up-and-down slips are the likely ones.
- Effort chips are 28 dp tall (4.4 mm), plus a 4 dp edge (`rpe-chips.tsx`).

**Where the screen could mislead**

| # | What happens | Where | Certainty |
|---|---|---|---|
| 1 | Pick Off, or a new time, during a rest: the label changes and the old countdown keeps going. "Set rest for all" does the same. | `setRest`, `setRestForAll` | Clear in code |
| 2 | "Set as exercise default" says updated, but today's label and timer stay the same. The highlighted choice is today's value, not the saved default. | `rest-timer-picker-sheet.tsx` | Clear in code |
| 3 | With auto-start rest off, the label still shows 1:30, but a tick starts nothing. | `toggleComplete`, `restPill` | Clear in code |
| 4 | Target numbers and typed numbers look the same. One tap records the target as done. | `fillTargets`, `number-stepper.tsx` | Clear in code |
| 5 | Each set stores the planned rest. Skip after 20 s and it still says 90 s; the data export includes it as `restSeconds`. | `toggleComplete`, `lib/export-data.ts` | Clear in code |
| 6 | A cleared number becomes 0 when you leave the box. The tick does not check for 0 reps. | `NumberStepper.commit`, `toggleComplete` | Clear here; later screens not checked |
| 7 | Rest choice, pause, skip and draft notes ignore a failed save. They look kept but could be gone after the app is killed. | `persistVolatile` | Clear, probably rare |
| 8 | A set turns green and buzzes "success" before it is stored. If that save fails, Finish can still say "Workout saved". | `writeSet`, `finish` | Possible, probably rare |
| 9 | The effort question lives only in the rest bar. With rest Off it never appears, and it goes when rest ends. | `session/[id].tsx` | Clear in code |

**The owner's bug.** A code comment describes the first half: rest times had not loaded, the header said Off, and ticks ran a 90 s default. That path is now guarded. Row 1 can still show Off over a running timer. The "pick another time, then Off again" part was not reproduced, so its cause is not proven.

## Ideas
| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: one truth for rest.** Off on the exercise now resting stops its timer. A new time restarts or adjusts it. Other exercises' timers are left alone. | Fixes row 1, closest to the owner's bug | S | Test: tick, pick Off; the label says Off, no bar, no alert |
| **Mark guesses.** Show untouched target numbers lighter until typed or ticked. | A wrong default becomes visible with no extra tap | S | Fewer weight or reps edits after the tick |
| **Say it back.** For a few seconds after a tick, the bar shows "Logged 80 kg × 8" and Undo. | Catches slips in a glance, without a question | M | Undo gets used; fewer later edits |
| **Clear default wording.** "Use today" and "Use every time", each with its own mark. | Fixes row 2 | S | No repeat visits to the picker within a minute |
| **Honest rest record.** Store planned and actual rest apart, or label the export "planned". | Fixes row 5; rest advice needs true data | M | Skipping at 20 s records about 20 s |
| **Stop at zero reps.** Ticking an empty reps box opens it instead of logging. Allow 0 only when typed. | Fixes row 6 | S | No accidental 0-rep sets |
| **Bigger effort choices.** Three or four wide buttons, always optional, shown with rest Off too. | 28 dp chips are hard to hit; fixes row 9 | M | More answers, fewer changed answers |
| **Come back to the right place.** After a call, highlight the next set and show the last one logged. | Interruptions cause lost-place errors | M | Fewer unticks after returning |

Measure on the phone first: seconds from tapping a row to the tick, edits within a minute after it, and unticks. One user is enough to find bugs, not to prove a general rule.

## What would prove this wrong
- Lighter numbers make people stop and check every set, so logging gets slower with no fewer errors.
- Edits after the tick are already near zero: hidden wrong defaults are then not a real problem.
- Mis-taps are rare in real sessions at the current row height: leave the layout alone.
- People change the rest label mid-rest to mean "from the next set". Then keep the timer running, but say so on screen.

## Connected
`rest.md` (how long, and true rest data), `progression.md` (where targets come from), `effort.md` (what to ask), `habit.md` (why people stop), `biases.md` (defaults), `sync.md` (what "saved" means), `coach-trust.md` (advice built on wrong logs), `market.md`.

## Sources
All are **summary only**: seen in search results, full pages not opened. Two fetches were tried and blocked.
1. Parhi, Karlson, Bederson, 2006. [Target size study for one-handed thumb use](https://www.microsoft.com/en-us/research/?p=155150)
2. RainCheck, 2018; authors not shown in the results. [Project page](https://mynkgoel.github.io/publications/raincheck)
3. Ng, 2016, Glasgow thesis. [PDF](https://theses.gla.ac.uk/7185/1/2016ngphd.pdf)
4. Pennsylvania Patient Safety Authority, 2013. [Press release](https://patientsafety.pa.gov/NewsAndInformation/PressReleases/Pages/pr_September_5_2013.aspx); the 40% is from a news summary, exact page not confirmed. Reports of how much harm resulted disagree, so none is quoted.
5. Prepopulated tax return experiment; authors and year not shown in the results. [Likely PDF, check](https://core.ac.uk/download/161939439.pdf)
6. Bravo-Lillo and others, year not shown. [PDF](https://microsoft.com/en-us/research/wp-content/uploads/2016/02/a6_Bravo-Lillo.pdf)
7. Busse and others, 2019. [PDF](https://www.ndss-symposium.org/wp-content/uploads/2019/02/usec2019_02-1_Busse_paper.pdf)
8. Altmann, Trafton, Hambrick, 2014. [PDF](https://www.interruptions.net/literature/Altmann-JExpPsycholGen14.pdf)
9. Epstein, Caraway, Johnston, Ping, Fogarty, Munson, 2016. [Beyond abandonment to next steps](https://pmc.ncbi.nlm.nih.gov/articles/PMC5428074)
10. Choe, Lee, Lee, Pratt, Kientz, 2014. [Quantified-selfers' practices](https://www.microsoft.com/en-us/research/publication/understanding-quantified-selfers-practices-collecting-exploring-personal-data/)
11. Stockholm watch study, 2015, as reported by the press. [Fortune](https://fortune.com/2015/11/25/apple-watch-frequency-duration/)
