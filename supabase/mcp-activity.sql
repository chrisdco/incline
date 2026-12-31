-- What AI apps changed over MCP (src/contracts/mcp/activity.ts). One row per
-- recorded write (RECORDED_TOOLS) with a snapshot
-- of what it replaced, so Settings → Connected AI can list it and undo it.
-- Service-role only, like mcp_tokens: the app and web read it through
-- incline-mcp `/activity` with the user's Clerk session.

create table if not exists public.mcp_activity (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  token_id uuid,
  client text not null check (char_length(client) between 1 and 60),
  tool text not null,
  target_kind text not null check (target_kind in ('routine', 'program', 'meal')),
  target_id uuid not null,
  target_name text not null,
  changes text[] not null default '{}',
  -- What the write replaced (null for a create). Restored by undo.
  snapshot jsonb,
  applied_at timestamptz not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);

create index if not exists idx_mcp_activity_user on public.mcp_activity (user_id, created_at desc);

alter table public.mcp_activity enable row level security;
revoke all on public.mcp_activity from anon, authenticated;

-- Tables made before meals (issue #549) allow only the first two kinds.
alter table public.mcp_activity drop constraint if exists mcp_activity_target_kind_check;
alter table public.mcp_activity add constraint mcp_activity_target_kind_check check (target_kind in ('routine', 'program', 'meal'));
