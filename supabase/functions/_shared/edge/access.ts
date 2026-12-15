import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { resolveAccess, type Access, type AccessRow } from '../contracts/access/features.ts';

/**
 * The caller's access (docs/decisions/ACCESS.md), read once per request from
 * `account_access` with the service role. A read error fails closed
 * ('unavailable': the caller answers 500), never open.
 */
export async function loadAccess(
  db: SupabaseClient,
  userId: string,
  disabledFlags: readonly string[],
): Promise<Access | 'unavailable'> {
  const { data, error } = await db
    .from('account_access')
    .select('tier, status, features_on, features_off, ai_multiplier, ai_boost_multiplier, ai_boost_until, profile:access_profiles(tier, features_on, features_off)')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return 'unavailable';
  return resolveAccess((data as unknown as AccessRow | null) ?? null, disabledFlags);
}
