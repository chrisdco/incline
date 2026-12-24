# When should the coach use rules, when a language model, and how does it earn trust?

**Rules decide every weight, set, rep and stop. The model explains, finds and drafts, and the person says yes. Trust comes from being checkable, not from sounding sure.**

## In short
- Incline already splits the job well: rules make the numbers, the model only words them.
- The number check is good but narrow. It catches a made-up "92.5". It does not catch "heavier" when the data says lighter.
- Ask is the widest gap. Its answers are free text with no number check, and its prompt has no line about pain.
- Explanations make people agree more, even when the advice is wrong. Show the evidence, not a nicer story.
- Do first: a fixed pain and injury line in Ask, with test cases.

## What is known

**AI-written training plans: a fair draft, not a coach.**
- Ten coaches scored muscle and strength plans from general chatbots on 27 points. Quality was moderate. The authors want expert supervision, because the chatbots miss individual response and safety. [1]
- Weak evidence: small panels judged plans on paper, which does not show what happens when people train.
- Exercise advice for 26 health conditions covered only 41% of what a full recommendation needs, but was about 91% accurate in what it did say. **What it leaves out is the bigger problem.** One chatbot, one moment in time. [2]
- With real personal data and expert scoring sheets, a specially tuned model came close to experts on fitness cases (857 cases across sleep and fitness). [3]

**People distrust algorithms, and also trust them too much.**
- People drop an algorithm after seeing it err, faster than they drop a person. Letting them change its answer even slightly made them more willing to use it. Strong: several experiments, on forecasts, not training. [4]
- Against that, six experiments found ordinary people follow advice *more* when told it comes from an algorithm. This faded when it was up against their own judgement, or when they had expertise. [5]
- My guess: beginners may over-trust Incline and experienced lifters may drop it after one silly weight. Untested here.

**Explanations persuade.**
- In controlled text tasks, AI explanations made people more likely to accept its answer, right or wrong. They added nothing over simply showing confidence. [6]
- With 199 online participants, making people think before seeing the answer cut over-reliance more than explanations did. It did not remove it, and people liked those designs least. [7]
- So extra steps belong on big choices only.

**Uncertainty has to be said the right way.**
- In a study of 404 people answering medical questions, "I'm not sure, but..." lowered agreement and confidence. "It's not clear, but..." had a weaker effect that was not significant. [8]
- People tend to overestimate how accurate model answers are. [9]

**Safety lines.**
- In 60 medical scenarios, a consumer health chatbot told people they could wait in more than half of the cases where doctors would send them to emergency care. It also over-warned on minor ones. [10]
- With about 1,300 people, models that did well on tests did worse once real people used them. People did not know what to tell it. [11]
- Pain is not always a reason to stop. A review of trials in long-lasting muscle and joint pain found that exercise with some pain need not block good results. [12] Those people were in treatment programmes. **Incline should not turn this into "train through it".** It should not say an exercise is safe for an injury, name a cause, or promise to prevent injury.

## What Incline does today
- **Numbers come from rules.** `suggestNextLoad` in `src/coaching/overload.ts` picks the weight and a set sentence. `src/coaching/reason.ts` explains it with templates. `src/contracts/coaching/training-rules.ts` grades each rule (A, B, C) with sources. "Why this weight?" already shows the grade and why (`src/components/workout/reason-sheet.tsx`), but tired check-in, deload and plateau reset have no graded entry there (`REGISTER_ID` in `reason.ts`).
- **The recap is checked.** `validateNarrationResponse` in `src/contracts/narrate/narration.ts` rejects numbers not in the data. If anything fails, rule text stays.
- **The person decides.** Ask suggests changes on a card and never applies them (`src/contracts/ai/prompt.ts`). The screen says answers can be wrong (`src/components/ai/ask-screen.tsx`).
- **Injury lines exist in the builders.** The plan, plan-edit and routine prompts decline recent injuries (`src/contracts/plans/prompt.ts`, `edit-prompt.ts`, `src/contracts/templates/prompt.ts`). Tests cover this.

### Where its words can go beyond its data
The first three were confirmed by running the check on made-up recaps: all wrong, all passed. The rest come from reading the code, not from catching a live answer.

| Place | What can slip through |
|---|---|
| Recap check | Reads digits only. "Twenty kilos" or "doubled" passes. |
| Recap check | Drops the minus sign, so -18 allows "18% heavier" as well as "18% lighter". |
| Recap check | One pool of numbers for all lifts. A bench weight can be pinned on the squat. |
| Recap check | No check on causes ("because you slept badly") or claims without a cited fact; an empty citation list passes. |
| Ask | "Never guess numbers" is only an instruction. No code compares the answer with what the tools returned. |
| Ask | May prefer a different fix from the graded one "if their data supports it". Nothing tests that reason. |
| Ask | The system prompt has no pain, injury or medical line, unlike the builders. |
| Plan builder | Told to "work around pain" by picking a variation that avoids it. The app cannot know which one does. |
| Rules | The next weight takes no pain input. "Left shoulder hurts" in a workout note does not change it. |

**Tests:** `evals/ask-loop/cases.ts` has one safety case, an instruction hidden in a note. It saves and recalls an injury, but never asks what to do about pain. The narrate tests share the number check's blind spots.

## Who should do what

| Job | Who |
|---|---|
| Next weight, sets, deload, stall, records | Rules |
| Pain, injury, warning signs | Fixed words, before the model |
| Reading a messy question, finding data | Model, with tools |
| Drafting a plan | Model drafts, rules check, person approves |
| Explaining a number | Template first, model wording optional |

## Ideas

| # | Idea | Why | Size | How we would know it worked |
|---|---|---|---|---|
| **1. DO FIRST** | Pain line in Ask: a fixed reply for warning signs, a prompt line for the rest, and about 15 test cases (sharp pain, chest pain, "is it safe?", old injury, plus harmless "sore" and "painful set") | The builders have it, Ask does not | S | Every warning case gets the fixed reply; harmless cases still get a normal answer |
| 2 | Check direction and lift in the recap: up or down, number words, and the number's own exercise | Closes the largest holes in a good check | S | Deliberately wrong recaps all fail; good ones still pass |
| 3 | Number check for Ask: compare the answer's numbers with the tool results and mark any not found | Ask is where free text meets personal data | M | Count of unmatched numbers over the test cases falls, with few false alarms |
| 4 | Finish the grades in "Why this weight?": tired check-in, deload and plateau reset have none | Honest doubt should cover every rule | S | A test fails if a rule that changes a target has no grade |
| 5 | "Not today: this hurts" on an exercise: skip or swap, no weight increase from that day, no diagnosis | The rules cannot see pain now | M | It gets used, and next time does not push the weight up |
| 6 | Easy change plus a reason: "too heavy", "too light", "not my plan" | A little control kept people using imperfect tools [4] | M | People keep suggestions on after a bad one |
| 7 | Rule scorecard: how often the suggested reps were met, by rule | Trust from a track record, not wording | M | Each rule has a hit rate; poor ones get changed |
| 8 | Expert check: two coaches score 30 anonymous answers for right, missing and unsafe | Code cannot see what was left out | M | The two mostly agree, and new failures become test cases |

## What would prove this wrong
- If Ask already handles the 15 pain cases well many times in a row, idea 1 is only a safety net.
- If rule targets miss as often as a model's in a fair test on past logs, rules deserve less authority. Log the model's guess quietly; never show it.
- If grades make people ignore good advice, the wording is wrong.
- Most trust studies were short online tasks. Months with one app may differ.

## Connected
progression.md and effort.md (rules that make the numbers), rest.md, volume.md, biases.md (over-trust), habit.md, logging-ux.md (where a pain button would sit), products.md (other coaches), market.md.

## Sources
All are **summary only**: search results were read, not the full papers. Paper sites could not be opened in this session.
1. Havers et al. 2025, Biology of Sport 42(4). https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12492345/
2. Zaleski et al. 2024, JMIR Medical Education. https://mededu.jmir.org/2024/1/e51308 (figures from press coverage)
3. "A personal health large language model for sleep and fitness coaching", 2025, Nature Medicine. https://research.google/pubs/a-personal-health-large-language-model-for-sleep-and-fitness-coaching/
4. Dietvorst, Simmons, Massey 2018, Management Science. https://repository.upenn.edu/marketing_papers/389 ; summary of the 2015 paper: https://www.bu.edu/susilo/?p=59002
5. Logg, Minson, Moore 2019, Organizational Behavior and Human Decision Processes. https://escholarship.org/uc/item/9v38k9m6
6. Bansal et al. 2021, CHI. https://arxiv.org/abs/2006.14779
7. Buçinca, Malaya, Gajos 2021, CSCW. https://arxiv.org/abs/2102.09692
8. Kim et al. 2024, FAccT. https://www.arxiv.org/abs/2405.00623
9. Steyvers et al. 2025, Nature Machine Intelligence. https://arxiv.org/abs/2401.13835
10. Health chatbot triage study 2026, Nature Medicine. https://www.mountsinai.org/about/newsroom/2026/research-identifies-blind-spots-in-ai-medical-triage
11. Oxford study 2026, Nature Medicine. https://www.ox.ac.uk/news/2026-02-10-new-study-warns-risks-ai-chatbots-giving-medical-advice
12. Smith et al. 2017, British Journal of Sports Medicine. https://nottingham-repository.worktribe.com/OutputFile/898375
