import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { attestedLimit } from '../_shared/contracts/ai/integrity.ts';
import {
  AI_METERS,
  isGrantDays,
  isGrantMultiplier,
  parseBoost,
  parseLimitRequest,
  quotaOf,
  usageFlags,
  type LimitRequest,
  type RateRow,
  type UserUsage,
} from '../_shared/contracts/ai/usage.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { routeFor, shouldEscalate, type ModelRow } from '../_shared/contracts/ai/routing.ts';
import { CHAT_TOOLS } from '../_shared/contracts/ai/chat-tools.ts';
import { toOpenAiTool } from '../_shared/contracts/ai/chat.ts';
import { buildChatSystem } from '../_shared/contracts/ai/prompt.ts';
import { addPoolTokens, catalogRows, decide, DECISION_POOL, pickAskTools, refundPool, takePool } from '../_shared/edge/router.ts';
import { recordTrace } from '../_shared/edge/trace.ts';
import { upstreams, type Upstream } from '../_shared/edge/upstream.ts';
import { providerOf } from '../_shared/edge/usage.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';

/**
 * AI limits and the owner's usage dashboard (docs/decisions/AI-USAGE.md).
 *
 *   GET  /me                    → { ok, meters: QuotaInfo[] (+label), multiplier, request }
 *   POST /request               { meter, reason? } → { ok, request }
 *   GET  /admin?days=14         → { ok, ...ai_usage_admin, flags }       (owner / staff)
 *   POST /admin/requests/:id    { action: 'approve'|'deny', multiplier?, days? } (owner / staff)
 *   POST /admin/boost           { user_id, multiplier, days } | { user_id, clear: true } (owner / staff)
 *   GET  /admin/providers       → every enabled model row + Decision 1: a live test each, and the models each key lists (owner / staff)
 *   GET  /admin/pools           → today's use of each shared model pool (owner / staff)
 *   GET  /admin/trace?days=7    → per-call telemetry by day and model (ai_trace_summary)
 *   GET  /admin/help-misses?days=30 → help questions nothing answered (ai_help_miss_summary)
 *   POST /admin/eval-runs       { run, results[] } → stores an eval run (ai_eval_store) and returns
 *                                 its case flips against the baseline / last run (AI-EVALS.md)
 *   GET  /admin/eval-runs?days=90 → recent eval runs (ai_eval_runs)
 *   GET  /admin/eval-runs/:id   → one run with results and flips (ai_eval_run_detail)
 *   POST /admin/eval-runs/:id/baseline → hold later runs of its suite and model to this one
 *   GET  /admin/eval-candidates?days=14 → the owner's Ask turns that look wrong, to become cases
 *   POST /admin/tool-pick       { messages, tools? } → Decision 1's tool pick only (no answer model):
 *                                 what Ask would send for these messages; the Ask loop eval uses it
 *   POST /admin/ask-probe       { question, deep? } → one Ask step as the owner: Decision 1's
 *                                 tool pick, the model that answered, its tool calls and text.
 *                                 Tools are not run (they live on the device).
 *
 * Owner tools from a terminal (scripts/ai-check.mjs): send `x-incline-admin: <service role key>`
 * instead of a user token; the call acts as the owner account.
 *
 * Reads only counts and settings; never any message content.
 */
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

let admin: SupabaseClient | null = null;
function serviceClient(): SupabaseClient | null {
  if (admin) return admin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

async function disabledKeys(db: SupabaseClient): Promise<string[]> {
  const { data } = await db.from('ai_flags').select('key').eq('disabled', true);
  return (data ?? []).map((r: { key: string }) => r.key);
}

const REQUEST_COLUMNS = 'id, meter, reason, status, created_at, resolved_at, granted_multiplier, granted_until';

async function latestRequest(db: SupabaseClient, userId: string): Promise<LimitRequest | null> {
  const { data } = await db
    .from('ai_limit_requests')
    .select(REQUEST_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as LimitRequest | null) ?? null;
}

async function me(db: SupabaseClient, userId: string): Promise<Response> {
  const access = await loadAccess(db, userId, await disabledKeys(db));
  if (access === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const meters = AI_METERS.filter((m) => access.features.includes(m.feature));
  const [rates, request] = await Promise.all([
    meters.length
      ? db
          .from('ai_task_rate')
          .select('task, count, window_start, limit_value')
          .eq('user_id', userId)
          .in('task', meters.map((m) => m.id))
      : Promise.resolve({ data: [] as unknown[] }),
    latestRequest(db, userId),
  ]);
  const byTask = new Map(((rates.data ?? []) as Array<{ task: string } & NonNullable<RateRow>>).map((r) => [r.task, r]));
  return json(200, {
    ok: true,
    tier: access.tier,
    multiplier: access.aiMultiplier,
    boost_until: access.boostUntil,
    meters: meters.map((m) => ({
      ...quotaOf(m.id, byTask.get(m.id) ?? null, attestedLimit(m.daily, access.aiMultiplier, 'off')),
      label: m.label,
    })),
    request,
  });
}

async function requestMore(db: SupabaseClient, userId: string, body: unknown): Promise<Response> {
  const parsed = parseLimitRequest(body);
  if (!parsed.ok) return json(400, { ok: false, error: parsed.error });
  const { data: rate } = await db
    .from('ai_task_rate')
    .select('count, window_start, limit_value')
    .eq('user_id', userId)
    .eq('task', parsed.meter)
    .maybeSingle();
  const q = quotaOf(parsed.meter, (rate as RateRow) ?? null, 0);
  const { data, error } = await db
    .from('ai_limit_requests')
    .insert({ user_id: userId, meter: parsed.meter, reason: parsed.reason, used: q.used, limit_value: q.limit || null })
    .select(REQUEST_COLUMNS)
    .single();
  // 23505: one pending request already exists. Answer with it rather than an error.
  if (error?.code === '23505') return json(200, { ok: true, request: await latestRequest(db, userId), existing: true });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, request: data });
}

/** Owner and staff only. Anyone else gets the same 404 as an unknown route. */
async function isAdmin(db: SupabaseClient, userId: string): Promise<boolean> {
  const access = await loadAccess(db, userId, []);
  return access !== 'unavailable' && access.status === 'active' && (access.tier === 'owner' || access.tier === 'staff');
}

async function adminView(db: SupabaseClient, url: URL): Promise<Response> {
  const days = Math.min(90, Math.max(1, Math.floor(Number(url.searchParams.get('days')) || 14)));
  const { data, error } = await db.rpc('ai_usage_admin', { p_days: days });
  if (error || !data) return json(500, { ok: false, error: 'unavailable' });
  const view = data as { by_user?: UserUsage[] };
  const flags = Object.fromEntries((view.by_user ?? []).map((u) => [u.user_id, usageFlags(normalise(u))]));
  const pools = await db.rpc('ai_pool_status');
  return json(200, { ok: true, ...view, flags, pools: pools.error ? [] : (pools.data ?? []) });
}

/** jsonb sums arrive as numbers or null; the flag rules want numbers. */
function normalise(u: UserUsage): UserUsage {
  const n = (v: unknown) => Number(v) || 0;
  return {
    ...u,
    requests: n(u.requests),
    runs: n(u.runs),
    chat_requests: n(u.chat_requests),
    auto_requests: n(u.auto_requests),
    errors: n(u.errors),
    busy: n(u.busy),
    quota_hits: n(u.quota_hits),
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    cost_micros: n(u.cost_micros),
    near_limit_days: n(u.near_limit_days),
  };
}

/** End of a grant `days` from now, or null for permanent. */
function untilOf(days: number | null): string | null {
  return days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString();
}

/**
 * A permanent grant never lowers what the person already has (a tester starts
 * at ×5), so it is passed as max(base, grant). A temporary one only counts
 * while it beats the base (resolveAccess), so it is passed as given.
 */
async function grantMultiplier(db: SupabaseClient, userId: string, grant: number, until: string | null): Promise<number | 'unavailable'> {
  if (until) return grant;
  const current = await loadAccess(db, userId, []);
  return current === 'unavailable' ? current : Math.max(current.baseMultiplier, grant);
}

async function resolveRequest(db: SupabaseClient, by: string, id: string, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { action?: unknown; multiplier?: unknown; days?: unknown };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { ok: false, error: 'bad_id' });
  if (b.action !== 'approve' && b.action !== 'deny') return json(400, { ok: false, error: 'bad_action' });
  let multiplier: number | null = null;
  let until: string | null = null;
  if (b.action === 'approve') {
    if (!isGrantMultiplier(b.multiplier)) return json(400, { ok: false, error: 'bad_multiplier' });
    const days = b.days === undefined ? null : b.days;
    if (!isGrantDays(days)) return json(400, { ok: false, error: 'bad_days' });
    const { data: req } = await db.from('ai_limit_requests').select('user_id').eq('id', id).maybeSingle();
    if (!req) return json(404, { ok: false, error: 'not_found' });
    until = untilOf(days);
    const m = await grantMultiplier(db, (req as { user_id: string }).user_id, b.multiplier, until);
    if (m === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
    multiplier = m;
  }
  const { data, error } = await db.rpc('ai_limit_resolve', {
    p_id: id,
    p_action: b.action,
    p_multiplier: multiplier,
    p_by: by,
    p_until: until,
  });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  if (data !== true) return json(409, { ok: false, error: 'already_resolved' });
  return json(200, { ok: true, multiplier, until });
}

/** Give, extend or end someone's boost without waiting for a request. */
async function giveBoost(db: SupabaseClient, body: unknown): Promise<Response> {
  const parsed = parseBoost(body);
  if (!parsed.ok) return json(400, { ok: false, error: parsed.error });
  if (parsed.clear) {
    const { error } = await db.rpc('ai_boost_give', { p_user: parsed.userId, p_multiplier: null, p_until: null });
    return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true, cleared: true });
  }
  const until = untilOf(parsed.days);
  const m = await grantMultiplier(db, parsed.userId, parsed.multiplier, until);
  if (m === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const { error } = await db.rpc('ai_boost_give', { p_user: parsed.userId, p_multiplier: m, p_until: until });
  return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true, multiplier: m, until });
}

/** Model ids an upstream lists (OpenAI `/models`); Gemini prefixes them with `models/`. */
async function listModels(up: Upstream): Promise<string[] | null> {
  try {
    const res = await fetch(`${up.baseUrl}/models`, { headers: { Authorization: `Bearer ${up.apiKey}` }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    return (body.data ?? []).map((m) => String(m.id ?? '').replace(/^models\//, '')).filter(Boolean).sort();
  } catch {
    return null;
  }
}

/**
 * One tiny streamed request with a tool, shaped like Ask's, so a provider
 * that answers text but breaks tools or usage reporting shows up here first.
 * The key never leaves the server; only ok / error text comes back.
 */
async function probe(up: Upstream, uses: string[] = []) {
  const started = Date.now();
  const base = { slot: up.id, provider: providerOf(up.baseUrl), model: up.model, uses };
  try {
    const res = await fetch(`${up.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${up.apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: up.model,
        messages: [
          { role: 'system', content: 'Health check. Call the ping tool once.' },
          { role: 'user', content: 'ping' },
        ],
        tools: [{ type: 'function', function: { name: 'ping', description: 'Health check.', parameters: { type: 'object', properties: {} } } }],
        tool_choice: 'auto',
        max_tokens: 256,
        stream: true,
        stream_options: { include_usage: true },
        ...(up.reasoningEffort ? { reasoning_effort: up.reasoningEffort } : {}),
      }),
    });
    if (!res.ok || !res.body) {
      const text = (await res.text().catch(() => '')).slice(0, 300);
      return { ...base, ok: false, status: res.status, latency_ms: Date.now() - started, error: text };
    }
    const raw = await res.text();
    let toolCall = false;
    let text = false;
    let usage = false;
    for (const line of raw.split(/\r?\n/)) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      try {
        const c = JSON.parse(line.slice(5)) as { choices?: Array<{ delta?: { content?: string; tool_calls?: unknown[] } }>; usage?: unknown };
        const d = c.choices?.[0]?.delta;
        if (d?.tool_calls?.length) toolCall = true;
        if (d?.content) text = true;
        if (c.usage) usage = true;
      } catch {
        // Partial or provider-specific line.
      }
    }
    return { ...base, ok: toolCall || text, status: res.status, latency_ms: Date.now() - started, tool_call: toolCall, text, usage };
  } catch (err) {
    return { ...base, ok: false, status: 0, latency_ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Every enabled model row once (deduped by slot + model), so a wrong model id
 * or a provider that breaks tools shows up before people hit it, plus one
 * Decision 1 call. Each key's model list rides on its slot's first row.
 * Costs one tiny request per row; these do not take from the pools.
 */
async function providers(db: SupabaseClient): Promise<Response> {
  const slots = upstreams();
  const rows = ((await catalogRows(db)) ?? []).filter((r: ModelRow) => r.enabled);
  const seen = new Set<string>();
  const targets: Array<{ up: Upstream; uses: string[] }> = [];
  for (const r of [...rows].sort((a, b) => a.priority - b.priority)) {
    const use = (r.uses[0] ?? 'chat') as Parameters<typeof routeFor>[1];
    const up = routeFor([{ ...r, tiers: null, uses: [use] }], use, { tier: 'owner', slots }).find((u) => u.row === r.id);
    if (!up) continue;
    const key = `${up.baseUrl}|${up.model}`;
    const uses = rows.filter((x) => x.slot === r.slot && (x.model ?? '') === (r.model ?? '')).flatMap((x) => x.uses);
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ up: { ...up, id: r.id }, uses: [...new Set(uses)] });
  }
  if (!targets.length) for (const up of slots) targets.push({ up, uses: [] });
  const listed = new Set<string>();
  const results = await Promise.all(
    targets.map(async ({ up, uses }) => {
      const first = !listed.has(up.baseUrl);
      listed.add(up.baseUrl);
      return { ...(await probe(up, uses)), models: first ? await listModels(up) : null };
    }),
  );
  const d = await decide(db, 'User asks: what did I bench last week?', {
    needs_history: { type: 'noul', instructions: "Does answering need the user's past workouts?" },
  }, 8_000);
  results.push({
    slot: 'decision',
    provider: 'generativelanguage.googleapis.com',
    model: 'gemini-decision-1',
    uses: ['ask tools'],
    ok: d.ok,
    status: d.ok ? 200 : d.status,
    latency_ms: d.latency_ms,
    ...(d.ok ? { text: true, usage: d.input_tokens > 0, tool_call: false, usage_keys: d.usage_keys } : { error: d.error }),
    models: null,
  } as (typeof results)[number]);
  return json(200, { ok: true, providers: results });
}

async function pools(db: SupabaseClient): Promise<Response> {
  const { data, error } = await db.rpc('ai_pool_status');
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, pools: data ?? [], decision_pool: DECISION_POOL });
}

async function traceSummary(db: SupabaseClient, url: URL): Promise<Response> {
  const days = Math.max(1, Math.min(90, Number(url.searchParams.get('days')) || 7));
  const { data, error } = await db.rpc('ai_trace_summary', { p_days: days });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, days, rows: data ?? [] });
}

async function helpMisses(db: SupabaseClient, url: URL): Promise<Response> {
  const days = Math.max(1, Math.min(90, Number(url.searchParams.get('days')) || 30));
  const { data, error } = await db.rpc('ai_help_miss_summary', { p_days: days });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, days, rows: data ?? [] });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Eval runs (AI-EVALS.md): stored by the runner with EVAL_UPLOAD=1, read by web /admin/evals and ai-check. */
async function storeEvalRun(db: SupabaseClient, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { run?: unknown; results?: unknown };
  const run = b.run && typeof b.run === 'object' && !Array.isArray(b.run) ? (b.run as Record<string, unknown>) : null;
  if (!run || typeof run.suite !== 'string' || typeof run.model !== 'string' || typeof run.provider !== 'string' || typeof run.pass_rate !== 'number') {
    return json(400, { ok: false, error: 'bad_run' });
  }
  if (!Array.isArray(b.results) || b.results.length === 0 || b.results.length > 1000) return json(400, { ok: false, error: 'bad_results' });
  if (JSON.stringify(b).length > 3_000_000) return json(413, { ok: false, error: 'too_large' });
  const { data, error } = await db.rpc('ai_eval_store', { p_run: run, p_results: b.results });
  if (error) return json(400, { ok: false, error: 'not_stored', detail: error.message.slice(0, 200) });
  return json(200, data as Record<string, unknown>);
}

async function evalRuns(db: SupabaseClient, url: URL): Promise<Response> {
  const days = Math.max(1, Math.min(3650, Number(url.searchParams.get('days')) || 90));
  const { data, error } = await db.rpc('ai_eval_runs', { p_days: days });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, days, runs: data ?? [] });
}

async function evalRun(db: SupabaseClient, id: string): Promise<Response> {
  if (!UUID.test(id)) return json(404, { ok: false, error: 'not_found' });
  const { data, error } = await db.rpc('ai_eval_run_detail', { p_run: id });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  if (!data) return json(404, { ok: false, error: 'not_found' });
  return json(200, { ok: true, ...(data as Record<string, unknown>) });
}

async function setEvalBaseline(db: SupabaseClient, id: string): Promise<Response> {
  if (!UUID.test(id)) return json(404, { ok: false, error: 'not_found' });
  const { data, error } = await db.rpc('ai_eval_set_baseline', { p_run: id });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return data ? json(200, { ok: true }) : json(404, { ok: false, error: 'not_found' });
}

async function evalCandidates(db: SupabaseClient, url: URL): Promise<Response> {
  const days = Math.max(1, Math.min(30, Number(url.searchParams.get('days')) || 14));
  const { data, error } = await db.rpc('ai_eval_candidates', { p_days: days });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  return json(200, { ok: true, days, rows: data ?? [] });
}

/** Decision 1 alone, as ai-chat runs it: which of these tools Ask would send. kept_names null = picking was off. */
async function toolPick(db: SupabaseClient, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { messages?: unknown; tools?: unknown };
  const messages = Array.isArray(b.messages)
    ? b.messages
        .filter((m): m is { role: string; content: string } => !!m && typeof m === 'object' && typeof (m as { content?: unknown }).content === 'string')
        .filter((m) => m.role === 'system' || m.role === 'user' || m.role === 'assistant')
        .slice(-14)
        .map((m) => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content.slice(0, 4_000) }))
    : [];
  if (!messages.some((m) => m.role === 'user')) return json(400, { ok: false, error: 'no_question' });
  const names = Array.isArray(b.tools) ? new Set(b.tools.filter((x): x is string => typeof x === 'string')) : null;
  const tools = CHAT_TOOLS.filter((t) => !names || names.has(t.name)).map(toOpenAiTool);
  const picked = await pickAskTools(db, messages, tools, await disabledKeys(db));
  return json(200, {
    ok: true,
    sent: tools.length,
    kept_names: picked.decision?.kept_names ?? null,
    reasoning: picked.decision?.reasoning ?? null,
    latency_ms: picked.decision?.latency_ms ?? null,
  });
}

async function askProbe(db: SupabaseClient, userId: string, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { question?: unknown; deep?: unknown };
  const question = typeof b.question === 'string' ? b.question.trim().slice(0, 1_000) : '';
  if (!question) return json(400, { ok: false, error: 'no_question' });
  const access = await loadAccess(db, userId, await disabledKeys(db));
  if (access === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const today = new Date().toISOString().slice(0, 10);
  const messages = [
    { role: 'system' as const, content: buildChatSystem({ today, unit: 'kg', canPropose: true, canRemember: true }) },
    { role: 'user' as const, content: question },
  ];
  const allTools = CHAT_TOOLS.map(toOpenAiTool);
  const picked = await pickAskTools(db, messages, allTools, await disabledKeys(db));
  const rows = await catalogRows(db);
  const escalated = b.deep !== true && shouldEscalate(picked.decision?.reasoning, rows, { tier: access.tier, slots: upstreams() });
  const routes = routeFor(rows, 'chat', { tier: access.tier, slots: upstreams(), deep: b.deep === true || escalated });
  const tried: Array<{ row: string | null; model: string; status: string }> = [];
  for (const up of routes) {
    if (!(await takePool(db, up.pool))) {
      tried.push({ row: up.row, model: up.model, status: 'pool_full' });
      continue;
    }
    const started = Date.now();
    try {
      const res = await fetch(`${up.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${up.apiKey}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model: up.model,
          messages,
          ...(picked.tools.length ? { tools: picked.tools, tool_choice: 'auto' } : {}),
          max_tokens: 800,
          temperature: 0.3,
          ...(up.reasoningEffort ? { reasoning_effort: up.reasoningEffort } : {}),
        }),
      });
      if (!res.ok) {
        tried.push({ row: up.row, model: up.model, status: `${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}` });
        continue;
      }
      const out = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ function?: { name?: string; arguments?: string } }> } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      };
      const msg = out.choices?.[0]?.message;
      const calls = (msg?.tool_calls ?? []).map((c) => ({ name: c.function?.name ?? '', args: (c.function?.arguments ?? '').slice(0, 300) }));
      const input = Number(out.usage?.prompt_tokens) || 0;
      const output = Number(out.usage?.completion_tokens) || 0;
      const latency = Date.now() - started;
      await addPoolTokens(db, up.pool, input + output);
      await recordTrace(db, {
        user_id: userId,
        surface: 'probe',
        meter: 'chat',
        status: 'ok',
        model_row: up.row,
        pool: up.pool,
        model: out.model ?? up.model,
        input_tokens: input,
        output_tokens: output,
        cached_tokens: Number(out.usage?.prompt_tokens_details?.cached_tokens) || 0,
        latency_ms: latency,
        tools_sent: allTools.length,
        tools_kept: picked.tools.length,
        tools_called: calls.map((c) => c.name),
        decision_ms: picked.decision?.latency_ms ?? null,
        decision_tokens: picked.decision?.input_tokens ?? null,
        detail: { question, kept: picked.decision?.kept_names ?? null, scores: picked.decision?.scores ?? null, answer: (msg?.content ?? '').slice(0, 2_000) },
      });
      return json(200, {
        ok: true,
        row: up.row,
        model: out.model ?? up.model,
        tried,
        decision: picked.decision,
        escalated,
        tool_calls: calls,
        text: (msg?.content ?? '').slice(0, 2_000),
        usage: { input, output, cached: Number(out.usage?.prompt_tokens_details?.cached_tokens) || 0 },
        latency_ms: latency,
      });
    } catch (err) {
      tried.push({ row: up.row, model: up.model, status: err instanceof Error ? err.message : String(err) });
      await refundPool(db, up.pool);
    }
  }
  return json(502, { ok: false, error: 'no_model_answered', tried, decision: picked.decision });
}

let serviceKeyOk: { key: string; at: number } | null = null;

/**
 * Whether `key` is a service-level key of this project. Asked of the project
 * itself: only a service key reads `ai_pools` past RLS. Works for the legacy
 * service role JWT and the new secret keys alike. Cached for 5 minutes.
 */
async function isServiceKey(key: string): Promise<boolean> {
  if (serviceKeyOk && serviceKeyOk.key === key && Date.now() - serviceKeyOk.at < 300_000) return true;
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) return false;
  try {
    const res = await fetch(`${url}/rest/v1/ai_pools?select=id&limit=1`, {
      headers: { apikey: key, ...(key.startsWith('ey') ? { Authorization: `Bearer ${key}` } : {}) },
      signal: AbortSignal.timeout(5_000),
    });
    const rows = res.ok ? ((await res.json()) as unknown[]) : [];
    const ok = Array.isArray(rows) && rows.length > 0;
    if (ok) serviceKeyOk = { key, at: Date.now() };
    return ok;
  } catch {
    return false;
  }
}

/** Terminal access for the owner (scripts/ai-check.mjs): the service role key acts as the owner account. */
async function adminKeyUser(req: Request, db: SupabaseClient): Promise<string | null> {
  const given = req.headers.get('x-incline-admin')?.trim();
  if (!given || given.length < 30 || !(await isServiceKey(given))) return null;
  const { data } = await db.from('account_access').select('user_id').eq('tier', 'owner').eq('status', 'active').limit(1).maybeSingle();
  return (data as { user_id?: string } | null)?.user_id ?? null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'not_configured' });
  const userId = (await verifyBearerSub(req)) ?? (await adminKeyUser(req, db));
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/ai-usage/, '').replace(/\/+$/, '') || '/me';
  const body = req.method === 'POST' ? await req.json().catch(() => null) : null;

  if (req.method === 'GET' && path === '/me') return me(db, userId);
  if (req.method === 'POST' && path === '/request') return requestMore(db, userId, body);

  if (path.startsWith('/admin')) {
    if (!(await isAdmin(db, userId))) return json(404, { ok: false, error: 'not_found' });
    if (req.method === 'GET' && path === '/admin') return adminView(db, url);
    if (req.method === 'GET' && path === '/admin/providers') return providers(db);
    if (req.method === 'GET' && path === '/admin/pools') return pools(db);
    if (req.method === 'GET' && path === '/admin/trace') return traceSummary(db, url);
    if (req.method === 'GET' && path === '/admin/help-misses') return helpMisses(db, url);
    if (req.method === 'POST' && path === '/admin/eval-runs') return storeEvalRun(db, body);
    if (req.method === 'POST' && path === '/admin/tool-pick') return toolPick(db, body);
    if (req.method === 'GET' && path === '/admin/eval-runs') return evalRuns(db, url);
    if (req.method === 'GET' && path === '/admin/eval-candidates') return evalCandidates(db, url);
    const ev = path.match(/^\/admin\/eval-runs\/([^/]+)(\/baseline)?$/);
    if (ev && req.method === 'GET' && !ev[2]) return evalRun(db, ev[1]);
    if (ev && req.method === 'POST' && ev[2]) return setEvalBaseline(db, ev[1]);
    if (req.method === 'POST' && path === '/admin/ask-probe') return askProbe(db, userId, body);
    if (req.method === 'POST' && path === '/admin/boost') return giveBoost(db, body);
    const m = path.match(/^\/admin\/requests\/([^/]+)$/);
    if (req.method === 'POST' && m) return resolveRequest(db, userId, m[1], body);
  }
  return json(404, { ok: false, error: 'not_found' });
});
