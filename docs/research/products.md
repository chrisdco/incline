# Products: 15 things to try around Incline
**Start with the Progression Race: a browser page where imaginary lifters follow different rules, using the real coach code.**

## In short
- Charts of gym logs, plate calculators and photo import are crowded. Showing *how a coach decides* is much emptier.
- Incline's set rules are plain code, so a web page may be able to run them with no phone and no account.
- Each "Test" is one person, one weekend, no paid service. Idea 13 also needs a few videos.
- "Not found" means one or two searches. It does not mean nobody has built it.

## What Incline does today
- Set-by-set targets: `nextSetTargets` in `src/contracts/coaching/set-targets.ts`, worded by `suggestNextLoad` in `src/coaching/overload.ts`.
- Versioned JSON export: `ExportPayload`, version 1, in `src/lib/export-data.ts`.
- Hevy and Strong CSV reading: `src/lib/import/csv-parse.ts`.
- Gyms with their own bar and plates: `Gym` in `src/db/types.ts`.
- Landing demos: `web/src/components/landing/demo-player.tsx`.

## Inside Incline

**1. Coach rewind**
- *Who:* someone doubts today's target.
- *What:* drag back through past sessions and watch the target and its reason change.
- *Now:* the rules already return a reason code.
- *Test:* one lift from an export, one slider, three lifters explaining a target.
- *Killer:* people just want the number. *Exists:* [Liftosaur's playground](https://www.liftosaur.com/docs/docs) tests scripts on made-up sets; no replay of real history found.

**2. Gym passport**
- *Who:* a visitor in a new gym with odd plates.
- *What:* scan a friend's code to copy that gym's bar and plates.
- *Now:* gyms are already stored.
- *Test:* put one gym in a link, open it on a second phone.
- *Killer:* setting up a gym takes a minute anyway. *Exists:* [PlatePal](https://apps.apple.com/app/id6766635237) has gym profiles; no sharing found.

**3. My own rest test**
- *Who:* someone unsure whether two or three minutes suits them.
- *What:* the app shuffles rest lengths for weeks, then shows reps kept and how sure it is.
- *Now:* [Singer et al., 2024](https://pubmed.ncbi.nlm.nih.gov/39205815/) found overlapping results across rest lengths, so averages settle little.
- *Test:* run fake data through it; count how often it names a false winner.
- *Killer:* too much noise. *Exists:* [StudyU](https://github.com/HIAlab/studyu-v2) runs general one-person trials.

**4. Paper page to history**
- *Who:* a notebook lifter switching apps.
- *What:* photograph a page, fix doubtful rows, import.
- *Now:* the import path and name matching exist.
- *Test:* type out ten real pages, try a free on-device reader, count wrong numbers.
- *Killer:* one misread weight breaks trust. *Exists:* crowded, such as [Gym Note Plus](https://apps.apple.com/app/id6746699616). Not new.

**5. Try a gym visit in the browser**
- *Who:* a curious person on a laptop, before signing up.
- *What:* log a pretend session, then see next time's targets.
- *Now:* the landing demos only play by themselves.
- *Test:* one exercise, five strangers, watch where they stop.
- *Killer:* a second copy of the logger to maintain. *Exists:* no playable gym-logging simulator found.

## Beside Incline

**6. Rules pack playground** (issue 239)
- *Who:* a coach who disagrees with a rule.
- *What:* change a rule and see which past targets would differ.
- *Now:* people already hand coaching rules to AI tools: [claude-hevy-coach](https://glama.ai/mcp/servers/jmilinovich/claude-hevy-coach).
- *Test:* three editable numbers, one sample log, a before/after view.
- *Killer:* only programmers care; [Liftosaur](https://github.com/astashov/liftosaur) serves them already.

**7. Shadow coach** (issue 240)
- *Who:* a Hevy or Strong user wondering if Incline is any good.
- *What:* drop in a CSV; see what Incline would have said each session beside what they did.
- *Now:* the CSV reader and rules both exist.
- *Test:* your own log plus two friends' files, kept in the browser.
- *Killer:* logs lack target rep ranges, so the coach must guess. *Exists:* [LiftShift](https://github.com/Fitersed/LiftShift) charts these files and gives set feedback; it is the one to beat.

**8. Bridge bench** (issue 241)
- *Who:* someone leaving an app or feeding a watch account.
- *What:* drop a file, pick a format, and see what would be lost.
- *Now:* the export is versioned and [openweight](https://awesome.ecosyste.ms/projects/github.com%2Fradupana%2Fopenweight) offers an open format.
- *Test:* Incline JSON to openweight and back; show every lost field.
- *Killer:* formats and exercise names keep moving. *Exists:* [hevy2garmin](https://pypi.org/project/hevy2garmin/) and [fitnotes2fit](https://www.github.com/tihawk/fitnotes2fit) convert; the "what is lost" view is the new part.

**9. Training rings**
- *Who:* someone finishing a training year.
- *What:* draws a year as tree rings: weeks are rings, muscles are colours, breaks are thin rings.
- *Now:* runners have [GpxTrackPoster](https://github.com/flopp/GpxTrackPoster); lifters have little.
- *Test:* one SVG from an export; does anyone ask for theirs?
- *Killer:* pretty once, never reopened. *Exists:* [a strength-data artwork](https://iframe.verse.works/artworks/8ba2b57b-32e6-455e-a5da-48ab2d9fb016/18), not a tool.

**10. Plan in a link**
- *Who:* a friend asks "what do you run?"
- *What:* the whole routine lives inside the link and opens as a readable page. No account.
- *Now:* people send screenshots (a guess to check).
- *Test:* send five links; count who opens and who trains from one.
- *Killer:* long plans make long links. *Exists:* [openGym](https://raw.githubusercontent.com/DuarteSantos8/openGym/main/README.md) shares plans as files; Liftosaur has plan pages.

## Separate products

**11. Progression Race**
- *Who:* a beginner choosing between "add weight every time" and "add reps first".
- *What:* imaginary lifters race under different rules. Add missed weeks or bigger plate jumps and watch who stalls.
- *Now:* the real rules can be one racer.
- *Test:* two rules, one made-up lifter, one missed-week button. Ask five people to guess first.
- *Killer:* viewers take a toy for a forecast, so label it clearly. *Exists:* a [general training model page](https://homo-deus-lab.pages.dev/lab/sports-science/training-periodization/) and [Liftosaur](https://www.liftosaur.com/docs/docs); no side-by-side race found.

**12. Fake lifter factory**
- *Who:* a developer testing stall detection.
- *What:* makes two-year logs with plateaus, breaks and typos, plus an answer key.
- *Now:* Incline's stall and typo rules need known answers.
- *Test:* 100 lifters; count missed and false stalls.
- *Killer:* fake people behave too neatly. *Exists:* a [workout simulator](https://fitness-tracker.readthedocs.io/en/latest/_modules/src/simulations/workout_simulator.html); no answer key seen.

**13. Bar path in a tab**
- *Who:* a lifter with a side-on video.
- *What:* tap the plate and see its path drawn; the video stays in the browser.
- *Now:* phones film well; the open tools found need Python or MATLAB.
- *Test:* ten clips; count how often tracking slips.
- *Killer:* poor camera angles, strong phone apps. *Exists:* [BarbellTrackingCode](https://github.com/dw2kim/BarbellTrackingCode), [WL Analysis](https://apps.apple.com/us/app/-/id1541855037).

**14. Load the Bar**
- *Who:* a lifter with two spare minutes.
- *What:* one daily puzzle: reach the weight from a strange set of plates in the fewest changes.
- *Now:* a tiny way to meet Incline.
- *Test:* seven puzzles; does anyone return on day three?
- *Killer:* sums get dull. *Exists:* [Sick Gains](https://quinnytown.itch.io/sick-gains-the-game) has bar loading; no daily version found.

**15. Coach exam**
- *Who:* someone deciding whether to trust an AI coach.
- *What:* open cases such as a typo, a break or a pain note, with a public answer sheet and scores.
- *Now:* studies ask [coaches to rate AI plans](https://www.termedia.pl/A-professional-assessment-of-training-plans-for-muscle-hypertrophy-and-maximal-strength-developed-by-generative-artificial-intelligence,78,56339,1,0.html); no shared test for next-set advice found. Incline already has its own checks in `evals/`.
- *Test:* 20 cases, two human coaches. Do they agree?
- *Killer:* if coaches disagree, there is no answer sheet. Pain cases should only test "stop and ask a professional".

## Top 3 by learning per hour
Hours are guesses.

| Rank | Idea | Hours | What you learn |
|---|---|---|---|
| **1. Do first** | Progression Race (11) | 8-12 | Whether people understand the rules, and where the rules act oddly |
| 2 | Shadow coach (7) | 10-14 | Whether real lifters agree with the coach on their own history |
| 3 | Fake lifter factory (12) | 6-10 | How often stall and typo checks are wrong |

The factory supplies racers for the race. It is cheapest but teaches only about code, so it ranks third.

## What would prove this wrong
- Race: fewer than three of five people can explain why one lifter stalled.
- Shadow coach: most disagreements come from guessed rep ranges, not from the rules.
- Factory: its errors look nothing like those in real logs.

## Connected
progression.md (11, 1), rest.md (3), logging-ux.md (5), coach-trust.md (7, 15), market.md (rivals), habit.md (14).

## Sources
Every outside link above is **summary only**: seen in search results on 24 Dec 2026, page not opened. Check features and licences before building. Singer et al. pooled 9 studies of healthy adults; its result is about muscle growth and is uncertain.
