# AI evals as data (accepted 2026-12-08)

Every eval run is stored, compared with the last one and readable on the
web, so "is Ask better or worse than last week?" is a query, not a memory.
Builds on [AI-ARCHITECTURE.md](./AI-ARCHITECTURE.md) (a model or prompt
only ships if it holds its scores) and [AI-USAGE.md](./AI-USAGE.md)
(`ai_trace`, `/admin/usage`, `scripts/ai-check.mjs`).

## The rule

**A model or prompt change ships only if it holds its baseline.** The
baseline is one stored run per suite, surface and model, chosen by hand.
`EVAL_GATE=1` fails the run when any case that passed there (or, with no baseline yet, in the last run) now fails.

## Five layers

| Layer | What | Where |
|---|---|---|
| **Store** | One `ai_eval_run` row a run (suite, surface, model, prompt version, cases hash, git sha, scores, pass^k, tokens, latency), one `ai_eval_result` row a case (pass, failed checks, calls, answer, kept tools, ungrounded numbers). | `supabase/ai-evals.sql`, `POST /admin/eval-runs` |
| **Extract** | Candidate cases from real Ask turns: failed, empty, escalated, or no tool on a question that sounds like it needs one. Only the owner's `ai_trace` detail (nobody else's question is kept). | `ai_eval_candidates`, `GET /admin/eval-candidates` |
| **Transform** | Per-case pass rate, then flips against the comparison run: the baseline if there is one, else the latest earlier run with the same suite, surface and model. A case flips when its rate moves by a third or more (one trial of three). | `ai_eval_case_rates`, `ai_eval_against`, `ai_eval_flips` |
| **Insights** | Scoreboard (latest run per suite × surface × model next to its baseline), one run's changed cases and failures with the answer and tools, all runs, and the candidates. | web `/admin/evals`, `node scripts/ai-check.mjs evals / eval <id> / candidates` |
| **Act** | Set a baseline, gate a change on it, turn a candidate into a case, and fix in code what the prompt can't hold. | `ai-check baseline <id>`, "Make this the baseline" on the web, `EVAL_GATE=1` |

## What each run measures

- **Code graders, binary pass/fail.** Cheap, repeatable, unit-tested. A
  model judge comes later and only after it agrees with hand labels.
- **Outcome first, path where it matters:** the right numbers, nothing
  invented, the needed reads, no unasked change or memory, a read before a
  change, tool data treated as data, a call budget for small talk.
- **Grounding:** numbers in the answer that appear in no tool output and
  not in the question (`ungroundedNumbers`). Reported as a share, not yet
  a failing check, until real runs show the false-positive rate.
- **Reliability:** pass^k (τ-bench) with `EVAL_TRIALS=k`.
- **Surfaces:** `EVAL_SURFACE=web` runs the web's read-only prompt and
  tools; cases carry web overrides or `web: 'skip'`.
- **Production routing:** `EVAL_DECISION=1` trims tools through the live
  Decision 1 picker (`POST /admin/tool-pick`), as the app does. Its misses
  are stored as `kept`.

## Guards in code, not only the prompt

Weak models slip on rules the prompt states plainly. Two now hold in code
for every model:

- `remember` refuses unless the user's own message asked to remember.
- A change tool refuses until its source was read in the same turn
  (`ToolSpec.requires`: `get_routine` before `propose_routine_change`,
  `list_programs` before `propose_program_change`, `get_progression_review`
  before `propose_progression_change`).

## Data and privacy

- Eval runs use the synthetic "Sam" test account; no user data.
- Candidates come only from the owner's trace detail, which is the only
  `ai_trace` detail kept.
- Tables are RLS on, service role only. Read and write through `ai-usage`
  admin routes (owner check on the web, service key in the CLI; the key is
  never printed).
- Retention: non-baseline results are pruned after 180 days on each store;
  run rows and baselines stay.

## Known limits

- One free Groq key: a full 24-case run with 3 trials on gpt-oss-120b uses
  most of a day's quota, so full runs are rare and targeted runs
  (`EVAL_ONLY`, `EVAL_CATEGORY`) are the norm.
- Live app Ask had no real turns yet (only probes), so Extract has little
  to show until people use it.
- No answer judge yet: tone and helpfulness are read by hand in the
  transcripts.

## Sources

Anthropic, "Demystifying evals for AI agents" (code graders first, outcome
over path, read transcripts, balanced cases); τ-bench (pass^k); Hamel
Husain and Shreya Shankar on error analysis and judge calibration; OpenAI
and Braintrust eval guides (store runs, diff against a baseline, gate CI).
