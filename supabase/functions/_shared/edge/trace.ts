import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Per-call telemetry rows (supabase/ai-trace.sql). Light rows for everyone;
 * `detail` (question, Decision 1 scores, answer preview) only for accounts
 * with account_access.ai_trace on. Never throws: telemetry can't break a call.
 */
export interface TraceRow {
  user_id: string;
  surface: 'ask' | 'task' | 'probe';
  meter: string;
  status: string;
  model_row?: string | null;
  pool?: string | null;
  model?: string | null;
  input_tokens?: number;
  output_tokens?: number;
  cached_tokens?: number;
  latency_ms?: number;
  tools_sent?: number | null;
  tools_kept?: number | null;
  tools_called?: string[] | null;
  decision_ms?: number | null;
  decision_tokens?: number | null;
  trimmed_chars?: number;
  detail?: Record<string, unknown> | null;
}

export const DETAIL_CHARS = 2_000;

const traceOn = new Map<string, { on: boolean; at: number }>();

/** Whether this account keeps detailed traces (cached for a minute). */
export async function wantsDetail(db: SupabaseClient, userId: string): Promise<boolean> {
  const hit = traceOn.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.on;
  const { data, error } = await db.from('account_access').select('ai_trace').eq('user_id', userId).maybeSingle();
  const on = !error && (data as { ai_trace?: boolean } | null)?.ai_trace === true;
  traceOn.set(userId, { on, at: Date.now() });
  return on;
}

export async function recordTrace(db: SupabaseClient, row: TraceRow): Promise<void> {
  try {
    const clamp = (n: number | undefined) => (Number.isFinite(n) && (n as number) > 0 ? Math.round(n as number) : 0);
    const { error } = await db.from('ai_trace').insert({
      ...row,
      input_tokens: clamp(row.input_tokens),
      output_tokens: clamp(row.output_tokens),
      cached_tokens: clamp(row.cached_tokens),
      latency_ms: clamp(row.latency_ms),
      trimmed_chars: clamp(row.trimmed_chars),
    });
    if (error) console.error('ai trace failed', error.message);
  } catch (err) {
    console.error('ai trace failed', err instanceof Error ? err.message : err);
  }
}
