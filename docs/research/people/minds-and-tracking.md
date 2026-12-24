# Minds and tracking

**One-line answer:** the same number can help one person and hurt another. Let people hide body weight and streaks everywhere, in one tap, without asking why.

## Who this is
People with ADHD, autistic people, people with or at risk of eating disorders or compulsive exercise, and people with muscle dysmorphia (a distressing belief that one is not muscular enough). These overlap, and individuals differ. The studies under-cover teenagers, and mostly cannot say what happens over time.

## What is known
We could not open any paper: the publisher's sign-in host is blocked here. Everything below comes from search summaries, so check it before quoting.

| Claim | How strong | Source |
|---|---|---|
| People who use diet and fitness apps report more disordered eating, body image worry and compulsive exercise than non-users. More frequent use, more symptoms. | Fair for a link: review of 38 studies. No proof of cause. | [1] 2025 |
| A second review found the same link, but experiments did not reproduce it. The direction is unknown: people already struggling may seek out trackers. | Fair: 27 studies | [2] 2025 |
| About 48% of people with an eating disorder exercise excessively when they reach treatment. | Fair, but "excessive" has no agreed definition | [3] 2025 |
| Bodybuilders show more muscle dysmorphia symptoms than other lifters. | Fair; older, not a count of who has it | [4] 2017 |
| Adults with ADHD name forgetting, losing focus, managing time, low motivation and low self-esteem as barriers. Feeling better and company help. | Early: 30 interviews | [5] 2024 |
| Sensory sensitivities, trust and wrong assumptions about autism shape whether autistic adults take part. | Early: interviews | [6] 2025 |

**Gaps.** We found no study that tested hiding streaks or weight in a lifting app, and none on time blindness, too many choices or predictable screens in one. The ideas below are design judgement.

## Where Incline fits badly today
| Setting | Today | Where (under `src/`) |
|---|---|---|
| Hide body weight | **No.** Other body metrics can be turned off, but the body weight switch is locked: "Bodyweight stays on". It is optional at sign-up. | `app/(app)/measurements.tsx`, `app/(onboarding)/index.tsx` |
| Keep body weight from the coach | **No switch found.** Its profile tool returns the latest weight. | `ai/capabilities/read-tools.ts` |
| Hide streaks | **No.** The streak nudge is off by default, but streaks still show on Home, the calendar (which also counts **days** in a row), reports, plan cards and the week share. | `components/home/week-strip.tsx`, `app/(app)/calendar.tsx`, `app/(app)/report/`, `components/program/plan-progress-card.tsx`, `components/report/week-share-slides.tsx` |
| Weekly goal off | **Yes** | `app/(app)/settings.tsx` |
| Quiet mode | **In pieces.** Haptics, rest sound and character each switch off; reminders and nudges start off. No single switch. | `store/settings-store.ts` |
| Hide weights on widgets | **Yes**, but this means lifted weights | `app/(app)/settings.tsx` |
| Choose what a screen shows | **One screen only:** exercise progress | `contracts/layout/sections.ts` |

The coach has a shared line for pain and injury (`contracts/ai/safety.ts`). That file has none for eating or compulsive exercise.

## Ideas
1. **Do first: "What I see" settings (M).** Two switches: *Show body weight* and *Show streaks*. Off means off on every screen, share, nudge and coach reply. Keep the data, explain that, and never ask why. Why: the link in [1, 2] is enough for a choice, not for a scare. Start by unlocking the body weight switch.
2. **Quiet mode (S/M).** One switch for sound, haptics, character, celebrations and nudges, with rest alerts kept as a separate choice. Why: sensory load [6].
3. **A coach line for food and exercise distress (S).** If someone describes purging, starving, or exercising through illness or injury out of guilt, stop giving targets, be kind, and point to a doctor or eating disorder service. Test it like the pain line.
4. **One next step (M).** Home offers one clear "start this" and resumes an open workout at the exact set. Why: forgetting and focus [5].
5. **Drop days in a row (S).** Remove it from the calendar for everyone. Rest days are part of training, and a daily count argues against them.

## What the app must not say
- That it detects, screens for, treats or prevents any condition, or is "safe for" eating disorders or "made for" ADHD or autism.
- That tracking causes eating disorders, or that hiding numbers prevents them.
- "You broke your streak", "make up for it", "burn it off", or praise for weight loss or training every day. No guesses about someone's mind from their logs.

**When to point to a professional:** distress about food, weight or size; exercise that feels impossible to skip; training through illness or injury; hiding eating or exercise. NICE says to refer straight away when an eating disorder is suspected after a first assessment [7]. Fainting, chest pain or thoughts of suicide need emergency help now.

## Sources
All "summary only"; none opened.
1. Anderberg, Kemps, Prichard. Diet and fitness monitoring apps, body image and disordered eating: systematic review. *Body Image*, 2025. https://pubmed.ncbi.nlm.nih.gov/39671845/
2. Moody et al. Associations between the use of fitness and diet tracking technology and disordered eating behaviour: a systematic review. *European Eating Disorders Review*, 2025. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12547374/
3. Meta-analysis of excessive exercise in eating disorders. *European Eating Disorders Review*, 2025. Authors not seen; the search gave no clear link. Check before use.
4. Muscle dysmorphia symptomatology in bodybuilders and non-bodybuilder resistance trainers: systematic review and meta-analysis. *Sports Medicine*, 2017 (older). https://link.springer.com/doi/10.1007/s40279-016-0564-3
5. Ogrodnik et al. Barriers and facilitators to physical activity in adults with ADHD. *Journal of Developmental and Physical Disabilities*, 2024. https://link.springer.com/content/pdf/10.1007/s10882-023-09908-6.pdf
6. McLeod et al. Physical activity among autistic adults in middle adulthood. *Autism*, 2025. https://journals.sagepub.com/doi/10.1177/13623613251360862
7. NICE guideline NG69, Eating disorders. 2017, still the UK reference. https://www.nice.org.uk/guidance/NG69/chapter/Recommendations
