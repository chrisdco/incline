import { getAuthedSupabase } from '@/sync/supabase-auth';
import type { GetToken } from '@/sync/supabase-auth';
import { setClaimedHandle } from '@/db/queries/profile';
import { queryClient } from '@/lib/query-client';
import { CLAIM_REFUSAL_COPY, validateHandle, type ClaimRefusal } from '@/contracts/social/handle';

export type ClaimResult = { ok: true; handle: string } | { ok: false; message: string };

/**
 * Claim a username online (claim_handle RPC, supabase/profile.sql), then
 * mirror it locally. The contract check runs first so most mistakes never
 * leave the phone; the server checks again and owns uniqueness.
 */
export async function claimHandle(raw: string, getToken: GetToken): Promise<ClaimResult> {
  const v = validateHandle(raw);
  if (!v.ok) return { ok: false, message: v.message };
  const db = await getAuthedSupabase(getToken);
  if (!db) return { ok: false, message: CLAIM_REFUSAL_COPY.signed_out };
  const { data, error } = await db.rpc('claim_handle', { p_handle: v.handle });
  if (error) return { ok: false, message: 'Needs a connection to claim. Try again.' };
  const res = data as { ok: boolean; handle?: string; reason?: ClaimRefusal };
  if (!res?.ok || !res.handle) {
    return { ok: false, message: CLAIM_REFUSAL_COPY[res?.reason ?? 'invalid'] ?? CLAIM_REFUSAL_COPY.invalid };
  }
  await setClaimedHandle(res.handle);
  // Friends waits for a username.
  void queryClient.invalidateQueries({ queryKey: ['social'] });
  return { ok: true, handle: res.handle };
}

/** Live availability while typing; null when offline or signed out (unknown). */
export async function isHandleAvailable(handle: string, getToken: GetToken): Promise<boolean | null> {
  const db = await getAuthedSupabase(getToken);
  if (!db) return null;
  const { data, error } = await db.rpc('handle_available', { p_handle: handle });
  return error ? null : data === true;
}
