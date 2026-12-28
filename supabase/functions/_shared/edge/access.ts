import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { DEFAULT_TIER, resolveAccess, type Access, type AccessRow } from '../contracts/access/features.ts';
import { profileIdFrom } from '../contracts/access/invites.ts';
import { clerkApi } from './clerk.ts';

const COLUMNS =
  'tier, status, features_on, features_off, ai_multiplier, ai_boost_multiplier, ai_boost_until, profile:access_profiles(tier, features_on, features_off)';

async function readRow(db: SupabaseClient, userId: string): Promise<AccessRow | null | 'unavailable'> {
  const { data, error } = await db.from('account_access').select(COLUMNS).eq('user_id', userId).maybeSingle();
  return error ? 'unavailable' : ((data as unknown as AccessRow | null) ?? null);
}

/**
 * First request from an account with no row: the profile its invitation
 * carried (Clerk copies the invitation's public metadata to the user, and only
 * our server can write it) becomes its row. No invitation still gets a plain
 * row, so Clerk is asked once per account, not on every request. Anything
 * failing here leaves no row: free for now, tried again next time.
 */
async function claimInvite(db: SupabaseClient, userId: string): Promise<boolean> {
  const res = await clerkApi(`/users/${encodeURIComponent(userId)}`);
  if (!res || res.status !== 200) return false;
  const wanted = profileIdFrom((res.body as { public_metadata?: unknown } | null)?.public_metadata);
  let profileId: string | null = null;
  if (wanted) {
    // The profile may have been deleted since the invite went out.
    const { data, error } = await db.from('access_profiles').select('id').eq('id', wanted).maybeSingle();
    if (error) return false;
    profileId = (data as { id: string } | null)?.id ?? null;
  }
  // Never overwrites: a row made meanwhile (by the owner, or a parallel request) wins.
  const { error } = await db
    .from('account_access')
    .upsert(
      { user_id: userId, tier: DEFAULT_TIER, profile_id: profileId, note: wanted ? 'joined by invite' : 'joined' },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  return !error;
}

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
  let row = await readRow(db, userId);
  if (row === null && (await claimInvite(db, userId))) row = await readRow(db, userId);
  return row === 'unavailable' ? row : resolveAccess(row, disabledFlags);
}
