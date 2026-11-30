-- Who can use what (docs/decisions/ACCESS.md). One row per account; no row
-- means tier `free` (src/contracts/access/features.ts: DEFAULT_TIER).
-- Effective features = tier defaults + features_on - features_off - global
-- `feature:*` switches in ai_flags. Edge functions read this with the
-- service role and refuse when a feature is off or the account is suspended.
-- Service role only: no policies, so clients can neither read nor grant.
-- Replaces ai_user_tiers (its rows are copied below; the old table stays
-- until no deployed function reads it).
create table if not exists public.account_access (
  user_id text primary key,
  tier text not null default 'free'
    check (tier in ('owner', 'staff', 'tester', 'friend', 'free', 'pro')),
  features_on text[] not null default '{}',
  features_off text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'suspended')),
  -- Null: the tier's default (owner 100, staff/tester 5, pro 3, friend 1, free 0.5).
  ai_multiplier numeric check (ai_multiplier is null or (ai_multiplier > 0 and ai_multiplier <= 100)),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.account_access enable row level security;

insert into public.account_access (user_id, tier, ai_multiplier, note)
select user_id, tier, multiplier, coalesce(note, 'from ai_user_tiers')
from public.ai_user_tiers
on conflict (user_id) do nothing;

-- Then give the owner account its row (Clerk user id, `user_…`):
--   insert into public.account_access (user_id, tier, note)
--   values ('<owner clerk id>', 'owner', 'owner') on conflict (user_id) do nothing;
