import { describe, expect, it } from 'vitest';

import { cleanProps, EVENT_NAMES, FEEDBACK_KINDS, isEventName, isFeedbackKind } from '@/contracts/telemetry/events';

describe('telemetry events contract', () => {
  it('cuts strings to 60 chars and clamps non-finite numbers', () => {
    const p = cleanProps('search_no_pick', { query: `  ${'x'.repeat(100)}  `, results: Number.NaN, surface: 'picker' });
    expect(p.query).toHaveLength(60);
    expect(p.results).toBe(0);
    expect(p.surface).toBe('picker');
  });

  it('drops values that are not string, number or boolean', () => {
    const p = cleanProps('plan_adjust', { op: 'skip', extra: { nested: 1 } } as never) as Record<string, unknown>;
    expect(p).toEqual({ op: 'skip' });
  });

  it('knows its names and kinds', () => {
    expect(EVENT_NAMES.every(isEventName)).toBe(true);
    expect(isEventName('anything')).toBe(false);
    expect(FEEDBACK_KINDS.map((k) => k.kind).every(isFeedbackKind)).toBe(true);
  });
});
