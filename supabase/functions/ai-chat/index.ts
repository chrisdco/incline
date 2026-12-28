import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { AI_CONSENT_ENFORCED, AI_CONSENT_HEADER, slotsForConsent } from '../_shared/contracts/ai/consent.ts';
import { aiTaskFlag, isFlagDisabled } from '../_shared/contracts/ai/flags.ts';
import { attestedLimit, INTEGRITY_NONCE_HEADER, INTEGRITY_TOKEN_HEADER } from '../_shared/contracts/ai/integrity.ts';
import { accessDenial } from '../_shared/contracts/access/features.ts';
import { dailyLimitOf } from '../_shared/contracts/ai/usage.ts';
import { abuseCheck } from '../_shared/edge/abuse.ts';
import { loadAccess } from '../_shared/edge/access.ts';
import { verifyBearerSub } from '../_shared/edge/auth.ts';
import { gradeIntegrity } from '../_shared/edge/integrity.ts';
import { routeFor, shouldEscalate, trimHistory } from '../_shared/contracts/ai/routing.ts';
import { addPoolTokens, catalogRows, pickAskTools, refundPool, takePool } from '../_shared/edge/router.ts';
import { DETAIL_CHARS, recordTrace, wantsDetail } from '../_shared/edge/trace.ts';
import { upstreams } from '../_shared/edge/upstream.ts';
import { APP_VERSION_HEADER, providerOf, quotaFor, recordUsage, usageTap } from '../_shared/edge/usage.ts';
import { contentText, hasImages } from '../_shared/contracts/ai/images.ts';
import { helpMissesIn } from '../_shared/contracts/help/help.ts';
import { recordHelpMisses } from '../_shared/edge/help-miss.ts';
import { MAX_BODY_BYTES, parseChatRequest, withPreamble } from './request.ts';

/**
 * Ask chat gateway (AI-CHAT §3.3). POST an OpenAI-style
 *   { messages, tools?, max_tokens? }
 * and get the upstream's SSE stream back unchanged. It never runs tools: the
 * loop runs on the device against local SQLite.
 *
 * Per request: Clerk auth → consent header (5.1.2(i)) → kill switch
 * `task:chat` → bounded body → per-user daily step quota → Decision 1 picks
 * the tools the question needs → model catalog and shared pools (routing.ts,
 * falls back to env slots) → first upstream with room that opens a stream. The model
 * actually used is returned in `x-incline-model`. With AI_TASK_STUB=1 or no
 * keys it streams a fixed reply so the path can be smoke-tested for free.
 */
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': `authorization, x-client-info, apikey, content-type, ${AI_CONSENT_HEADER}, ${INTEGRITY_TOKEN_HEADER}, ${INTEGRITY_NONCE_HEADER}, ${APP_VERSION_HEADER}`,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'x-incline-model, x-incline-tools, x-incline-escalated',
};

const DAY_SECONDS = 24 * 60 * 60;
/** Model steps per day (a question is 2-4 steps). Tuned in src/contracts/ai/usage.ts. */
const DAILY_STEPS = dailyLimitOf('chat');
const CACHE_TTL_MS = 60_000;
const CONNECT_TIMEOUT_MS = 20_000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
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

let flags: { keys: string[]; at: number } | null = null;
async function disabledKeys(db: SupabaseClient): Promise<string[]> {
  if (flags && Date.now() - flags.at < CACHE_TTL_MS) return flags.keys;
  const { data, error } = await db.from('ai_flags').select('key').eq('disabled', true);
  const keys = error ? (flags?.keys ?? []) : (data ?? []).map((r: { key: string }) => r.key);
  flags = { keys, at: Date.now() };
  return keys;
}

function sseHeaders(model: string): Record<string, string> {
  return {
    ...corsHeaders,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'x-incline-model': model,
  };
}

function stubStream(): Response {
  const enc = new TextEncoder();
  const chunks = [
    { model: 'stub', choices: [{ delta: { content: 'AI is in test mode, so this is a fixed reply. ' } }] },
    { model: 'stub', choices: [{ delta: { content: 'Your data reached the gateway.' }, finish_reason: 'stop' }] },
    { model: 'stub', choices: [], usage: { prompt_tokens: 0, completion_tokens: 0 } },
  ];
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(`data: ${JSON.stringify(ch)}\n\n`));
      c.enqueue(enc.encode('data: [DONE]\n\n'));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: sseHeaders('stub') });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });

  const userId = await verifyBearerSub(req);
  if (!userId) return json(401, { ok: false, error: 'unauthorized' });

  // New endpoint, no legacy clients: consent is required, not just audited.
  const consent = Number(req.headers.get(AI_CONSENT_HEADER));
  if (!Number.isFinite(consent) || consent < AI_CONSENT_ENFORCED) return json(412, { ok: false, error: 'consent_required' });

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json(413, { ok: false, error: 'too_large' });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: 'invalid_json' });
  }
  const parsed = parseChatRequest(raw);
  if (!parsed.ok) return json(400, { ok: false, error: parsed.error });

  const db = serviceClient();
  if (!db) return json(500, { ok: false, error: 'server_misconfigured' });
  const disabled = await disabledKeys(db);
  if (isFlagDisabled(disabled, aiTaskFlag('chat'))) return json(503, { ok: false, error: 'disabled' });
  // Per-account access (ACCESS.md). 503 'disabled' keeps older apps quiet; `access` says why.
  const access = await loadAccess(db, userId, disabled);
  if (access === 'unavailable') return json(500, { ok: false, error: 'quota_unavailable' });
  const denial = accessDenial(access, 'ai.ask');
  if (denial) return json(503, { ok: false, error: 'disabled', access: denial });

  const multiplier = access.aiMultiplier;
  const limit = attestedLimit(DAILY_STEPS, multiplier, await gradeIntegrity(req, db));
  // A question's first step ends on the user's message; later steps end on tool results.
  const newRun = parsed.value.messages[parsed.value.messages.length - 1]?.role === 'user';
  const usage = { user_id: userId, surface: 'ask', meter: 'chat', new_run: newRun, req } as const;
  const { data: allowed, error: rateError } = await db.rpc('ai_task_consume', {
    p_user: userId,
    p_task: 'chat',
    p_limit: limit,
    p_window_seconds: DAY_SECONDS,
  });
  if (rateError) return json(500, { ok: false, error: 'quota_unavailable' });
  if (allowed !== true) {
    await recordUsage(db, { ...usage, status: 'quota' });
    // `rate_limited` stays for older apps; `quota` says which limit and when it resets.
    return json(429, { ok: false, error: 'rate_limited', quota: await quotaFor(db, userId, 'chat', limit) });
  }
  const abuse = await abuseCheck(db, userId, 'chat');
  if (abuse === 'unavailable') return json(500, { ok: false, error: 'quota_unavailable' });
  // Burst and the global ceiling are "try again", not "today's limit".
  if (abuse !== 'ok') {
    await recordUsage(db, { ...usage, status: 'busy' });
    return json(503, { ok: false, error: 'busy' });
  }

  // A processor joins only once this device's consent names it (consent.ts SLOT_CONSENT).
  const slots = slotsForConsent(upstreams(), consent);
  if (Deno.env.get('AI_TASK_STUB') === '1' || slots.length === 0) return stubStream();

  // Old questions' tool results are cut, so long chats don't resend them in full every step.
  // A get_help that matched nothing, from the step that just ran: words only, for the owner's help list.
  await recordHelpMisses(db, 'ask', helpMissesIn(parsed.value.messages));
  const trimmed = trimHistory(parsed.value.messages);
  const messages = withPreamble(trimmed.messages);
  const detail = await wantsDetail(db, userId);
  const aig = Deno.env.get('CF_AIG_TOKEN')?.trim();
  let rateLimited = false;
  let poolsFull = 0;
  const started = Date.now();
  const picked = parsed.value.tools.length ? await pickAskTools(db, parsed.value.messages, parsed.value.tools, disabled) : { tools: [], decision: null };
  const tools = picked.tools;
  // Decision 1 also judged whether the question needs careful reasoning; if so, and this person
  // may use the deep rows, try them first (normal rows stay behind as the fallback).
  const rows = await catalogRows(db);
  const escalated = !parsed.value.deep && shouldEscalate(picked.decision?.reasoning, rows, { tier: access.tier, slots });
  // A photo in the question: only models that can see (chat_vision rows).
  const vision = hasImages(parsed.value.messages);
  const candidates = routeFor(rows, 'chat', { tier: access.tier, slots, deep: parsed.value.deep || escalated, vision });
  if (vision && candidates.length === 0) {
    await db.rpc('ai_task_refund', { p_user: userId, p_task: 'chat' });
    return json(503, { ok: false, error: 'no_vision' });
  }

  for (const up of candidates) {
    // Shared daily allowance of this model (ai_pools); full means try the next one.
    if (!(await takePool(db, up.pool))) {
      poolsFull++;
      continue;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
    // A client that hangs up stops the upstream too.
    req.signal.addEventListener('abort', () => controller.abort());
    try {
      const res = await fetch(`${up.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${up.apiKey}`,
          'Content-Type': 'application/json',
          ...(aig ? { 'cf-aig-authorization': `Bearer ${aig}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: up.model,
          messages,
          ...(tools.length ? { tools, tool_choice: 'auto' } : {}),
          max_tokens: parsed.value.maxTokens,
          temperature: 0.3,
          stream: true,
          stream_options: { include_usage: true },
          ...(up.reasoningEffort ? { reasoning_effort: up.reasoningEffort } : {}),
        }),
      });
      clearTimeout(timer);
      if (res.ok && res.body) {
        // Tokens arrive in the stream's last chunk; record them as it closes, unchanged for the client.
        // A stopped answer is recorded too ('cancelled'), with the tokens that arrived before it stopped.
        const body = usageTap(res.body, async ({ status, model, input, output, cached, toolCalls, text }) => {
          await addPoolTokens(db, up.pool, input + output);
          const lastUser = contentText([...parsed.value.messages].reverse().find((m) => m.role === 'user')?.content);
          await recordTrace(db, {
            user_id: userId,
            surface: 'ask',
            meter: 'chat',
            status,
            model_row: up.row,
            pool: up.pool,
            model: model ?? up.model,
            input_tokens: input,
            output_tokens: output,
            cached_tokens: cached,
            latency_ms: Date.now() - started,
            tools_sent: parsed.value.tools.length,
            tools_kept: tools.length,
            tools_called: toolCalls,
            decision_ms: picked.decision?.latency_ms ?? null,
            decision_tokens: picked.decision?.input_tokens ?? null,
            trimmed_chars: trimmed.trimmedChars,
            detail: detail
              ? {
                  question: lastUser.slice(0, DETAIL_CHARS),
                  new_run: newRun,
                  // Steps already taken in this question (0 = first).
                  step: parsed.value.messages.slice(parsed.value.messages.map((m) => m.role).lastIndexOf('user')).filter((m) => m.role === 'assistant').length,
                  deep: parsed.value.deep,
                  escalated,
                  vision,
                  reasoning: picked.decision?.reasoning ?? null,
                  kept: picked.decision?.kept_names ?? null,
                  scores: picked.decision?.scores ?? null,
                  answer: text,
                }
              : null,
          });
          await recordUsage(db, {
            ...usage,
            status,
            model: model ?? up.model,
            provider: providerOf(up.baseUrl),
            input_tokens: input,
            output_tokens: output,
            latency_ms: Date.now() - started,
          });
        });
        const headers = sseHeaders(up.model);
        if (picked.decision) headers['x-incline-tools'] = `${picked.decision.kept}/${picked.decision.sent}`;
        if (escalated) headers['x-incline-escalated'] = up.row ?? 'deep';
        return new Response(body, { status: 200, headers });
      }
      if (res.status === 429) rateLimited = true;
      await res.body?.cancel();
      // The provider answered (even with an error), so it likely counted the request: the pool keeps it.
    } catch {
      clearTimeout(timer);
      // No reply reached us (network, connect timeout): most likely never counted, so give it back.
      await refundPool(db, up.pool);
      if (req.signal.aborted) break;
    }
  }

  // Nothing streamed: give the step back so an outage doesn't eat the day's quota.
  await db.rpc('ai_task_refund', { p_user: userId, p_task: 'chat' });
  await recordUsage(db, { ...usage, status: rateLimited || poolsFull ? 'busy' : 'error', latency_ms: Date.now() - started });
  // Every model's shared allowance is used up: "busy, try later", not "your limit".
  if (poolsFull > 0 && poolsFull === candidates.length) return json(503, { ok: false, error: 'busy', pools: 'full' });
  return rateLimited ? json(429, { ok: false, error: 'upstream_busy' }) : json(502, { ok: false, error: 'upstream_failed' });
});
