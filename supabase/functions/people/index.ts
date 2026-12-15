import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { DEFAULT_TIER, featureFlag, isTier, resolveAccess, type AccessRow, type ClientAccess, type FeatureKey, type Tier } from '../_shared/contracts/access/features.ts';
import {
  INVITE_PROFILE_KEY,
  inviteErrorFrom,
  inviteFromClerk,
  parseNewInvite,
  parseStartingDefaults,
  type Invite,
  type InviteError,
} from '../_shared/contracts/access/invites.ts';
import { canEditPerson, clerkPerson, isSwitchable, keepHiddenKeys, parsePersonEdit, SWITCHABLE, type Person } from '../_shared/contracts/access/people.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { adminKeyUser, adminTier } from '../_shared/edge/admin.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';
import { clerkApi } from '../_shared/edge/clerk.ts';

/**
 * People and access (docs/decisions/PEOPLE.md, ACCESS.md).
 *
 *   GET  /me                        → { ok, access: { status, features }, starting, admin }
 *   GET  /admin/people              → { ok, people, switchedOff }     owner and staff
 *   POST /admin/people/:id          PersonEdit → { ok }
 *   POST /admin/switches            { key, off } → { ok }             owner only
 *   GET  /admin/invites             → { ok, invites, profiles }
 *   POST /admin/invites             { email, profile_id } → { ok, invite }
 *   POST /admin/invites/:id/revoke  → { ok }
 *
 * The client uses `access` only to hide what is off; every function still
 * checks for itself. `starting` fills in onboarding. Tier, profile and notes
 * stay on the server. The admin routes serve the web People page: access and
 * counts, never anyone's training (that needs a coach link).
 */
const WEB_URL = (Deno.env.get('INCLINE_WEB_URL')?.trim() || 'https://incline-web.vercel.app').replace(/\/$/, '');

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

async function disabledFlags(db: SupabaseClient): Promise<string[] | null> {
  const { data, error } = await db.from('ai_flags').select('key').eq('disabled', true);
  return error ? null : ((data ?? []) as { key: string }[]).map((r) => r.key);
}

async function me(db: SupabaseClient, userId: string): Promise<Response> {
  const flags = await disabledFlags(db);
  if (!flags) return json(500, { ok: false, error: 'unavailable' });
  const access = await loadAccess(db, userId, flags);
  if (access === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const answer: ClientAccess = { status: access.status, features: access.features };
  // A failed read only means onboarding starts from the app's own defaults.
  const { data } = await db.from('account_access').select('profile:access_profiles(defaults)').eq('user_id', userId).maybeSingle();
  const defaults = (data as unknown as { profile: { defaults?: unknown } | null } | null)?.profile?.defaults;
  return json(200, { ok: true, access: answer, starting: parseStartingDefaults(defaults), admin: access.status === 'active' && (access.tier === 'owner' || access.tier === 'staff') });
}

type StoredAccess = AccessRow & { user_id: string; profile_id: string | null };

const ACCESS_COLUMNS =
  'user_id, tier, status, features_on, features_off, ai_multiplier, profile_id, profile:access_profiles(tier, features_on, features_off)';

/** How many rows each person has. */
function tally(rows: { user_id: string; requests?: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.user_id, (out.get(r.user_id) ?? 0) + (r.requests === undefined ? 1 : Number(r.requests) || 0));
  return out;
}

async function listPeople(db: SupabaseClient, actor: { id: string; tier: Tier }): Promise<Response> {
  const weekAgo = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const [clerk, rows, usage, feedback, flags] = await Promise.all([
    clerkApi('/users?limit=200&order_by=-last_active_at'),
    db.from('account_access').select(ACCESS_COLUMNS),
    db.from('ai_usage_daily').select('user_id, requests').gte('day', weekAgo),
    db.from('feedback').select('user_id').eq('status', 'new'),
    disabledFlags(db),
  ]);
  if (clerk?.status !== 200 || !Array.isArray(clerk.body) || rows.error || usage.error || feedback.error || !flags) {
    return json(502, { ok: false, error: 'unavailable' });
  }
  const access = new Map((rows.data as unknown as StoredAccess[]).map((r) => [r.user_id, r]));
  const ai = tally(usage.data as { user_id: string; requests: number }[]);
  const fresh = tally(feedback.data as { user_id: string }[]);
  const people = clerk.body.map(clerkPerson).flatMap((p): Person[] => {
    if (!p) return [];
    const row = access.get(p.id) ?? null;
    const a = resolveAccess(row, flags);
    return [
      {
        ...p,
        tier: a.tier,
        ownTier: isTier(row?.tier) ? row.tier : DEFAULT_TIER,
        status: a.status,
        profileId: row?.profile_id ?? null,
        on: (row?.features_on ?? []).filter(isSwitchable) as FeatureKey[],
        off: (row?.features_off ?? []).filter(isSwitchable) as FeatureKey[],
        features: a.features,
        aiWeek: ai.get(p.id) ?? 0,
        newFeedback: fresh.get(p.id) ?? 0,
        editable: canEditPerson(actor, { id: p.id, tier: a.tier }),
      },
    ];
  });
  return json(200, { ok: true, people, switchedOff: SWITCHABLE.map((s) => s.key).filter((k) => flags.includes(featureFlag(k))), owner: actor.tier === 'owner' });
}

async function editPerson(db: SupabaseClient, actor: { id: string; tier: Tier }, id: string, body: unknown): Promise<Response> {
  const edit = parsePersonEdit(body);
  if (!edit) return json(400, { ok: false, error: 'invalid' });
  const { data, error } = await db.from('account_access').select(ACCESS_COLUMNS).eq('user_id', id).maybeSingle();
  if (error) return json(500, { ok: false, error: 'unavailable' });
  const row = data as unknown as StoredAccess | null;
  if (!canEditPerson(actor, { id, tier: resolveAccess(row).tier })) return json(403, { ok: false, error: 'forbidden' });
  if (!row) {
    // Never signed in since access rows exist: make sure it is a real account before adding one.
    const user = await clerkApi(`/users/${encodeURIComponent(id)}`);
    if (user?.status !== 200) return json(user?.status === 404 ? 404 : 502, { ok: false, error: user?.status === 404 ? 'not_found' : 'unavailable' });
  }
  const change = {
    profile_id: edit.profileId,
    status: edit.status,
    features_on: keepHiddenKeys(edit.on, row?.features_on ?? null),
    features_off: keepHiddenKeys(edit.off, row?.features_off ?? null),
    updated_at: new Date().toISOString(),
  };
  const saved = row
    ? await db.from('account_access').update(change).eq('user_id', id)
    : await db.from('account_access').insert({ user_id: id, note: 'added on the People page', ...change });
  if (saved.error) return json(saved.error.code === '23503' ? 400 : 500, { ok: false, error: saved.error.code === '23503' ? 'invalid' : 'unavailable' });
  return json(200, { ok: true });
}

/** Off for everyone, whatever their profile says (`ai_flags`, ACCESS.md). */
async function setSwitch(db: SupabaseClient, body: unknown): Promise<Response> {
  const b = (body ?? {}) as { key?: unknown; off?: unknown };
  if (!isSwitchable(b.key) || typeof b.off !== 'boolean') return json(400, { ok: false, error: 'invalid' });
  const { error } = await db
    .from('ai_flags')
    .upsert({ key: featureFlag(b.key), disabled: b.off, note: 'People page', updated_at: new Date().toISOString() }, { onConflict: 'key' });
  return error ? json(500, { ok: false, error: 'unavailable' }) : json(200, { ok: true });
}

async function listInvites(db: SupabaseClient): Promise<Response> {
  const [clerk, profiles] = await Promise.all([
    clerkApi('/invitations?limit=100&order_by=-created_at'),
    db.from('access_profiles').select('id, name, tier, features_on, features_off, note').order('name'),
  ]);
  if (clerk?.status !== 200 || !Array.isArray(clerk.body) || profiles.error) return json(502, { ok: false, error: 'unavailable' });
  const invites = clerk.body.map(inviteFromClerk).filter((i): i is Invite => i !== null);
  return json(200, { ok: true, invites, profiles: profiles.data });
}

async function createInvite(db: SupabaseClient, body: unknown): Promise<Response> {
  const fail = (status: number, error: InviteError) => json(status, { ok: false, error });
  const input = parseNewInvite(body);
  if (!input) return fail(400, 'invalid');
  const { data: profile, error } = await db.from('access_profiles').select('id').eq('id', input.profileId).maybeSingle();
  if (error) return fail(500, 'unavailable');
  if (!profile) return fail(400, 'invalid');
  const res = await clerkApi('/invitations', {
    method: 'POST',
    body: { email_address: input.email, public_metadata: { [INVITE_PROFILE_KEY]: input.profileId }, redirect_url: `${WEB_URL}/join`, notify: true },
  });
  if (!res) return fail(502, 'unavailable');
  const invite = res.status === 200 || res.status === 201 ? inviteFromClerk(res.body) : null;
  return invite ? json(200, { ok: true, invite }) : fail(409, inviteErrorFrom(res.status, res.body));
}

async function revokeInvite(id: string): Promise<Response> {
  const res = await clerkApi(`/invitations/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
  return res?.status === 200 ? json(200, { ok: true }) : json(409, { ok: false, error: 'unavailable' });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'unavailable' });
  const userId = (await verifyBearerSub(req)) ?? (await adminKeyUser(req, db));
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  const path = new URL(req.url).pathname.replace(/^.*?\/people/, '').replace(/\/+$/, '') || '/me';
  if (req.method === 'GET' && path === '/me') return me(db, userId);

  const tier = path.startsWith('/admin') ? await adminTier(db, userId) : null;
  if (tier) {
    const actor = { id: userId, tier };
    if (req.method === 'GET' && path === '/admin/people') return listPeople(db, actor);
    const person = path.match(/^\/admin\/people\/(user_[A-Za-z0-9]+)$/);
    if (req.method === 'POST' && person) return editPerson(db, actor, person[1], await req.json().catch(() => null));
    if (req.method === 'POST' && path === '/admin/switches' && tier === 'owner') return setSwitch(db, await req.json().catch(() => null));
    if (req.method === 'GET' && path === '/admin/invites') return listInvites(db);
    if (req.method === 'POST' && path === '/admin/invites') return createInvite(db, await req.json().catch(() => null));
    const revoke = path.match(/^\/admin\/invites\/(inv_[A-Za-z0-9]+)\/revoke$/);
    if (req.method === 'POST' && revoke) return revokeInvite(revoke[1]);
  }
  // Not an admin and no such route look the same.
  return json(404, { ok: false, error: 'not_found' });
});
