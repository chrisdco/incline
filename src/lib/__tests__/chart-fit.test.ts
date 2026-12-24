import { describe, expect, it } from 'vitest';

import { fitSpacing, spreadPoints } from '@/lib/chart-fit';

describe('fitSpacing', () => {
  it('puts the newest point at the right edge, however many there are', () => {
    // 292 is the room on a 412-wide phone; a 22 minimum showed only the oldest 14.
    for (const n of [2, 14, 15, 60, 365]) expect(fitSpacing(n, 292) * (n - 1)).toBeCloseTo(292);
  });
  it('has a spare value before layout', () => {
    expect(fitSpacing(1, 292)).toBe(40);
    expect(fitSpacing(10, 0)).toBe(40);
  });
});

describe('spreadPoints', () => {
  it('keeps short series whole', () => {
    expect(spreadPoints([1, 2, 3], 5)).toEqual([1, 2, 3]);
  });
  it('thins a long one without repeats, first and last kept', () => {
    const out = spreadPoints(Array.from({ length: 1500 }, (_, i) => i), 180);
    expect(out).toHaveLength(180);
    expect(new Set(out).size).toBe(180);
    expect([out[0], out[179]]).toEqual([0, 1499]);
  });
});
