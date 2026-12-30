-- Generic AI gateway storage for Edge Function `ai-task` (docs/decisions/AI-PLATFORM.md).
-- Replaces the never-deployed coach-narrate.sql. Writes go through the function
-- (service role); users may read their own cached outputs (web companion).

create table if not exists public.ai_task_cache (
  user_id text not null,
  task text not null,
  prompt_version text not null,
  cache_key text not null,
  output jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, task, prompt_version, cache_key)
);

create index if not exists ai_task_cache_created_idx on public.ai_task_cache (created_at);

create table if not exists public.ai_task_rate (
  user_id text not null,
  task text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (user_id, task)
);

alter table public.ai_task_cache enable row level security;
alter table public.ai_task_rate enable row level security;

drop policy if exists "ai_task_cache_select_own" on public.ai_task_cache;
create policy "ai_task_cache_select_own" on public.ai_task_cache
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on table public.ai_task_cache from public, anon, authenticated;
grant select on table public.ai_task_cache to authenticated;
grant select, insert, update, delete on table public.ai_task_cache to service_role;

revoke all on table public.ai_task_rate from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_task_rate to service_role;

-- One atomic step: start a new window or count one more call; false = over quota.
-- ai_task_consume lives in ai-usage.sql.

-- Keep the cache bounded: outputs older than 30 days are re-generated on demand.
create or replace function public.ai_task_cache_prune()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ai_task_cache where created_at < now() - interval '30 days';
$$;

revoke all on function public.ai_task_cache_prune() from public, anon, authenticated;
grant execute on function public.ai_task_cache_prune() to service_role;

-- Give back one call when the gateway produced nothing (upstream outage).
create or replace function public.ai_task_refund(p_user text, p_task text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_task_rate set count = greatest(count - 1, 0) where user_id = p_user and task = p_task;
$$;

revoke all on function public.ai_task_refund(text, text) from public, anon, authenticated;
grant execute on function public.ai_task_refund(text, text) to service_role;
