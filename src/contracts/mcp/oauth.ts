/**
 * One-click connect for MCP clients (spec 2025-11-25 authorization): Clerk is
 * the OAuth authorization server, incline-mcp is the protected resource. A
 * client (claude.ai, Claude Desktop…) gets a 401 with `resource_metadata`,
 * reads the metadata below, signs the user in through Clerk (PKCE), and calls
 * with a Clerk OAuth access token (a JWT). Pure checks live here so they're
 * tested; the edge function verifies the signature first (Clerk JWKS).
 *
 * The token must name this server in `aud` (RFC 8707), so a Clerk session
 * token or a token minted for another app is never accepted here.
 */
export const OAUTH_METADATA_PATH = '/.well-known/oauth-protected-resource';

const trim = (u: string) => u.replace(/\/+$/, '');

/** RFC 9728 protected resource metadata. */
export function protectedResourceMetadata(resource: string, issuer: string) {
  return {
    resource: trim(resource),
    authorization_servers: [trim(issuer)],
    bearer_methods_supported: ['header'],
    resource_name: 'Incline',
  };
}

/** `WWW-Authenticate` for a 401 / 403 from the MCP endpoint. */
export function wwwAuthenticate(metadataUrl: string | null, error?: 'invalid_token' | 'insufficient_scope'): string {
  const parts = ['realm="incline"'];
  if (metadataUrl) parts.push(`resource_metadata="${metadataUrl}"`);
  if (error) parts.push(`error="${error}"`);
  return `Bearer ${parts.join(', ')}`;
}

export interface OauthClaims {
  userId: string;
  clientId: string;
  /** Seconds since epoch. */
  issuedAt: number;
}

export type ClaimCheck = { ok: true; value: OauthClaims } | { ok: false; reason: 'issuer' | 'audience' | 'expired' | 'subject' | 'client' };

/** Accepted spellings of this server in `aud`: with or without `/mcp`, trailing slash. */
function audiences(resource: string): Set<string> {
  const r = trim(resource);
  return new Set([r, `${r}/`, `${r}/mcp`, `${r}/mcp/`]);
}

export function checkOauthClaims(payload: Record<string, unknown>, opts: { issuer: string; resource: string; nowSec: number }): ClaimCheck {
  if (typeof payload.iss !== 'string' || trim(payload.iss) !== trim(opts.issuer)) return { ok: false, reason: 'issuer' };
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const ok = audiences(opts.resource);
  if (!aud.some((a) => typeof a === 'string' && ok.has(a))) return { ok: false, reason: 'audience' };
  if (typeof payload.exp !== 'number' || payload.exp <= opts.nowSec) return { ok: false, reason: 'expired' };
  if (typeof payload.sub !== 'string' || !payload.sub) return { ok: false, reason: 'subject' };
  const client = [payload.client_id, payload.azp].find((c): c is string => typeof c === 'string' && c.length > 0);
  if (!client) return { ok: false, reason: 'client' };
  const iat = typeof payload.iat === 'number' ? payload.iat : opts.nowSec;
  return { ok: true, value: { userId: payload.sub, clientId: client.slice(0, 120), issuedAt: iat } };
}

/** Display name for an OAuth client in Connected AI, from its client id. */
export function oauthClientLabel(clientId: string, name?: unknown): string {
  if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 60);
  if (/claude\.ai|anthropic/i.test(clientId)) return 'Claude';
  try {
    if (/^https?:\/\//.test(clientId)) return new URL(clientId).hostname.slice(0, 60);
  } catch {
    // fall through
  }
  return 'AI app (OAuth)';
}

/**
 * Is this the person's own sign-in (app or web), not a token made for a connected app?
 * Sign-in tokens carry one of our audiences or none, and never a client or a scope.
 */
export function isSessionToken(payload: Record<string, unknown>, audiences: readonly string[]): boolean {
  if (typeof payload.sub !== 'string' || !payload.sub) return false;
  if (payload.client_id != null || payload.scope != null || payload.scp != null) return false;
  if (payload.aud == null) return true;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  return aud.some((a) => typeof a === 'string' && audiences.includes(a));
}
