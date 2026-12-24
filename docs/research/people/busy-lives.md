# Busy lives and uneven weeks

**One-line answer:** a little training done in whatever pattern fits still works, so the app should let someone say "this week is different" and shrink the plan without calling it a miss.

## Who this is
Parents, carers, shift and night workers, students in exams, frequent travellers, and people fasting (such as in Ramadan). Many people are in more than one group.
The Ramadan trial below tested only 40 men. We found no trial of lifting in shift workers, and did not search for parents, exams or travel by name.

## What is known
We could not open any paper: the sites were blocked. Everything here comes from search summaries, so check it before quoting it.

| Claim | How strong | Source, year |
|---|---|---|
| Training in one or two weekly sessions ("weekend warrior") or with single sets has the best support among small-dose plans. Tiny "snacks" of exercise look promising but are less proven. | Moderate: an overview of other work | [1] 2024 |
| Low-dose plans can work early on. Whether they keep working past 8-12 weeks is unclear. | Moderate: narrative review | [2] 2024 |
| With the same weekly sets, the number of training days made no clear difference to strength. | Moderate: meta-analysis, older | [3] 2018 |
| Supersets shorten sessions with no clear loss of strength or size on average. They feel harder. Pairing opposite muscles kept reps up; pairing similar lifts cut the work done. | Moderate: 19 studies, 313 people | [4] 2025 |
| One trial disagrees: supersets of big lifts slowed top strength somewhat. | One trial | [5] 2024 |
| Short sleep (6 hours or less) lowers performance on average, more later in the day than in the morning. | Good for the average, not for one person | [6] 2022 |
| In Ramadan, lifting fed or fasted showed no harm to size or strength in 40 men. Strength rose more when they trained fed. | Weak: small trial | [7] 2023 |
| Activity packed into one or two days was linked to a lower risk of death than being inactive, much like spread-out activity. | Shows a link, not a cause; general activity, not lifting | [8] 2025 |

## Where Incline fits badly today
Good already: the plan builder has a "Short on time" preset of 2 days and 30 minutes (`src/contracts/plans/crowds.ts`) and home and bodyweight kits (`src/app/(app)/plan-builder.tsx`). Plans move a late session to the next open day and never stack work. Supersets exist in routines (`src/app/(app)/template/[id].tsx`).

- **Partly done weeks are marked "missed".** A week with nothing done pauses the plan, but one session out of three leaves two "missed" and the plan moves on (`planCalendar` in `src/contracts/plans/plan-shift.ts`).
- **The week is fixed.** Streaks always run Monday to Sunday (`src/lib/consistency.ts`), while the Home strip follows the user's own start day (`src/components/home/week-strip.tsx`). With a Sunday start, the two can disagree.
- **Midnight splits the night.** Each workout belongs to the date it started. A night worker, or someone lifting after the evening meal in Ramadan, can have one "evening" land on two days.
- **One weekly goal for every week.** It starts at 4 (`src/store/settings-store.ts`), so two good weekend sessions read "2 of 4 this week".
- **The streak nudge can fire on Thursday** (`src/lib/notifications/nudge-rules.ts`), before a weekend-only lifter has had a chance to train. It is off by default.

## Ideas

| # | Idea | Why | Size |
|---|---|---|---|
| **1. DO FIRST** | **"Different week" button** on the plan and Home. Choose 1 or 2 sessions, or none. The plan keeps the most useful sessions, the goal drops for that week, and the rest say "set aside", not "missed". | Less still counts [1, 3]; it fixes the "missed" problem above | M |
| 2 | **"I have 20 minutes"** at the start of a workout: keep the first lifts, cut sets, and offer to pair opposite muscles. Show the cut before starting. | Single sets and supersets save time [1, 4] | M |
| 3 | **"My day ends at"** setting (midnight to 6 am), used by streaks, calendar and plans. | Night work, late meals in Ramadan | M: touches many dates |
| 4 | **Weekend pattern:** a 1-day plan choice (the builder starts at 2), no nudge before the user's usual days, and one week start used everywhere. | Same weekly work, fewer days [3] | S-M |
| 5 | **Fasting weeks:** the user sets dates. Offer fewer sets and a new reminder time. Never guess someone's faith or ask why. | Fed training may help strength [7] | M |

**How we would know:** more people train again the week after a "different week" than after a partly missed one now.

## What the app must not say
- That one session a week is "enough" for everyone, or that weekend training makes people live longer.
- That it is safe to fast and train, or that someone should break or keep a fast. People with diabetes, who are pregnant, who take regular medicine or who have been unwell should ask their doctor or care team before fasting and training.
- That a bad night means "do not train", or that lifting makes up for lost sleep. Lasting sleep trouble is one for a doctor.
- Stop and get medical help for chest pain, fainting or confusion.

## Sources
All "summary only": search results, not the papers.
1. Resistance Exercise Minimal Dose Strategies for Increasing Muscle Strength in the General Population: an Overview. Sports Medicine, 2024. https://pubmed.ncbi.nlm.nih.gov/38509414/
2. Minimalist Training: Is Lower Dosage or Intensity Resistance Training Effective to Improve Physical Fitness? Sports Medicine, 2024. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10933173/
3. Ralston et al. Weekly Training Frequency Effects on Strength Gain: A Meta-Analysis. Sports Medicine - Open, 2018. Kept because we found no newer one on this exact question. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6081873/
4. Zhang et al. Superset Versus Traditional Resistance Training Prescriptions. Sports Medicine, 2025. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12011898/
5. Iversen et al., 2024 superset trial. Named in the search summary; title and journal not checked, so no link.
6. Craven et al. Effects of Acute Sleep Loss on Physical Performance. Sports Medicine, 2022. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9584849/
7. Timing of Resistance Training During Ramadan Fasting and Its Effects on Muscle Strength and Hypertrophy, 2023. https://pubmed.ncbi.nlm.nih.gov/37068775/
8. UK Biobank wrist-tracker study of about 93,000 people, 2025, from a press notice. https://www.eurekalert.org/news-releases/1078364
