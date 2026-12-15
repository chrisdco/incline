import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type { ClientAccess } from '../_shared/contracts/access/features.ts';
import {
  INVITE_PROFILE_KEY,
  inviteErrorFrom,
  inviteFromClerk,
  parseNewInvite,
  parseStartingDefaults,
  type Invite,
  type InviteError,
} from '../_shared/contracts/access/invites.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { adminKeyUser, isAdmin } from '../_shared/edge/admin.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';
import { clerkApi } from '../_shared/edge/clerk.ts';

/**
 * People and access (docs/decisions/PEOPLE.md, ACCESS.md).
 *
 *   GET  /me                        → { ok, access: { status, features }, starting }
 *   GET  /admin/invites             → { ok, invites, profiles }       owner and staff
 *   POST /admin/invites             { email, profile_id } → { ok, invite }
 *   POST /admin/invites/:id/revoke  → { ok }
 *
 * The client uses `access` only to hide what is off; every function still
 * checks for itself. `starting` fills in onboarding. Tier, profile and notes
 * stay on the server. The owner's people dashboard (people-web) adds its
 * routes here.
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

async function me(db: SupabaseClient, userId: string): Promise<Response> {
  const { data: flags, error } = await db.from('ai_flags').select('key').eq('disabled', true);
  if (error) return json(500, { ok: false, error: 'unavailable' });
  const access = await loadAccess(db, userId, (flags ?? []).map((r: { key: string }) => r.key));
  if (access === 'unavailable') return json(500, { ok: false, error: 'unavailable' });
  const answer: ClientAccess = { status: access.status, features: access.features };
  // A failed read only means onboarding starts from the app's own defaults.
  const { data } = await db.from('account_access').select('profile:access_profiles(defaults)').eq('user_id', userId).maybeSingle();
  const defaults = (data as unknown as { profile: { defaults?: unknown } | null } | null)?.profile?.defaults;
  return json(200, { ok: true, access: answer, starting: parseStartingDefaults(defaults) });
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

  if (path.startsWith('/admin') && (await isAdmin(db, userId))) {
    if (req.method === 'GET' && path === '/admin/invites') return listInvites(db);
    if (req.method === 'POST' && path === '/admin/invites') return createInvite(db, await req.json().catch(() => null));
    const revoke = path.match(/^\/admin\/invites\/(inv_[A-Za-z0-9]+)\/revoke$/);
    if (req.method === 'POST' && revoke) return revokeInvite(revoke[1]);
  }
  // Not an admin and no such route look the same.
  return json(404, { ok: false, error: 'not_found' });
});
