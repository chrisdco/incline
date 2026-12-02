# AI usage, limits and the usage dashboard (accepted 2026-12-01)

How Incline counts AI use per person, tells someone they reached a limit,
lets them ask for more, and shows the owner where AI calls go and what they
cost, without collecting anything sensitive. Builds on
[ACCESS.md](./ACCESS.md) (tiers, `ai_multiplier`, the Phase 2 admin page) and
[ABUSE.md](./ABUSE.md) (quota, burst, global breaker).

## Review: what already holds up at scale

- **Quotas:** `ai_task_consume` is one atomic upsert per call on a
  `(user, task)` row, so the cost per call stays flat as users grow.
- **Tiers:** a multiplier per tier on `account_access`, with overrides per
  account. Raising one person's limit means changing data, not shipping a build.
- **Kill switches and the global breaker:** these already cap the worst case.
- **The model list is data** (`ai_models`), so moving models needs no release.

## What was missing (and is added here)

1. No record of what each request used: tokens, model, cost, or whether
   the person or the app started it.
2. Hitting the limit returned a bare `rate_limited`, the same code as
   "provider busy". It said nothing about the limit or when it resets, and
   offered no way to ask for more.
3. Nowhere to see usage. The owner had to read tables by hand.

## Design

### Contract first (`src/contracts/ai/usage.ts`)

- `AI_METERS`: every metered thing (`chat`, each `ai-task` task, `mcp`), with
  its label, feature key, base daily limit and **trigger** (`user` or
  `auto`).
  - The server decides the trigger from the meter, never from a client claim.
  - The edge functions read the base limits from here, so app, web, MCP and
    Ask all show the same numbers.
- The `QuotaInfo` shape, parsing, and "resets in about N hours" copy.
- `estimateCostMicros`: tokens times the per-model price.
- `usageFlags`: the "something looks wrong" rules for the dashboard.

### Storage (`supabase/ai-usage.sql`, service role only, RLS on)

| Table | Rows | Read by | Kept |
| --- | --- | --- | --- |
| `ai_usage` | one per AI request | drill-down, debugging | 90 days |
| `ai_usage_daily` | one per day × user × surface × meter × model × trigger × status | the dashboard | 400 days |
| `ai_limit_requests` | one per "request more" | the user, the owner | 180 days after resolved |
| `account_access.ai_boost_*` | one boost per person | `resolveAccess` | cleared hourly after it ends |
| `ai_prices` | one per model | cost estimates | — |

- **Writes:** one RPC per request, `ai_usage_record(jsonb)`. It inserts the
  raw row and upserts the daily rollup in a single statement.
  - Recording is best effort: a failure is logged and never blocks or fails
    the AI answer.
  - The argument is one `jsonb`, so a new field never changes the
    function's signature.
- **Reads:** the dashboard reads only the rollup, aggregated inside the
  database by `ai_usage_admin(days)`. It never scans raw rows, so its cost
  grows with days × active users, not with request count.
- **Cleanup:** pg_cron runs `ai_usage_prune()` daily.
- **Account deletion:** every table has `user_id`, so `purge_user_rows` clears
  it on account deletion, rollups included. That lowers past totals, which is
  the right trade.
- **Limit numbers:** `ai_task_rate` gains `limit_value`, the limit enforced
  on the last call (tier, integrity and multiplier included). "used X of Y"
  is then exactly what the server enforces.
- **"Request more":** at most one pending request per person (a partial
  unique index), so the button can't spam.
  - Approving grants ×2, ×3 or ×5 for 1 day, 7 days (the default), 30 days or
    for good. It never lowers anything: an owner already at ×4 keeps ×4. An
    account with no `account_access` row gets one at the default tier
    (`free`), so approving never grants features.
  - Endpoints: `ai-usage` `/me`, `/request`, `/admin`,
    `/admin/requests/:id`, `/admin/boost`, `/admin/providers`. Anyone not
    owner or staff gets a 404 on `/admin*`.
- **Boosts (temporary grants):**
  - `account_access.ai_boost_multiplier` and `ai_boost_until`.
    `resolveAccess` uses the boost only while it runs and only if it beats
    the base, so it can never lower a limit.
  - Expiry happens when the row is read, so a late cron run is harmless.
  - `ai_boost_expire()` (pg_cron, hourly) clears ended boosts and tells the
    person.
  - A permanent grant raises `ai_multiplier` instead. A new boost never
    shortens or lowers a running one; the two merge to the larger multiplier
    and the later end.
  - The owner gives, extends or ends one per person on `/admin/usage`
    (People → Boost), or picks the length when approving a request.
- **Stopped answers:** `usageTap` wraps the stream and records the call on
  cancel too, as `status: 'cancelled'`, with the tokens that arrived. A stream
  that breaks part way is also `cancelled`.
- **80% heads-up:** `ai_task_consume` writes one inbox item when a
  person-driven meter (not automatic workout notes) crosses 80% of its limit,
  once per 24-hour window. The limits screens show "used of limit · %" with
  the bar turning amber at 80% (`NEAR_LIMIT_SHARE`, `usedText`).
- **Notifications** go through the inbox ([INBOX.md](INBOX.md)):
  - owner and staff on a new request;
  - the person on approve or deny, on a boost given, and when a boost ends.

### Privacy (what is never stored)

- **Never stored:** message text, prompts, answers, tool arguments, workout
  data, IP addresses or device ids.
- **Stored:**
  - user id, surface, meter, model and provider;
  - token counts, estimated cost, latency and status;
  - whether a request starts a new Ask question (`new_run`), so steps per
    question can be counted;
  - app version.
- **Names:** the dashboard shows the owner's own `account_access.note`
  (e.g. "Rahul"), or a short id. Nothing is copied from Clerk.

### Surfaces

- **Limit reached (app and web):**
  - `ai-chat` and `ai-task` answer 429 with
    `{ error: 'rate_limited', quota: { meter, limit, used, resetsAt } }`.
    `rate_limited` is kept so older apps keep working.
  - Clients map a 429 that carries `quota` to the new code `quota`.
  - Ask then shows the reset time with **See limits** (app: a card; web: a
    link to `/ai-limits`).
  - The limits screen shows each allowance, when it resets, any pending
    request, **Request more** (with an optional reason) and **Use your own
    key**.
- **MCP:** a call over the limit gets a text that names the reset and where
  to ask for more.
- **Owner dashboard (web `/admin/usage`):** owner and staff only, checked in
  the edge function.
  - Daily requests, tokens and estimated cost.
  - A breakdown by model, by surface/meter and by user.
  - Today's use against each limit.
  - Flags, pending requests, and Approve (×2 / ×3 / ×5) or Deny.
- **Bring-your-own-key calls** never reach our servers and are not metered.
- **Providers (web `/admin/usage` → Providers → Test providers):** one tiny
  streamed call with a tool per configured slot (as Ask makes them), showing
  works / failed, latency, whether tool calls and usage come back, and the
  models the provider lists. The key never leaves the server.

### Models and pools

The full picture (allowances, telemetry, terminal testing, Live, food) is in
[AI-MODELS.md](AI-MODELS.md).

Rules live in `src/contracts/ai/routing.ts`; tables and the live numbers in
`supabase/ai-pools.sql`.

- **A pool (`ai_pools`)** is one provider model's free daily allowance
  (requests and tokens), shared by every person and feature that uses it.
  Caps sit just under the provider's, and the day follows Pacific time.
  - Groq `gpt-oss-120b`, `gpt-oss-20b`, `qwen3.8-27b`: 950 requests and 190K tokens each.
  - Gemini Flash-Lite: 480. Flash: 19. Hydrogen: 19 (owner only). Decision 1: 9,500.
- **A row (`ai_models`)** says which model serves which use (`chat`,
  `chat_deep`, `narrate`, `plan_build`, `plan_edit`, `template_edit`), best
  first by `priority`, with its `pool`, allowed `tiers` and `reasoning_effort`.
  Ask and every `ai-task` feature read it, so changing a model needs no deploy.
- **A full pool is skipped.** When every pool for a use is full, the person
  sees "Incline AI is busy" (HTTP 503 `busy`), never "your limit".
  - Automatic work (workout notes) stops at 70% of a pool, so people asking
    keep the rest.
- **Decision 1 picks Ask's tools.** Before the first step, it scores which of
  Ask's ~18 tools the question needs, and only those are sent. Tools already
  called and `get_profile` are always kept. Any failure sends every tool.
  The `x-incline-tools: kept/sent` header shows the effect.
  - Kill switch: `insert into ai_flags (key, disabled) values ('decision:tools', true)`.
- **Owner "Think harder"** (app → AI limits): Ask tries the `chat_deep` row
  (Hydrogen) first, then the usual models.
- **Gemini is on.** Google's free tier may use prompts to improve its products
  and lets reviewers read them. For a personal app of about 10 people this was
  accepted (2026-12-02). Switch a model off with
  `update public.ai_models set enabled = false where id = '…'`.
- **Partial switches:** turn one model off (`ai_models.enabled`), one pool off
  (`ai_pools.enabled`), one feature for everyone (`ai_flags`), or one feature
  for one account (`features_off`).

People see the share used ("8% used"), not raw allowances. The owner
dashboard (`/admin/usage`) shows the counts and a **Model pools today** card.

### Switching models (no deploy)

- **Change a model:**
  `update public.ai_models set model = '…' where id = 'plan-flash';`
- **Reorder:** change `priority` (lower goes first).
- Test on `/admin/usage` → Providers first. It checks every enabled row and
  Decision 1. Then run the evals (`EVAL_PROVIDER=groq`, one suite at a time,
  because Groq allows 8K tokens a minute).
- Keys and base URLs are function secrets: `AI_*` for the primary slot (Groq)
  and `AI_FALLBACK_*` for the fallback slot (Gemini). Decision 1 uses
  `AI_DECISION_*`, or the fallback key when that is a Google key.
- Add each model's paid price to `ai_prices` so cost estimates stay right.
- **Limit:** there are two key slots. A third provider needs a provider
  registry (slot keys read from the catalog). That is a named follow-up,
  `ai-provider-registry`.

### Flags (is it genuine, or the app?)

- **`app_heavy`:** most of a person's calls were started by the app, not by them.
- **`errors`:** more than 20% failed (a broken flow retrying).
- **`long_runs`:** Ask questions average more than 6 steps (a tool loop).
- **`busy`:** many burst or busy refusals (a client hammering).
- **`near_limit`:** at 80% or more of a limit on 3 or more days (raise it, or
  find the cause).

## Future limits (named, not built)

- **Raw volume past ~10M rows:** partition `ai_usage` by month, or ship raw
  events to an analytics store (PostHog, ClickHouse). The rollup and the
  dashboard stay as they are.
- **Hot counter:** the global breaker's single counter row becomes a
  contention point at high request rates. Shard it (`*global*:0..7`) when
  needed.
- **Prices change by hand:** `ai_prices` is updated by hand when provider
  prices change. A provider pricing feed could fill it later.
- **Push:** notifications reach the inbox. Phone push for the same rows is
  planned in [INBOX.md](INBOX.md).
- **Paid tiers:** payments later set the tier and multiplier, and the
  limits screen becomes the upgrade screen.
