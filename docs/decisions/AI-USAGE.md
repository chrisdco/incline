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
  - Approving sets the account's `ai_multiplier` to ×2, ×3 or ×5, and never
    lowers it: a tester already at ×5 keeps ×5. An account with no
    `account_access` row gets one at the default tier (`free`), so approving
    never grants features.
  - Endpoints: `ai-usage` `/me`, `/request`, `/admin`,
    `/admin/requests/:id`. Anyone not owner or staff gets a 404 on `/admin`.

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
- **Owner notifications:** a request doesn't notify the owner yet. They see
  it on the dashboard. A push or email to the owner is a follow-up.
- **Stopped answers:** when the person stops an Ask answer mid-stream, the
  stream's end hook may not run, so that call can go unrecorded (its quota
  still counts). Tracked as `usage-cancelled-stream`.
- **Paid tiers:** payments later set the tier and multiplier, and the
  limits screen becomes the upgrade screen.
