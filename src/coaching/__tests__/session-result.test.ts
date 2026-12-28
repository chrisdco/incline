import { describe, expect, it } from 'vitest';

import { bestRecord, isShortSession } from '../session-result';
import { buildPostSessionInsights } from '../insights';

describe('bestRecord', () => {
  const bench = { weight: 77.5, reps: 8, estimated1RM: 98, previous: { weight: 77.5, reps: 6 } };
  const row = { weight: 100, reps: 5, estimated1RM: 117, previous: { weight: 100, reps: 4 } };
  const first = { weight: 200, reps: 5, estimated1RM: 233, previous: null };
  it('leads with the biggest step up, not the heaviest or a first time', () => {
    expect(bestRecord([first, row, bench])).toBe(bench);
    expect(bestRecord([first])).toBe(first);
    expect(bestRecord([])).toBeNull();
  });
});

describe('short sessions', () => {
  it('needs a real gap to last time', () => {
    expect(isShortSession(1, 18)).toBe(true);
    expect(isShortSession(14, 18)).toBe(false);
    expect(isShortSession(1, 3)).toBe(false);
  });
  it('says it is saved and skips the comparison', () => {
    const lines = buildPostSessionInsights({ prCount: 0, volumeDeltaPct: -95, suggestions: [], shortSession: { sets: 1, lastSets: 18 } });
    expect(lines.map((l) => l.text)).toEqual(['Short session, saved. 1 set, 18 last time.']);
  });
});
