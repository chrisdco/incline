import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import type { GetToken } from '@/sync/supabase-auth';
import type { LimitRequest, MeterId, QuotaInfo } from '@/contracts/ai/usage';

/**
 * The person's AI allowances and "request more" (supabase/functions/ai-usage,
 * docs/decisions/AI-USAGE.md). Server data, so it is fetched fresh when the
 * limits screen opens; nothing is cached on the device.
 */
export type MeterQuota = QuotaInfo & { label: string };
export interface MyUsage {
  /** Access tier (owner, friend, …); older servers leave it out. */
  tier?: string;
  multiplier: number;
  /** End of an active boost (ISO), else null. */
  boost_until: string | null;
  meters: MeterQuota[];
  request: LimitRequest | null;
}

export type UsageError = 'offline' | 'signed_out' | 'failed';
export const AI_USAGE_KEY = ['ai_usage_me'] as const;

function baseUrl(): string | null {
  if (!SUPABASE_URL || SUPABASE_URL === 'your_supabase_url' || !SUPABASE_ANON_KEY) return null;
  return `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/ai-usage`;
}

async function call<T>(getToken: GetToken, path: string, init: RequestInit = {}): Promise<{ ok: true; data: T } | { ok: false; error: UsageError }> {
  const base = baseUrl();
  if (!base) return { ok: false, error: 'failed' };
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
      headers: { Authorization: `Bearer ${jwt}`, apikey: SUPABASE_ANON_KEY!, 'Content-Type': 'application/json' },
    });
  } catch {
    return { ok: false, error: 'offline' };
  }
  if (res.status === 401) return { ok: false, error: 'signed_out' };
  if (!res.ok) return { ok: false, error: 'failed' };
  return { ok: true, data: (await res.json()) as T };
}

export async function fetchMyUsage(getToken: GetToken): Promise<MyUsage> {
  const res = await call<MyUsage>(getToken, '/me');
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

export async function requestMoreAi(
  getToken: GetToken,
  meter: MeterId,
  reason: string,
): Promise<{ ok: true; request: LimitRequest; existing: boolean } | { ok: false; error: UsageError }> {
  const res = await call<{ request: LimitRequest; existing?: boolean }>(getToken, '/request', {
    method: 'POST',
    body: JSON.stringify({ meter, reason }),
  });
  return res.ok ? { ok: true, request: res.data.request, existing: res.data.existing === true } : res;
}
