# Lifting while living with a health condition

**One-line answer:** for most of these groups lifting helps a little to a fair amount, next to normal care; Incline should show what is being kept (strength, steady training) and never judge a health number.

> Honesty note: every paper site was blocked, so no full paper was read. "Summary only" means search extracts or news reports. Check the numbers at source before using any in the app.

## Who this is
People living with type 2 diabetes, high blood pressure, higher body weight, depression or anxiety, and people using GLP-1 type medicines. Many belong to several groups. Trials are often small and supervised, so they say less about someone training alone with an app.

## What is known
| Claim | How strong | Source, year |
|---|---|---|
| Type 2 diabetes: lifting lowers HbA1c (long-term blood sugar) by about 0.33 points. Gym-based: 0.39. Home-based: no clear effect | 20 trials, 1,397 people. Moderate for gym, very low for home | [1], 2025 |
| High blood pressure: guidance accepts aerobic work, lifting or both, building to 75-150 minutes a week | Guideline | [2], 2025 |
| Still holds (such as wall sits) may lower blood pressure, but trials in people with high blood pressure are small and some not randomised | Low to moderate | [3], 2023 |
| GLP-1 type medicines: about 25-39% of weight lost is lean mass. Lean mass is not all muscle | Pooled trials; varies by study | [4], 2026 |
| On tirzepatide, lifting 3 times a week for 40 weeks: about 3.6 kg lean tissue lost, against 4.7 kg without. Strength about 20% better. Loss slowed, not stopped | One trial, 120 inactive adults aged 50-70; reports differ on exact figures | [5], 2026 |
| Depression: exercise may moderately ease symptoms compared with no treatment. Lifting and mixed plans looked better than aerobic alone, but no type clearly won | 73 trials, nearly 5,000 adults | [6], Cochrane update |
| Anxiety: lifting gives a small drop in symptoms | 922 people; older, still widely cited | [7], 2017 |

## Where Incline fits badly today
- **Weight loss is invisible to the stall check.** `src/coaching/stalled.ts` uses top-set history only. `src/coaching/plateau-insight.ts` then says a lift "has stalled" and offers a fix. For someone losing weight fast, holding a lift may be a good result.
- **Goals miss these reasons to train.** `src/app/(onboarding)/index.tsx` offers build muscle, gain strength, lose fat, improve endurance. There is no "keep my strength" or "feel better".
- **Heart rate can mislead.** `src/health/readiness.ts` marks resting heart rate 5 bpm above usual as strain. Some medicines change heart rate (from memory, check); the app cannot know why it moved.
- **Safety words cover only some signs.** `src/contracts/ai/safety.ts` handles pain, chest pain, fainting and sudden numbness. It does not name low blood sugar, very high blood pressure or a mental health crisis. It is also an AI prompt line, so people not using the coach may never see it.

## Ideas
1. **DO FIRST: "Holding strong" (S/M).** If logged body weight is clearly falling and a lift is steady, say "Weight down, strength held" in place of "has stalled". Uses data already stored; no condition or medicine is asked for.
2. **"Keep my strength" goal (M).** Suits weight loss, older age and long breaks. Steady counts as success.
3. **Wider safety line (S).** Add low blood sugar signs, severe headache with vision change, and thoughts of self-harm. Have a clinician review the words.
4. **Plain safety page without AI (S).** When to stop, whom to call, and "breathe out as you lift; try not to hold your breath".
5. **Summary to share with a care team (M).** Sessions, main lifts and weight over 12 weeks. Facts only, sent only by the user.

Do not add a condition or medicine field just to collect it. That is sensitive data with little use here.

## What the app must not say
- That lifting treats, cures or replaces care or medicine, or that a dose should change.
- That it can measure muscle loss. It sees weight and strength only.
- That an exercise is "safe for" a condition, or that a blood sugar or blood pressure reading is fine.
- That a missed week is a failure, or that lifting will fix low mood.

**Ask a professional before starting or pushing harder:** blood pressure that is very high or not controlled; insulin or other medicines that can cause low blood sugar; diabetes-related eye, nerve or foot problems; heart disease; fast weight loss with weakness, falls, or trouble eating or drinking.

**Stop and get urgent help:** chest pain, fainting, sudden numbness, severe breathlessness, confusion. For thoughts of self-harm, show local crisis or emergency contacts straight away, not coaching.

(These two lists are general safety practice from memory; a clinician must check them.)

## Sources
1. Bärg et al., home- and gym-based resistance training in type 2 diabetes, *Diabetology & Metabolic Syndrome* 2025. Summary only. https://link.springer.com/article/10.1186/s13098-025-01793-7
2. AHA/ACC high blood pressure guideline, 2025. Summary only. https://newsroom.heart.org/news/new-high-blood-pressure-guideline-emphasizes-prevention-early-treatment-to-reduce-cvd-risk
3. Isometric Resistance Training to Manage Hypertension, review, 2023. Summary only. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10014822/
4. Incretin therapy and lean mass, meta-analysis, *Diabetes, Obesity and Metabolism* 2026. Summary only. https://pubmed.ncbi.nlm.nih.gov/41877354/ A 2025 network meta-analysis (22 trials) put it near 25%: https://pubmed.ncbi.nlm.nih.gov/39719170/ (link matched from search order; check)
5. T-REx trial, Green et al., *Nature Medicine* 2026. Summary only, from news reports. https://www.news-medical.net/news/20261112/Muscle-benefits-of-lifting-weights-while-taking-tirzepatide.aspx
6. Exercise for depression, Cochrane CD004366 (search to November 2023). Summary only. https://www.cochrane.org/evidence/CD004366_exercise-depression
7. Effects of resistance exercise training on anxiety, *Sports Medicine* 2017. Summary only. https://link.springer.com/10.1007/s40279-017-0769-0
