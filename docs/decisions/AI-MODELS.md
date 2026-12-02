# AI models, pools, telemetry and testing

Status: live 2026-12-02 (#462 and the telemetry PR). Limits per person live in
[AI-USAGE.md](AI-USAGE.md); this doc covers **which model does what, how we
measure it, and how to test it without a browser**.

## Providers and free allowances (checked 2026-12-02)

| Pool | Model | Free allowance | Our cap | Used for |
|---|---|---|---|---|
| groq-120b | openai/gpt-oss-120b | 30 RPM, 1K RPD, 8K TPM, 200K TPD | 950 / 190K | Ask first choice, plans |
| groq-20b | openai/gpt-oss-20b | same | 950 / 190K | Notes first, Ask third |
| groq-qwen | qwen/qwen3.8-27b | same | 950 / 190K | Ask last, plans second |
| gemini-flash-lite | gemini-flash-lite-latest | ~500 RPD | 480 | Ask second, notes second, plans last |
| gemini-flash | gemini-flash-latest | ~20 RPD | 19 | Plan building first |
| gemini-hydrogen | gemini-4-hydrogen | 20 RPD | 19 | Owner "Think harder" |
| gemini-decision | gemini-decision-1 | 200 RPM, 50K TPM, 10K RPD | 9,500 | Ask tool picking |

- Caps are **totals across everyone**, not per person.
- **Groq's 8K tokens a minute is the real limit,** not its daily cap. An Ask
  step is ~1.2K input tokens, so one Groq model serves ~6 steps (2–3
  questions) a minute. A 429 falls through to the next model.
- **Gemini answers 503 "high demand"** at busy times, even on the free tier
  (seen 2026-12-02 for Hydrogen and Flash). Routing skips to the next model,
  so people see a slower answer, not an error.
- Gemini's free tier may use prompts to improve Google's products. Accepted
  for a personal app of ~10 people. Switch a model off with
  `update ai_models set enabled = false where id = '…'`.

## Routing

Rules: `src/contracts/ai/routing.ts`. Tables: `supabase/ai-pools.sql`. The
details are in AI-USAGE.md, "Models and pools".

- **Switches:** one model (`ai_models.enabled`), one pool
  (`ai_pools.enabled`), one feature for everyone (`ai_flags`), or one feature
  for one person (`features_off`).

## Smart savings (what each call avoids)

| What | Where | Status |
|---|---|---|
| **Decision 1 picks Ask's tools.** It sends about half the tools (48% kept on the suite); one call is ~550 ms and spends no output tokens. | `_shared/edge/router.ts` | Live. Kill switch `decision:tools`. |
| **Old tool results are trimmed.** Results from earlier questions are cut to 1,200 characters; the model can call the tool again. | `trimHistory` (routing.ts), ai-chat | Live. `ai_trace.trimmed_chars` shows the saving. |
| **Task outputs are cached.** Same input, same note or plan, so no model call. | `ai_task_cache` (ai-task) | Already live, recorded as `status = 'cached'`. |
| **Prompt caching.** Tools keep their order and the system prompt comes first, so providers can reuse the prefix. | provider side | `ai_trace.cached_tokens` measures it (Groq reported ~2% on the first probes). |
| **Automatic work stops at 70% of a pool.** | `AUTO_POOL_SHARE` | Live. |

## Telemetry

Two tables, with different jobs:

- **`ai_usage`** answers "who used how much": one row per call, which feeds
  limits, flags and costs. Kept as before.
- **`ai_trace`** answers "how well did the call go". One row per model call
  (Ask step, task, probe) records:
  - which row and pool served it, and the model;
  - tokens in, out and cached;
  - latency;
  - tools sent vs kept by Decision 1, and the tools the model then called;
  - Decision latency and tokens;
  - characters trimmed.

  It holds no text.
- **Detail** (`ai_trace.detail`) is kept only for accounts with
  `account_access.ai_trace = true`. Today that is the owner, while testing.
  It holds:
  - the question;
  - Decision 1's score for every tool, and the tools it kept;
  - which step of the question this was;
  - the first 2,000 characters of the answer.

  Turn it on for a tester with
  `update account_access set ai_trace = true where user_id = '…'`.
- **Retention:** rows 90 days, detail 30 days. Pruned whenever the summary is read.
- **Read it:**
  - `node scripts/ai-check.mjs trace 7`;
  - web `/admin/usage` → Model calls;
  - SQL `select * from ai_trace_summary(7)`;
  - raw rows `select * from ai_trace order by id desc limit 50`.
- **What to tune with it:**
  - `PICK_TOOL_THRESHOLD`: raise it if "No tool" stays at 0 for real
    questions, lower it if detail shows a needed tool was dropped;
  - which model goes first per use (p50/p95, ok rate);
  - pool caps (pools card).

## Testing without a browser

`scripts/ai-check.mjs` calls `ai-usage` with the project's service role key,
which it reads through the logged-in Supabase CLI and never prints. The
function checks the key against the project (only a service key can read
`ai_pools`) and acts as the owner.

| Command | Does |
|---|---|
| `node scripts/ai-check.mjs providers` | One live call per enabled model row, plus Decision 1 |
| `node scripts/ai-check.mjs ask "question" [--deep]` | One Ask step as the owner: Decision's scores, the model that answered, its tool calls |
| `node scripts/ai-check.mjs suite [--deep]` | 10 questions: did Decision keep a needed tool, and did the model call one |
| `node scripts/ai-check.mjs trace [days]` / `pools` | Telemetry and pool use |

- **Probes are real calls.** They take from the pools and are traced as `surface = 'probe'`.
- **First-step only.** The probe doesn't run tools, which live on the device.
  Full multi-step answers are the `ai-chat-eval` follow-up.
- **First run (2026-12-02):** suite 9/10; the one miss was the model sensibly
  checking programs first, now counted as valid. Decision kept 48% of tools,
  in ~550 ms. The prompt evals (`evals/`, Groq) still run separately.

## Live models (Gemini 3.8 Live)

- **What it is:** a WebSocket session that streams audio in and out, and can
  also return a text transcript of what it says
  (`output_audio_transcription`). It is free.
- **Tools work:** it can call the same Ask tools (asynchronously), so it reads
  the person's data the way Ask does. The system prompt and context go in at
  session start.
- **Plans can work with it.** Live has no JSON output mode, but tool calls
  carry arguments that follow a schema. Give it a `submit_plan` tool whose
  parameters are the plan schema. The app checks those arguments with the
  same parser as `plan_build`, then shows them for approval, as today. The
  same applies to routine edits: `propose_routine_change` already works this
  way.
- **Limits:**
  - about 15-minute sessions and about 10-minute connections, with
    resumption;
  - 65K TPM;
  - the device needs an ephemeral token from our server
    (`POST /v1beta/auth_tokens`), so no key ships in the app.
- **Status:** not built. Follow-up `voice-live` in WORK-QUEUE, which gets its
  own pool and a trace with `surface = 'voice'`.

## Food

- **Today:** Incline reads nutrition from Health Connect (Apple Health later):
  daily calories and protein, yesterday and the 7-day average. Ask sees it
  through `get_readiness`. Meals are logged in another app.
- **Not planned now:** logging meals inside Incline.
- **Later:** if it comes, Incline should *write* meals to Health Connect, so
  the health app stays the source of truth and other apps see them.

## Follow-ups (WORK-QUEUE)

- `ai-chat-eval`: full multi-step Ask eval, with tools run on fixture data.
- `voice-live`: voice mode in Ask, plus plans via `submit_plan` (above).
- `decision-more`: use Decision 1 for:
  - matching exercise names;
  - flagging outlier sets;
  - choosing progression fixes;
  - skipping empty notes;
  - choosing intent chips.
- `helper-mascot`: a design pass first.
- `ai-provider-registry`: needed before adding a third provider key.
