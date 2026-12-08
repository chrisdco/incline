"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { GRANT_DAYS, GRANT_MULTIPLIERS, isMeterId, parseBoost, type LimitRequest, type QuotaInfo, type UsageFlag, type UserUsage } from "../../../src/contracts/ai/usage";

/**
 * AI limits and the owner's usage dashboard on the web: the same ai-usage
 * edge function the phone calls (docs/decisions/AI-USAGE.md), with the
 * user's Clerk session as the Bearer token. Owner/staff checks happen in the
 * edge function; a 404 there is a 404 here.
 */
export type MeterQuota = QuotaInfo & { label: string };
export interface MyUsage {
  multiplier: number;
  /** End of an active boost (ISO), else null. */
  boost_until: string | null;
  meters: MeterQuota[];
  request: LimitRequest | null;
}

export interface AdminDay {
  day: string;
  requests: number;
  runs: number;
  input_tokens: number;
  output_tokens: number;
  cost_micros: number;
  errors: number;
  quota_hits: number;
  auto_requests: number;
  users: number;
}
export interface AdminModel {
  model: string | null;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cost_micros: number;
  avg_latency_ms: number | null;
}
export interface AdminMeter {
  surface: string;
  meter: string;
  trigger: string;
  requests: number;
  cost_micros: number;
  errors: number | null;
  cached: number | null;
  quota_hits: number | null;
}
export interface AdminToday {
  user_id: string;
  label: string | null;
  meter: string;
  used: number;
  limit: number | null;
  resets_at: string;
}
export interface AdminRequest {
  id: string;
  user_id: string;
  label: string | null;
  tier: string | null;
  meter: string;
  reason: string | null;
  used: number | null;
  limit_value: number | null;
  status: "pending" | "approved" | "denied";
  granted_multiplier: number | null;
  granted_until: string | null;
  created_at: string;
  resolved_at: string | null;
  ai_multiplier: number | null;
}
export interface AdminPool {
  pool: string;
  provider: string;
  model: string;
  rpd: number | null;
  tpd: number | null;
  requests: number;
  tokens: number;
  enabled: boolean;
}
export interface AdminUsage {
  days: number;
  by_day: AdminDay[];
  by_model: AdminModel[];
  by_meter: AdminMeter[];
  by_user: UserUsage[];
  today: AdminToday[];
  requests: AdminRequest[];
  flags: Record<string, UsageFlag[]>;
  /** Today's use of each shared model pool (ai_pools). */
  pools?: AdminPool[];
}

function baseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!url) throw new Error("Supabase env vars are missing");
  return `${url}/functions/v1/ai-usage`;
}

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const { userId, getToken } = await auth();
  if (!userId) return { status: 401, body: null };
  const token = await getToken();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !anon) return { status: 401, body: null };
  try {
    const res = await fetch(`${baseUrl()}${path}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, body: null };
  }
}

export async function getMyUsage(): Promise<MyUsage | null> {
  const res = await call("/me");
  return res.status === 200 && res.body ? (res.body as unknown as MyUsage) : null;
}

export type RequestResult = { ok: true; existing: boolean } | { ok: false; error: string };

export async function requestMoreAction(meter: string, reason: string): Promise<RequestResult> {
  if (!isMeterId(meter)) return { ok: false, error: "Unknown AI feature." };
  const res = await call("/request", { method: "POST", body: JSON.stringify({ meter, reason: String(reason ?? "") }) });
  revalidatePath("/ai-limits");
  if (res.status === 200) return { ok: true, existing: res.body?.existing === true };
  return { ok: false, error: "Couldn't send the request. Try again." };
}

/** null: not owner/staff (the page shows 404). */
export async function getAdminUsage(days: number): Promise<AdminUsage | "forbidden" | null> {
  const res = await call(`/admin?days=${Math.min(90, Math.max(1, Math.floor(days) || 14))}`);
  if (res.status === 404 || res.status === 401) return "forbidden";
  return res.status === 200 && res.body ? (res.body as unknown as AdminUsage) : null;
}

const Resolve = z.object({
  id: z.uuid(),
  action: z.enum(["approve", "deny"]),
  multiplier: z.union([z.literal(GRANT_MULTIPLIERS[0]), z.literal(GRANT_MULTIPLIERS[1]), z.literal(GRANT_MULTIPLIERS[2])]).optional(),
  days: z.union([z.literal(GRANT_DAYS[0]), z.literal(GRANT_DAYS[1]), z.literal(GRANT_DAYS[2]), z.null()]).optional(),
});

export async function resolveRequestAction(input: { id: string; action: "approve" | "deny"; multiplier?: number; days?: number | null }): Promise<{ ok: boolean; error?: string }> {
  const parsed = Resolve.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id, ...body } = parsed.data;
  const res = await call(`/admin/requests/${id}`, { method: "POST", body: JSON.stringify(body) });
  revalidatePath("/admin/usage");
  if (res.status === 200) return { ok: true };
  if (res.status === 409) return { ok: false, error: "Already handled." };
  return { ok: false, error: "Couldn't update the request." };
}

/** Give, extend or end a boost for one person (owner/staff; checked by the edge function). */
export async function giveBoostAction(input: { user_id: string; multiplier?: number; days?: number | null; clear?: boolean }): Promise<{ ok: boolean; error?: string }> {
  const parsed = parseBoost(input);
  if (!parsed.ok) return { ok: false, error: "Invalid boost." };
  const body = parsed.clear ? { user_id: parsed.userId, clear: true } : { user_id: parsed.userId, multiplier: parsed.multiplier, days: parsed.days };
  const res = await call("/admin/boost", { method: "POST", body: JSON.stringify(body) });
  revalidatePath("/admin/usage");
  return res.status === 200 ? { ok: true } : { ok: false, error: "Couldn't save the boost." };
}

export interface ProviderCheck {
  slot: string;
  /** What the row serves: chat, plan_build, narrate… */
  uses?: string[];
  provider: string | null;
  model: string;
  ok: boolean;
  status: number;
  latency_ms: number;
  tool_call?: boolean;
  text?: boolean;
  usage?: boolean;
  error?: string;
  models: string[] | null;
}

/** One live test call per configured provider, plus the models each one lists. Costs a few tokens. */
export async function testProvidersAction(): Promise<ProviderCheck[] | null> {
  const res = await call("/admin/providers");
  return res.status === 200 && Array.isArray(res.body?.providers) ? (res.body.providers as ProviderCheck[]) : null;
}

/** One row of ai_trace_summary: how model calls went, per day and model. */
export interface TraceRow {
  day: string;
  surface: string;
  meter: string;
  model: string;
  calls: number;
  ok_calls: number;
  avg_input: number;
  avg_output: number;
  cached_share: number | null;
  avg_tools_sent: number | null;
  avg_tools_kept: number | null;
  picked_no_tool: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  trimmed_chars: number;
}

export async function getTraceSummary(days: number): Promise<TraceRow[] | null> {
  const res = await call(`/admin/trace?days=${days}`);
  return res.status === 200 && Array.isArray(res.body?.rows) ? (res.body.rows as TraceRow[]) : null;
}

/** One row of ai_help_miss_summary: help-question words nothing answered. */
export interface HelpMissRow {
  words: string;
  misses: number;
  surfaces: string[];
  last_seen: string;
}

export async function getHelpMisses(days: number): Promise<HelpMissRow[] | null> {
  const res = await call(`/admin/help-misses?days=${days}`);
  return res.status === 200 && Array.isArray(res.body?.rows) ? (res.body.rows as HelpMissRow[]) : null;
}

/** Eval runs (docs/decisions/AI-EVALS.md): what web /admin/evals shows. */
export interface EvalRunRow {
  id: string;
  created_at: string;
  suite: string;
  surface: string;
  model: string;
  provider: string;
  prompt_version: string | null;
  git_sha: string | null;
  trials: number;
  cases: number;
  passed: number;
  pass_rate: number;
  pass_k: Record<string, number | null> | null;
  by_category: Record<string, string> | null;
  failures: Record<string, number> | null;
  avg_input_tokens: number | null;
  avg_output_tokens: number | null;
  avg_tool_calls: number | null;
  p50_latency_ms: number | null;
  grounded_share: number | null;
  guard_hits: number | null;
  is_baseline: boolean;
  note: string | null;
}
export interface EvalResultRow {
  case_id: string;
  category: string;
  trial: number;
  ok: boolean;
  failure: string | null;
  detail: string | null;
  calls: { name: string; args: string; error?: boolean }[] | null;
  answer: string | null;
  steps: number | null;
  ungrounded: string[] | null;
  kept: string[] | null;
}
export interface EvalFlipRow {
  case_id: string;
  category: string;
  before: number | null;
  after: number;
  change: "regressed" | "fixed" | "same" | "new";
}
export interface EvalRunDetail {
  run: EvalRunRow;
  against: EvalRunRow | null;
  flips: EvalFlipRow[];
  results: EvalResultRow[];
}
export interface EvalCandidate {
  created_at: string;
  signal: string;
  question: string | null;
  answer: string | null;
  tools_called: string[] | null;
  model: string | null;
  status: string;
}

export async function getEvalRuns(days: number): Promise<EvalRunRow[] | "forbidden" | null> {
  const res = await call(`/admin/eval-runs?days=${days}`);
  if (res.status === 404) return "forbidden";
  return res.status === 200 && Array.isArray(res.body?.runs) ? (res.body.runs as EvalRunRow[]) : null;
}

const RUN_ID = /^[0-9a-f-]{36}$/i;

export async function getEvalRun(id: string): Promise<EvalRunDetail | null> {
  if (!RUN_ID.test(id)) return null;
  const res = await call(`/admin/eval-runs/${id}`);
  return res.status === 200 && res.body?.run ? (res.body as unknown as EvalRunDetail) : null;
}

export async function getEvalCandidates(days: number): Promise<EvalCandidate[] | null> {
  const res = await call(`/admin/eval-candidates?days=${days}`);
  return res.status === 200 && Array.isArray(res.body?.rows) ? (res.body.rows as EvalCandidate[]) : null;
}

export async function setEvalBaselineAction(id: string): Promise<void> {
  if (!RUN_ID.test(id)) return;
  await call(`/admin/eval-runs/${id}/baseline`, { method: "POST", body: "{}" });
  revalidatePath("/admin/evals");
}
