import { describe, expect, it } from 'vitest';

import { bestSet, displayE1rm } from '@/contracts/coaching/best-set';
import { estimated1RM } from '@/db/calc';

describe('bestSet', () => {
  it('picks the highest e1RM working set, not the heaviest', () => {
    const sets = [
      { weightKg: 100, reps: 3 },
      { weightKg: 90, reps: 8 },
      { weightKg: 110, reps: 1 },
    ];
    expect(bestSet(sets)).toBe(sets[1]);
  });

  it('ignores warm-ups, drops, failures and unfinished sets', () => {
    const sets = [
      { weightKg: 140, reps: 5, setType: 'warmup' },
      { weightKg: 60, reps: 5 },
      { weightKg: 150, reps: 5, setType: 'drop' },
      { weightKg: 160, reps: 5, completed: false },
    ];
    expect(bestSet(sets)).toBe(sets[1]);
  });

  it('breaks e1RM ties toward the heavier, then the earlier set', () => {
    const a = { weightKg: 90, reps: 3 };
    const b = { weightKg: 90, reps: 3 };
    expect(bestSet([a, b])).toBe(a);
  });

  it('takes most reps for bodyweight-only work and null for nothing', () => {
    const sets = [{ weightKg: 0, reps: 12 }, { weightKg: 0, reps: 15 }];
    expect(bestSet(sets)).toBe(sets[1]);
    expect(bestSet([{ weightKg: 50, reps: 5, setType: 'warmup' }])).toBeNull();
  });

  it('prefers a loaded set over a longer bodyweight one', () => {
    const sets = [{ weightKg: 0, reps: 20 }, { weightKg: 10, reps: 8 }];
    expect(bestSet(sets)).toBe(sets[1]);
  });
});

describe('displayE1rm', () => {
  it('matches the app estimate and stays blank where it means little', () => {
    expect(displayE1rm(100, 5)).toBe(estimated1RM(100, 5));
    expect(displayE1rm(100, 13)).toBeNull();
    expect(displayE1rm(0, 5)).toBeNull();
  });
});
