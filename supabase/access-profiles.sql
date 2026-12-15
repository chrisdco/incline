-- Access profiles (docs/decisions/PEOPLE.md §1): a named preset many accounts
-- can point at. Order: profile, then the account's own features_on /
-- features_off, then global ai_flags (src/contracts/access/features.ts).
-- A profile can never make someone owner or staff: those live only on the
-- account's own row, so editing a preset can't hand out admin rights.
-- Service role only, like account_access. Additive and safe to re-run.
create table if not exists public.access_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 40),
  tier text not null check (tier in ('tester', 'friend', 'free', 'pro')),
  features_on text[] not null default '{}',
  features_off text[] not null default '{}',
  -- Starting values for a new person's phone; applied with access-invites.
  defaults jsonb not null default '{}'::jsonb check (jsonb_typeof(defaults) = 'object'),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.access_profiles enable row level security;
revoke all on public.access_profiles from anon, authenticated;

alter table public.account_access
  add column if not exists profile_id uuid references public.access_profiles (id) on delete set null;
create index if not exists account_access_profile_idx on public.account_access (profile_id) where profile_id is not null;

insert into public.access_profiles (name, tier, note) values
  ('Lifter friend', 'friend', 'Knows their way around a gym'),
  ('Beginner friend', 'friend', 'New to lifting')
on conflict (name) do nothing;
