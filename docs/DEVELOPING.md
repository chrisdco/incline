# Working on Incline

How to run it. The rules for changing it are in [AGENTS.md](../AGENTS.md), open work in the [work list](WORK-QUEUE.md), current state in [HANDOFF](HANDOFF.md).

## Tech stack

| Layer | Technology |
|-------|------------|
| App | Expo SDK 58, React Native 0.88, Expo Router, React Compiler |
| UI | NativeWind v4, Reanimated, Lucide, Gifted Charts, FlashList, Geist |
| Local data | expo-sqlite, `mutate()` write path, TanStack Query reads, Zustand + SQLite `kv` |
| Auth | Clerk (`@clerk/expo`) |
| Cloud | Supabase (exercise catalog + user sync tables / RLS) |
| Coaching | Pure TypeScript rules in `src/coaching/` (no model keys in the app) |

## Getting started

Prerequisites: Node 22+, pnpm 12+ (`corepack enable`), Expo tooling for device/simulator.

```bash
pnpm install
cp .env.example .env.local   # fill Clerk (required); Supabase optional for catalog/sync
pnpm exec expo start
# pnpm exec expo start --android | --ios
```

### Environment

| Variable | Required | Purpose |
|----------|----------|---------|
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Auth |
| `EXPO_PUBLIC_SUPABASE_URL` | No* | Catalog + sync |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | No* | Catalog + sync |

\*Without Supabase, the app uses the bundled exercise catalog and stays fully local. Sync needs a deployed `supabase/sync-schema.sql` and a Clerk JWT template named `supabase`.

## Project structure (high level)

```
src/
├── app/                 # Expo Router routes (auth, onboarding, tabs, session, reports…)
├── components/          # UI, workout, progress, home context cards
├── coaching/            # Offline overload + insight rules
├── db/                  # Schema, migrations, queries (incl. coaching/)
├── sync/                # Outbox → Supabase engine
├── lib/                 # Home context, announcements, notifications, export…
├── store/               # Settings, active workout
├── hooks/               # Data, rest timer, sync, reminders
└── auth/                # Clerk secure token cache
docs/                    # HANDOFF (state), WORK-QUEUE (pickup list), decisions/, archive/
supabase/                # Catalog + sync SQL
```

## Verify

```bash
pnpm verify
```
