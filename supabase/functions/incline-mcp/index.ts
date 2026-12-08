import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { aiActorFlag, aiTaskFlag, isFlagDisabled } from '../_shared/contracts/ai/flags.ts';
import { CHAT_READ_TOOLS } from '../_shared/contracts/ai/chat-tools.ts';
import { accessDenial } from '../_shared/contracts/access/features.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { dailyLimitOf, limitReachedText } from '../_shared/contracts/ai/usage.ts';
import { quotaFor, recordUsage } from '../_shared/edge/usage.ts';
import {
  MCP_INSTRUCTIONS,
  MCP_PROTOCOL_VERSIONS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  TOOL_NAMES,
  TOOLS,
} from '../_shared/contracts/mcp/tools.ts';
import { TOKEN_SCOPES } from '../_shared/contracts/mcp/activity.ts';
import { verifyBearerSub, verifyClerkJwt } from '../_shared/edge/auth.ts';
import { checkOauthClaims, OAUTH_METADATA_PATH, protectedResourceMetadata, wwwAuthenticate } from '../_shared/contracts/mcp/oauth.ts';
import { HANDLERS, WRITE_TOOLS } from './data.ts';
import { listActivity, undoActivity } from './activity.ts';
import { bearer, isPat, listTokens, mintToken, oauthOwner, restoreToken, revokeToken, verifyPat, type TokenOwner } from './tokens.ts';

/**
 * Incline MCP server (AI-PLATFORM §3, #242), Streamable HTTP, stateless:
 * every POST is one JSON-RPC message (or a batch) answered with JSON; there is
 * no server-initiated stream, so GET is 405 as the spec allows.
 *
 *   POST /incline-mcp                 MCP, `Authorization: Bearer inc_…` (personal token)
 *                                     or a Clerk OAuth access token for this server (one-click connect)
 *   GET /incline-mcp/.well-known/oauth-protected-resource   RFC 9728 metadata (when OAuth is on)
 *   GET|POST /incline-mcp/tokens      list / mint tokens, Clerk session JWT (the app)
 *   DELETE /incline-mcp/tokens/<id>   revoke, Clerk session JWT
 *   POST /incline-mcp/ask             one read tool for Ask on the web, Clerk session JWT
 *   GET /incline-mcp/activity         what AI apps changed, Clerk session JWT
 *   POST /incline-mcp/activity/<id>/undo   undo one change, Clerk session JWT
 *
 * Kill switch: ai_flags `actor:mcp:*` stops every client. Quota: 600 calls a
 * day per user (ai_task_consume, task `mcp`).
 */
const cors: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
};
const DAILY_CALLS = dailyLimitOf('mcp');
const FLAGS_TTL_MS = 60_000;

const INSTRUCTIONS = MCP_INSTRUCTIONS;

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });
}

let admin: SupabaseClient | null = null;
function service(): SupabaseClient | null {
  if (admin) return admin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

let flags: { keys: string[]; at: number } | null = null;
async function disabled(db: SupabaseClient): Promise<string[]> {
  if (flags && Date.now() - flags.at < FLAGS_TTL_MS) return flags.keys;
  const { data, error } = await db.from('ai_flags').select('key').eq('disabled', true);
  const keys = error ? (flags?.keys ?? []) : (data ?? []).map((r: { key: string }) => r.key);
  flags = { keys, at: Date.now() };
  return keys;
}

function clientSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'client';
}

// ---------- JSON-RPC ----------

type Id = string | number | null;
interface RpcRequest {
  jsonrpc: '2.0';
  id?: Id;
  method: string;
  params?: Record<string, unknown>;
}

const rpcError = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result });

async function handle(db: SupabaseClient, owner: TokenOwner, msg: RpcRequest): Promise<unknown | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case 'initialize': {
      const asked = typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : '';
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0];
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, title: 'Incline', version: MCP_SERVER_VERSION },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, {
        tools: TOOLS.filter((t) => !WRITE_TOOLS.has(t.name) || owner.scopes.includes('write')),
      });
    case 'tools/call': {
      const name = typeof msg.params?.name === 'string' ? msg.params.name : '';
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      if (!TOOL_NAMES.has(name)) return rpcError(id, -32602, `Unknown tool: ${name}`);
      if (WRITE_TOOLS.has(name) && !owner.scopes.includes('write')) {
        return rpcResult(id, { content: [{ type: 'text', text: 'This token is read-only.' }], isError: true });
      }
      const { data: allowed } = await db.rpc('ai_task_consume', {
        p_user: owner.userId,
        p_task: 'mcp',
        p_limit: DAILY_CALLS,
        p_window_seconds: 86_400,
      });
      const usage = { user_id: owner.userId, surface: 'mcp', meter: 'mcp', provider: owner.label } as const;
      if (allowed !== true) {
        await recordUsage(db, { ...usage, status: 'quota' });
        const q = await quotaFor(db, owner.userId, 'mcp', DAILY_CALLS);
        const text = `${limitReachedText(q)} The user can ask for more in the Incline app: Settings → AI → AI limits.`;
        return rpcResult(id, { content: [{ type: 'text', text }], isError: true });
      }
      const started = Date.now();
      try {
        const ctx = { db, userId: owner.userId, client: clientSlug(owner.label), label: owner.label, tokenId: owner.tokenId };
        const out = await HANDLERS[name]!(ctx, typeof args === 'object' && args ? args : {});
        await recordUsage(db, { ...usage, status: out.ok ? 'ok' : 'error', latency_ms: Date.now() - started });
        if (!out.ok) return rpcResult(id, { content: [{ type: 'text', text: out.error }], isError: true });
        return rpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(out.data) }],
          structuredContent: out.data,
        });
      } catch (err) {
        console.error('tool failed', name, err instanceof Error ? err.message : err);
        await recordUsage(db, { ...usage, status: 'error', latency_ms: Date.now() - started });
        return rpcResult(id, { content: [{ type: 'text', text: 'Something went wrong reading Incline data.' }], isError: true });
      }
    }
    default:
      if (isNotification) return null; // notifications/initialized, cancelled, …
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

// ---------- OAuth (one-click connect, contracts/mcp/oauth.ts) ----------

/** This server's canonical URL, the `aud` an OAuth token must carry. */
function resourceUrl(): string | null {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '');
  return url ? `${url}/functions/v1/incline-mcp` : null;
}

/** Clerk's issuer (Frontend API origin), set only once OAuth is switched on in Clerk. */
function oauthIssuer(): string | null {
  const v = Deno.env.get('MCP_OAUTH_ISSUER')?.trim();
  if (!v) return null;
  return v.startsWith('http') ? v.replace(/\/$/, '') : `https://${v.replace(/\/$/, '')}`;
}

function metadataUrl(): string | null {
  const r = resourceUrl();
  return r && oauthIssuer() ? `${r}${OAUTH_METADATA_PATH}` : null;
}

async function ownerFor(db: SupabaseClient, token: string): Promise<{ owner: TokenOwner } | { error: string }> {
  if (isPat(token)) {
    const owner = await verifyPat(db, token);
    return owner ? { owner } : { error: 'Invalid or revoked Incline token. Create one in Incline → Settings → Connected AI.' };
  }
  const issuer = oauthIssuer();
  const resource = resourceUrl();
  if (!issuer || !resource) return { error: 'Missing or invalid Incline token. Create one in Incline → Settings → Connected AI.' };
  const payload = await verifyClerkJwt(token);
  if (!payload) return { error: 'Invalid or expired sign-in. Connect again.' };
  const claims = checkOauthClaims(payload, { issuer, resource, nowSec: Math.floor(Date.now() / 1000) });
  if (!claims.ok) return { error: 'This sign-in is not for Incline’s MCP server. Connect again.' };
  const found = await oauthOwner(db, claims.value, payload.client_name);
  if (!found.ok) {
    return {
      error: found.error === 'disconnected'
        ? 'This app was disconnected in Incline → Settings → Connected AI. Allow it again there.'
        : 'Could not check this connection. Try again.',
    };
  }
  return { owner: found.owner };
}

async function mcp(req: Request, db: SupabaseClient): Promise<Response> {
  const token = bearer(req);
  const found = token ? await ownerFor(db, token) : { error: 'Missing Incline token. Create one in Incline → Settings → Connected AI.' };
  if ('error' in found) {
    return json(401, rpcError(null, -32001, found.error), {
      'WWW-Authenticate': wwwAuthenticate(metadataUrl(), token ? 'invalid_token' : undefined),
    });
  }
  const owner = found.owner;
  const switches = await disabled(db);
  if (isFlagDisabled(switches, aiActorFlag(`mcp:${clientSlug(owner.label)}`))) {
    return json(503, rpcError(null, -32002, 'MCP access is switched off right now.'));
  }
  // Per-account access (ACCESS.md): the token alone is not enough.
  const access = await loadAccess(db, owner.userId, switches);
  if (access === 'unavailable') return json(500, rpcError(null, -32603, 'Internal error'));
  const denial = accessDenial(access, 'mcp');
  if (denial) {
    const why = denial === 'paused' ? 'This Incline account is paused.' : 'MCP is not enabled for this Incline account.';
    return json(403, rpcError(null, -32003, why));
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, rpcError(null, -32700, 'Parse error'));
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as RpcRequest[];
  if (msgs.length === 0 || msgs.length > 20) return json(400, rpcError(null, -32600, 'Invalid request'));
  const out: unknown[] = [];
  for (const m of msgs) {
    if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
      out.push(rpcError(null, -32600, 'Invalid request'));
      continue;
    }
    const res = await handle(db, owner, m);
    if (res) out.push(res);
  }
  if (out.length === 0) return new Response(null, { status: 202, headers: cors });
  return json(200, batch ? out : out[0]);
}

// ---------- Ask on the web (Clerk session) ----------

/**
 * The web runs Ask's loop in the browser (model via `ai-chat`) and its reads
 * here, so web answers come from the same handlers Claude uses over MCP.
 * Read tools only (CHAT_READ_TOOLS); gated like Ask (`ai.ask`, `task:chat`
 * kill switch) and counted in the same daily `mcp` quota.
 */
const ASK_TOOLS = new Set(CHAT_READ_TOOLS.map((t) => t.name).filter((n) => n in HANDLERS && !WRITE_TOOLS.has(n)));

async function ask(req: Request, db: SupabaseClient): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST' });
  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  let body: { name?: unknown; arguments?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { ok: false, error: 'invalid_json' });
  }
  const name = typeof body?.name === 'string' ? body.name : '';
  if (!ASK_TOOLS.has(name)) return json(400, { ok: false, error: 'unknown_tool' });
  const args = body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments) ? (body.arguments as Record<string, unknown>) : {};
  const switches = await disabled(db);
  if (isFlagDisabled(switches, aiTaskFlag('chat'))) return json(503, { ok: false, error: 'disabled' });
  const access = await loadAccess(db, userId, switches);
  if (access === 'unavailable') return json(500, { ok: false, error: 'quota_unavailable' });
  const denial = accessDenial(access, 'ai.ask');
  if (denial) return json(503, { ok: false, error: 'disabled', access: denial });
  const { data: allowed } = await db.rpc('ai_task_consume', { p_user: userId, p_task: 'mcp', p_limit: DAILY_CALLS, p_window_seconds: 86_400 });
  // Web Ask's data reads share the `mcp` allowance; recorded under the Ask surface.
  const usage = { user_id: userId, surface: 'ask', meter: 'mcp', req } as const;
  if (allowed !== true) {
    await recordUsage(db, { ...usage, status: 'quota' });
    return json(429, { ok: false, error: 'rate_limited', quota: await quotaFor(db, userId, 'mcp', DAILY_CALLS) });
  }
  try {
    const out = await HANDLERS[name]!({ db, userId, client: 'web-ask' }, args);
    await recordUsage(db, { ...usage, status: out.ok ? 'ok' : 'error' });
    return out.ok ? json(200, { ok: true, data: out.data }) : json(200, { ok: false, error: out.error });
  } catch (err) {
    console.error('ask tool failed', name, err instanceof Error ? err.message : err);
    return json(500, { ok: false, error: 'Something went wrong reading Incline data.' });
  }
}

// ---------- activity + undo (Settings → Connected AI, Clerk session) ----------

async function activity(req: Request, db: SupabaseClient, rest: string): Promise<Response> {
  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  if (req.method === 'GET' && rest === '') return json(200, { ok: true, activity: await listActivity(db, userId) });
  const id = /^\/([0-9a-f-]{36})\/undo$/.exec(rest)?.[1];
  if (req.method === 'POST' && id) {
    const out = await undoActivity(db, userId, id);
    return json(out.ok ? 200 : out.error === 'failed' ? 500 : 409, out);
  }
  return json(405, { ok: false, error: 'method_not_allowed' });
}

// ---------- token management (the app, Clerk session) ----------

async function tokens(req: Request, db: SupabaseClient, rest: string): Promise<Response> {
  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });
  if (req.method === 'GET' && rest === '') return json(200, { ok: true, tokens: await listTokens(db, userId) });
  if (req.method === 'POST' && rest === '') {
    // Minting needs the feature; listing and revoking never do.
    const access = await loadAccess(db, userId, await disabled(db));
    if (access === 'unavailable') return json(500, { ok: false, error: 'quota_unavailable' });
    const denial = accessDenial(access, 'mcp');
    if (denial) return json(503, { ok: false, error: 'disabled', access: denial });
    let label = 'MCP client';
    let scopes: readonly string[] = TOKEN_SCOPES.write;
    try {
      const body = await req.json();
      if (typeof body?.label === 'string' && body.label.trim()) label = body.label.trim().slice(0, 60);
      if (body?.access === 'read') scopes = TOKEN_SCOPES.read;
    } catch {
      // default label, read + write
    }
    const minted = await mintToken(db, userId, label, [...scopes]);
    return minted.ok ? json(200, minted) : json(minted.error === 'too_many_tokens' ? 409 : 500, minted);
  }
  const restoreId = /^\/([0-9a-f-]{36})\/restore$/.exec(rest)?.[1];
  if (req.method === 'POST' && restoreId) {
    return (await restoreToken(db, userId, restoreId)) ? json(200, { ok: true }) : json(404, { ok: false, error: 'not_found' });
  }
  const id = /^\/([0-9a-f-]{36})$/.exec(rest)?.[1];
  if (req.method === 'DELETE' && id) {
    return (await revokeToken(db, userId, id)) ? json(200, { ok: true }) : json(404, { ok: false, error: 'not_found' });
  }
  return json(405, { ok: false, error: 'method_not_allowed' });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = service();
  if (!db) return json(500, { error: 'server_misconfigured' });
  const path = new URL(req.url).pathname.replace(/^.*?\/incline-mcp/, '').replace(/\/+$/, '');
  if (path === '/tokens' || path.startsWith('/tokens/')) return tokens(req, db, path.slice('/tokens'.length));
  if (path === OAUTH_METADATA_PATH || path === `/mcp${OAUTH_METADATA_PATH}`) {
    const issuer = oauthIssuer();
    const resource = resourceUrl();
    if (!issuer || !resource) return json(404, { error: 'not_found' });
    return json(200, protectedResourceMetadata(resource, issuer), { 'Cache-Control': 'public, max-age=3600' });
  }
  if (path === '/ask') return ask(req, db);
  if (path === '/activity' || path.startsWith('/activity/')) return activity(req, db, path.slice('/activity'.length));
  if (path !== '' && path !== '/mcp') return json(404, { error: 'not_found' });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { Allow: 'POST' });
  return mcp(req, db);
});
