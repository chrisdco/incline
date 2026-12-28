# Market: what other lifting apps do, charge and get wrong
**One-line answer:** do not try to be a cheaper Hevy. Be the logger that works with no signal, tells you why it picked a weight, and lets you take your history with you.

## In short
- Plain loggers cost about $24-30 a year. "It tells you what to lift" apps cost about $96-350 a year.
- Repeated gripes: free limits, price, odd weight picks, needing the internet, and sync trouble.
- Incline already has offline logging, explained weights, and Hevy/Strong import. That mix is its best opening.
- Hevy now suggests weights and plans deloads too, so "we have progression" is not enough.

## What is known
All prices seen **24 Dec 2026**, in US dollars. Every one is from a search result, not the store page (stores were blocked). Several sources disagreed. Check in the store before quoting them.

| App | What it does | Price seen | Main criticism found |
|---|---|---|---|
| Hevy | Logging, friends feed, charts. Pro "Trainer" sets weights and a deload every 6 weeks [1,2] | $2.99 or $3.99/month, $23.99/year, $74.99 once [3] | Free plan: 4 routines, 3 months of charts [4]. Discover feed cannot be removed [5] |
| Strong | Simple, quick logging | $4.99/month, $29.99/year [6] | 3 free routines; watch sync [6] |
| Fitbod | Builds each workout for you | $15.99/month, $95.99/year; older pages say $12.99 and $79.99 [7] | Weight picks that miss [8,9] |
| Boostcamp | Library of coach-written programs, many free | $59.99/year; other price points listed [10,11] | Auto progression is paid [11]; instructions unclear [12] |
| JuggernautAI | Strength plans that adapt | $34.99/month (one listing says $43.99), about $350/year [13,14] | Price shown only after long setup; loads too light for one user [13] |
| RP Hypertrophy | Muscle plans that change sets from soreness and pump | $34.99/month, $299.99/year [15] | Cost; needs internet, say rival reviews [16] |
| Liftosaur | Programs written as small scripts; open source | $4.99/month, $39.99/year; lifetime $69.99-99.99 by source [17,18] | Hard to learn [17] |
| wger | Open source, host it yourself, includes food log and weight rules | Free [19] | One user disliked needing a login [20]. Offline use: not confirmed |

### Complaints users repeat
Strength is **weak to moderate**: these are reviews, not surveys. People with a problem write more often, and many review sites sell a rival app.

1. **"The free plan is too small."** Strong's 3-routine cap comes up in several store reviews [6]. *Moderate.*
2. **"The weight it picked makes no sense."** One Fitbod reviewer was told to raise 35 lb when 15 was their max [8]. A store reviewer said picks were usually well off [9]. *Moderate.* Fitbod says its loads adapt as you log.
3. **"I pay a lot and still have to work it out."** Seen for RP and JuggernautAI [13,16]. *Weak: few voices.*
4. **"It needs signal."** Said of RP by two review sites, one owned by a rival [16]. *Weak.* Check on a phone in flight mode.
5. **"Sync let me down."** Strong watch sync, and one report of lost workouts after an update [6,21]. Hevy says workouts logged while its Apple Health link is broken are not filled in later [22]. *Weak on how common it is.*

I found no count of how often any app loses workouts. Nor did I find good support for "Strong is abandoned" or "RP adds too many sets". Do not repeat those as fact.

## What Incline does today
- **Offline first:** sets go to SQLite, then a queue (`src/db/write.ts`, `src/sync/outbox.ts`, `src/sync/engine.ts`). `ROADMAP.md` still lists proving sync on two devices as open work.
- **Explained weights:** `explainSuggestion` in `src/coaching/reason.ts` turns the rule that fired into a plain sentence. Shown in `src/components/workout/reason-sheet.tsx`.
- **You stay in charge:** progression defaults to `ask` (`DEFAULT_PROGRESSION_AUTONOMY`, `src/contracts/coaching/progression.ts`).
- **Plateaus and deloads:** `detectPlateau` in the same file; `src/coaching/deload.ts`.
- **Way in:** Hevy and Strong CSV, with a check before saving and no doubles on re-import (`src/lib/import/csv-parse.ts`, `plan.ts`, `src/app/(app)/import.tsx`).
- **Way out:** CSV and JSON (`src/db/queries/export.ts`).
- **AI and tools:** own-key option (`src/ai/byok.ts`) and a connection for outside AI tools (`supabase/functions/incline-mcp`). Hevy's API needs Pro [23].
- **Not found:** any payment code in `src` or `web`, or a watch app in `src`.

### Three gaps Incline is well placed for
1. **A weight you can question.** Fitbod's worst reviews are about trust. Incline can show the last sets, the rule and the next step. Hevy Trainer is the one to beat here.
2. **Safe in a basement gym.** Rivals may log offline too (not tested), so the edge is *proof*: show "saved on this phone" and "backed up" as two separate facts.
3. **Bring your past, keep your past.** Import, then give a useful first suggestion the same day. Free export makes trying it low risk.

### Three fights to avoid
1. **Social feed.** Hevy has the crowd, and a feed is empty without one.
2. **Biggest library or famous coaches.** Boostcamp has the deals and the programs. One person cannot keep up.
3. **Lowest price, or matching every watch and gadget.** Hevy is already about $2 a month by the year. Each device adds testing for one builder.

## Ideas
| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: "First workout after import" check.** Import a real Hevy and Strong file, start a workout, and fix whatever gives a blank or silly weight | Joins all three gaps; most parts exist | S | 9 of 10 matched lifts show a sensible weight with a reason |
| Flight-mode test: log, kill the app, reopen, reconnect | Turns "works offline" into proof | S | 20 runs, no lost or doubled sets |
| Two save states: on phone / backed up | Answers sync fear honestly | S | Testers can say where their workout is |
| "Wrong weight" tap with a reason: too heavy, too light, wrong plates | Learns from Fitbod's weak spot | M | Fewer changed suggestions after 4 weeks |
| Public promise: logging, history and export stay free | Caps are the clearest gripe | S | People name it as a reason to try Incline |
| Ask 10 lifters who switched apps why | Reviews are a poor sample | S | The same reason from 4 or more |
| If charging later, charge for costly AI, not routines | Logging costs little to run; AI costs per use | M | AI income covers its cost |

## What would prove this wrong
- Switchers say friends or a watch matter more than trust or offline.
- People ignore the reason and just want a number.
- Hevy Trainer already explains its weights well. Its screens were not tested here.
- Imported lifts match badly, so the first suggestion is wrong.

## Connected
progression.md (the weight rules), coach-trust.md (showing reasons), sync.md (save proof), logging-ux.md (speed), volume.md (RP's approach), products.md (what to build or charge for), habit.md (feeds and streaks), biases.md (why reviews mislead).

## Sources
All "summary only" unless marked. Search summaries can be wrong or out of date.

1. Hevy, Trainer explained: https://help.hevyapp.com/hc/en-us/articles/38385724273047-Hevy-Trainer-Explained-How-It-Builds-Your-Workout-Program
2. Hevy, Trainer page (maker's claims): https://www.hevyapp.com/features/hevy-trainer/
3. App Pricing Lab, Hevy purchases: https://apppricinglab.com/iap/apple/1458862350
4. Hevy limits, 2026 guides. The search did not say which page gave each figure; likely https://aitoolsbakery.com/?p=18424 or https://askvora.com/alternatives/hevy
5. Hevy, social guide: https://help.hevyapp.com/hc/en-us/articles/35688036014231-Hevy-App-Social-Guide-Connect-Follow-and-Share-Your-Workouts
6. Strong, App Store text and reviews: https://apps.apple.com/app/strong/id464254577 (regional pages mixed together)
7. Fitbod price, 2026: https://www.sensai.fit/blog/fitbod-review-2026 (rival) and https://aitoolsbakery.com/?p=16300 (source of each figure not separated)
8. Fitbod review with the 35 lb story; the search called it "TechRadar-style": https://www.techradar.com/nz/health-fitness/fitbod-app-review (check the page)
9. Fitbod, App Store reviews: https://apps.apple.com/gb/app/id1041517543 (regional pages mixed together)
10. Boostcamp's own page: https://www.boostcamp.app/best/workout-apps
11. SensAI, Boostcamp vs Hevy, Nov 2026 (rival): https://www.sensai.fit/blog/boostcamp-vs-hevy-2026
12. Fortune, Boostcamp review: https://fortune.com/article/boostcamp-review/
13. JuggernautAI, App Store: https://apps.apple.com/us/app/juggernautai/id1515756471
14. Garage Gym Reviews, JuggernautAI: https://garagegymreviews.com/juggernautai-review
15. RP Hypertrophy, App Store (snapshot may be from 2025): https://apps.apple.com/us/app/rp-hypertrophy/id1555614554
16. Dr. Muscle on RP (rival): https://dr-muscle.com/rp-hypertrophy-app-review/ ; Care Focus Daily (low quality): https://carefocusdaily.com/fitlife/how-to-access-rp-hypertrophy-app
17. SensAI, Liftosaur, Oct 2026 (rival): https://www.sensai.fit/blog/liftosaur-review
18. AppTail, Liftosaur: https://apptail.io/ru/app/liftosaur-scriptable-workouts-ruCb/united-states
19. wger README, **read**: https://raw.githubusercontent.com/wger-project/wger/master/README.md
20. AlternativeTo, wger: https://alternativeto.net/software/wger/about/
21. unitQ, Strong reviews: https://unitq.com/unitq-scorecards/strongworkouttracker
22. Hevy, Apple Health help: https://help.hevyapp.com/hc/en-us/articles/36957445562775
23. hevy-mcp README: https://raw.githubusercontent.com/chrisdoc/hevy-mcp/HEAD/README.md
