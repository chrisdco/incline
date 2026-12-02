import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import {
  APP_VERSION_HEADER,
  quotaOf,
  usageEvent,
  type MeterId,
  type Price,
  type QuotaInfo,
  type RateRow,
  type UsageEvent,
} from '../contracts/ai/usage.ts';

/**
 * Usage recording and quota details shared by ai-chat, ai-task and
 * incline-mcp (docs/decisions/AI-USAGE.md). Recording is best effort: a
 * failure is logged and never fails or slows the AI answer beyond one RPC.
 */

const PRICE_TTL_MS = 5 * 60_000;
let prices: { map: Map<string, Price>; at: number } | null = null;

async function priceMap(db: SupabaseClient): Promise<Map<string, Price>> {
  if (prices && Date.now() - prices.at < PRICE_TTL_MS) return prices.map;
  const { data, error } = await db.from('ai_prices').select('model, input_usd_per_mtok, output_usd_per_mtok');
  const map = error
    ? (prices?.map ?? new Map())
    : new Map(
        (data ?? []).map((r: { model: string; input_usd_per_mtok: number | string; output_usd_per_mtok: number | string }) => [
          r.model,
          { input_usd_per_mtok: Number(r.input_usd_per_mtok), output_usd_per_mtok: Number(r.output_usd_per_mtok) },
        ]),
      );
  prices = { map, at: Date.now() };
  return map;
}

/** Host of an upstream base URL ("api.groq.com"): names the provider, carries no data. */
export function providerOf(baseUrl: string | null | undefined): string | null {
  if (!baseUrl) return null;
  try {
    return new URL(baseUrl).host;
  } catch {
    return null;
  }
}

export { APP_VERSION_HEADER };

export type UsageInput = Omit<UsageEvent, 'trigger' | 'cost_micros' | 'app_version' | 'input_tokens' | 'output_tokens' | 'latency_ms' | 'new_run' | 'model' | 'provider'> & {
  model?: string | null;
  provider?: string | null;
  input_tokens?: number;
  output_tokens?: number;
  latency_ms?: number;
  new_run?: boolean;
  req?: Request;
};

export async function recordUsage(db: SupabaseClient, input: UsageInput): Promise<void> {
  try {
    const { req, ...e } = input;
    const price = e.model ? (await priceMap(db)).get(e.model) : undefined;
    const event = usageEvent({
      ...e,
      model: e.model ?? null,
      provider: e.provider ?? null,
      input_tokens: e.input_tokens ?? 0,
      output_tokens: e.output_tokens ?? 0,
      latency_ms: e.latency_ms ?? 0,
      new_run: e.new_run ?? true,
      app_version: req?.headers.get(APP_VERSION_HEADER) ?? null,
      price,
    });
    const { error } = await db.rpc('ai_usage_record', { p: event });
    if (error) console.error('ai usage record failed', error.message);
  } catch (err) {
    console.error('ai usage record failed', err instanceof Error ? err.message : err);
  }
}

/** Used / limit / reset for one meter, read after a refused call (one row). */
export async function quotaFor(db: SupabaseClient, userId: string, meter: MeterId, limit: number): Promise<QuotaInfo> {
  const { data } = await db
    .from('ai_task_rate')
    .select('count, window_start, limit_value')
    .eq('user_id', userId)
    .eq('task', meter)
    .maybeSingle();
  return quotaOf(meter, (data as RateRow) ?? null, limit);
}

export type TapEnd = {
  status: 'ok' | 'cancelled';
  model: string | null;
  input: number;
  output: number;
  /** Prompt tokens the provider served from its cache (0 when it doesn't say). */
  cached: number;
  /** Tool names the model asked for in this step. */
  toolCalls: string[];
  /** The step's text, up to TAP_TEXT_CHARS, for traces. */
  text: string;
};

const TAP_TEXT_CHARS = 2_000;

/**
 * Passes an OpenAI-style SSE body through unchanged and pulls the last
 * `usage` object out of it. `onDone` runs exactly once: 'ok' when the stream
 * ends, 'cancelled' when the person stops the answer (the client goes away)
 * or the upstream breaks mid-stream, with whatever usage had arrived by then.
 */
export function usageTap(body: ReadableStream<Uint8Array>, onDone: (u: TapEnd) => Promise<void> | void): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let tail = '';
  let model: string | null = null;
  let input = 0;
  let output = 0;
  let cached = 0;
  let text = '';
  const toolCalls = new Set<string>();
  let done = false;
  const scan = (line: string) => {
    if (!line.startsWith('data:') || line.includes('[DONE]')) return;
    try {
      const chunk = JSON.parse(line.slice(5).trim()) as {
        model?: string;
        usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | null;
        choices?: Array<{ delta?: { content?: string | null; tool_calls?: Array<{ function?: { name?: string } }> } }>;
      };
      if (chunk.usage) {
        input = Number(chunk.usage.prompt_tokens) || input;
        output = Number(chunk.usage.completion_tokens) || output;
        cached = Number(chunk.usage.prompt_tokens_details?.cached_tokens) || cached;
      }
      const delta = chunk.choices?.[0]?.delta;
      if (delta?.content && text.length < TAP_TEXT_CHARS) text = (text + delta.content).slice(0, TAP_TEXT_CHARS);
      for (const c of delta?.tool_calls ?? []) if (c?.function?.name) toolCalls.add(c.function.name);
      if (typeof chunk.model === 'string' && chunk.model) model = chunk.model;
    } catch {
      // Not JSON: not ours to fix.
    }
  };
  const finish = async (status: TapEnd['status']) => {
    if (done) return;
    done = true;
    scan(tail);
    tail = '';
    await onDone({ status, model, input, output, cached, toolCalls: [...toolCalls], text });
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let r: ReadableStreamReadResult<Uint8Array>;
      try {
        r = await reader.read();
      } catch (err) {
        await finish('cancelled');
        controller.error(err);
        return;
      }
      if (r.done) {
        await finish('ok');
        controller.close();
        return;
      }
      controller.enqueue(r.value);
      tail += decoder.decode(r.value, { stream: true });
      const lines = tail.split(/\r?\n/);
      tail = lines.pop() ?? '';
      for (const l of lines) scan(l);
      // A pathological line without newlines must not grow forever.
      if (tail.length > 64_000) tail = '';
    },
    async cancel(reason) {
      await finish('cancelled');
      await reader.cancel(reason).catch(() => {});
    },
  });
}
