# Disabled people and people training around pain

**One-line answer:** strength training is recommended and useful for most people here, but Incline assumes two matching sides, a clear view of the row and small, exact taps. Start by saying the set number on every tick.

## Who this is

Wheelchair users, people with a limb difference or one weaker side, blind and low-vision people, people with limited hand control, and people with long-lasting back or joint pain. These groups overlap, and needs vary a lot within each. Most wheelchair research covers spinal cord injury only. I found nothing direct on limb difference.

## What is known

| Claim | How strong | Source |
|---|---|---|
| Disabled adults are advised to do muscle-strengthening work for all major muscle groups on 2 or more days a week, as able. No major risks when it fits the person's current activity, health and function | Global guideline; partly borrowed from general adult evidence | WHO, 2020 [1] |
| After spinal cord injury, resistance training raised voluntary strength against no training (effect about 0.64) | Pooled trials; check certainty | Spinal Cord, 2019 [2] |
| Exercise may help shoulder pain in manual wheelchair users | Encouraging, not settled | Spinal Cord, 2021 [3] |
| For long-lasting low back pain, training the back of the body cut pain more than general exercise (effect about -0.61, range -1.21 to 0.00) | 8 papers, 408 people, mixed results, borderline | Sports Medicine - Open, 2021 [4] |
| Exercises that allowed some pain did slightly better short term than pain-free ones, with no clear difference later | 7 trials, 385 people; treatment programmes, not solo gym work | BJSM, 2017 [5], older |
| Training one side also strengthens the other a little: about 8 to 12% | Older pooled trials. Do not assume it holds for every condition | [6] |
| Touch targets: 24 by 24 is the web minimum, 44 by 44 the stricter level. Anything done by dragging needs a non-drag way | Web standard, a useful guide for apps | W3C, WCAG 2.2 [7] |
| Health apps for blind and low-vision people often have unlabelled parts | Review of 19 apps | JMIR mHealth, 2026 [8] |

## Where Incline fits badly today

**One-sided sets**
- `src/db/schema.ts`: `set_entries` has one weight and one reps value, with no side. "Left 8, right 5" cannot be saved as such. One set per side doubles the set count.

**Screen readers** (read in code, not tested on a phone)
- `src/components/workout/set-row.tsx`: weight and reps say their set number, but the tick only says "Complete set". Five ticks sound the same. "Delete set" has no number either.
- `src/components/workout/rest-timer.tsx`: the buttons have labels, but no spoken notice in that file when rest ends. `src/lib/rest-notification.ts` does send a "Rest complete" alert; check it is heard with the app open.

**Small targets**
- `src/components/workout/set-layout.ts`: the tick is 44 wide (good), but the set-number button is 32.
- `number-stepper.tsx` has no plus or minus, so every change needs the keyboard. Good: delete has a menu button as well as a swipe.

**Swaps**
- `src/coaching/substitution.ts` ranks by muscle, movement, equipment and compound match. "Same movement" scores +3, so someone swapping *because* that movement hurts is offered more of it. It cannot filter for "seated" or "one hand".

**Pain**
- Good: `src/contracts/ai/safety.ts` stops the coach diagnosing or calling an exercise safe. The plain swap list has no such line.

## Ideas

1. **DO FIRST: name the set in every label.** "Complete set 3, 40 kg times 8", "Delete set 3", with a checkbox role. Then test on a real phone with VoiceOver and TalkBack. Why: it is the most repeated action. **S**
2. **Say "Rest over" once** to screen reader users, if the phone test shows the alert is missed. **S**
3. **Ask why on a swap (optional):** machine busy, no equipment, does not suit me today. For the last one, stop favouring the same movement. Never label results "safe". **M**
4. **Optional side on a set:** left, right or both, off by default. Compare each side only with its own past, and never nag about "imbalance". **L** (storage, sync, records and export)
5. **"What works for me" filters:** seated, one hand, no floor, no grip. Chosen by the person, about exercises and not diagnoses. **L**

## What the app must not say

- That an exercise is safe for, treats or fixes a condition or pain, or that pain is "good".
- That uneven sides are a fault to correct, or that training one side will rebuild the other.
- "Suffers from", "wheelchair-bound" or "normal" lifters.
- Send people to a doctor or physio for new, worsening or lasting pain, after surgery or a recent injury, or when unsure what suits their condition. Chest pain, fainting, sudden numbness or weakness, or back pain with new bladder or bowel trouble needs urgent help now.

## Sources

No paper was opened in full: paper sites were blocked. Everything here is **summary only** (from search results) unless marked. Check the numbers before quoting them.

1. Bull et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. BJSM 2020;54:1451. https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/. Also Carty et al. 2021, first global guidelines for people living with disability: https://ueaeprints.uea.ac.uk/id/eprint/78165
2. Aravind et al. Physiotherapy for voluntary strength after spinal cord injury. Spinal Cord 2019. https://www.nature.com/articles/s41393-019-0242-z
3. Review of treatments for shoulder pain in manual wheelchair users with spinal cord injury. Spinal Cord 2021. https://www.nature.com/articles/s41393-021-00673-x
4. Tataryn et al. Posterior-chain resistance training for chronic low back pain. Sports Medicine - Open 2021. https://link.springer.com/article/10.1186/s40798-021-00306-w
5. Smith et al. Should exercises be painful in the management of chronic musculoskeletal pain? BJSM 2017. https://bjsm.bmj.com/content/51/23/1679.full
6. Cross-education of muscular strength following unilateral resistance training: a meta-analysis. https://core.ac.uk/works/175358371 (11.9% figure; pairing of figure and link needs a check). The 7.8% is from earlier pooled work.
7. W3C. Understanding Target Size (Minimum). https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
8. Review of health apps for blind and low-vision people. JMIR mHealth and uHealth 2026. https://mhealth.jmir.org/2026/1/e85809
