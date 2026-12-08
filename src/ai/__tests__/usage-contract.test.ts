import { describe, expect, it } from 'vitest';

import {
  AI_METERS,
  cleanAppVersion,
  dailyLimitOf,
  estimateCostMicros,
  formatUsd,
  limitReachedText,
  parseLimitRequest,
  parseQuota,
  quotaOf,
  resetsInText,
  usageEvent,
  usageFlags,
  type UserUsage,
} from '@/contracts/ai/usage';
import { chatErrorFromStatus } from '@/contracts/ai/runtime/openai-compat';

const NOW = Date.parse('2026-12-01T12:00:00Z');

describe('meters', () => {
  it('has unique ids and keeps today\'s base limits', () => {
    expect(new Set(AI_METERS.map((m) => m.id)).size).toBe(AI_METERS.length);
    expect(dailyLimitOf('chat')).toBe(100);
    expect(dailyLimitOf('mcp')).toBe(300);
  });

  it('marks only app-started work as auto', () => {
    expect(AI_METERS.filter((m) => m.trigger === 'auto').map((m) => m.id)).toEqual(['narrate']);
  });
});

describe('quotaOf', () => {
  it('uses the fallback before the first call', () => {
    expect(quotaOf('chat', null, 150, NOW)).toEqual({ meter: 'chat', limit: 150, used: 0, resetsAt: null });
  });

  it('prefers the limit the server enforced and caps used at it', () => {
    const q = quotaOf('chat', { count: 160, window_start: '2026-12-01T10:00:00Z', limit_value: 150 }, 75, NOW);
    expect(q.limit).toBe(150);
    expect(q.used).toBe(150);
    expect(q.resetsAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('treats an expired window as unused', () => {
    expect(quotaOf('chat', { count: 9, window_start: '2026-11-29T10:00:00Z' }, 150, NOW).used).toBe(0);
  });
});

describe('quota body', () => {
  const body = JSON.stringify({ ok: false, error: 'rate_limited', quota: { meter: 'chat', limit: 150, used: 150, resetsAt: '2026-12-01T15:00:00Z' } });

  it('round-trips through parseQuota and reads as a reset time', () => {
    const q = parseQuota(body);
    expect(q?.meter).toBe('chat');
    expect(limitReachedText(q!, NOW)).toBe("You've used today's Ask allowance. It resets in about 3 hours.");
  });

  it('rejects junk', () => {
    expect(parseQuota('nope')).toBeNull();
    expect(parseQuota({ quota: { meter: 'x', limit: 1, used: 1 } })).toBeNull();
  });

  it('maps a gateway 429 with quota to `quota`, a provider 429 to `rate_limited`', () => {
    expect(chatErrorFromStatus(429, body).code).toBe('quota');
    expect(chatErrorFromStatus(429, '{"error":"rate_limited"}').code).toBe('rate_limited');
    // Every shared pool spent: busy, never "your limit".
    expect(chatErrorFromStatus(503, '{"error":"busy","pools":"full"}').code).toBe('rate_limited');
    expect(chatErrorFromStatus(503, '{"error":"disabled"}').code).toBe('disabled');
  });

  it('says minutes, hours or soon', () => {
    expect(resetsInText(null, NOW)).toBe('soon');
    expect(resetsInText('2026-12-01T12:20:00Z', NOW)).toBe('in about 20 minutes');
    expect(resetsInText('2026-12-01T13:00:00Z', NOW)).toBe('in about an hour');
  });
});

describe('requests', () => {
  it('needs a known meter and trims the reason', () => {
    expect(parseLimitRequest({ meter: 'nope' })).toEqual({ ok: false, error: 'unknown_meter' });
    expect(parseLimitRequest({ meter: 'chat', reason: '  ' })).toEqual({ ok: true, meter: 'chat', reason: null });
    const long = parseLimitRequest({ meter: 'chat', reason: 'x'.repeat(400) });
    expect(long.ok && long.reason?.length).toBe(280);
  });
});

describe('recording', () => {
  it('estimates cost in micro-dollars and formats it', () => {
    expect(estimateCostMicros(1_000_000, 0, { input_usd_per_mtok: 0.075, output_usd_per_mtok: 0.3 })).toBe(75_000);
    expect(estimateCostMicros(10, 10, null)).toBe(0);
    expect(formatUsd(100_000)).toBe('$0.10');
    expect(formatUsd(120)).toBe('$0.0001');
  });

  it('keeps only plain versions', () => {
    expect(cleanAppVersion('1.4.0')).toBe('1.4.0');
    expect(cleanAppVersion('1.4.0-beta.2')).toBe('1.4.0-beta.2');
    expect(cleanAppVersion('Mozilla/5.0')).toBeNull();
  });

  it('derives the trigger from the meter and clamps numbers', () => {
    const e = usageEvent({
      user_id: 'u',
      surface: 'task',
      meter: 'narrate',
      status: 'ok',
      model: 'm',
      provider: null,
      input_tokens: -5,
      output_tokens: 10.4,
      latency_ms: Number.NaN,
      new_run: true,
      app_version: 'x',
    });
    expect(e.trigger).toBe('auto');
    expect([e.input_tokens, e.output_tokens, e.latency_ms, e.app_version]).toEqual([0, 10, 0, null]);
  });
});

describe('usageFlags', () => {
  const base: UserUsage = {
    user_id: 'u',
    label: null,
    tier: 'friend',
    requests: 0,
    runs: 0,
    chat_requests: 0,
    auto_requests: 0,
    errors: 0,
    busy: 0,
    quota_hits: 0,
    input_tokens: 0,
    output_tokens: 0,
    cost_micros: 0,
    near_limit_days: 0,
  };

  it('is quiet for ordinary use', () => {
    expect(usageFlags({ ...base, requests: 40, runs: 16, chat_requests: 30 })).toEqual([]);
  });

  it('flags app-started traffic, failures, long Ask runs, hammering and near-limit days', () => {
    expect(usageFlags({ ...base, requests: 30, runs: 30, auto_requests: 25 })).toContain('app_heavy');
    expect(usageFlags({ ...base, requests: 10, runs: 10, errors: 3 })).toContain('errors');
    expect(usageFlags({ ...base, requests: 40, runs: 2, chat_requests: 40 })).toContain('long_runs');
    expect(usageFlags({ ...base, busy: 5 })).toContain('busy');
    expect(usageFlags({ ...base, near_limit_days: 3 })).toContain('near_limit');
  });
});
