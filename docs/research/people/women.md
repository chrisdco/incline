# Women who lift
**In one line:** women gain muscle and strength about as well as men relative to where they start, so do not build a "pink" plan; fix the 2.5 kg minimum step, stop drawing every body as male, and leave cycle syncing out.

## Who this is
Women of any age, level or goal. Groups overlap, people differ, and not everyone who has periods is a woman.
Who studies left out: in 5,261 sport science studies (2014-2020), 34% of participants were female and only about 6% of studies were on females alone [1]. Midlife women, and people using contraception other than the pill, are studied even less [1, 4].
Pregnancy and the time after birth have their own file.

## What is known
| Claim | How strong | Source, year |
|---|---|---|
| Relative muscle growth is similar in women and men; men gain slightly more absolute size | Good: 29 studies pooled | [2] 2025 |
| Lower-body strength gains are similar; women gain relatively more in the upper body | Fair: pooled, adults up to about 50 | [3] 2020 |
| The pill made no clear difference to muscle or strength gains. Muscle effect 0.01 (-0.11 to 0.13) | Fair for the pill. No studies of other hormonal methods | [4] 2024 |
| Cycle phase does not clearly change strength or training results | Weak data; phase often poorly checked. No good case for cycle-synced plans | [5] 2023 |
| Another review found small strength differences by phase, lowest in the early follicular phase | Weak; conflicts with [5] | [6] 2024 |
| After menopause, lifting improves leg strength | Fair: 12 studies | [7] 2024 |
| After menopause, lifting can help bone density, with better results from heavier work and 3 days a week | Mixed: [7] calls the bone evidence debated | [8] 2025 |
| Stigma, discouragement and negative comments are common barriers to strength training | Good match across interview studies | [9] 2021 |
| Many women report feeling judged or harassed in gyms | One survey, 279 women | [10] 2025 |
| Cycle data is valuable to advertisers and can expose people to real harm | Policy report, not a trial | [11] 2025 |

"No clear average effect" does not mean "nobody feels it". A person's own report beats a calendar guess.

## Where Incline fits badly today
- **Small plates are ignored.** `src/coaching/plates.ts`: `smallestIncrement` is 2.5 kg or 5 lb, and `gymIncrement` never goes finer, even if the gym lists smaller plates. From 20 kg that is a 12.5% jump; from 100 kg, 2.5%. It hits anyone on a lighter lift.
- **Plates stop at 1.25.** `src/lib/plate-calculator.ts` feeds the gym screen's plate list, so nobody can even pick a 0.5 kg plate.
- **No 15 kg barbell choice.** You can edit a gym's bar (`src/app/(app)/gym/[id].tsx`), but only one per gym.
- **Every body is male.** `src/components/progress/muscle-body-map.tsx` and `src/components/workout/muscle-thumb.tsx` fix `gender="male"`. The drawing library already supports `"female"`.
- **Good already:** a code search found no cycle or sex field. Keep it so.

## Ideas
1. **DO FIRST: real small steps (S/M).** Let a gym's smallest plate pair set the step below 2.5 kg / 5 lb, and add 0.5 kg and 0.25 kg plates to pick from. Keep today's step when no small plates are listed. Pounds gyms list 1.25s by default, so ask before moving them to 2.5 lb. Why: smaller jumps suit light lifts. This is arithmetic, not a trial result.
2. **Choose the body drawing (S).** A plain display setting, front and back views. Never guess it.
3. **15 kg bar in the calculator (S).** One more bar choice, called "15 kg bar", not "women's bar".
4. **"Not feeling it today" (M).** One tap for a lighter session, no reason asked, no streak lost. Helps on bad days without storing cycle data.
5. **Next-step and swap ideas for a busy or uneasy gym (M).** Offer a same-muscle option that needs less space. The app cannot fix harassment; gyms must.

Not an idea: a cycle tracker. Weak evidence, risky data. If ever built: opt in, on the device only, never sent to the coach, easy to delete.

## What the app must not say
- "Lift heavy in this phase, rest in that one", or any cycle-synced promise.
- "Women should lift light", "toning", or "you will not get bulky".
- That the pill helps or harms gains, or that anyone should change contraception.
- That lifting treats menopause, prevents fractures or replaces medicine.
- Any guess about sex, periods, pregnancy or menopause from training data.

Point to a doctor for: periods that stop or change a lot, very heavy bleeding, bleeding after menopause, a fracture from a small knock, known osteoporosis before heavy lifting, or leaking or pelvic heaviness when lifting (a pelvic health physio can also help). Missed periods can mean eating too little for the training; never praise them. *(General guidance, from memory, check.)*

## Sources
No paper could be opened: Springer sent every request to a blocked login host, and the other sites were blocked. Everything below is **summary only**, from search results. Read [2], [4] and [5] in full before using numbers in the app.
1. Cowley and others, 2021. ["Invisible Sportswomen"](https://researchportal.northumbria.ac.uk/en/publications/invisible-sportswomen-the-sex-data-gap-in-sport-and-exercise-scie/). Summary only
2. Refalo and others, 2025, PeerJ. [Sex differences in muscle size after resistance training](https://peerj.com/articles/19042). Summary only
3. Roberts, Nuckols, Krieger, 2020. [Sex differences in resistance training](https://pubmed.ncbi.nlm.nih.gov/32218059/). Summary only; the age limit is from memory, check
4. Nolan and others, 2024, Sports Medicine. [Hormonal contraceptive use and resistance training](https://link.springer.com/article/10.1007/s40279-023-01911-3). Summary only
5. Colenso-Semple and others, 2023, Frontiers in Sports and Active Living. [Umbrella review of cycle phase](https://www.frontiersin.org/articles/10.3389/fspor.2023.1054542). Summary only
6. 2024, Sports (MDPI). [Cycle phase and maximal strength](https://pmc.ncbi.nlm.nih.gov/articles/PMC10818650). Summary only; authors not seen
7. 2024, Climacteric. [Resistance training in healthy postmenopausal women](https://pubmed.ncbi.nlm.nih.gov/38353251/). Summary only; authors not seen
8. 2025, Journal of Orthopaedic Surgery and Research (BMC). [Training settings and bone density after menopause](https://link.springer.com/article/10.1186/s13018-025-05890-1). Summary only; authors not seen
9. 2021, Prevention Science. [Meta-synthesis of women's strength training barriers](https://link.springer.com/article/10.1007/s11121-021-01328-2). Summary only; journal name from memory, check
10. Cowley and Schneider, 2025, PLOS One. ["I sometimes feel like I can't win!"](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11778772/). Summary only
11. Minderoo Centre, Cambridge, 2025. [The High Stakes of Tracking Menstruation](https://www.cam.ac.uk/research/news/menstrual-tracking-app-data-is-a-gold-mine-for-advertisers-that-risks-womens-safety-report). Summary only
