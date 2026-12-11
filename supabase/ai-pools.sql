-- Shared daily pools per provider model, and which model serves which use
-- (docs/decisions/AI-USAGE.md, "Models and pools"; routing rules in
-- src/contracts/ai/routing.ts). Re-runnable.
--
-- A pool is one model's free daily allowance (requests and tokens), shared by
-- every person and feature that uses it. The edge functions skip a full pool
-- and try the next model; when all are full, people see "busy". Caps sit a
-- little under the provider's so its own 429 stays rare. Days follow Pacific
-- time, when Gemini's quotas reset; Groq's caps are rolling, close enough.
--
-- Change a cap:     update public.ai_pools set rpd = 900 where id = 'groq-120b';
-- Switch one off:   update public.ai_pools set enabled = false where id = 'gemini-flash';
-- Today's use:      select * from public.ai_pool_status();

create table if not exists public.ai_pools (
  id text primary key check (id ~ '^[a-z0-9._-]{1,64}$'),
  provider text not null,
  model text not null,
  rpd integer check (rpd is null or rpd >= 0),     -- null = no request cap
  tpd bigint check (tpd is null or tpd >= 0),      -- null = no token cap
  enabled boolean not null default true,
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_pool_day (
  pool text not null references public.ai_pools (id) on delete cascade,
  day date not null,
  requests integer not null default 0,
  tokens bigint not null default 0,
  primary key (pool, day)
);

alter table public.ai_pools enable row level security;
alter table public.ai_pool_day enable row level security;
revoke all on table public.ai_pools, public.ai_pool_day from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_pools, public.ai_pool_day to service_role;

create or replace function public.ai_pool_today() returns date
language sql stable set search_path = public
as $$ select (now() at time zone 'America/Los_Angeles')::date $$;

-- One request from a pool. False when the pool is off or full, or (for
-- automatic work) past p_max_share of either cap.
create or replace function public.ai_pool_take(p_pool text, p_max_share real default 1)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pool public.ai_pools%rowtype;
  v_day public.ai_pool_day%rowtype;
  v_share real := least(1, greatest(0, coalesce(p_max_share, 1)));
begin
  select * into v_pool from public.ai_pools where id = p_pool;
  if not found then return true; end if;           -- unknown pool: not ours to block
  if not v_pool.enabled then return false; end if;
  insert into public.ai_pool_day (pool, day) values (p_pool, public.ai_pool_today())
    on conflict (pool, day) do nothing;
  select * into v_day from public.ai_pool_day
   where pool = p_pool and day = public.ai_pool_today() for update;
  if v_pool.rpd is not null and v_day.requests >= floor(v_pool.rpd * v_share) then return false; end if;
  if v_pool.tpd is not null and v_day.tokens >= floor(v_pool.tpd * v_share) then return false; end if;
  update public.ai_pool_day set requests = requests + 1
   where pool = p_pool and day = v_day.day;
  return true;
end;
$$;

create or replace function public.ai_pool_refund(p_pool text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_pool_day set requests = greatest(0, requests - 1)
   where pool = p_pool and day = public.ai_pool_today();
$$;

create or replace function public.ai_pool_add_tokens(p_pool text, p_tokens bigint)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ai_pool_day as d (pool, day, tokens)
  select p_pool, public.ai_pool_today(), greatest(0, coalesce(p_tokens, 0))
   where exists (select 1 from public.ai_pools where id = p_pool)
  on conflict (pool, day) do update set tokens = d.tokens + excluded.tokens;
$$;

-- Today's use of every pool (owner dashboard). Also drops days older than 30.
create or replace function public.ai_pool_status()
returns table (pool text, provider text, model text, rpd integer, tpd bigint, requests integer, tokens bigint, enabled boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.ai_pool_day where day < public.ai_pool_today() - 30;
  return query
    select p.id, p.provider, p.model, p.rpd, p.tpd, coalesce(d.requests, 0), coalesce(d.tokens, 0::bigint), p.enabled
      from public.ai_pools p
      left join public.ai_pool_day d on d.pool = p.id and d.day = public.ai_pool_today()
     order by p.provider, p.id;
end;
$$;

revoke all on function public.ai_pool_today(), public.ai_pool_take(text, real), public.ai_pool_refund(text),
  public.ai_pool_add_tokens(text, bigint), public.ai_pool_status() from public, anon, authenticated;
grant execute on function public.ai_pool_today(), public.ai_pool_take(text, real), public.ai_pool_refund(text),
  public.ai_pool_add_tokens(text, bigint), public.ai_pool_status() to service_role;

-- Free-plan allowances, checked 2026-12-02 (Groq rate-limits page, Gemini
-- rate-limits page and the owner's AI Studio view). Re-check before raising.
insert into public.ai_pools (id, provider, model, rpd, tpd, note) values
  ('groq-120b',         'Groq',          'openai/gpt-oss-120b',      950, 190000, 'Groq free: 1K RPD, 200K TPD'),
  ('groq-20b',          'Groq',          'openai/gpt-oss-20b',       950, 190000, 'Groq free: 1K RPD, 200K TPD'),
  ('groq-qwen',         'Groq',          'qwen/qwen3.8-27b',         950, 190000, 'Groq free: 1K RPD, 200K TPD'),
  ('gemini-flash-lite', 'Google Gemini', 'gemini-flash-lite-latest', 480, null,   'Gemini free: 500 RPD, 250K TPM'),
  ('gemini-flash',      'Google Gemini', 'gemini-flash-latest',       19, null,   'Gemini free: 20 RPD'),
  ('gemini-hydrogen',   'Google Gemini', 'gemini-4-hydrogen',         19, null,   'Gemini free: 20 RPD; owner only'),
  ('gemini-decision',   'Google Gemini', 'gemini-decision-1',       9500, null,   'Gemini free: 10K RPD, 50K TPM; picks Ask tools')
on conflict (id) do update set provider = excluded.provider, model = excluded.model, note = excluded.note, updated_at = now();

-- Rows: which model serves which use, best first (routing.ts).
alter table public.ai_models add column if not exists pool text references public.ai_pools (id) on delete set null;
alter table public.ai_models add column if not exists tiers text[];
alter table public.ai_models add column if not exists reasoning_effort text;

insert into public.ai_models (id, provider, slot, model, uses, tools, json_schema, context_tokens, cost_tier, retention, priority, pool, tiers, reasoning_effort, note)
values
  ('chat-deep',       'Google Gemini', 'fallback', 'gemini-4-hydrogen',        '{chat_deep}', true,  false, 1000000, 1, 'Gemini free tier: Google may use prompts and answers to improve its products', 5,  'gemini-hydrogen',   '{owner}', null,   'Owner "think harder" in Ask'),
  ('chat-20b',        'Groq',          'primary',  'openai/gpt-oss-20b',       '{chat}',      true,  false, 131072,  1, 'Groq: not used for training; transient processing',                          30, 'groq-20b',          null,      'low',  'Ask, third choice'),
  ('chat-qwen',       'Groq',          'primary',  'qwen/qwen3.8-27b',         '{chat}',      true,  false, 131072,  1, 'Groq: not used for training; transient processing',                          40, 'groq-qwen',         null,      'none', 'Ask, last choice'),
  ('plan-flash',      'Google Gemini', 'fallback', 'gemini-flash-latest',      '{plan_build}', false, true, 1000000, 1, 'Gemini free tier: Google may use prompts and answers to improve its products', 10, 'gemini-flash',      null,      null,   'Plan building, best model while its 20/day last'),
  ('plan-120b',       'Groq',          'primary',  'openai/gpt-oss-120b',      '{plan_build,plan_edit,template_edit}', false, true, 131072, 1, 'Groq: not used for training; transient processing', 20, 'groq-120b', null, 'low', 'Plans and routine changes'),
  ('plan-qwen',       'Groq',          'primary',  'qwen/qwen3.8-27b',         '{plan_build,plan_edit,template_edit}', false, true, 131072, 1, 'Groq: not used for training; transient processing', 30, 'groq-qwen', null, 'none', 'Plans, second choice'),
  ('plan-flash-lite', 'Google Gemini', 'fallback', 'gemini-flash-lite-latest', '{plan_build,plan_edit,template_edit}', false, true, 1000000, 1, 'Gemini free tier: Google may use prompts and answers to improve its products', 40, 'gemini-flash-lite', null, null, 'Plans, last choice'),
  ('note-20b',        'Groq',          'primary',  'openai/gpt-oss-20b',       '{narrate}',   false, true,  131072,  1, 'Groq: not used for training; transient processing',                          10, 'groq-20b',          null,      'low',  'Workout notes'),
  ('note-flash-lite', 'Google Gemini', 'fallback', 'gemini-flash-lite-latest', '{narrate}',   false, true,  1000000, 1, 'Gemini free tier: Google may use prompts and answers to improve its products', 20, 'gemini-flash-lite', null,      null,   'Workout notes, second choice')
on conflict (id) do update set provider = excluded.provider, slot = excluded.slot, model = excluded.model, uses = excluded.uses,
  tools = excluded.tools, json_schema = excluded.json_schema, context_tokens = excluded.context_tokens, retention = excluded.retention,
  priority = excluded.priority, pool = excluded.pool, tiers = excluded.tiers, reasoning_effort = excluded.reasoning_effort,
  note = excluded.note, updated_at = now();

-- The two original rows: Ask's first and second choice.
update public.ai_models set model = 'openai/gpt-oss-120b', pool = 'groq-120b', reasoning_effort = 'low', priority = 10,
       note = 'Ask, first choice', updated_at = now()
 where id = 'chat-primary';
update public.ai_models set model = 'gemini-flash-lite-latest', pool = 'gemini-flash-lite', priority = 20,
       note = 'Ask, second choice (largest free pool)', updated_at = now()
 where id = 'chat-fallback';

-- Photos in Ask (src/contracts/ai/images.ts): a question with a photo goes only
-- to these rows. Groq's Qwen 3.8 reads images and calls tools (checked
-- 2026-12-01); Gemini Flash-Lite is the second choice.
insert into public.ai_models (id, provider, slot, model, uses, tools, json_schema, context_tokens, cost_tier, retention, priority, pool, tiers, reasoning_effort, note)
values
  ('vision-qwen',       'Groq',          'primary',  'qwen/qwen3.8-27b',         '{chat_vision}', true, false, 131072,  1, 'Groq: not used for training; transient processing',                          10, 'groq-qwen',         null, 'none', 'Ask with a photo'),
  ('vision-flash-lite', 'Google Gemini', 'fallback', 'gemini-flash-lite-latest', '{chat_vision}', true, false, 1000000, 1, 'Gemini free tier: Google may use prompts and answers to improve its products', 20, 'gemini-flash-lite', null, null,   'Ask with a photo, second choice')
on conflict (id) do update set provider = excluded.provider, slot = excluded.slot, model = excluded.model, uses = excluded.uses,
  tools = excluded.tools, retention = excluded.retention, priority = excluded.priority, pool = excluded.pool,
  reasoning_effort = excluded.reasoning_effort, note = excluded.note, updated_at = now();

-- Cloudflare Workers AI (2026-12-11). Free: 10,000 neurons a day for the whole
-- account, reset 00:00 UTC; on the free plan calls fail past it, never bill.
-- Ask suite on Workers (14 questions, first step, 2026-12-11): Gemma 4 26B
-- 14/14, ~1.1K in / 0.1K out, ~13 neurons a step (9,091 / 27,273 per M), p50
-- 3.3 s. The pool caps tokens at ~9K neurons for Gemma; re-size it when the
-- model changes (AI-MODELS.md, Workers AI). Rows wait for CF_WORKERS_AI_TOKEN
-- and CF_ACCOUNT_ID, and only serve devices on consent v3+ (consent.ts).
insert into public.ai_pools (id, provider, model, rpd, tpd, note) values
  ('cf-workers', 'Cloudflare Workers AI', '@cf/google/gemma-4-26b-a4b-it', 800, 700000, 'Workers AI free: 10K neurons/day for the account (~750K tokens on Gemma 4 26B)')
on conflict (id) do update set provider = excluded.provider, model = excluded.model, rpd = excluded.rpd, tpd = excluded.tpd, note = excluded.note, updated_at = now();

delete from public.ai_models where id in ('chat-cf-120b', 'test-cf');
insert into public.ai_models (id, provider, slot, model, uses, tools, json_schema, context_tokens, cost_tier, retention, priority, pool, tiers, reasoning_effort, note)
values
  ('chat-cf-gemma', 'Cloudflare Workers AI', 'workers', '@cf/google/gemma-4-26b-a4b-it', '{chat}', true, false, 131072, 1, 'Workers AI: Cloudflare does not train on prompts or answers', 15, 'cf-workers', null, null, 'Ask, when Groq 120B is busy')
on conflict (id) do update set provider = excluded.provider, slot = excluded.slot, model = excluded.model, uses = excluded.uses,
  tools = excluded.tools, retention = excluded.retention, priority = excluded.priority, pool = excluded.pool,
  reasoning_effort = excluded.reasoning_effort, note = excluded.note, updated_at = now();
