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
| cf-workers | @cf/google/gemma-4-26b-a4b-it (Workers AI) | 10K neurons/day for the account (~750K tokens on this model) | 800 / 700K | Ask, when Groq 120B is busy (consent v3+) |

- Caps are **totals across everyone**, not per person.
- **A failed call still counts** whenever the provider answered, even with a
  429, 503 or 400: providers may count it, so our pool keeps it. Only a call
  that never reached the provider (a network error or connect timeout) is
  given back. The person's own meter is different: an Ask step that
  produced nothing is refunded, so an outage doesn't eat their day.
- **Groq's 8K tokens a minute is the real limit,** not its daily cap. An Ask
  step is ~1.2K input tokens, so one Groq model serves ~6 steps (2–3
  questions) a minute. A 429 falls through to the next model.
- **Gemini answers 503 "high demand"** at busy times, even on the free tier
  (seen 2026-12-02 for Hydrogen and Flash). Routing skips to the next model,
  so people see a slower answer, not an error.
- Gemini's free tier may use prompts to improve Google's products. Accepted
  for a personal app of ~10 people. Switch a model off with
  `update ai_models set enabled = false where id = '…'`.

## Cloudflare Workers AI (added 2026-12-11)

- **Slot `workers`:** secrets `CF_WORKERS_AI_TOKEN` (API token with Workers AI
  Read) and `CF_ACCOUNT_ID`; base URL
  `https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1`. Without them the
  rows are skipped.
- **Free:** 10,000 neurons a day for the whole account, reset 00:00 UTC. On the
  free plan calls fail past it; nothing is billed. Neurons per model differ a
  lot, so the pool caps tokens for the model it serves.
- **Consent:** only devices on consent v3+ (which names Cloudflare) reach
  this slot (`SLOT_CONSENT`, consent.ts).
- **Ask suite on Workers** (2026-12-11, 14 questions, first step only: does it
  call the right tool). Neurons per step from the measured tokens:

  | Model | Suite | p50 | Neurons/step | Steps/day | Verdict |
  |---|---|---|---|---|---|
  | `@cf/google/gemma-4-26b-a4b-it` | 14/14 | 3.3 s | ~13 | ~700 | **Live** (Ask overflow) |
  | `@cf/zai-org/glm-4.7-flash` | 14/14 | 1.8 s (one 22 s) | ~11 | ~800 | Backup; slow tail |
  | `@cf/openai/gpt-oss-20b` | 14/14 | 0.65 s | ~20 | ~450 | Fastest; weaker answers than 120B |
  | `@cf/ibm-granite/granite-4.0-h-micro` | 13/14 | 1.5 s | ~2.5 | ~3,600 | Missed a help question; too small for Ask |
  | `@cf/qwen/qwen3-30b-a3b-fp8` | failed | | | | Calls failed, Ask fell through to Groq |
  | `@cf/nvidia/nemotron-3-120b-a12b` | failed | | | | Same |
  | `@cf/openai/gpt-oss-120b` | not run | | ~38 | ~240 | Same model as Groq; costs 3× Gemma |

  The suite doesn't grade the final answer. Read `ai_trace` detail for
  Gemma's answers before moving it above Groq. Notes and plans (JSON mode)
  aren't on Workers yet: test `json_schema` per model first.
- **Other Workers AI models worth keeping in mind:** embeddings
  (`@cf/baai/bge-m3`) for Ask memory and exercise search by meaning, and
  Whisper for voice logging. Both are cheap per call and outside Ask's pool.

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
| **Decision 1 moves hard questions to a stronger model.** The same call also scores "needs careful multi-step reasoning". At ≥ 0.8, when the person's tier has a `chat_deep` row (today only the owner, Hydrogen), Ask tries it first. A full or failing deep model falls back to the normal order. When everything fails, Ask stops with "busy". | `shouldEscalate` (routing.ts) | Live. Header `x-incline-escalated`; `detail.reasoning` / `detail.escalated` in the trace. First probe: "What are my PRs?" scored 0.02, a 12-week bench block 0.97. |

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
- **Since 2026-12-31:** meals can be logged from Claude ([HEALTH.md](HEALTH.md) "Meals"). No food logging screens in Incline.
- **Later:** if it comes, Incline should *write* meals to Health Connect, so
  the health app stays the source of truth and other apps see them.

## Bring your own model (checked 2026-12-02)

**Today:** BYOK presets are Groq, OpenRouter, Gemini, OpenAI and Local
(Ollama / LM Studio). They cover any OpenAI-compatible endpoint that has a
key. Calls go straight from the device to the provider and aren't metered.

| Option | Can Incline use it? | Caveats |
|---|---|---|
| **Claude Pro/Max subscription** | No, not inside Incline. Anthropic's terms allow consumer-plan OAuth only in Claude Code and Claude.ai, enforced since 2026-04-04. | Use Incline *from* Claude instead: the MCP connector already works with any Claude plan. In-app Claude needs an Anthropic **API key** (pay per use). That is the queued `claude-provider` work. |
| **ChatGPT / Codex subscription** | Possible. OpenAI's "Sign in with ChatGPT" lets partner apps use a Plus/Pro plan, over OAuth (PKCE). OpenCode is a launch partner. | We would have to register as an app with OpenAI. Usage draws on the person's plan, with per-app caps. It likely needs the Responses API, not chat completions, so it takes a small adapter. ChatGPT can also use Incline through MCP. |
| **OpenCode Zen** | Easy as a BYOK preset: base URL `https://opencode.ai/zen/v1` with an API key (pay per use). | Only models served on `/chat/completions` work with our client; Zen serves GPT models on `/responses` and Claude models on `/messages`. Check tool calls per model with the connection test. |
| **OpenCode (the app)** | Not a model provider itself. It is a coding agent that *uses* providers. | Nothing to integrate apart from Zen. |

## AI on the phone itself (checked 2026-12-02)

Expo's `expo-ai` package runs the phone's built-in model: Apple Intelligence
(the Foundation Models framework) on iOS, and Gemini Nano (ML Kit Prompt API,
through AICore) on Android. It supports text, streaming, JSON-schema output
and app tools. Nothing leaves the phone, it costs nothing and it works
offline. `expo-ai` 0.3.0 (2026-11-17) is built against Expo 58, which we're
on. The docs list it under the next SDK, so pin the version and test it in a
dev build before trusting it.

It already fits the design. Ask's tools run on the phone's SQLite
(`src/ai/capabilities`), and providers carry `capabilities.onDevice`. The
router already keeps only on-device providers when offline (`router.ts`), and
AI-CHAT.md planned this adapter. Work needed: one provider adapter next to
`providers/chat.ts`, an "On this phone" choice in AI settings, and data-use
rows marked "on device".

Caveats:
- **Few phones have it.** iOS needs iOS 26+ on Apple Intelligence hardware,
  with it switched on. Android needs a phone whose AICore serves Gemini Nano
  (recent Pixels and Galaxy flagships, among others), after a model download.
  The Android version alone tells you nothing; check availability at runtime
  and hide the option when it says no.
- **Small model, small context** (a few thousand tokens). Ask's full 18 tools
  (~2.7K tokens) won't fit. Decision 1 can't trim them offline, so on-device
  Ask needs its own short tool list, short history, and compact tool results.
  Expect it to be good at lookups ("what did I bench"), notes and summaries,
  and weak at planning a block.
- **Android stops it when the app goes to the background**
  (`ERR_APP_BACKGROUND`), so it suits short tasks only. Android tool calls
  are run by the library, not the model's native support, so they're less
  reliable.
- **It's a native module.** It needs a native build (a Build N slot) and
  `kotlinVersion: 2.2.21` in expo-build-properties (minSdk 26 is already
  set). The emulator has no Gemini Nano, so testing needs a real supported
  phone.

Suggested order: workout notes and summaries first (offline, short, no
tools), then offline Ask with a small read-only tool set, and plans last, if
ever.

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
