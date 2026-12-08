import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import type { GetToken } from '@/sync/supabase-auth';
import { claudeCodeCommand as command, setupText as setup, TOKEN_SCOPES, type ActivityItem, type TokenAccess, type UndoError } from '@/contracts/mcp/activity';

/**
 * Personal tokens + activity for the Incline MCP server
 * (supabase/functions/incline-mcp). The app manages them with the user's
 * Clerk session; an AI app (Claude Code, Claude Desktop, Cursor…) then uses a
 * token as a Bearer token. A token is shown once, at creation; the server
 * keeps only its hash. Same endpoints the web's Connected AI page calls.
 */
export interface McpToken {
  id: string;
  label: string;
  scopes?: string[];
  /** `oauth` = connected by signing in from the AI app (one-click); `pat` = a code from here. */
  kind?: 'pat' | 'oauth';
  /** Set only on a disconnected OAuth app, which can be allowed again. */
  revoked_at?: string | null;
  created_at: string;
  last_used_at: string | null;
}

export type McpTokenError = 'offline' | 'signed_out' | 'too_many' | 'failed';

export function mcpServerUrl(): string | null {
  if (!SUPABASE_URL || SUPABASE_URL === 'your_supabase_url') return null;
  return `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/incline-mcp`;
}

/** The one-line setup for Claude Code; other clients take the URL + header. */
export function claudeCodeCommand(token: string): string {
  return command(mcpServerUrl() ?? '', token);
}

export function setupText(token: string): string {
  return setup(mcpServerUrl() ?? '', token);
}

type CallResult<T> = { ok: true; data: T } | { ok: false; error: McpTokenError; status?: number; body?: unknown };

async function call<T>(getToken: GetToken, path: string, init: RequestInit = {}): Promise<CallResult<T>> {
  const base = mcpServerUrl();
  if (!base || !SUPABASE_ANON_KEY) return { ok: false, error: 'failed' };
  let jwt: string | null = null;
  try {
    jwt = await getToken({ template: 'supabase' });
  } catch {
    jwt = null;
  }
  if (!jwt) return { ok: false, error: 'signed_out' };
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${jwt}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    });
  } catch {
    return { ok: false, error: 'offline' };
  }
  if (res.status === 401) return { ok: false, error: 'signed_out' };
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    return { ok: false, error: res.status === 409 ? 'too_many' : 'failed', status: res.status, body };
  }
  return { ok: true, data: (await res.json()) as T };
}

export async function listMcpTokens(getToken: GetToken): Promise<McpToken[]> {
  const res = await call<{ tokens: McpToken[] }>(getToken, '/tokens');
  if (!res.ok) throw new Error(res.error);
  return res.data.tokens;
}

export async function createMcpToken(getToken: GetToken, label: string, access: TokenAccess = 'write') {
  const res = await call<{ id: string; token: string; label: string; scopes?: string[] }>(getToken, '/tokens', {
    method: 'POST',
    body: JSON.stringify({ label, access }),
  });
  return res.ok
    ? ({ ok: true, token: res.data.token, label: res.data.label, scopes: res.data.scopes ?? [...TOKEN_SCOPES[access]] } as const)
    : ({ ok: false, error: res.error } as const);
}

export async function revokeMcpToken(getToken: GetToken, id: string): Promise<boolean> {
  return (await call(getToken, `/tokens/${id}`, { method: 'DELETE' })).ok;
}

export async function restoreMcpToken(getToken: GetToken, id: string): Promise<boolean> {
  return (await call(getToken, `/tokens/${id}/restore`, { method: 'POST' })).ok;
}

export async function listMcpActivity(getToken: GetToken): Promise<ActivityItem[]> {
  const res = await call<{ activity: ActivityItem[] }>(getToken, '/activity');
  if (!res.ok) throw new Error(res.error);
  return res.data.activity;
}

export async function undoMcpActivity(getToken: GetToken, id: string): Promise<{ ok: true } | { ok: false; error: UndoError | 'offline' }> {
  const res = await call<{ ok: true }>(getToken, `/activity/${id}/undo`, { method: 'POST' });
  if (res.ok) return { ok: true };
  if (res.error === 'offline') return { ok: false, error: 'offline' };
  const code = (res.body as { error?: unknown } | null)?.error;
  return { ok: false, error: code === 'changed_since' || code === 'gone' || code === 'already' ? code : 'failed' };
}

export function mcpErrorCopy(error: McpTokenError): string {
  switch (error) {
    case 'offline':
      return 'You are offline. Try again when connected.';
    case 'signed_out':
      return 'Sign in to connect AI apps.';
    case 'too_many':
      return 'You have 5 connections. Remove one first.';
    default:
      return 'Could not create a connection. Try again.';
  }
}
