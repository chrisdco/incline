import { describe, expect, it } from 'vitest';

import { shouldStartRestAfterComplete } from '@/lib/superset-rest';

describe('shouldStartRestAfterComplete', () => {
  it('starts rest for solo sets', () => {
    const sets = [
      { id: 1, exerciseId: 10, setIndex: 0, completed: true, supersetGroup: null },
    ];
    expect(shouldStartRestAfterComplete(sets, 1)).toEqual({ start: true, kind: 'set' });
  });

  it('waits until the full superset round is complete', () => {
    const sets = [
      { id: 1, exerciseId: 10, setIndex: 0, completed: true, supersetGroup: 1 },
      { id: 2, exerciseId: 11, setIndex: 0, completed: false, supersetGroup: 1 },
    ];
    expect(shouldStartRestAfterComplete(sets, 1)).toEqual({ start: false, kind: 'superset' });

    const after = sets.map((s) => (s.id === 2 ? { ...s, completed: true } : s));
    expect(shouldStartRestAfterComplete(after, 2)).toEqual({ start: true, kind: 'superset' });
  });

  it('swapped twice, then back to the first: the rounds go on counting', () => {
    const row = (id: number, exerciseId: number, setIndex: number, completed: boolean) => ({
      id, exerciseId, setIndex, completed, supersetGroup: 1,
    });
    // 10 did round 1, 12 round 2, and 10 is back for rounds 3 and 4; 11 did two rounds.
    const sets = [
      row(1, 10, 0, true), row(5, 12, 0, true), row(6, 10, 1, true), row(7, 10, 2, false),
      row(2, 11, 0, true), row(3, 11, 1, true), row(4, 11, 2, false), row(8, 11, 3, false),
    ];
    const replaced = { 12: 10, 10: 12 };
    expect(shouldStartRestAfterComplete(sets, 6, replaced).start).toBe(false);
    const after = sets.map((s) => (s.id === 4 ? { ...s, completed: true } : s));
    expect(shouldStartRestAfterComplete(after, 4, replaced).start).toBe(true);
  });
});
