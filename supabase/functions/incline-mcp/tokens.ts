import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { oauthClientLabel, type OauthClaims } from '../_shared/contracts/mcp/oauth.ts';

/**
 * Personal access tokens for MCP clients (supabase/mcp.sql). The token is
 * `inc_` + 32 random bytes (base64url); only its SHA-256 is stored.
 */
export const MAX_ACTIVE_TOKENS = 5;

export interface TokenOwner {
  tokenId: string;
  userId: string;
  label: string;
  scopes: string[];
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `inc_${b64}`;
}

export function bearer(req: Request): string | null {
  const auth = req.headers.get('Authorization');
  if (!auth?.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim() || null;
}

export function isPat(token: string): boolean {
  return /^inc_[A-Za-z0-9_-]{43}$/.test(token);
}

export async function verifyPat(db: SupabaseClient, token: string): Promise<TokenOwner | null> {
  if (!isPat(token)) return null;
  const { data } = await db
    .from('mcp_tokens')
    .select('id, user_id, label, scopes, last_used_at')
    .eq('token_hash', await sha256Hex(token))
    .is('revoked_at', null)
    .maybeSingle();
  if (!data) return null;
  // At most one write a minute per token: "last used" is for the user, not an audit log.
  const last = data.last_used_at ? Date.parse(data.last_used_at) : 0;
  if (Date.now() - last > 60_000) {
    void db.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', data.id).then(() => {}, () => {});
  }
  return { tokenId: data.id, userId: data.user_id, label: data.label, scopes: data.scopes ?? [] };
}

export async function mintToken(
  db: SupabaseClient,
  userId: string,
  label: string,
  scopes: string[] = ['read', 'write'],
): Promise<{ ok: true; id: string; token: string; label: string; scopes: string[] } | { ok: false; error: string }> {
  const { count } = await db
    .from('mcp_tokens')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('kind', 'pat')
    .is('revoked_at', null);
  if ((count ?? 0) >= MAX_ACTIVE_TOKENS) return { ok: false, error: 'too_many_tokens' };
  const token = newToken();
  const { data, error } = await db
    .from('mcp_tokens')
    .insert({ user_id: userId, token_hash: await sha256Hex(token), label, scopes })
    .select('id, label, scopes')
    .single();
  if (error || !data) return { ok: false, error: 'insert_failed' };
  return { ok: true, id: data.id, token, label: data.label, scopes: data.scopes ?? scopes };
}

/** Active tokens, plus OAuth apps the user disconnected (so they can allow them again). */
export async function listTokens(db: SupabaseClient, userId: string) {
  const { data } = await db
    .from('mcp_tokens')
    .select('id, label, kind, scopes, created_at, last_used_at, revoked_at')
    .eq('user_id', userId)
    .or('revoked_at.is.null,kind.eq.oauth')
    .order('created_at', { ascending: false })
    .limit(50);
  return data ?? [];
}

/** Lets a disconnected OAuth app in again ("Allow again" in Connected AI). */
export async function restoreToken(db: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const { data } = await db
    .from('mcp_tokens')
    .update({ revoked_at: null })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('kind', 'oauth')
    .not('revoked_at', 'is', null)
    .select('id');
  return (data?.length ?? 0) > 0;
}

export type OauthOwner = { ok: true; owner: TokenOwner } | { ok: false; error: 'disconnected' | 'failed' };

/**
 * The row behind a verified OAuth token (checkOauthClaims already passed):
 * created on first use so Connected AI lists the app and its activity, and
 * a disconnected one stays blocked until the user allows it again.
 */
export async function oauthOwner(db: SupabaseClient, claims: OauthClaims, clientName?: unknown): Promise<OauthOwner> {
  const hash = await sha256Hex(`oauth:${claims.userId}:${claims.clientId}`);
  const { data: row } = await db.from('mcp_tokens').select('id, label, scopes, revoked_at, last_used_at').eq('token_hash', hash).maybeSingle();
  if (row) {
    if (row.revoked_at) return { ok: false, error: 'disconnected' };
    const last = row.last_used_at ? Date.parse(row.last_used_at) : 0;
    if (Date.now() - last > 60_000) void db.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', row.id).then(() => {}, () => {});
    return { ok: true, owner: { tokenId: row.id, userId: claims.userId, label: row.label, scopes: row.scopes ?? [] } };
  }
  const label = oauthClientLabel(claims.clientId, clientName);
  const { data, error } = await db
    .from('mcp_tokens')
    .upsert({ user_id: claims.userId, token_hash: hash, label, kind: 'oauth', last_used_at: new Date().toISOString() }, { onConflict: 'token_hash', ignoreDuplicates: false })
    .select('id, label, scopes, revoked_at')
    .single();
  if (error || !data) return { ok: false, error: 'failed' };
  if (data.revoked_at) return { ok: false, error: 'disconnected' };
  return { ok: true, owner: { tokenId: data.id, userId: claims.userId, label: data.label, scopes: data.scopes ?? [] } };
}

export async function revokeToken(db: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const { data } = await db
    .from('mcp_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .select('id');
  return (data?.length ?? 0) > 0;
}
