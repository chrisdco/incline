# Keeping people training for a year

**One-line answer:** make coming back after a miss easy and guilt-free. That moment matters more than a perfect run, and a streak that drops to zero works against it.

## In short
- A gym habit takes months, not 21 days. Expect gaps in that time and design for them.
- In a very large gym trial, the best programme was one that rewarded returning after a missed workout.
- Broken streaks lower later effort. Being able to repair one softens that.
- Weekly reminders do raise gym visits. Reminders can also make people opt out.
- Three weeks off costs little strength in the small studies we found, so the welcome can be calm.

## What is known
All sources are "summary only": the pages we tried to open were blocked.

| Claim | Strength | Source |
|---|---|---|
| Gym habits took about 6 months on average; handwashing took weeks. The longer since the last visit, the less likely the habit. | Strong on size (12m+ gym records), but it shows patterns, not causes | [1] |
| Simple daily habits took 66 days on average, range 18 to 254. One miss did no real harm; many misses did. | Moderate: 96 people, self-rated | [2] |
| Of 54 four-week programmes, 45% raised weekly gym visits, by 9 to 27%. The top one paid about 9 cents in points for returning after a miss. | Strong for the four weeks: 61,293 US gym members, randomised. It says little about a year. | [3] |
| Seeing a broken streak lowers engagement compared with an intact one, whatever the person really did. Worse if they blame themselves, milder if they can repair it. | Moderate: seven studies, not a year of lifting | [4] |
| Goals with a few "emergency" skips kept people going after a failure. | Moderate: one field and four lab studies. A tiny student repeat (11 in the skip group) found no effect. | [5] |
| New weeks, months, terms and birthdays bring more gym visits. | Moderate: records from one university gym; the lift may be short | [6] |
| Resetting a score helps after a weak spell and hurts after a strong one. | Moderate: experiments plus baseball records | [7] |
| Asking people to plan their gym days for two weeks did **not** raise visits. | Good: 877 members, randomised, door records | [8] |
| Paying only for a fixed two-hour slot built **weaker** habits than paying for any time. | Good: 2,508 Google staff, randomised | [9] |
| Weekly email reminders raised gym visits; a later trial of about 2,500 members found 13%. | Good. The studies differ on how much lasts after reminders stop. | [10, 11] |
| Reminders raised charity gifts **and** unsubscribes. | Good, but donors, not lifters | [12] |
| Half of lapsed Fitbit users felt guilty; others felt indifferent or relieved. Some had simply finished. | Weak: survey of 141 people | [13] |
| A 3-week break caused no significant loss of size or one-rep max. | Weak to moderate: small study, men new to lifting | [14] |

**Where studies disagree.** Planning prompts have worked for one-off acts such as flu shots, but not for repeat gym visits [8]. Streaks motivate while alive and cost you when they break [4].

**Gap.** We found no trial of a lifting app over a full year, and no good figure for how many people switch off workout reminders.

## What Incline does today
Already good:
- Streaks count weeks with one session, not days, and last week still counts (`src/lib/consistency.ts`, `computeWeeklyStreak`).
- Home hides the streak when it is 0 or 1 (`src/components/home/week-strip.tsx`).
- Workout reminders, plan reminders and the streak, open-session and milestone nudges start off (`src/store/settings-store.ts`).
- After two paused weeks a plan offers "Welcome back": pick up or restart (`awayOffer` in `src/contracts/plans/plan-shift.ts`, shown in `src/components/program/plan-overview.tsx`).
- A lift not done for 28 days starts about 10% lighter (`comebackLoad` in `src/contracts/plans/crowds.ts`).

What someone sees after three weeks away:
- **With a plan:** a small Home footnote says "3 weeks away: open the plan to pick up or restart" (`planFootnote` in `src/app/(app)/(tabs)/index.tsx`). The real offer is one screen deeper.
- **Without a plan:** that footnote and offer do not appear. Both depend on a plan.
- **Weights:** full, since 21 days is under the 28-day rule. From day 21 the reason data adds "Start lighter if it feels heavy" (`src/coaching/reason.ts`).
- **Streak widget:** a 0 with "Train this week to start one" (`buildStreakProps` in `src/lib/widgets/build-extra.ts`).
- **Ask:** "21 days since your last workout", in a warning tone (`rhythmInsight` in `src/contracts/ai/ask-brief.ts`).
- **Reminders, if on:** the same weekly line, however long the gap (`src/lib/notifications/reminders.ts`).
- The streak nudge says "Streak on the line" (`src/lib/notifications/nudges.ts`), which leans on loss. It is only checked when the app is opened (`src/hooks/use-nudge-sync.ts`), so it reaches people already in the app and misses anyone who has drifted away.

## Ideas

| # | Idea | Why | Size | How we would know it worked |
|---|---|---|---|---|
| **1. DO FIRST** | **Welcome-back card on Home** after 14+ days, plan or not. "Good to see you. Your last session was Push A." One main button: start a short version (first 3 lifts, 2 sets each). Second button: the full session. Dismiss once and it stays gone. | Returning is the moment the best gym programme targeted [3]. The short version is our guess. | M | More returners finish a session within 48 hours of opening, and a second within 10 days |
| 2 | **Count comebacks.** After the second session back: "Back on it: 2 sessions since your break." | Rewards the return, not the unbroken run [3] | S | More second sessions within 10 days |
| 3 | **Replace the 0.** After a break, the widget shows "31 of the last 40 weeks" or total sessions. | A break should not erase the record [4]; resets hurt after a strong spell [7] | S | Widget stays on the home screen; the owner says it feels fair |
| 4 | **Planned weeks off.** Mark holiday or illness; the streak pauses. Allow two spare weeks per quarter. | Repair and slack both soften a miss [4, 5] | M | More people train in the week after a miss |
| 5 | **Reminders that back off.** After three ignored in a row, ask once in the app: fewer, another day, or off? During a long gap send one kind note, then stop. | Reminders help [10, 11] but push people to opt out [12] | M | Fewer people turn reminders off, with sessions no lower |
| 6 | **Calmer words, sent at the right time.** Schedule the weekly nudge ahead, and cancel it when a session is logged. "Streak on the line" becomes "One session this week keeps your rhythm." Drop Ask's warning tone for breaks. | Self-blame makes a broken streak worse [4] | S | Nudge stays on; no drop in sessions |
| 7 | **Any day counts.** A Tuesday session done on Thursday gets full credit everywhere. | Flexible beat fixed [9] | S (check first) | No screen calls a moved session missed |
| 8 | **Fresh-start offer, only after a gap.** On a Monday or the 1st: "New month. Restart the plan?" Never to someone going well. | Landmarks lift visits [6]; resets can hurt strong performers [7] | S | More plans restarted and still going 4 weeks later |

**Skip:** a "plan your week" prompt sold as a way to train more [8], daily streaks, and any "21 days to a habit" claim [1, 2].

**Do not claim:** that the app builds a habit in a set time, or that it is safe to return after illness or injury. Someone away for those reasons should follow their clinician's advice.

## What would prove this wrong
- People who see the card return no more often than before it. With few users, compare each person with their own earlier gaps and treat it as a hint, not proof.
- Returners mostly tap "full session". Then the short version is not needed.
- Pausing the streak leads to more weeks off, not fewer.
- Lapsed people say they had moved to another gym or app. Then the problem is not guilt.

## Connected
- progression.md: what weight to load after a gap
- volume.md: how small the first session back can be
- biases.md: loss, fresh starts and self-blame
- logging-ux.md: fewer taps on the first day back
- coach-trust.md: the coach's tone after a miss
- market.md and products.md: how other apps treat streaks
- sync.md: pauses must match on every device
- rest.md and effort.md: keep the first session back easy

## Sources
All seen as search summaries in this session, not read in full.
1. Buyalskaya et al., 2023, PNAS. https://pmc.ncbi.nlm.nih.gov/articles/PMC10151500
2. Lally et al., 2010 (via UCL and Surrey). https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit and https://www.surrey.ac.uk/news/does-it-really-take-66-days-form-habit-we-asked-expert-dr-pippa-lally?googsrc=ai-uk
3. Milkman et al., 2021, Nature. https://ideas.repec.org/a/nat/nature/v600y2021i7889d10.1038_s41586-021-04128-4.html ; the return bonus: https://penntoday.upenn.edu/news/wharton-study-best-ways-boost-workout-habits
4. Silverman and Barasch, 2023, Journal of Consumer Research. https://udspace.udel.edu/items/42ce576b-8e1f-429a-8541-e29e48dbcfbb
5. Sharif and Shu, 2021, OBHDP. https://econpapers.repec.org/RePEc:eee:jobhdp:v:163:y:2021:i:c:p:17-29 ; student repeat: https://studenttheses.uu.nl/handle/20.500.12932/44466
6. Dai, Milkman and Riis, 2014, Management Science. https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf
7. Dai, 2018, OBHDP. https://ideas.repec.org/a/eee/jobhdp/v148y2018icp12-29.html
8. Carrera, Royer, Stehr, Sydnor and Taubinsky, 2018, Journal of Health Economics. https://www.nber.org/papers/w24959
9. Beshears, Lee, Milkman, Mislavsky and Wisdom, 2021, Management Science. https://pmc.ncbi.nlm.nih.gov/articles/PMC8734590
10. Calzolari and Nardotto, 2017, Management Science. https://econpapers.repec.org/RePEc:inm:ormnsc:v:63:y:2017:i:9:p:2915-2932
11. Later gym reminder trial (authors not shown in the summary). https://link.springer.com/article/10.1007/s10683-020-09693-5
12. Damgaard and Gravert, 2018, Journal of Public Economics. https://econpapers.repec.org/RePEc:eee:pubeco:v:157:y:2018:i:c:p:15-26
13. Epstein et al., 2016, University of Washington. https://www.washington.edu/news/2016/09/08/life-after-fitbit-appealing-to-those-who-feel-guilty-vs-free/
14. Interrupted training study, 2011 (authors not shown clearly in the summary). https://pubmed.ncbi.nlm.nih.gov/21771261/
