import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { isFlagDisabled } from '../contracts/ai/flags.ts';
import { decisionInput, parseNoulScores, pickTools, PICK_TOOLS_MIN, REASONING_KEY, REASONING_QUESTION, toolName, toolQuestions, toolsAlreadyCalled, type ModelRow } from '../contracts/ai/routing.ts';

/**
 * Catalog, shared pools and Decision 1 for the AI edge functions
 * (docs/decisions/AI-USAGE.md, "Models and pools"). Pool counters are
 * best-effort bookkeeping, not a lock: a failed read lets the call through,
 * because the provider's own 429 is the real backstop.
 */
const CACHE_TTL_MS = 60_000;

let catalog: { rows: ModelRow[] | null; at: number } | null = null;

export async function catalogRows(db: SupabaseClient): Promise<ModelRow[] | null> {
  if (catalog && Date.now() - catalog.at < CACHE_TTL_MS) return catalog.rows;
  const { data, error } = await db.from('ai_models').select('id, slot, model, uses, tools, priority, enabled, pool, tiers, reasoning_effort');
  const rows = error ? (catalog?.rows ?? null) : ((data ?? []) as ModelRow[]);
  catalog = { rows, at: Date.now() };
  return rows;
}

/** Takes one request from a pool; false when it is full (or above `maxShare` for automatic work). */
export async function takePool(db: SupabaseClient, pool: string | null, maxShare = 1): Promise<boolean> {
  if (!pool) return true;
  const { data, error } = await db.rpc('ai_pool_take', { p_pool: pool, p_max_share: maxShare });
  if (error) {
    console.error('ai pool take failed', error.message);
    return true;
  }
  return data === true;
}

/** Gives a request back when the provider never answered (HTTP error, timeout). */
export async function refundPool(db: SupabaseClient, pool: string | null): Promise<void> {
  if (!pool) return;
  const { error } = await db.rpc('ai_pool_refund', { p_pool: pool });
  if (error) console.error('ai pool refund failed', error.message);
}

export async function addPoolTokens(db: SupabaseClient, pool: string | null, tokens: number): Promise<void> {
  if (!pool || !(tokens > 0)) return;
  const { error } = await db.rpc('ai_pool_add_tokens', { p_pool: pool, p_tokens: Math.round(tokens) });
  if (error) console.error('ai pool tokens failed', error.message);
}

// ------------------------------------------------------------- Decision 1

export const DECISION_POOL = 'gemini-decision';
/** Kill switch for Ask's tool picking (ai_flags). */
export const DECISION_TOOLS_FLAG = 'decision:tools';
const DECISION_MODEL = 'gemini-decision-1';
const DECISION_TIMEOUT_MS = 2_500;

function env(name: string): string | undefined {
  const v = Deno.env.get(name)?.trim();
  return v ? v : undefined;
}

/** Decisions API endpoint and key: AI_DECISION_* or the Gemini fallback key on Google's host. */
export function decisionConfig(): { url: string; key: string } | null {
  const key = env('AI_DECISION_API_KEY') ?? env('AI_FALLBACK_API_KEY');
  const base = env('AI_DECISION_BASE_URL') ?? env('AI_FALLBACK_BASE_URL');
  if (!key || !base) return null;
  let origin: string;
  try {
    origin = new URL(base).origin;
  } catch {
    return null;
  }
  if (!origin.endsWith('generativelanguage.googleapis.com')) return null;
  return { url: `${origin}/v1beta/decisions`, key };
}

export type DecisionResult = { ok: true; answers: unknown; input_tokens: number; usage_keys: string[]; latency_ms: number } | { ok: false; status: number; error: string; latency_ms: number };

/** One Decisions API call (POST /v1beta/decisions). Zero output tokens by design. */
export async function decide(
  db: SupabaseClient,
  input: string,
  questions: Record<string, unknown>,
  timeoutMs = DECISION_TIMEOUT_MS,
): Promise<DecisionResult> {
  const started = Date.now();
  const cfg = decisionConfig();
  if (!cfg) return { ok: false, status: 0, error: 'not_configured', latency_ms: 0 };
  if (!(await takePool(db, DECISION_POOL))) return { ok: false, status: 429, error: 'pool_full', latency_ms: 0 };
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'x-goog-api-key': cfg.key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model: DECISION_MODEL, input, questions }),
    });
    if (!res.ok) {
      // Answered with an error: Google may still count it, so the pool keeps it.
      return { ok: false, status: res.status, error: (await res.text().catch(() => '')).slice(0, 300), latency_ms: Date.now() - started };
    }
    const body = (await res.json()) as { answers?: unknown; usage?: Record<string, unknown> };
    const u = body.usage ?? {};
    // Field names differ across Google APIs: take any input/prompt token count it reports.
    let input_tokens = 0;
    for (const [k, v] of Object.entries(u)) {
      if (/(input|prompt)/i.test(k) && /token/i.test(k) && !/cache/i.test(k) && Number.isFinite(Number(v))) input_tokens = Math.max(input_tokens, Number(v));
    }
    await addPoolTokens(db, DECISION_POOL, input_tokens);
    return { ok: true, answers: body, input_tokens, usage_keys: Object.keys(u), latency_ms: Date.now() - started };
  } catch (err) {
    await refundPool(db, DECISION_POOL);
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err), latency_ms: Date.now() - started };
  }
}

export interface ToolPick<T> {
  tools: T[];
  /** null when Decision 1 was not asked (few tools, switched off, no key) or failed. */
  decision: { sent: number; kept: number; latency_ms: number; input_tokens: number; scores: Record<string, number> | null; kept_names: string[]; reasoning: number | null } | null;
}

type Msg = { role: string; content: string | null; tool_calls?: unknown[] };

/**
 * Ask sends ~18 tool descriptions (~2.7K tokens) on every step. Decision 1
 * says which the latest message needs, so the chat model reads fewer and
 * the shared token pools last longer. Fails open to every tool.
 */
export async function pickAskTools<T>(db: SupabaseClient, messages: readonly Msg[], tools: readonly T[], disabled: readonly string[]): Promise<ToolPick<T>> {
  if (tools.length < PICK_TOOLS_MIN || isFlagDisabled(disabled, DECISION_TOOLS_FLAG)) return { tools: [...tools], decision: null };
  const input = decisionInput(messages);
  if (!input) return { tools: [...tools], decision: null };
  // One call answers both: which tools, and whether the question needs a stronger model.
  const res = await decide(db, input, { ...toolQuestions(tools), [REASONING_KEY]: REASONING_QUESTION });
  if (!res.ok) {
    if (res.error !== 'not_configured') console.error('decision tools failed', res.status, res.error);
    return { tools: [...tools], decision: null };
  }
  const scores = parseNoulScores(res.answers);
  const picked = pickTools(tools, scores, toolsAlreadyCalled(messages));
  return {
    tools: picked,
    decision: {
      sent: tools.length,
      kept: picked.length,
      latency_ms: res.latency_ms,
      input_tokens: res.input_tokens,
      scores,
      kept_names: picked.map(toolName),
      reasoning: scores?.[REASONING_KEY] ?? null,
    },
  };
}
