import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type { ClientAccess } from '../_shared/contracts/access/features.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';

/**
 * People and access (docs/decisions/PEOPLE.md, ACCESS.md).
 *
 *   GET /me → { ok, access: { status, features } }   the caller's own access
 *
 * The client uses it only to hide what is off; every function still checks for
 * itself. Tier, profile and notes stay on the server. The owner's people
 * dashboard (people-web) adds its routes here.
 */
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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
  return json(200, { ok: true, access: answer });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'unavailable' });
  const path = new URL(req.url).pathname.replace(/^.*?\/people/, '').replace(/\/+$/, '') || '/me';
  if (req.method === 'GET' && path === '/me') return me(db, userId);
  return json(404, { ok: false, error: 'not_found' });
});
