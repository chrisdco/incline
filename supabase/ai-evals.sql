-- AI eval results and the loop from real use back to cases
-- (docs/decisions/AI-EVALS.md). Re-runnable.
--
-- Layer 1, store: every eval run (ai_eval_run) and every case in it, with its
--   transcript (ai_eval_result). Written by the eval runner through ai-usage
--   (owner only, EVAL_UPLOAD=1). Synthetic test account: no user data.
-- Layer 2, extract: ai_eval_candidates() lists the owner's own Ask turns
--   (ai_trace detail, owner only) that look wrong, to become new cases.
-- Layer 3, transform: ai_eval_store() compares each run with the baseline
--   for its suite and model (else the last run) case by case.
-- Layer 4, insights: ai_eval_runs() / ai_eval_run_detail() feed web
--   /admin/evals and `node scripts/ai-check.mjs evals`.
-- Layer 5, act: the runner's EVAL_GATE fails on a regressed case;
--   ai_eval_set_baseline() marks the run new work is held to.
--
-- Kept: runs forever (small); results 180 days, a baseline's for good.

create table if not exists public.ai_eval_run (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  suite text not null check (char_length(suite) between 1 and 40),
  surface text not null default 'app' check (surface in ('app', 'web', 'mcp')),
  model text not null check (char_length(model) between 1 and 120),
  provider text not null check (char_length(provider) between 1 and 160),
  prompt_version text check (char_length(prompt_version) <= 40),
  git_sha text check (char_length(git_sha) <= 60),
  cases_hash text check (char_length(cases_hash) <= 40),
  trials integer not null default 1 check (trials between 1 and 20),
  cases integer not null check (cases >= 0),
  passed integer not null check (passed >= 0),
  pass_rate real not null check (pass_rate between 0 and 1),
  pass_k jsonb,
  by_category jsonb,
  failures jsonb,
  avg_input_tokens integer,
  avg_output_tokens integer,
  avg_tool_calls real,
  p50_latency_ms integer,
  p95_latency_ms integer,
  grounded_share real,
  guard_hits integer,
  is_baseline boolean not null default false,
  note text check (char_length(note) <= 300)
);
create index if not exists ai_eval_run_suite_idx on public.ai_eval_run (suite, surface, model, created_at desc);

create table if not exists public.ai_eval_result (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.ai_eval_run (id) on delete cascade,
  case_id text not null check (char_length(case_id) between 1 and 60),
  category text not null check (char_length(category) between 1 and 30),
  trial integer not null default 0,
  ok boolean not null,
  failure text check (char_length(failure) <= 40),
  detail text check (char_length(detail) <= 500),
  calls jsonb,
  answer text check (char_length(answer) <= 2000),
  steps integer,
  input_tokens integer,
  output_tokens integer,
  latency_ms integer,
  ungrounded text[],
  -- Tools Decision 1 kept for this question (EVAL_DECISION), null when all were sent.
  kept text[]
);
alter table public.ai_eval_result add column if not exists kept text[];
create index if not exists ai_eval_result_run_idx on public.ai_eval_result (run_id, case_id);

alter table public.ai_eval_run enable row level security;
alter table public.ai_eval_result enable row level security;
revoke all on table public.ai_eval_run, public.ai_eval_result from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_eval_run, public.ai_eval_result to service_role;

-- Per-case pass share of one run.
create or replace function public.ai_eval_case_rates(p_run uuid)
returns table (case_id text, category text, rate real)
language sql
stable
security definer
set search_path = public
as $$
  select r.case_id, min(r.category), avg(case when r.ok then 1 else 0 end)::real
    from public.ai_eval_result r
   where r.run_id = p_run
   group by r.case_id;
$$;

-- The run a new one is judged against: the baseline for its suite, surface
-- and model, else the latest earlier run of the same.
create or replace function public.ai_eval_against(p_run uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with me as (select * from public.ai_eval_run where id = p_run)
  select o.id
    from public.ai_eval_run o, me
   where o.suite = me.suite and o.surface = me.surface and o.model = me.model and o.id <> me.id
     and o.created_at <= me.created_at
   order by o.is_baseline desc, o.created_at desc
   limit 1;
$$;

-- Case by case: before (the run it is judged against) and after.
-- A drop of a whole run (1 → 0 with one trial, or ≥ 0.34 with more) is a regression.
create or replace function public.ai_eval_flips(p_run uuid, p_against uuid default null)
returns table (case_id text, category text, before real, after real, change text)
language sql
stable
security definer
set search_path = public
as $$
  with a as (select * from public.ai_eval_case_rates(p_run)),
       b as (select * from public.ai_eval_case_rates(coalesce(p_against, public.ai_eval_against(p_run))))
  select a.case_id, a.category, b.rate, a.rate,
         case when b.rate is null then 'new'
              when a.rate <= b.rate - 0.34 then 'regressed'
              when a.rate >= b.rate + 0.34 then 'fixed'
              else 'same' end
    from a left join b using (case_id)
   order by case when b.rate is null then 2 when a.rate < b.rate then 0 when a.rate > b.rate then 1 else 3 end, a.case_id;
$$;

-- Writes one run and its results; returns the comparison the runner prints and gates on.
create or replace function public.ai_eval_store(p_run jsonb, p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_against uuid;
  v_cases integer;
  v_passed integer;
begin
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) = 0 or jsonb_array_length(p_results) > 1000 then
    raise exception 'results must be 1..1000 rows';
  end if;
  select count(distinct x->>'case_id'), count(*) filter (where (x->>'ok')::boolean)
    into v_cases, v_passed
    from jsonb_array_elements(p_results) x;

  insert into public.ai_eval_run (
    suite, surface, model, provider, prompt_version, git_sha, cases_hash, trials, cases, passed, pass_rate,
    pass_k, by_category, failures, avg_input_tokens, avg_output_tokens, avg_tool_calls,
    p50_latency_ms, p95_latency_ms, grounded_share, guard_hits, note)
  values (
    p_run->>'suite', coalesce(p_run->>'surface', 'app'), p_run->>'model', p_run->>'provider',
    p_run->>'prompt_version', p_run->>'git_sha', p_run->>'cases_hash',
    coalesce((p_run->>'trials')::integer, 1), v_cases, v_passed, (p_run->>'pass_rate')::real,
    p_run->'pass_k', p_run->'by_category', p_run->'failures',
    (p_run->>'avg_input_tokens')::integer, (p_run->>'avg_output_tokens')::integer, (p_run->>'avg_tool_calls')::real,
    (p_run->>'p50_latency_ms')::integer, (p_run->>'p95_latency_ms')::integer,
    (p_run->>'grounded_share')::real, (p_run->>'guard_hits')::integer, left(p_run->>'note', 300))
  returning id into v_id;

  insert into public.ai_eval_result (run_id, case_id, category, trial, ok, failure, detail, calls, answer, steps,
                                     input_tokens, output_tokens, latency_ms, ungrounded, kept)
  select v_id, left(x->>'case_id', 60), left(x->>'category', 30), coalesce((x->>'trial')::integer, 0), (x->>'ok')::boolean,
         left(x->>'failure', 40), left(x->>'detail', 500), x->'calls', left(x->>'answer', 2000), (x->>'steps')::integer,
         (x->>'input_tokens')::integer, (x->>'output_tokens')::integer, (x->>'latency_ms')::integer,
         (select array_agg(left(u, 20)) from jsonb_array_elements_text(coalesce(x->'ungrounded', '[]'::jsonb)) u),
         case when jsonb_typeof(x->'kept') = 'array' then (select array_agg(left(k, 60)) from jsonb_array_elements_text(x->'kept') k) end
    from jsonb_array_elements(p_results) x;

  -- Old results go; baselines keep theirs.
  delete from public.ai_eval_result r using public.ai_eval_run o
   where r.run_id = o.id and not o.is_baseline and o.created_at < now() - interval '180 days';

  v_against := public.ai_eval_against(v_id);
  return jsonb_build_object(
    'ok', true,
    'run_id', v_id,
    'against', (select jsonb_build_object('run_id', o.id, 'baseline', o.is_baseline, 'pass_rate', o.pass_rate, 'created_at', o.created_at)
                  from public.ai_eval_run o where o.id = v_against),
    'flips', coalesce((select jsonb_agg(to_jsonb(f)) from public.ai_eval_flips(v_id, v_against) f), '[]'::jsonb));
end;
$$;

-- Recent runs, newest first, for the scoreboard.
create or replace function public.ai_eval_runs(p_days integer default 90)
returns setof public.ai_eval_run
language sql
stable
security definer
set search_path = public
as $$
  select * from public.ai_eval_run
   where created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 3650)))
   order by created_at desc
   limit 200;
$$;

-- One run: its row, every result and the case flips against what it is judged by.
create or replace function public.ai_eval_run_detail(p_run uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'run', to_jsonb(r),
    'against', (select to_jsonb(o) - 'by_category' - 'failures' - 'pass_k' from public.ai_eval_run o where o.id = public.ai_eval_against(r.id)),
    'flips', coalesce((select jsonb_agg(to_jsonb(f)) from public.ai_eval_flips(r.id) f), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(to_jsonb(x) - 'run_id' order by x.ok, x.case_id, x.trial) from public.ai_eval_result x where x.run_id = r.id), '[]'::jsonb))
    from public.ai_eval_run r
   where r.id = p_run;
$$;

-- One baseline per suite, surface and model.
create or replace function public.ai_eval_set_baseline(p_run uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.ai_eval_run;
begin
  select * into v from public.ai_eval_run where id = p_run;
  if not found then return false; end if;
  update public.ai_eval_run set is_baseline = false
   where suite = v.suite and surface = v.surface and model = v.model and is_baseline and id <> v.id;
  update public.ai_eval_run set is_baseline = true where id = v.id;
  return true;
end;
$$;

-- Layer 2: the owner's own Ask turns (and ai-check probes) that look wrong (only accounts with
-- ai_trace detail on keep the question). One row per model call:
--   failed       the call errored, was stopped or hit a limit
--   no_tool      answered without a tool after Decision 1 dropped some
--                (a data question answered from nothing, or just "thanks")
--   escalated    sent to the stronger model (hard questions)
--   empty        finished with no answer text
create or replace function public.ai_eval_candidates(p_days integer default 14)
returns table (created_at timestamptz, signal text, question text, answer text, tools_called text[], model text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select t.created_at,
         case when t.status <> 'ok' then 'failed'
              when coalesce(t.detail->>'answer', '') = '' and coalesce(array_length(t.tools_called, 1), 0) = 0 then 'empty'
              when (t.detail->>'escalated')::boolean then 'escalated'
              else 'no_tool' end,
         left(t.detail->>'question', 300),
         left(t.detail->>'answer', 300),
         t.tools_called, t.model, t.status
    from public.ai_trace t
   where t.detail is not null
     and t.surface in ('ask', 'probe')
     and t.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 14), 30)))
     and (t.status <> 'ok'
          or (coalesce(array_length(t.tools_called, 1), 0) = 0 and coalesce(t.detail->>'answer', '') = '')
          or coalesce((t.detail->>'escalated')::boolean, false)
          or (coalesce((t.detail->>'step')::integer, 0) = 0 and coalesce(array_length(t.tools_called, 1), 0) = 0 and t.tools_kept < t.tools_sent))
   order by t.created_at desc
   limit 100;
$$;

revoke all on function public.ai_eval_case_rates(uuid), public.ai_eval_against(uuid), public.ai_eval_flips(uuid, uuid),
  public.ai_eval_store(jsonb, jsonb), public.ai_eval_runs(integer), public.ai_eval_run_detail(uuid),
  public.ai_eval_set_baseline(uuid), public.ai_eval_candidates(integer) from public, anon, authenticated;
grant execute on function public.ai_eval_case_rates(uuid), public.ai_eval_against(uuid), public.ai_eval_flips(uuid, uuid),
  public.ai_eval_store(jsonb, jsonb), public.ai_eval_runs(integer), public.ai_eval_run_detail(uuid),
  public.ai_eval_set_baseline(uuid), public.ai_eval_candidates(integer) to service_role;
