import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { loadAccess } from './access.ts';

/** The caller's tier when they are an active owner or staff, else null. */
export async function adminTier(db: SupabaseClient, userId: string): Promise<'owner' | 'staff' | null> {
  const access = await loadAccess(db, userId, []);
  if (access === 'unavailable' || access.status !== 'active') return null;
  return access.tier === 'owner' || access.tier === 'staff' ? access.tier : null;
}

/** Owner and staff only. Anyone else gets the same 404 as an unknown route. */
export async function isAdmin(db: SupabaseClient, userId: string): Promise<boolean> {
  return (await adminTier(db, userId)) !== null;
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

/** Terminal access for the owner (scripts/ai-check.mjs, scripts/people-check.mjs): the service role key acts as the owner account. */
export async function adminKeyUser(req: Request, db: SupabaseClient): Promise<string | null> {
  const given = req.headers.get('x-incline-admin')?.trim();
  if (!given || given.length < 30 || !(await isServiceKey(given))) return null;
  const { data } = await db.from('account_access').select('user_id').eq('tier', 'owner').eq('status', 'active').limit(1).maybeSingle();
  return (data as { user_id?: string } | null)?.user_id ?? null;
}
