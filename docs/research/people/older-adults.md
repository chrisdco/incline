# Older adults (about 60 and over)

**One-line answer:** offer a short, twice-a-week strength plan with balance work and some faster lifts. Let ability, not age, set the level.

## Who this is

People over about 60, from lifelong lifters to people new to a gym. They differ hugely. The trials we found leaned towards healthy people living at home: one review of power training had 18 of 20 groups with a mean age of 75 or under. People who are frail are less well covered, and recovery data on older women are sparse.

## What is known

No full paper could be opened (the network blocked them). These come from abstracts and search summaries.

| Claim | How strong | Source |
|---|---|---|
| Do muscle work on 2+ days a week, and mixed work with balance and strength on 3+ days. | Guideline | WHO 2020 [1] |
| Balance and functional exercise cuts the rate of falls by about 24% (39 studies). Adding strength work: about 34%, less certain. | High; moderate | WHO review 2020 [2]; Cochrane 2019 [3] |
| Low weekly volume can clearly improve function, lean mass and muscle size. More volume seems needed for greater strength gains. | 151 trials, healthy older adults | Network meta-analysis 2025 [4] |
| Lifting fast (power) helps daily function a little more than normal strength work (effect 0.30). Harms were poorly reported. | Low certainty, 20 trials; a second review agrees | Balachandran 2022 [5]; el Hadouchi 2022 [6] |
| For power: 30-70% of one-rep max, lifted as fast as possible. | Guidance for healthy adults, not only older ones | ACSM 2026 [7] |
| Loss of muscle function after hard exercise was no worse in older adults at 24 and 72 hours. Soreness was lower. | Meta-analysis, abstract only | Fernandes [8] |
| But data are too thin for clear recovery rules. | Scoping review | Hayes 2023 [9] |
| Strength training is generally safe for people with various health conditions. | Expert statement | AHA 2023 [10] |
| In apps: simplify, and make controls bigger and further apart. | Review of 40 usability studies | Gomez-Hernandez 2023 [11] |

So "older people always need more rest days" is not a safe rule to code.

## Where Incline fits badly today

- **No fitting goal.** `src/lib/labels.ts` has four: build muscle, gain strength, lose fat, improve endurance. None is about daily life.
- **No fitting plan preset.** `src/contracts/plans/crowds.ts` has "Just starting", "Short on time" and "Coming back". No preset mentions balance or power.
- **Few balance moves.** A search of `src/db/seed.ts` for chair, step-up and balance found no such exercise. (Online library not checked.)
- **Big jumps.** `smallestIncrement` in `src/coaching/plates.ts` is 2.5 kg or 5 lb. That is a lot on a 10 kg lift.
- **Small text.** `2xs` is 11 px in `tailwind.config.js` and is used on badges and chart labels.

Good already: no code found that blocks phone text scaling, lighter targets when tired or after four weeks off, and a shared pain line in `src/contracts/ai/safety.ts`.

## Ideas

1. **DO FIRST: a "Strong and steady" plan preset.** Two 30-minute full-body days, with one balance move and one sit-to-stand or step-up each day. Open to anyone, no age question. Why: low volume works for function, and balance work has the best falls evidence. **S-M**
2. **Balance and daily-life moves in the starter library:** sit-to-stand, step-up, heel-to-toe stand, supported one-leg stand. Log seconds where that fits, and say to hold something solid. **S**
3. **Smaller weight steps** for light lifts: 0.5 or 1 kg, or add reps first. **M**
4. **Large-text check** of set logging, the rest timer and the summary at the biggest phone text size. **M**
5. **Optional "lift fast, lower slowly" cue** on suitable moves, after the basics are learned. **S**

## What the app must not say

- That it prevents falls, treats muscle loss or bone loss, or measures fall risk.
- That a lift is safe with a heart condition or a medicine. Never advise changing a medicine.
- That someone is "too old", "frail" or "good for your age".

**Suggest a doctor or physio before starting or going harder** for: a known heart condition, a recent fall, fainting or dizziness, recent surgery, new breathlessness, or a question about medicines. **Chest pain, fainting or sudden numbness:** stop and get emergency help. (Our cautious wording, not from the studies.)

## Sources

All **summary only**; none read in full. Check the papers before quoting numbers in the app.

1. WHO 2020 guidelines, *BJSM* 54(24):1451. https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/table/T4
2. Falls review for WHO, *IJBNPA* 2020. https://link.springer.com/article/10.1186/s12966-020-01041-3
3. Cochrane, exercise for preventing falls, 2019; older, still a main reference. https://pubmed.ncbi.nlm.nih.gov/30703272/
4. Training volume in older adults, 151 trials, *Sports Medicine* 2025. https://pubmed.ncbi.nlm.nih.gov/39405023/ (link matched from search; check)
5. Balachandran, *JAMA Network Open* 2022. https://pubmed.ncbi.nlm.nih.gov/35544136/
6. el Hadouchi, *European Review of Aging and Physical Activity* 2022. https://link.springer.com/10.1186/s11556-022-00297-x
7. ACSM position stand, *MSSE* 2026. https://acsm.org/resistance-training-guidelines-update-2026/
8. Fernandes, *Journal of Aging and Physical Activity*; searches run June 2023, publication year not checked. https://researchportal.northumbria.ac.uk/en/publications/advancing-age-is-not-associated-with-greater-exercise-induced-mus/
9. Hayes, *Sports Medicine - Open* 2023. https://link.springer.com/10.1186/s40798-023-00597-1
10. AHA statement, *Circulation* 2023. https://professional.heart.org/en/science-news/resistance-exercise-training-in-individuals-with-and-without-cardiovascular-disease-2023-update/top-things-to-know
11. Gomez-Hernandez, *JMIR mHealth and uHealth* 2023. https://mhealth.jmir.org/2023/1/e43186
