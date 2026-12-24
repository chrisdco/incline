# Training during pregnancy and after birth

**Answer:** For most people without a medical reason to avoid it, movement and strength work are encouraged. The app's job is to keep the log and take off the pressure to progress. It must not judge who is safe to train.

**Evidence limit:** no paper was opened in full. Springer and the other sites were blocked, so this rests on search summaries. Read the guidelines before writing any health text in the app.

## Who this is
People who are pregnant, gave birth recently, or had a pregnancy loss. Not all call themselves women or mothers, and not all want to tell an app. The heavy lifting studies mostly cover experienced lifters, so they say little about beginners or higher-risk pregnancies.

## What is known

| Claim | How strong | Source, year |
|---|---|---|
| Without complications, activity in pregnancy is safe and desirable | Guideline | ACOG 804, 2020 |
| Aim for 150 minutes a week of moderate activity in pregnancy; UK advice adds strength work twice a week | Guidelines | Canada and UK, 2019 |
| After birth, build up to 120 minutes a week of moderate to vigorous activity, mixing aerobic and resistance work, if there is no medical reason not to | Guideline, 574 studies; strong recommendation, moderate certainty for the mix | Canada, 2025 |
| Daily pelvic floor training after birth lowers the risk of leaking urine | Strong recommendation | Canada, 2025 |
| 679 people who lifted 80%+ of their max while pregnant: outcomes did not differ between those who kept or avoided Olympic lifts, breath-holding or lying on the back | Weak: online survey, self-chosen group, cannot show cause | Prevett, 2022 |
| Leaking urine after birth was common in that survey: 57% (241 of 426) | Weak, same survey | Prevett, 2022 |
| 33 heavy lifters had no more complications than 20 active controls | Weak: very small | McMaster cohort, year to check |

**Stop and get help.** The Canadian pregnancy list (seen second-hand) includes vaginal bleeding, leaking fluid, regular painful contractions, and severe chest pain, breathlessness, dizziness or faintness that does not settle with rest. A second source adds headache, muscle weakness and fewer baby movements. After birth, medical advice comes first with severe belly pain, heavy bleeding, heart muscle disease, unstable high blood pressure, an eating disorder, or a caesarean with symptoms that worsen with activity. Calf pain or swelling is also widely listed (from memory, check).

**Return after birth.** No date fits everyone. It depends on the birth, healing, symptoms, sleep and clinical advice. Leaking, heaviness or bulging, or pain are common reasons to see a pelvic health physio (from memory, check).

## Where Incline fits badly today
- **No way to say it.** A search of the app code for "pregnan", "postpartum" and "birth" found nothing.
- **Goals:** `src/app/(onboarding)/index.tsx` offers build muscle, gain strength, lose fat or improve endurance. "Lose fat" is a poor prompt here, and nothing means "keep moving".
- **Streaks:** `src/hooks/use-nudge-sync.ts` sends streak and milestone nudges. `src/components/home/week-strip.tsx` shows the streak. The weekly goal can be turned off in `src/app/(app)/settings.tsx`, but each piece is separate.
- **Falling volume:** `src/lib/week-insight.ts` prints a week-on-week drop as a minus percent.
- **Suggestions and stalls:** `src/db/queries/coaching/suggestions.ts` makes training suggestions and lists stalled lifts. A planned easing off could look like a stall.
- **Coach safety line:** `src/contracts/ai/safety.ts` covers chest pain and fainting well, but not bleeding, leaking fluid, contractions or fewer baby movements.

## Ideas
1. **DO FIRST: "Ease off" mode (M).** One switch, no reason asked and no end date needed. It pauses streaks, weekly goal, record cheers, stall flags, volume comparisons and "add weight" advice. Logging and history stay. It also helps with illness, injury and grief, so turning it on reveals nothing.
2. **Add warning signs to the coach line (S).** If a user mentions pregnancy or recent birth, the coach drops load targets and points to their care team. Have a clinician check the wording, and add tests.
3. **Fresh baseline on return (M).** Offer "start from here". Suggestions use new sessions only; old records stay but are not the target.
4. **"Keep moving" goal (S).** No weight, fat or record target.
5. **Pelvic floor and walking as plain log items (S).** Opt-in, ticked off, never scored.

**Private by default:** if a reason is ever stored, keep it on the phone, optional and easy to delete. Leave it out of shares, widgets, notifications, analytics and coach context unless the user agrees each time. Never guess pregnancy from missed sessions, body weight or cycle data. Never send "congratulations" or due-date messages: a pregnancy can end.

## What the app must not say
- "Safe for pregnancy", "safe for your baby", or "cleared to train".
- "You can return at six weeks", or any fixed date.
- A safe load, heart rate or trimester plan.
- That exercise prevents or treats a condition, or that lifting caused a loss.
- "Bounce back", "get your body back", or anything on weight loss after birth.
- That leaking or pain is just normal. Common does not mean ignore it.

Send to a midwife, doctor or pelvic health physio for symptoms, complications or questions about starting. Send to urgent care for the warning signs above.

## Sources
- Davenport et al. 2025 Canadian guideline, first year post partum. BJSM 59(8):515-526. https://doi.org/10.1136/bjsports-2025-109785 (summary only)
- AAFP summary of that guideline, 2026. https://www.aafp.org/afp/2026/0900/practice-guidelines-postpartum-physical-activity-sleep (summary only)
- 2019 Canadian Guideline, activity throughout pregnancy. https://csepguidelines.ca/?p=1037 (summary only; still the reference)
- ACOG Committee Opinion 804, 2020. https://pubmed.ncbi.nlm.nih.gov/32217980/ (summary only)
- UK Chief Medical Officers' advice, 2019, via a CSEP UK handout. https://csep.ca/wp-content/uploads/2023/01/CSEP-PATH_GAQ_P_Physician_Guidelines_UK_Version_V.4.pdf (summary only)
- Prevett et al. Heavy resistance training, pregnancy and postpartum. International Urogynecology Journal, 2022. https://pubmed.ncbi.nlm.nih.gov/36331580/ (summary only)
- McMaster cohort of heavy lifters. https://experts.mcmaster.ca/scholarly-works/3609886 (summary only; link matched from search results, check)
- Warning signs: https://perinatology.com/Exercise%20in%20Pregnancy.htm and https://www.ncbi.nlm.nih.gov/books/NBK582697/ (summary only)
