# Telemetry and feedback (owner, 2026-12-14)

**Question asked:** can we store opens and the like to spot outliers we missed, or is it overkill?
**Answer:** a short, fixed list of events is worth it. Session replays, tap streams and third-party analytics SDKs are overkill.
Sentry already covers crashes and caught errors. This covers *friction*: things that worked technically but didn't help the person.

## What we record (contracts/telemetry/events.ts is the list)

| Event | Why it exists | What it tunes |
|---|---|---|
| `app_open` (cold / resume) | Baseline for every rate; spots days the app stopped opening after an update | release health |
| `search_no_pick` (query, result count) | Shows which exercise names people type and can't find | `GYM_ALIASES`, catalog gaps (contracts/catalog/same-lift.ts) |
| `exercise_created` | A custom exercise is often a search miss | same |
| `exercise_merged` | Shows which built-in/catalog pairs confuse people | `SEED_TWINS` |
| `workout_finished` / `workout_discarded` | Discard rate per version spots a broken session flow | session UX |
| `suggestion_override` | Suggested weight vs used, per lift | progression thresholds (future) |
| `plan_adjust` (op) | Which shift operations people need | plans-adapt suggestions |
| `plan_suggestion` (kind, shown/applied/dismissed, rules version) | Whether a suggestion rule helps or gets ignored | `ADAPT_RULES` (contracts/plans/plan-adapt.ts) |
| `plan_built` (crowd, arc, weeks, days, minutes) | Which builder presets people start from; tune `CROWD_PRESETS` | `CROWD_PRESETS` (contracts/plans/crowds.ts) |
| `feedback_sent` | Count only; the text goes to `feedback` | — |

Rules:
- Add an event to the contract first, with the row above. No free-form names.
- Props are small, typed and clamped (`cleanProps`). We never record workout notes, chat text, people's names or health values.
- Local first (`app_events` in SQLite). Events upload with sync in batches of 200; retries are idempotent (uuid primary key).
- Retention: 30 days on the device after upload, 180 days in the cloud (`app-events-prune` cron). Account deletion purges both tables (`purge_user_rows` covers every `user_id` table).
- Opt-out: Privacy → "Share usage events" (on by default, stated plainly). Feedback is always sent, because the person chose to send it.
- Clients can insert but can't read events. People can read their own feedback, and our reply, on web /feedback.

## Feedback

App: Settings → About → Send feedback. Web: /feedback (also linked from Settings), which shows what you sent, its status and our reply.
Feedback is saved locally first, so it survives offline. It carries the screen it came from, the app version and the platform. Triage by setting `status` (new → seen → planned / done / wont) and `reply` in SQL; the person sees both on web.

## Outlier queries (run with `npx supabase db query --linked`)

```sql
-- Searches that found nothing usable, most common first (feeds GYM_ALIASES).
select lower(props->>'query') q, count(*) n, round(avg((props->>'results')::int)) avg_results
from app_events where name = 'search_no_pick' and at > now() - interval '30 days'
group by 1 order by n desc limit 30;

-- Discard rate per app version (a jump = a broken session flow).
select app_version,
  count(*) filter (where name = 'workout_discarded') discarded,
  count(*) filter (where name = 'workout_finished') finished
from app_events where at > now() - interval '30 days' group by 1 order by 1 desc;

-- Opens per day per version (a drop after a release = something broke on launch).
select date_trunc('day', at) d, app_version, count(*) from app_events
where name = 'app_open' group by 1, 2 order by 1 desc limit 60;

-- New feedback.
select created_at, kind, screen, app_version, message from feedback where status = 'new' order by created_at desc;
```

## Later
- An admin page on web (`/admin/usage` exists for AI) with these four queries as tables.
- Once there's enough data, an outlier job (per-version z-score on the rates above) that writes an inbox item for the owner.
- `coach-signals` (WORK-QUEUE C) reads the same events for a consenting friend's coach.
