# Access, tiers and feature gating (accepted 2026-11-30)

How Incline is shared with other people while the owner keeps control: who
can get in, what each account can use, and how the owner manages it. One app
binary for everyone; the server decides per account.

## Why

The app is moving from one user to a few invited people. AI costs money
per call, some features are experimental, and social features (see
[PRODUCT-STRATEGY.md](./PRODUCT-STRATEGY.md) §3b) need per-account
visibility. Separate app versions would double builds and still not let one
feature be switched for one person. So access is data, not a build.

## What already exists

- **Global kill switches:** `ai_flags` (`task:*`, `actor:mcp:*`), checked by
  `ai-task`, `ai-chat` and `incline-mcp`; contract in `src/contracts/ai/flags.ts`.
- **Tier multiplier:** `ai_user_tiers` (tester / staff / pro, service-only),
  multiplies AI daily quotas.
- **Abuse layers:** per-user quota, Play Integrity, burst limits, global
  spend breaker ([ABUSE.md](./ABUSE.md)).

This decision extends those. It does not replace them.

## The model

1. **Who gets in: Clerk invitations.** Set Clerk sign-up mode to
   *Invite-only* (Clerk used to call it Restricted). The owner sends
   invitations from `/admin/people` on the web; only invited emails can
   create an account. The invitation names a profile
   ([PEOPLE.md](./PEOPLE.md)), claimed on the account's first request. Re-open sign-ups
   later by switching the mode back.
2. **What an account can use: tier plus overrides.** One service-only table,
   `account_access` (grows out of `ai_user_tiers`):
   - `user_id`, `tier` (`owner` / `staff` / `tester` / `friend` / `free` /
     `pro`), `features_on text[]`, `features_off text[]`, `status`
     (`active` / `suspended`), `ai_multiplier`, `note`.
   - Effective features = the tier's defaults, plus `features_on`, minus
     `features_off`, minus anything a global `ai_flags` switch turns off
     (key `feature:<key>`, prefixes allowed: `feature:ai.*`).
   - No row means `free`. Edge functions refuse with 503
     `{ error: 'disabled', access: 'paused' | 'feature_off' }`, the shape
     older apps already treat as a quiet "switched off".
3. **Feature keys live in a contract.** `src/contracts/access/features.ts`
   lists every gated feature (`ai.ask`, `ai.plans`, `ai.memory`, `mcp`,
   `social.feed`, `social.follow`, `share.copy`, …) with each tier's default
   and one pure `effectiveFeatures(tier, on, off, disabledFlags)`. Synced to
   Deno and imported by web like every other contract, so app, MCP, web and
   Ask agree.
4. **The server enforces, the app only hides.** Each edge function checks
   the caller's effective features before doing work (one read, cached for
   the request). The app reads the same answer from an `access` endpoint
   through TanStack Query (key `['access']`), keeps the last answer for
   offline, and hides what is off. A hidden button is never the only lock.
5. **Suspend is one field.** `status = 'suspended'` makes every edge
   function refuse and the app show a plain "Access paused" screen; local
   data stays on the phone and nothing is deleted.

## Default tiers (starting point, tune in data)

**AI is the owner's alone for now (owner, 2026-12-30).** No other tier has Ask,
AI plans, workout notes or connected AI until sharing it is decided. One person
can be given a part of it on the People page. An own AI key does not get around
it, and until the server has answered once, the app shows what a new account
gets. The quotas below count for whoever is given AI.

| Tier | Logging + sync | Ask / AI tasks | MCP | Social | AI quota |
|---|---|---|---|---|---|
| owner | yes | all | yes | all | ×4 (plus "think harder" in Ask) |
| staff | yes | no | no | all | ×2 |
| tester | yes | no | no | all | ×1 |
| friend | yes | no | no | all | ×1 |
| free | yes | no | no | feed + follow | ×0.5 |
| pro | yes | no | no | all | ×3 |

`free` and `pro` exist now so payments (store billing, likely RevenueCat)
can later just set the tier. Nothing is sold yet.

## Managing it (owner)

- **Phase 1, no UI to build:** Clerk dashboard for invitations and users;
  Supabase table editor for `account_access` (tier, overrides, suspend) and
  `ai_flags` (global switches).
- **Phase 2, web admin page (shipped):** `/admin/people`, only for `owner` /
  `staff` (checked server-side): accounts with last seen, AI use this week and
  new feedback; profile, single switches and pause per person; invitations;
  switches for everyone (`ai_flags`, owner only). Nobody can change
  themselves or an owner there, staff can't change staff, and owner and staff
  are only given in the database. Reads come from one service-role edge function, never from the
  browser with elevated keys.
  - The web hides what is off the same way the phone does
    (`web/src/lib/access.ts`, `useNav`), kept for 5 minutes per account.
  - Since 2026-12-01: `/admin/usage` (AI use per person, cost, flags, and
    approving "request more") via the `ai-usage` function. See
    [AI-USAGE.md](./AI-USAGE.md).

## Rules for new work

- Every new AI, social or experimental feature gets a key in
  `src/contracts/access/features.ts` in the same PR, with tier defaults.
- Server check first, app hiding second. No feature is gated only in the app.
- Experiments use the same keys (`features_on` for one account), not
  build-time flags.

## Future limits (named, not built)

- Per-feature quotas beyond AI (e.g. photo storage) would add a `limits`
  JSON next to `features_*`.
- Organisations (coach with clients) would need a membership table; tiers
  stay per account.
- Payments: the store receipt webhook sets `tier`; never trust the client.
- If invitations outgrow Clerk's dashboard, invite codes become our own
  table, but Clerk invitations stay the default.

## Order

1. Contract + `account_access` (migrate `ai_user_tiers`), enforcement in
   `ai-task`, `ai-chat`, `incline-mcp`. OTA + edge deploy, no native build.
2. App `access` query, hidden features, "Access paused" screen.
3. Clerk restricted sign-up + invitation tier on first sign-in.
4. Web admin page.
