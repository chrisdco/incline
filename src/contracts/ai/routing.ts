/**
 * Model routing and shared daily pools (docs/decisions/AI-USAGE.md, "Models
 * and pools"). Pure, so vitest covers it and the edge functions (ai-chat,
 * ai-task) apply the same rules.
 *
 * - A **row** in `ai_models` says which model serves which use (`chat`,
 *   `chat_deep`, or a task meter like `narrate`), in priority order.
 * - A **pool** in `ai_pools` is one provider model's free daily allowance
 *   (requests and tokens), shared by every row, person and feature that uses
 *   that model. A full pool is skipped; when every pool is full the person
 *   sees "busy", never "your limit".
 * - Automatic work (workout notes) stops at AUTO_POOL_SHARE, so it can never
 *   take the last of a pool from someone who asked a question.
 *
 * - `chat_vision` rows answer a question that carries a photo (images.ts).
 */
import { contentText } from './images';

export type ModelUse = 'chat' | 'chat_deep' | 'chat_vision' | 'narrate' | 'template_edit' | 'plan_build' | 'plan_edit';

export interface ModelRow {
  id: string;
  /** primary = Groq, fallback = Gemini, workers = Cloudflare Workers AI (upstream.ts). */
  slot: 'primary' | 'fallback' | 'workers';
  model: string | null;
  uses: string[];
  tools: boolean;
  priority: number;
  enabled: boolean;
  /** `ai_pools.id`; null = not pooled (env-only setups). */
  pool?: string | null;
  /** Tiers allowed to use the row; null or empty = everyone. */
  tiers?: string[] | null;
  /** Sent as `reasoning_effort` when set; null = the slot default for env models, else omitted. */
  reasoning_effort?: string | null;
}

export interface SlotUpstream {
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort?: string;
}

export type RoutedUpstream = SlotUpstream & { row: string | null; pool: string | null };

/** Share of a pool automatic work may use; people asking get the rest. */
export const AUTO_POOL_SHARE = 0.7;

/** Rows for one use, in order, resolved against the slots that have keys. */
export function routeRows(rows: readonly ModelRow[] | null, use: ModelUse, opts: { tier: string; slots: readonly SlotUpstream[] }): RoutedUpstream[] {
  const bySlot = new Map(opts.slots.map((s) => [s.id, s]));
  const chatUse = use === 'chat' || use === 'chat_deep' || use === 'chat_vision';
  const wantsTools = chatUse;
  return (rows ?? [])
    .filter(
      (r) =>
        r.enabled &&
        (r.uses.includes(use) || (!chatUse && r.uses.includes('task'))) &&
        (!wantsTools || r.tools) &&
        bySlot.has(r.slot) &&
        (!r.tiers?.length || r.tiers.includes(opts.tier)),
    )
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
    .map((r) => {
      const s = bySlot.get(r.slot)!;
      const reasoning = r.reasoning_effort ?? (r.model ? undefined : s.reasoningEffort);
      return { id: r.id, baseUrl: s.baseUrl, apiKey: s.apiKey, model: r.model ?? s.model, ...(reasoning ? { reasoningEffort: reasoning } : {}), row: r.id, pool: r.pool ?? null };
    });
}

/**
 * The upstreams to try for a request, best first. `deep` (owner's "think
 * harder") puts the `chat_deep` rows first and keeps normal chat behind them,
 * so a spent deep pool still answers. No usable row falls back to the env
 * slots, so the catalog can never become an outage.
 */
export function routeFor(
  rows: readonly ModelRow[] | null,
  use: ModelUse,
  opts: { tier: string; slots: readonly SlotUpstream[]; deep?: boolean; vision?: boolean },
): RoutedUpstream[] {
  // A photo needs a model that can see: only vision rows, and no env fallback (it would fail or ignore the photo).
  if (opts.vision && (use === 'chat' || use === 'chat_vision')) return routeRows(rows, 'chat_vision', opts);
  const main = routeRows(rows, use, opts);
  const picked = opts.deep && use === 'chat' ? [...routeRows(rows, 'chat_deep', opts), ...main] : main;
  return picked.length ? picked : opts.slots.map((s) => ({ ...s, row: null, pool: null }));
}

// ------------------------------------------------------------- pools

export interface PoolStatus {
  pool: string;
  rpd: number | null;
  tpd: number | null;
  requests: number;
  tokens: number;
  enabled: boolean;
}

/** 0..1, the fuller of requests and tokens; null caps count as empty. */
export function poolShare(p: Pick<PoolStatus, 'rpd' | 'tpd' | 'requests' | 'tokens'>): number {
  const r = p.rpd && p.rpd > 0 ? p.requests / p.rpd : 0;
  const t = p.tpd && p.tpd > 0 ? p.tokens / p.tpd : 0;
  return Math.min(1, Math.max(0, r, t));
}

// ------------------------------------------------------------- Ask tool picking (Decision 1)

/** Below this many tools, picking costs more than it saves. */
export const PICK_TOOLS_MIN = 7;
/** Keep a tool when Decision 1 gives it at least this probability. Low on purpose: a missing tool hurts more than a spare one. */
export const PICK_TOOL_THRESHOLD = 0.2;
/** Every run keeps these, so the model can always check units and goals. */
export const ALWAYS_TOOLS: readonly string[] = ['get_profile'];

type WireTool = { type?: string; function?: { name?: string; description?: string } };
type WireMsg = { role: string; content: unknown; tool_calls?: unknown[] };

export function toolName(t: unknown): string {
  return String((t as WireTool | null)?.function?.name ?? '');
}

/** One yes/no question per tool, keyed by tool name. */
export function toolQuestions(tools: readonly unknown[]): Record<string, { type: 'noul'; instructions: string }> {
  const out: Record<string, { type: 'noul'; instructions: string }> = {};
  for (const t of tools) {
    const name = toolName(t);
    if (!name) continue;
    const desc = String((t as WireTool).function?.description ?? '')
      .split(/(?<=\.)\s/)[0]
      ?.slice(0, 240);
    out[name] = {
      type: 'noul',
      instructions: `Would a fitness assistant need the tool "${name}" (${desc}) to answer the user's latest message well?`,
    };
  }
  return out;
}

/** The text Decision 1 judges: the latest user message, with the previous reply for context. Never tool data. */
export function decisionInput(messages: readonly WireMsg[], maxChars = 2_000): string | null {
  let user: string | null = null;
  let before: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (user === null && m.role === 'user' && contentText(m.content)) {
      user = contentText(m.content);
      for (let j = i - 1; j >= 0; j--) {
        const p = messages[j]!;
        if (p.role === 'assistant' && typeof p.content === 'string' && p.content) {
          before = p.content;
          break;
        }
        if (p.role === 'user') break;
      }
      break;
    }
  }
  if (!user) return null;
  const text = before ? `Assistant said: ${before.slice(0, maxChars / 2)}\n\nUser asks: ${user}` : `User asks: ${user}`;
  return text.slice(0, maxChars);
}

/** Tools the conversation already called: never dropped mid-run. */
export function toolsAlreadyCalled(messages: readonly WireMsg[]): Set<string> {
  const used = new Set<string>();
  for (const m of messages) {
    for (const c of m.tool_calls ?? []) {
      const n = (c as { function?: { name?: unknown } } | null)?.function?.name;
      if (typeof n === 'string') used.add(n);
    }
  }
  return used;
}

/**
 * The tools to send. Fails open: no scores, or a pick so small it looks like
 * a misread, sends every tool. Order is kept, so prompts stay cache-friendly.
 */
export function pickTools<T>(tools: readonly T[], scores: Record<string, number> | null, keep: ReadonlySet<string>): T[] {
  if (!scores) return [...tools];
  const kept = tools.filter((t) => {
    const n = toolName(t);
    return keep.has(n) || ALWAYS_TOOLS.includes(n) || (scores[n] ?? 1) >= PICK_TOOL_THRESHOLD;
  });
  return kept.length ? kept : [...tools];
}

/** Probabilities from a Decisions API reply ({ answers: { key: { noul } } }); anything odd is null (fail open). */
export function parseNoulScores(body: unknown): Record<string, number> | null {
  const answers = (body as { answers?: Record<string, unknown> } | null)?.answers;
  if (!answers || typeof answers !== 'object') return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(answers)) {
    const a = v as { noul?: unknown; probability?: unknown } | number | null;
    const p = typeof a === 'number' ? a : Number((a as { noul?: unknown })?.noul ?? (a as { probability?: unknown })?.probability);
    if (Number.isFinite(p)) out[k] = Math.min(1, Math.max(0, p));
  }
  return Object.keys(out).length ? out : null;
}

// ------------------------------------------------------------- history trimming

/** Old tool results longer than this are cut; the model can call the tool again. */
export const TRIM_TOOL_RESULT_CHARS = 1_200;
export const TRIM_NOTE = '… (older result trimmed; call the tool again if you need all of it)';

/**
 * Ask resends the whole conversation every step, so a long chat pays for every
 * earlier tool result again. Results from *earlier questions* (before the
 * latest user message) are cut to TRIM_TOOL_RESULT_CHARS; the current
 * question's results stay whole. Order and roles never change, so tool-call
 * pairing stays valid and prompt prefixes stay cacheable within a question.
 */
export function trimHistory<M extends WireMsg>(messages: readonly M[], maxChars = TRIM_TOOL_RESULT_CHARS): { messages: M[]; trimmedChars: number } {
  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user') {
      lastUser = i;
      break;
    }
  }
  let trimmedChars = 0;
  const out = messages.map((m, i) => {
    if (i >= lastUser || m.role !== 'tool' || typeof m.content !== 'string' || m.content.length <= maxChars + TRIM_NOTE.length) return m;
    trimmedChars += m.content.length - maxChars;
    return { ...m, content: m.content.slice(0, maxChars) + TRIM_NOTE };
  });
  return { messages: out, trimmedChars };
}

/** Tool names the model asked for in one streamed step (OpenAI SSE deltas). */
export function toolCallNames(deltas: readonly unknown[]): string[] {
  const names = new Set<string>();
  for (const d of deltas) {
    for (const c of ((d as { tool_calls?: unknown[] } | null)?.tool_calls ?? []) as Array<{ function?: { name?: unknown } }>) {
      if (typeof c?.function?.name === 'string' && c.function.name) names.add(c.function.name);
    }
  }
  return [...names];
}

// ------------------------------------------------------------- model escalation (Decision 1)

/** Extra Decision 1 question asked in the same call as the tool pick (no extra request). */
export const REASONING_KEY = 'needs_deep_reasoning';
export const REASONING_QUESTION = {
  type: 'noul' as const,
  instructions:
    "Does answering the user's latest message well need careful multi-step reasoning (planning a training block, weighing trade-offs across several weeks of data, diagnosing a stall), rather than a lookup or a short reply?",
};
/** Score at or above which Ask moves to the stronger model when the person may use one. */
export const ESCALATE_AT = 0.8;

/**
 * Whether this question should go to the `chat_deep` rows even though the
 * person didn't ask to think harder. Only when a deep row exists for their
 * tier; the deep route keeps the normal rows behind it, so a full or failing
 * deep model still answers, and when every model fails Ask stops with "busy".
 */
export function shouldEscalate(score: number | null | undefined, rows: readonly ModelRow[] | null, opts: { tier: string; slots: readonly SlotUpstream[] }): boolean {
  if (score == null || !(score >= ESCALATE_AT)) return false;
  return routeRows(rows, 'chat_deep', opts).length > 0;
}
