/**
 * OpenAI-compatible upstreams for `ai-task`. Point AI_BASE_URL at a Cloudflare
 * AI Gateway URL (…/v1/<account>/<gateway>/groq) to get caching, logs and
 * provider switching with no app release; CF_AIG_TOKEN is sent when the
 * gateway requires auth. An optional fallback upstream is tried on failure.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Upstream {
  id: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort?: string;
}

export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function env(name: string): string | undefined {
  const v = Deno.env.get(name)?.trim();
  return v ? v : undefined;
}

/** The model answered, but not with JSON: worth one repair retry. */
export class NotJsonError extends Error {}

export function upstreams(): Upstream[] {
  const out: Upstream[] = [];
  const key = env('AI_API_KEY') ?? env('GROQ_API_KEY');
  if (key) {
    out.push({
      id: 'primary',
      baseUrl: (env('AI_BASE_URL') ?? 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      apiKey: key,
      model: env('AI_MODEL') ?? 'openai/gpt-oss-20b',
      reasoningEffort: env('AI_REASONING_EFFORT') ?? 'low',
    });
  }
  const fbKey = env('AI_FALLBACK_API_KEY');
  const fbUrl = env('AI_FALLBACK_BASE_URL');
  const fbModel = env('AI_FALLBACK_MODEL');
  if (fbKey && fbUrl && fbModel) {
    out.push({ id: 'fallback', baseUrl: fbUrl.replace(/\/+$/, ''), apiKey: fbKey, model: fbModel });
  }
  // Cloudflare Workers AI (OpenAI-compatible /ai/v1). The free 10K neurons a day are
  // shared by every model on the account; the `cf-workers` pool keeps us under them.
  const cfToken = env('CF_WORKERS_AI_TOKEN');
  const cfAccount = env('CF_ACCOUNT_ID');
  if (cfToken && cfAccount && /^[a-f0-9]{32}$/i.test(cfAccount)) {
    out.push({
      id: 'workers',
      baseUrl: `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1`,
      apiKey: cfToken,
      model: '@cf/openai/gpt-oss-120b',
      reasoningEffort: 'low',
    });
  }
  return out;
}

/** Model + token counts as the upstream reported them (OpenAI `usage` names). */
export interface UpstreamUsage {
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
}

/**
 * One JSON-mode completion. Throws UpstreamError on HTTP errors, Error
 * otherwise. `onUsage` fires once the model replied, even if the reply is
 * then rejected, so retries are counted too.
 */
export async function completeJson(
  up: Upstream,
  messages: ChatMessage[],
  timeoutMs: number,
  onUsage?: (usage: UpstreamUsage) => void,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${up.apiKey}`,
    'Content-Type': 'application/json',
  };
  const aig = env('CF_AIG_TOKEN');
  if (aig) headers['cf-aig-authorization'] = `Bearer ${aig}`;
  try {
    const res = await fetch(`${up.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: up.model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        ...(up.reasoningEffort ? { reasoning_effort: up.reasoningEffort } : {}),
        messages,
      }),
    });
    if (!res.ok) throw new UpstreamError(res.status, `${up.id} HTTP ${res.status}`);
    const data = await res.json();
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    onUsage?.({
      model: typeof data?.model === 'string' && data.model ? data.model : up.model,
      prompt_tokens: n(data?.usage?.prompt_tokens),
      completion_tokens: n(data?.usage?.completion_tokens),
    });
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error(`${up.id} empty completion`);
    try {
      return JSON.parse(content);
    } catch {
      throw new NotJsonError('reply was not JSON');
    }
  } finally {
    clearTimeout(timer);
  }
}
