import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { attestedLimit } from '../_shared/contracts/ai/integrity.ts';
import {
  AI_METERS,
  isGrantMultiplier,
  parseLimitRequest,
  quotaOf,
  usageFlags,
  type LimitRequest,
  type RateRow,
  type UserUsage,
} from '../_shared/contracts/ai/usage.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';

/**
 * AI limits and the owner's usage dashboard (docs/decisions/AI-USAGE.md).
 *
 *   GET  /me                    → { ok, meters: QuotaInfo[] (+label), multiplier, request }
 *   POST /request               { meter, reason? } → { ok, request }
 *   GET  /admin?days=14         → { ok, ...ai_usage_admin, flags }       (owner / staff)
 *   POST /admin/requests/:id    { action: 'approve'|'deny', multiplier? } (owner / staff)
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

const REQUEST_COLUMNS = 'id, meter, reason, status, created_at, resolved_at, granted_multiplier';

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
    multiplier: access.aiMultiplier,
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
  return json(200, { ok: true, ...view, flags });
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

async function resolveRequest(db: SupabaseClient, by: string, id: string, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { action?: unknown; multiplier?: unknown };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { ok: false, error: 'bad_id' });
  if (b.action !== 'approve' && b.action !== 'deny') return json(400, { ok: false, error: 'bad_action' });
  let multiplier: number | null = null;
  if (b.action === 'approve') {
    if (!isGrantMultiplier(b.multiplier)) return json(400, { ok: false, error: 'bad_multiplier' });
    const { data: req } = await db.from('ai_limit_requests').select('user_id').eq('id', id).maybeSingle();
    if (!req) return json(404, { ok: false, error: 'not_found' });
    const current = await loadAccess(db, (req as { user_id: string }).user_id, []);
    if (current === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
    // A grant never lowers what the person already has (a tester starts at ×5).
    multiplier = Math.max(current.aiMultiplier, b.multiplier);
  }
  const { data, error } = await db.rpc('ai_limit_resolve', {
    p_id: id,
    p_action: b.action,
    p_multiplier: multiplier,
    p_by: by,
  });
  if (error) return json(500, { ok: false, error: 'unavailable' });
  if (data !== true) return json(409, { ok: false, error: 'already_resolved' });
  return json(200, { ok: true, multiplier });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'not_configured' });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/ai-usage/, '').replace(/\/+$/, '') || '/me';
  const body = req.method === 'POST' ? await req.json().catch(() => null) : null;

  if (req.method === 'GET' && path === '/me') return me(db, userId);
  if (req.method === 'POST' && path === '/request') return requestMore(db, userId, body);

  if (path.startsWith('/admin')) {
    if (!(await isAdmin(db, userId))) return json(404, { ok: false, error: 'not_found' });
    if (req.method === 'GET' && path === '/admin') return adminView(db, url);
    const m = path.match(/^\/admin\/requests\/([^/]+)$/);
    if (req.method === 'POST' && m) return resolveRequest(db, userId, m[1], body);
  }
  return json(404, { ok: false, error: 'not_found' });
});
