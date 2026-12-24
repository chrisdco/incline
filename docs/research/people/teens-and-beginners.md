# Teenagers and adult beginners

**One line:** teenagers need a real adult and a careful app; adult beginners need a small first plan and fewer questions. Do not treat them as one group.

**Evidence limit:** no paper was opened in full. Paper sites and the Springer login were blocked. Findings below come from search summaries, so check them before quoting them in the product.

## Who this is

- **A. Teenagers, 13 to 17.** Bodies and maturity differ widely at the same age. The growth review below covers children before and in early puberty, not every teenager. Whether girls and disabled teenagers are well covered was not checked.
- **B. Adults new to lifting.** Any age or size. Gym studies follow people who joined, so they miss those too worried or unable to join.

## What is known

### A. Teenagers

| Claim | How strong | Source, year |
|---|---|---|
| Supervised lifting was relatively safe and did not harm growth in the programs studied | Moderate; 22 reports, older, early puberty and younger | [1], 2006 |
| Most injuries in young lifters were put down to poor technique and unsafe practice; qualified supervision is the condition for low risk | Moderate; older review | [2], 2010 |
| Lifting improves fitness beyond normal growth | Good; review of 14 meta-analyses | [3], 2020 |
| More social media use goes with more muscle dysmorphia symptoms (distress about not being muscular enough) | Weak to moderate; only 5 studies on this, mostly one point in time, cause unknown | [4], 2025 |
| Using more kinds of muscle-building supplements goes with more such symptoms | Weak on cause; ages 16 to 30, not only teenagers | [5], 2025 |

No 2021 to 2025 review of lifting injuries by level of supervision turned up. That is a gap.

**Age and data rules (not legal advice; ask a lawyer)**

- US: the children's privacy rule (COPPA) covers under-13s, for services aimed at them or that know they have their data. Most changes had to be met by 22 April 2026 [6].
- EU: where consent is the legal basis, the age is 16, and a country may lower it to 13. UK: 13 [7].
- UK Children's Code: covers services *likely to be accessed* by children, not only children's apps [8]. It treats under-18s as children (from memory, check).

### B. Adult beginners

| Claim | How strong | Source, year |
|---|---|---|
| One session a week with few sets and light loads can build strength at first | Moderate; narrative review. Unknown if it still works after 8 to 12 weeks | [9], 2024 |
| Single-set and "weekend warrior" plans have the best support among small-dose plans | Moderate; overview | [10], 2024 |
| Smaller doses may feel better and help people stay | Plausible, not proven | [11], 2022 |
| Visits fell from about 7.5 in month 1 to 0.9 in month 12 (1,726 new members) | Good for that group | [12], 2020 |
| Enjoyment, belief you can stick to it and social support went with regular exercise | Moderate; 250 new members | [13], 2021 |

No good study was found showing that gym fear causes quitting, or how many questions an app should ask first. The advice on both below is our judgment.

## Where Incline fits badly today

- **No age step.** A search of the app and server code found no age or birth date check. Adult and 13-year-old get the same path.
- **Skipping makes you intermediate.** `src/app/(onboarding)/index.tsx` falls back to `'intermediate'`, and the experience step can be skipped. An unsure beginner gets the wrong label.
- **Five steps before Home:** name, units and bodyweight, goal, experience, AI. Bodyweight can be skipped, but a teenager still sees it, along with "Lose fat" (`src/lib/labels.ts`).
- **Good already:** `BEGINNER_MAX_DAYS = 4` in `src/contracts/plans/plan-build.ts` caps beginner plans.
- **Too sure:** `src/app/(app)/plan-builder.tsx` says "Beginners grow fastest on 2–4 days". The sources here do not show "fastest".

## Ideas

1. **DO FIRST: make "not sure" mean beginner.** Skip should save beginner, unless an invitation already set a level. Why: starting too easy is simpler to fix than too hard. **S**
2. **Start first, ask later (adults).** Ask units, then open a short first workout. Ask goal and bodyweight after it. Test it: share of people who log a first set. **M**
3. **A small 12-week start (adults).** One or two full-body days, few sets, easy loads, then a review at week 8. A missed week resumes with no scolding. **M**
4. **Decide the minimum age, then build for it.** Get legal advice; ask age plainly and keep only an age band. **M**
5. **Teen mode, if under-18s are allowed.** Private by default; no fat-loss goal, bodyweight prompt, physique comparison or supplement talk; AI coach off until reviewed; "train with a qualified adult" before heavy sets. **L**

## What the app must not say

- Teenagers: "lifting stunts growth", or "lifting is safe" without technique and supervision. Never claim the app replaces a coach.
- Never suggest supplements, weight cuts or a target look to a teenager. Never label anyone with a disorder.
- Beginners: "you will see results in 12 weeks", or "one day a week is all you ever need".
- **Send to a professional:** chest pain, fainting, sharp or lasting pain, an injury, or a known condition. For distress about food, body or compulsive training, point to a doctor or a trusted adult. In an emergency, local emergency services.

## Sources

All are **summary only** unless marked. None was opened in full.

1. Weight training in youth: growth, maturation, and safety. Clin J Sport Med, 2006. Older; no newer match found. https://pubmed.ncbi.nlm.nih.gov/17119361/
2. Faigenbaum and Myer. Resistance training among young athletes. BJSM, 2010. Older. https://pubmed.ncbi.nlm.nih.gov/19945973/
3. Umbrella review of youth resistance training, 2020 (check year and journal). https://pmc.ncbi.nlm.nih.gov/articles/PMC7575465
4. Social media, orthorexia and muscle dysmorphia, systematic review. European Eating Disorders Review (2025, check year). https://pmc.ncbi.nlm.nih.gov/articles/PMC12694696
5. Ganson and others, PLOS Mental Health, 2025, seen through news coverage only. https://www.nbcnews.com/news/amp/rcna192805
6. US Federal Register, COPPA rule, 22 April 2025. https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule
7. ICO, online services and consent (UK age). https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr/what-are-the-rules-about-an-iss-and-consent (EU ages: GDPR Article 8, from a search summary)
8. ICO, Children's Code. https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/about-this-code/
9. Behm and others. Minimalist Training. Sports Medicine, 2024. https://link.springer.com/article/10.1007/s40279-023-01949-3
10. Resistance Exercise Minimal Dose Strategies. Sports Medicine, 2024. https://link.springer.com/article/10.1007/s40279-024-02009-0
11. Fyfe and others. Minimal-Dose Resistance Training. Sports Medicine, 2022. https://pubmed.ncbi.nlm.nih.gov/34822137/
12. Rand and others. New gym members' attendance, 2020. https://eprints.whiterose.ac.uk/id/eprint/164212/
13. New members of Nordic gyms, one-year follow-up. Frontiers in Psychology, 2021. https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.638928/pdf
