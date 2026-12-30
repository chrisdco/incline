-- AI usage log, daily rollup, limit requests, boosts and prices (docs/decisions/AI-USAGE.md).
-- Run after inbox.sql (notifications go through inbox_notify).
-- Service role only: written by ai-chat / ai-task / incline-mcp, read by ai-usage.
-- Never stores content (prompts, answers, tool arguments).

-- Price per model, so cost estimates are data (update when providers change prices).
create table if not exists public.ai_prices (
  model text primary key,
  input_usd_per_mtok numeric not null check (input_usd_per_mtok >= 0),
  output_usd_per_mtok numeric not null check (output_usd_per_mtok >= 0),
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id text not null,
  surface text not null check (surface in ('ask', 'task', 'mcp')),
  meter text not null,
  trigger text not null check (trigger in ('user', 'auto')),
  status text not null check (status in ('ok', 'cached', 'error', 'quota', 'busy', 'cancelled')),
  model text,
  provider text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_micros bigint not null default 0,
  latency_ms integer not null default 0,
  new_run boolean not null default true,
  app_version text
);
create index if not exists ai_usage_created_idx on public.ai_usage (created_at);
create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at);
-- The table predates 'cancelled' (a stopped Ask answer); widen its check in place.
alter table public.ai_usage drop constraint if exists ai_usage_status_check;
alter table public.ai_usage add constraint ai_usage_status_check
  check (status in ('ok', 'cached', 'error', 'quota', 'busy', 'cancelled'));

-- What the dashboard reads: grows with days x active users, not with requests.
create table if not exists public.ai_usage_daily (
  day date not null,
  user_id text not null,
  surface text not null,
  meter text not null,
  model text not null default '',
  trigger text not null,
  status text not null,
  requests integer not null default 0,
  runs integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_micros bigint not null default 0,
  latency_ms_sum bigint not null default 0,
  primary key (day, user_id, surface, meter, model, trigger, status)
);
create index if not exists ai_usage_daily_user_idx on public.ai_usage_daily (user_id, day);

create table if not exists public.ai_limit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  meter text not null,
  reason text check (reason is null or length(reason) <= 280),
  used integer,
  limit_value integer,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  granted_multiplier numeric,
  resolved_by text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- One open request per person: the button can't spam.
create unique index if not exists ai_limit_requests_one_pending on public.ai_limit_requests (user_id) where status = 'pending';
create index if not exists ai_limit_requests_user_idx on public.ai_limit_requests (user_id, created_at desc);
alter table public.ai_limit_requests add column if not exists granted_until timestamptz;

-- A new request lands in the owner's and staff's inbox.
create or replace function public.ai_limit_request_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.inbox_notify_admins('ai_limit_request',
    coalesce((select nullif(a.note, '') from public.account_access a where a.user_id = new.user_id), 'Someone')
      || ' asked for more ' || public.ai_meter_label(new.meter),
    coalesce(nullif(new.reason, ''), 'No reason given.')
      || case when new.limit_value is not null then ' (' || coalesce(new.used, 0) || ' of ' || new.limit_value || ' used)' else '' end,
    'admin_usage', jsonb_build_object('request_id', new.id, 'meter', new.meter), new.user_id);
  return new;
end;
$$;
drop trigger if exists ai_limit_request_notify on public.ai_limit_requests;
create trigger ai_limit_request_notify after insert on public.ai_limit_requests
  for each row execute function public.ai_limit_request_notify();

-- Temporary boosts: a multiplier that counts only until ai_boost_until
-- (resolveAccess in src/contracts/access/features.ts). Expiry is read-time,
-- so nothing has to run when a boost ends; a stale row is harmless.
alter table public.account_access add column if not exists ai_boost_multiplier numeric
  check (ai_boost_multiplier is null or (ai_boost_multiplier > 0 and ai_boost_multiplier <= 100));
alter table public.account_access add column if not exists ai_boost_until timestamptz;

alter table public.ai_prices enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.ai_limit_requests enable row level security;
revoke all on table public.ai_prices, public.ai_usage, public.ai_usage_daily, public.ai_limit_requests from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_prices, public.ai_usage, public.ai_usage_daily, public.ai_limit_requests to service_role;

-- The limit enforced on the last call, so "used X of Y" matches the server exactly.
alter table public.ai_task_rate add column if not exists limit_value integer;

-- Same names as AI_METERS in src/contracts/ai/usage.ts (inbox text is written here).
create or replace function public.ai_meter_label(p_meter text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_meter
    when 'chat' then 'Ask'
    when 'narrate' then 'workout notes'
    when 'template_edit' then 'routine changes'
    when 'plan_build' then 'plan building'
    when 'plan_edit' then 'plan changes'
    when 'mcp' then 'Claude and other AI apps'
    else p_meter end;
$$;

create or replace function public.ai_task_consume(p_user text, p_task text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.ai_task_rate as r (user_id, task, window_start, count, limit_value)
  values (p_user, p_task, now(), 1, p_limit)
  on conflict (user_id, task) do update
    set window_start = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
        count = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
        limit_value = p_limit
  returning count into v_count;
  -- 80 % heads-up, once per meter per window, for meters a person drives
  -- (not the burst / global counters, not automatic workout notes).
  if p_task in ('chat', 'template_edit', 'plan_build', 'plan_edit', 'mcp')
     and p_limit >= 5 and v_count = ceil(p_limit * 0.8)::integer then
    perform public.inbox_notify(p_user, 'ai_limit_warning',
      'You''ve used 80% of today''s ' || public.ai_meter_label(p_task),
      'It resets 24 hours after your first use; you can ask for more on the limits screen.',
      'ai_limits', jsonb_build_object('meter', p_task), null,
      'warn:' || p_task || ':' || (select extract(epoch from r.window_start)::bigint from public.ai_task_rate r where r.user_id = p_user and r.task = p_task));
  end if;
  return v_count <= p_limit;
end;
$$;

-- One request: raw row + daily rollup in one statement. Best effort for callers.
create or replace function public.ai_usage_record(p jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  with ins as (
    insert into public.ai_usage (user_id, surface, meter, trigger, status, model, provider,
      input_tokens, output_tokens, cost_micros, latency_ms, new_run, app_version)
    values (
      p->>'user_id', p->>'surface', p->>'meter', p->>'trigger', p->>'status',
      nullif(p->>'model', ''), nullif(p->>'provider', ''),
      coalesce((p->>'input_tokens')::integer, 0), coalesce((p->>'output_tokens')::integer, 0),
      coalesce((p->>'cost_micros')::bigint, 0), coalesce((p->>'latency_ms')::integer, 0),
      coalesce((p->>'new_run')::boolean, true), nullif(p->>'app_version', ''))
    returning *
  )
  insert into public.ai_usage_daily as d (day, user_id, surface, meter, model, trigger, status,
    requests, runs, input_tokens, output_tokens, cost_micros, latency_ms_sum)
  select (created_at at time zone 'utc')::date, user_id, surface, meter, coalesce(model, ''), trigger, status,
    1, case when new_run then 1 else 0 end, input_tokens, output_tokens, cost_micros, latency_ms
  from ins
  on conflict (day, user_id, surface, meter, model, trigger, status) do update set
    requests = d.requests + 1,
    runs = d.runs + excluded.runs,
    input_tokens = d.input_tokens + excluded.input_tokens,
    output_tokens = d.output_tokens + excluded.output_tokens,
    cost_micros = d.cost_micros + excluded.cost_micros,
    latency_ms_sum = d.latency_ms_sum + excluded.latency_ms_sum;
$$;

-- Everything the owner dashboard shows, aggregated in the database.
create or replace function public.ai_usage_admin(p_days integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with w as (
    select * from public.ai_usage_daily
    where day > (now() at time zone 'utc')::date - least(greatest(p_days, 1), 90)
  ),
  near as (
    -- Days on which a person used >= 80 % of a meter's current limit (rollup only, no raw scan).
    select x.user_id, count(distinct x.day) as days from (
      select w.user_id, w.day, w.meter, sum(w.requests) as n
      from w where w.status in ('ok', 'cached', 'error', 'cancelled') group by 1, 2, 3
    ) x
    join public.ai_task_rate r on r.user_id = x.user_id and r.task = x.meter
    where r.limit_value > 0 and x.n >= 0.8 * r.limit_value
    group by x.user_id
  )
  select jsonb_build_object(
    'days', least(greatest(p_days, 1), 90),
    'by_day', coalesce((select jsonb_agg(t order by t.day) from (
      select day, sum(requests) as requests, sum(runs) as runs, sum(input_tokens) as input_tokens,
        sum(output_tokens) as output_tokens, sum(cost_micros) as cost_micros,
        sum(requests) filter (where status = 'error') as errors,
        sum(requests) filter (where trigger = 'auto') as auto_requests,
        count(distinct user_id) as users
      from w group by day) t), '[]'::jsonb),
    'by_model', coalesce((select jsonb_agg(t order by t.requests desc) from (
      select nullif(model, '') as model, sum(requests) as requests, sum(input_tokens) as input_tokens,
        sum(output_tokens) as output_tokens, sum(cost_micros) as cost_micros,
        round(sum(latency_ms_sum)::numeric / nullif(sum(requests), 0)) as avg_latency_ms
      from w where status in ('ok', 'error', 'cancelled') group by 1) t), '[]'::jsonb),
    'by_meter', coalesce((select jsonb_agg(t order by t.requests desc) from (
      select surface, meter, trigger, sum(requests) as requests, sum(cost_micros) as cost_micros,
        sum(requests) filter (where status = 'error') as errors,
        sum(requests) filter (where status = 'cached') as cached,
        sum(requests) filter (where status = 'quota') as quota_hits
      from w group by 1, 2, 3) t), '[]'::jsonb),
    'by_user', coalesce((select jsonb_agg(t order by t.cost_micros desc, t.requests desc) from (
      select w.user_id, a.note as label, a.tier,
        case when a.ai_boost_until > now() then a.ai_boost_multiplier end as boost_multiplier,
        case when a.ai_boost_until > now() then a.ai_boost_until end as boost_until,
        sum(w.requests) as requests, sum(w.runs) as runs,
        sum(w.requests) filter (where w.meter = 'chat') as chat_requests,
        sum(w.requests) filter (where w.trigger = 'auto') as auto_requests,
        sum(w.requests) filter (where w.status = 'error') as errors,
        sum(w.requests) filter (where w.status = 'busy') as busy,
        sum(w.requests) filter (where w.status = 'quota') as quota_hits,
        sum(w.input_tokens) as input_tokens, sum(w.output_tokens) as output_tokens, sum(w.cost_micros) as cost_micros,
        coalesce(max(n.days), 0) as near_limit_days
      from w
      left join public.account_access a on a.user_id = w.user_id
      left join near n on n.user_id = w.user_id
      group by w.user_id, a.note, a.tier, a.ai_boost_multiplier, a.ai_boost_until
      order by sum(w.cost_micros) desc, sum(w.requests) desc
      limit 200) t), '[]'::jsonb),
    'today', coalesce((select jsonb_agg(t) from (
      select r.user_id, a.note as label, r.task as meter, least(r.count, coalesce(r.limit_value, r.count)) as used,
        r.limit_value as "limit", r.window_start + interval '24 hours' as resets_at
      from public.ai_task_rate r
      left join public.account_access a on a.user_id = r.user_id
      where r.window_start > now() - interval '24 hours'
        and r.user_id <> '*global*' and r.task not like '%:burst'
      order by r.count desc limit 200) t), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(t order by t.status = 'pending' desc, t.created_at desc) from (
      select q.id, q.user_id, a.note as label, a.tier, q.meter, q.reason, q.used, q.limit_value, q.status,
        q.granted_multiplier, q.created_at, q.resolved_at, a.ai_multiplier
      from public.ai_limit_requests q
      left join public.account_access a on a.user_id = q.user_id
      where q.status = 'pending' or q.created_at > now() - interval '30 days'
      order by q.created_at desc limit 100) t), '[]'::jsonb)
  );
$$;

-- "×3 until 9 Dec" / "×3": how a grant reads in the inbox.
create or replace function public.ai_grant_text(p_multiplier numeric, p_until timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select '×' || trim(to_char(p_multiplier, 'FM999.##'))
    || case when p_until is null then '' else ' until ' || to_char(p_until at time zone 'utc', 'FMDD Mon') end;
$$;

-- What a person has after a grant: the running boost if the grant was
-- temporary (it may have merged with a longer or bigger one), else the grant.
create or replace function public.ai_grant_result_text(p_user text, p_multiplier numeric, p_until timestamptz)
returns text
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select public.ai_grant_text(a.ai_boost_multiplier, a.ai_boost_until) from public.account_access a
      where p_until is not null and a.user_id = p_user and a.ai_boost_until > now()),
    public.ai_grant_text(p_multiplier, p_until));
$$;

-- Apply a grant. Permanent (p_until null) raises the account's own multiplier;
-- temporary sets a boost that ends at p_until and never shortens or lowers one
-- still running. p_multiplier null ends the boost. Never changes a tier (a
-- missing row is the default tier, 'free'); the edge function passes a
-- permanent multiplier as max(current, grant), so no grant lowers a limit.
drop function if exists public.ai_boost_give(text, numeric, timestamptz);
create or replace function public.ai_boost_apply(p_user text, p_multiplier numeric, p_until timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_multiplier is null then
    update public.account_access set ai_boost_multiplier = null, ai_boost_until = null, updated_at = now() where user_id = p_user;
  elsif p_until is null then
    insert into public.account_access (user_id, tier, ai_multiplier)
    values (p_user, 'free', p_multiplier)
    on conflict (user_id) do update
      set ai_multiplier = greatest(coalesce(public.account_access.ai_multiplier, 0), excluded.ai_multiplier),
          updated_at = now();
  else
    insert into public.account_access (user_id, tier, ai_boost_multiplier, ai_boost_until)
    values (p_user, 'free', p_multiplier, p_until)
    on conflict (user_id) do update
      set ai_boost_multiplier = case when public.account_access.ai_boost_until > now()
            then greatest(public.account_access.ai_boost_multiplier, excluded.ai_boost_multiplier) else excluded.ai_boost_multiplier end,
          ai_boost_until = case when public.account_access.ai_boost_until > now()
            then greatest(public.account_access.ai_boost_until, excluded.ai_boost_until) else excluded.ai_boost_until end,
          updated_at = now();
  end if;
end;
$$;

-- Owner/staff give or end a boost without a request; the person hears about a new one.
create or replace function public.ai_boost_give(p_user text, p_multiplier numeric, p_until timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ai_boost_apply(p_user, p_multiplier, p_until);
  if p_multiplier is not null then
    perform public.inbox_notify(p_user, 'ai_limit_update', 'More AI for you',
      'Your daily AI limits are now ' || public.ai_grant_result_text(p_user, p_multiplier, p_until) || '.', 'ai_limits', null, null, null);
  end if;
end;
$$;

drop function if exists public.ai_limit_resolve(uuid, text, numeric, text);
create or replace function public.ai_limit_resolve(p_id uuid, p_action text, p_multiplier numeric, p_by text, p_until timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text;
  v_meter text;
begin
  if p_action not in ('approve', 'deny') then return false; end if;
  update public.ai_limit_requests
     set status = case when p_action = 'approve' then 'approved' else 'denied' end,
         granted_multiplier = case when p_action = 'approve' then p_multiplier end,
         granted_until = case when p_action = 'approve' then p_until end,
         resolved_by = p_by, resolved_at = now()
   where id = p_id and status = 'pending'
  returning user_id, meter into v_user, v_meter;
  if v_user is null then return false; end if;
  if p_action = 'approve' then
    perform public.ai_boost_apply(v_user, p_multiplier, p_until);
    perform public.inbox_notify(v_user, 'ai_limit_update', 'Request approved',
      'Your daily AI limits are now ' || public.ai_grant_result_text(v_user, p_multiplier, p_until) || '.',
      'ai_limits', jsonb_build_object('meter', v_meter), null, null);
  else
    perform public.inbox_notify(v_user, 'ai_limit_update', 'Request not approved',
      'Your limits stay as they are for now. You can ask again later.',
      'ai_limits', jsonb_build_object('meter', v_meter), null, null);
  end if;
  return true;
end;
$$;

-- Hourly: tell people whose boost ended, then clear it (expiry itself is read-time).
create or replace function public.ai_boost_expire()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select user_id, ai_boost_multiplier, ai_boost_until from public.account_access
    where ai_boost_until is not null and ai_boost_until <= now()
    for update skip locked
  loop
    perform public.inbox_notify(r.user_id, 'ai_limit_update', 'Your AI boost ended',
      'Your daily AI limits are back to normal.', 'ai_limits', null, null,
      'boost-end:' || extract(epoch from r.ai_boost_until)::bigint);
    update public.account_access set ai_boost_multiplier = null, ai_boost_until = null, updated_at = now()
     where user_id = r.user_id;
  end loop;
end;
$$;

create or replace function public.ai_usage_prune()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ai_usage where created_at < now() - interval '90 days';
  delete from public.ai_usage_daily where day < (now() at time zone 'utc')::date - 400;
  delete from public.ai_limit_requests where status <> 'pending' and resolved_at < now() - interval '180 days';
$$;

revoke all on function public.ai_usage_record(jsonb) from public, anon, authenticated;
revoke all on function public.ai_usage_admin(integer) from public, anon, authenticated;
revoke all on function public.ai_limit_resolve(uuid, text, numeric, text, timestamptz) from public, anon, authenticated;
revoke all on function public.ai_boost_give(text, numeric, timestamptz) from public, anon, authenticated;
revoke all on function public.ai_boost_apply(text, numeric, timestamptz) from public, anon, authenticated;
revoke all on function public.ai_boost_expire() from public, anon, authenticated;
revoke all on function public.ai_limit_request_notify() from public, anon, authenticated;
revoke all on function public.ai_usage_prune() from public, anon, authenticated;
revoke all on function public.ai_meter_label(text) from public, anon, authenticated;
revoke all on function public.ai_grant_text(numeric, timestamptz) from public, anon, authenticated;
revoke all on function public.ai_grant_result_text(text, numeric, timestamptz) from public, anon, authenticated;
grant execute on function public.ai_usage_record(jsonb) to service_role;
grant execute on function public.ai_usage_admin(integer) to service_role;
grant execute on function public.ai_limit_resolve(uuid, text, numeric, text, timestamptz) to service_role;
grant execute on function public.ai_boost_give(text, numeric, timestamptz) to service_role;
grant execute on function public.ai_boost_apply(text, numeric, timestamptz) to service_role;
grant execute on function public.ai_boost_expire() to service_role;
grant execute on function public.ai_usage_prune() to service_role;

select cron.unschedule('ai-usage-prune') where exists (select 1 from cron.job where jobname = 'ai-usage-prune');
select cron.schedule('ai-usage-prune', '17 3 * * *', 'select public.ai_usage_prune()');
select cron.unschedule('ai-boost-expire') where exists (select 1 from cron.job where jobname = 'ai-boost-expire');
select cron.schedule('ai-boost-expire', '7 * * * *', 'select public.ai_boost_expire()');

-- Paid list prices (USD per 1M tokens) as estimates; free-tier calls cost $0 today.
insert into public.ai_prices (model, input_usd_per_mtok, output_usd_per_mtok, note) values
  ('openai/gpt-oss-20b', 0.075, 0.30, 'Groq paid list price; verify on groq.com/pricing'),
  ('openai/gpt-oss-120b', 0.15, 0.60, 'Groq paid list price; verify on groq.com/pricing')
on conflict (model) do nothing;
