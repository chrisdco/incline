/**
 * AI usage, limits and the owner's usage dashboard (docs/decisions/AI-USAGE.md).
 * One source for every surface: edge functions enforce and record with these,
 * the app and web show the same numbers and copy.
 */
import type { FeatureKey } from '../access/features';

export type MeterId = 'chat' | 'narrate' | 'template_edit' | 'plan_build' | 'plan_edit' | 'mcp';
/** Who started the call. Decided by the server from the meter, never claimed by a client. */
export type Trigger = 'user' | 'auto';
export type UsageSurface = 'ask' | 'task' | 'mcp';

export interface Meter {
  id: MeterId;
  label: string;
  feature: FeatureKey;
  /** Base allowance per 24 h, before the tier multiplier. */
  daily: number;
  trigger: Trigger;
}

/**
 * Tune limits here; tiers multiply them (ACCESS.md), integrity may lower them
 * (ABUSE.md). Sized for 5-10 people sharing free provider pools
 * (routing.ts): `chat` counts model steps (a question is 2-4), so 100 is
 * about 30 questions. The pools, not these, are the real ceiling.
 */
export const AI_METERS: readonly Meter[] = [
  { id: 'chat', label: 'Ask', feature: 'ai.ask', daily: 100, trigger: 'user' },
  { id: 'narrate', label: 'Workout notes', feature: 'ai.narrate', daily: 15, trigger: 'auto' },
  { id: 'template_edit', label: 'Routine changes', feature: 'ai.plans', daily: 10, trigger: 'user' },
  { id: 'plan_build', label: 'Plan building', feature: 'ai.plans', daily: 3, trigger: 'user' },
  { id: 'plan_edit', label: 'Plan changes', feature: 'ai.plans', daily: 10, trigger: 'user' },
  // Claude reading Incline through MCP: database reads, no model call of ours.
  { id: 'mcp', label: 'Claude and other AI apps', feature: 'mcp', daily: 300, trigger: 'user' },
];

/** The app sends its version in this header; the server keeps it only if it is a plain semver. */
export const APP_VERSION_HEADER = 'x-incline-app';

/** Quotas are a rolling 24 h window from the first call (ai_task_consume). */
export const QUOTA_WINDOW_SECONDS = 24 * 60 * 60;

export function meterOf(id: string): Meter | undefined {
  return AI_METERS.find((m) => m.id === id);
}

export function isMeterId(value: unknown): value is MeterId {
  return typeof value === 'string' && AI_METERS.some((m) => m.id === value);
}

export function dailyLimitOf(id: MeterId): number {
  return meterOf(id)?.daily ?? 1;
}

export function triggerOf(id: string): Trigger {
  return meterOf(id)?.trigger ?? 'user';
}

// ---------------------------------------------------------------- quota

export interface QuotaInfo {
  meter: MeterId;
  limit: number;
  used: number;
  /** ISO time the window ends; null when no window is open (nothing used yet). */
  resetsAt: string | null;
}

/** A row of ai_task_rate (null: never used). */
export type RateRow = { count: number; window_start: string; limit_value?: number | null } | null;

/** What a person has used of one meter right now. `fallbackLimit` applies before the first call. */
export function quotaOf(meter: MeterId, row: RateRow, fallbackLimit: number, now = Date.now()): QuotaInfo {
  const limit = row?.limit_value && row.limit_value > 0 ? row.limit_value : fallbackLimit;
  if (!row) return { meter, limit, used: 0, resetsAt: null };
  const end = Date.parse(row.window_start) + QUOTA_WINDOW_SECONDS * 1000;
  if (!Number.isFinite(end) || end <= now) return { meter, limit, used: 0, resetsAt: null };
  // Refused calls still count up the row; never show more than the limit.
  return { meter, limit, used: Math.min(Math.max(0, row.count), limit), resetsAt: new Date(end).toISOString() };
}

/** The `quota` object of a 429 body, or null. Accepts a parsed body or raw text. */
export function parseQuota(body: unknown): QuotaInfo | null {
  let v = body;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  const q = (v as { quota?: unknown } | null)?.quota as Record<string, unknown> | undefined;
  if (!q || typeof q !== 'object' || !isMeterId(q.meter)) return null;
  const limit = Number(q.limit);
  const used = Number(q.used);
  if (!Number.isFinite(limit) || !Number.isFinite(used)) return null;
  return { meter: q.meter, limit, used, resetsAt: typeof q.resetsAt === 'string' ? q.resetsAt : null };
}

/** "in about 3 hours" / "in a few minutes" / "soon"; no clock time, so no timezone guesswork. */
export function resetsInText(resetsAt: string | null, now = Date.now()): string {
  if (!resetsAt) return 'soon';
  const mins = Math.round((Date.parse(resetsAt) - now) / 60_000);
  if (!Number.isFinite(mins) || mins <= 1) return 'in a minute';
  if (mins < 50) return `in about ${mins} minutes`;
  const hours = Math.round(mins / 60);
  return hours <= 1 ? 'in about an hour' : `in about ${hours} hours`;
}

export function limitReachedText(q: QuotaInfo, now = Date.now()): string {
  const label = meterOf(q.meter)?.label ?? 'AI';
  return `You've used today's ${label} allowance. It resets ${resetsInText(q.resetsAt, now)}.`;
}

/** 0..1 for a bar. */
export function usedShare(q: Pick<QuotaInfo, 'used' | 'limit'>): number {
  return q.limit > 0 ? Math.min(1, Math.max(0, q.used / q.limit)) : 0;
}

/** Share at which the inbox heads-up fires (ai_task_consume in supabase/ai-usage.sql). */
export const NEAR_LIMIT_SHARE = 0.8;

/**
 * "8% used". People see the share, not the raw allowance: limits are still
 * being tuned per model and tier (AI-USAGE.md), and the owner dashboard
 * keeps the counts.
 */
export function usedText(q: Pick<QuotaInfo, 'used' | 'limit'>): string {
  return `${Math.round(usedShare(q) * 100)}% used`;
}

/** "Boosted to ×3 until 9 Dec", or null when no boost is running. */
export function boostText(multiplier: number, until: string | null | undefined, locale?: string): string | null {
  return until ? `Boosted to ×${multiplier} ${boostUntilText(until, locale)}` : null;
}

// ---------------------------------------------------------------- request more

export const REQUEST_REASON_MAX = 280;
export type LimitRequestStatus = 'pending' | 'approved' | 'denied';
/** What the owner can grant: the account's ai_multiplier. */
export const GRANT_MULTIPLIERS = [2, 3, 5] as const;

/** How long a grant lasts. null: permanent (raises the account's own multiplier). */
export const GRANT_DAYS = [1, 7, 30, null] as const;
export type GrantDays = (typeof GRANT_DAYS)[number];

export function isGrantDays(value: unknown): value is GrantDays {
  return GRANT_DAYS.includes(value as never);
}

export function grantDaysLabel(days: GrantDays): string {
  return days === null ? 'Permanent' : days === 1 ? '1 day' : `${days} days`;
}

/** "until 9 Dec" for a boost's end; the date only, in the reader's locale. */
export function boostUntilText(until: string, locale?: string): string {
  return `until ${new Date(until).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`;
}

/** Owner/staff "give boost" body: { user_id, multiplier, days } or { user_id, clear: true }. */
export function parseBoost(
  body: unknown,
): { ok: true; userId: string; clear: true } | { ok: true; userId: string; clear: false; multiplier: (typeof GRANT_MULTIPLIERS)[number]; days: GrantDays } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const userId = typeof b.user_id === 'string' ? b.user_id.trim() : '';
  if (!/^[A-Za-z0-9_:-]{3,100}$/.test(userId)) return { ok: false, error: 'bad_user' };
  if (b.clear === true) return { ok: true, userId, clear: true };
  if (!isGrantMultiplier(b.multiplier)) return { ok: false, error: 'bad_multiplier' };
  const days = b.days === undefined ? null : b.days;
  if (!isGrantDays(days)) return { ok: false, error: 'bad_days' };
  return { ok: true, userId, clear: false, multiplier: b.multiplier, days };
}

export interface LimitRequest {
  id: string;
  meter: MeterId;
  reason: string | null;
  status: LimitRequestStatus;
  created_at: string;
  resolved_at: string | null;
  granted_multiplier: number | null;
  /** End of a temporary grant; null when permanent or not approved. */
  granted_until?: string | null;
}

export function parseLimitRequest(body: unknown): { ok: true; meter: MeterId; reason: string | null } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isMeterId(b.meter)) return { ok: false, error: 'unknown_meter' };
  const raw = typeof b.reason === 'string' ? b.reason.trim() : '';
  return { ok: true, meter: b.meter, reason: raw ? raw.slice(0, REQUEST_REASON_MAX) : null };
}

export function isGrantMultiplier(value: unknown): value is (typeof GRANT_MULTIPLIERS)[number] {
  return GRANT_MULTIPLIERS.includes(value as never);
}

export function requestStatusText(r: Pick<LimitRequest, 'status' | 'granted_multiplier' | 'granted_until'>): string {
  if (r.status === 'pending') return 'Request sent. You will get more once it is approved.';
  if (r.status === 'approved') {
    const until = r.granted_until ? ` ${boostUntilText(r.granted_until)}` : '';
    return `Approved: your limits are ×${r.granted_multiplier ?? 1}${until}.`;
  }
  return 'Your last request was not approved.';
}

// ---------------------------------------------------------------- recording

/** 'cancelled': the person stopped the answer, or the stream broke part way; tokens are what arrived. */
export type UsageStatus = 'ok' | 'cached' | 'error' | 'quota' | 'busy' | 'cancelled';

/** One request as recorded in ai_usage (never content: see AI-USAGE.md Privacy). */
export interface UsageEvent {
  user_id: string;
  surface: UsageSurface;
  meter: MeterId;
  trigger: Trigger;
  status: UsageStatus;
  model: string | null;
  provider: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_micros: number;
  latency_ms: number;
  /** First step of an Ask question (or any non-chat call). */
  new_run: boolean;
  app_version: string | null;
}

export type Price = { input_usd_per_mtok: number; output_usd_per_mtok: number };

/** Micro-dollars (1e-6 USD), so sums stay integers. 0 when the model has no price. */
export function estimateCostMicros(inputTokens: number, outputTokens: number, price: Price | null | undefined): number {
  if (!price) return 0;
  const usd = (inputTokens * price.input_usd_per_mtok + outputTokens * price.output_usd_per_mtok) / 1_000_000;
  return Math.max(0, Math.round(usd * 1_000_000));
}

/** "$0.0123" style; tiny amounts stay visible. */
export function formatUsd(micros: number): string {
  const usd = micros / 1_000_000;
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

/** Only `1.2.3` or `1.2.3-beta.4`; anything else is dropped rather than stored. */
export function cleanAppVersion(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}(-[\w.]{1,16})?$/.test(value) ? value : null;
}

export function usageEvent(e: Omit<UsageEvent, 'trigger' | 'cost_micros'> & { price?: Price | null }): UsageEvent {
  const { price, ...rest } = e;
  const clamp = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
  return {
    ...rest,
    trigger: triggerOf(e.meter),
    input_tokens: clamp(e.input_tokens),
    output_tokens: clamp(e.output_tokens),
    latency_ms: clamp(e.latency_ms),
    cost_micros: estimateCostMicros(clamp(e.input_tokens), clamp(e.output_tokens), price),
    model: e.model ? e.model.slice(0, 120) : null,
    provider: e.provider ? e.provider.slice(0, 60) : null,
    app_version: cleanAppVersion(e.app_version),
  };
}

// ---------------------------------------------------------------- dashboard

/** Per-user totals over the dashboard window (from ai_usage_admin). */
export interface UserUsage {
  user_id: string;
  label: string | null;
  tier: string | null;
  /** Active boost, if any (null once it ends). */
  boost_multiplier?: number | null;
  boost_until?: string | null;
  requests: number;
  runs: number;
  chat_requests: number;
  auto_requests: number;
  errors: number;
  busy: number;
  quota_hits: number;
  input_tokens: number;
  output_tokens: number;
  cost_micros: number;
  /** Days on which any meter reached ≥ 80 % of its limit. */
  near_limit_days: number;
}

export type UsageFlag = 'app_heavy' | 'errors' | 'long_runs' | 'busy' | 'near_limit';

export const FLAG_COPY: Record<UsageFlag, string> = {
  app_heavy: 'Mostly started by the app, not the person',
  errors: 'More than 1 in 5 calls failed',
  long_runs: 'Ask questions take many steps (possible tool loop)',
  busy: 'Many burst or busy refusals',
  near_limit: 'Often near the limit',
};

export function usageFlags(u: UserUsage): UsageFlag[] {
  const out: UsageFlag[] = [];
  if (u.requests >= 20 && u.auto_requests / u.requests > 0.6) out.push('app_heavy');
  if (u.requests >= 10 && u.errors / u.requests > 0.2) out.push('errors');
  const askRuns = Math.max(1, u.runs - (u.requests - u.chat_requests));
  if (u.chat_requests >= 12 && u.chat_requests / askRuns > 6) out.push('long_runs');
  if (u.busy >= 5) out.push('busy');
  if (u.near_limit_days >= 3) out.push('near_limit');
  return out;
}

export function shortUserLabel(u: Pick<UserUsage, 'user_id' | 'label'>): string {
  return u.label?.trim() || `…${u.user_id.slice(-6)}`;
}
