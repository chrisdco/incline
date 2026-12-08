-- Per-call AI telemetry (docs/decisions/AI-MODELS.md, "Telemetry"). Re-runnable.
--
-- ai_usage answers "how much did each person use"; ai_trace answers "how well
-- did each model call go": which model row and pool served it, tokens
-- (cached included), Decision 1's tool pick, tools the model then called,
-- and how much old history was trimmed.
--
-- Every call gets a light row (no text). Accounts with
-- account_access.ai_trace = true (the owner, while testing) also keep
-- `detail`: the question, Decision 1's scores and an answer preview.
-- Rows go after 90 days; detail after 30.
--
-- Read:  select * from public.ai_trace_summary(7);
-- Turn detail on for someone:  update public.account_access set ai_trace = true where user_id = '…';

create table if not exists public.ai_trace (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id text not null,
  surface text not null,
  meter text not null,
  status text not null,
  model_row text,
  pool text,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  latency_ms integer not null default 0,
  tools_sent integer,
  tools_kept integer,
  tools_called text[],
  decision_ms integer,
  decision_tokens integer,
  trimmed_chars integer not null default 0,
  detail jsonb
);
create index if not exists ai_trace_created_idx on public.ai_trace (created_at);
create index if not exists ai_trace_user_idx on public.ai_trace (user_id, created_at);

alter table public.ai_trace enable row level security;
revoke all on table public.ai_trace from public, anon, authenticated;
grant select, insert, delete, update on table public.ai_trace to service_role;

alter table public.account_access add column if not exists ai_trace boolean not null default false;
update public.account_access set ai_trace = true where tier = 'owner';

create or replace function public.ai_trace_prune()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ai_trace where created_at < now() - interval '90 days';
  update public.ai_trace set detail = null where detail is not null and created_at < now() - interval '30 days';
$$;

-- Per day and model: what the owner dashboard and the CLI check read.
drop function if exists public.ai_trace_summary(integer);
create or replace function public.ai_trace_summary(p_days integer default 7)
returns table (
  day date, surface text, meter text, model text, calls bigint, ok_calls bigint,
  avg_input integer, avg_output integer, cached_share real,
  avg_tools_sent real, avg_tools_kept real, picked_no_tool bigint,
  p50_latency_ms integer, p95_latency_ms integer, trimmed_chars bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ai_trace_prune();
  return query
    select (t.created_at at time zone 'America/Los_Angeles')::date, t.surface, t.meter, coalesce(t.model, ''),
           count(*), count(*) filter (where t.status = 'ok'),
           avg(t.input_tokens)::integer, avg(t.output_tokens)::integer,
           (sum(t.cached_tokens)::real / nullif(sum(t.input_tokens), 0))::real,
           avg(t.tools_sent)::real, avg(t.tools_kept)::real,
           -- Answered with no tool call while Decision 1 had dropped some: read the detail to tell
           -- a real miss ("what did I bench" answered from nothing) from a chat reply ("thanks").
           count(*) filter (where t.tools_kept < t.tools_sent and coalesce(array_length(t.tools_called, 1), 0) = 0 and t.status = 'ok'),
           (percentile_cont(0.5) within group (order by t.latency_ms))::integer,
           (percentile_cont(0.95) within group (order by t.latency_ms))::integer,
           sum(t.trimmed_chars)::bigint
      from public.ai_trace t
     where t.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))
     group by 1, 2, 3, 4
     order by 1 desc, 5 desc;
end;
$$;

revoke all on function public.ai_trace_prune(), public.ai_trace_summary(integer) from public, anon, authenticated;
grant execute on function public.ai_trace_prune(), public.ai_trace_summary(integer) to service_role;
