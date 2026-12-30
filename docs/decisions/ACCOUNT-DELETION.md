# Account deletion with a grace period — design (all free tier)

> Status: **shipped dark, off by default.** No external users yet, so every
> entry point is flagged off (mobile `ACCOUNT_DELETION_ENABLED`, web
> `ACCOUNT_DELETION_ENABLED`, the purge function's `ACCOUNT_DELETION_ENABLED`
> secret). Enabling is three flips, no code changes — see "Go-live checklist" below.

Hevy deletes permanently and immediately, with no recovery. This keeps the
self-serve spirit but adds what users asked for: the account and its data
stick around for 30 days before the wipe, and signing back in cancels it.

## Model: deactivate now, purge later

- **Request** (mobile Profile or web Settings): one self-serve `INSERT` into
  `account_deletions` (`supabase/account-deletions.sql`). RLS lets users
  insert/select/delete only their own row; a `CHECK` caps the window at 31
  days so clients cannot forge it. No privileged request route needed.
- **Immediately**: the requesting device wipes local data (`resetUserData`)
  and signs out — lost-device privacy on the spot.
- **During grace**: the mobile gate (`src/app/index.tsx`) sees the flag and
  shows the scheduled screen instead of the app — no push, no pull. Web
  Settings shows the scheduled banner with an Undo button. Cancel = delete
  the flag row; cloud rows were never tombstoned, so the next sync restores
  everything automatically. Undo is genuinely free.
- **Purge** (moved into Supabase 2026-11-30): pg_cron runs every night
  (03:00 UTC; until 2026-12-30 it was twice a month) and calls the `account-purge` edge function with a secret
  generated inside Vault (`supabase/account-purge.sql`). For each account
  past `purge_at`: Storage photos, every row in any public table with a
  `user_id` (`purge_user_rows`, discovered at run time so new tables are
  never missed), the Clerk user, then the flag row last so a failure retries
  next run. With the 30-day grace, data is gone the night the 30 days end.
  `supabase/tests/account-purge.sql` wipes a copy of a full account on the real
  database and checks that nothing names it and nobody else lost a row, then undoes it all. Idempotent and re-runnable. Earlier it was a GitHub Actions cron
  calling a web route; that list had fallen behind (it missed
  `coach_memory`, `mcp_tokens`, `account_access`).

## Why this shape (vs tombstone-now)

Tombstoning cloud rows at request time would require restore bookkeeping to
cancel. Deactivation needs none: cancel deletes one flag row and sync does
the restore. The 30-day window matches platform norms; purge (not anonymize)
because ownerless training rows are useless and still feel retained.

## Cost: $0 extra

| Piece | How | Cost |
|---|---|---|
| Scheduler | Supabase pg_cron + pg_net | Free |
| Purge compute | Supabase edge function `account-purge` | Free |
| Clerk user delete | Backend API with existing secret | Free tier |
| Storage/DB | Existing Supabase project | No change |

## Secrets to set

- Supabase function secrets: `CLERK_SECRET_KEY` (same key as web; the
  purge deletes the Clerk user), `ACCOUNT_DELETION_ENABLED=true` at go-live.
- The cron's secret lives in Vault (`account_purge_secret`), created by the
  SQL; nobody handles it. The web app needs no service-role key.
- Run `supabase/account-deletions.sql` and `supabase/account-purge.sql` once.
- Mobile needs no new env (reads the flag over the existing sync backend).

## Open before building further

- Decide whether future coach/admin roles (#78) can see scheduled accounts.
- Out-of-scope: per-workout retention controls, shared accounts.

## Go-live checklist (when real users arrive)

1. Mobile: set `ACCOUNT_DELETION_ENABLED = true` in `src/constants/config.ts`.
2. Web hosting env: `ACCOUNT_DELETION_ENABLED=true`.
3. Supabase function secrets: `CLERK_SECRET_KEY` and
   `ACCOUNT_DELETION_ENABLED=true` (arms the purge; until then it answers
   503 `disabled`, checked 2026-11-30).
4. Run `supabase/account-deletions.sql` once in the SQL editor.
5. Gym-smoke the matrix in this doc's predecessor section: schedule → second
   device shows the screen → Undo → data back after sync.
