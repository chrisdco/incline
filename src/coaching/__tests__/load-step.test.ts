import { describe, expect, it } from 'vitest';

import { loadSteps, sanitizeWeightSteps, stepShown } from '@/contracts/coaching/load-step';
import { nextSetTargets } from '@/contracts/coaching/set-targets';
import { comebackLoad } from '@/contracts/plans/crowds';
import { dropSetLoad } from '../plates';
import { suggestNextLoad } from '../overload';

const up = (kg: number, rule = loadSteps({})) => stepShown(kg, 'metric', 1, rule);
const down = (kg: number, rule = loadSteps({})) => stepShown(kg, 'metric', -1, rule);

describe('weight steps', () => {
  it('goes by 2.5 kg at every weight, light or heavy', () => {
    expect([5, 10, 12.5, 60].map((w) => up(w))).toEqual([7.5, 12.5, 15, 62.5]);
    expect([12.5, 5, 2.5, 1].map((w) => down(w))).toEqual([10, 2.5, 0, 0]);
  });

  it('4 kg goes to 5, not 7.5', () => {
    expect(up(4)).toBe(5);
    expect(down(6)).toBe(5);
    // Half a kilo is no step.
    expect(up(77)).toBe(80);
  });

  it('the person’s own step wins at every weight', () => {
    const own = loadSteps({ own: 1, gym: 5 });
    expect([up(5, own), up(30, own), down(6, own)]).toEqual([6, 31, 5]);
    expect(own.source).toBe('own');
  });

  it('the gym’s plates come next', () => {
    expect(up(60, loadSteps({ gym: 5 }))).toBe(65);
  });

  it('pounds go by 5', () => {
    expect([10, 100].map((w) => stepShown(w, 'imperial', 1, loadSteps({})))).toEqual([15, 105]);
  });

  it('a lateral raise with its own 1 kg step is asked for 6, and says so', () => {
    const s = suggestNextLoad({
      exerciseId: 1, exerciseName: 'Lateral raise', lastWorkingSets: [{ weight: 5, reps: 15 }, { weight: 5, reps: 15 }],
      targetRepsMin: 10, targetRepsMax: 15, targetSets: 2, unit: 'metric', increment: loadSteps({ own: 1 }),
    });
    expect(s.weight).toBe(6);
    expect(s.reasonText).toContain('add 1 kg');
  });

  it('tired, back from a break and drop sets follow the person’s own step', () => {
    const own = loadSteps({ own: 1 });
    const [t] = nextSetTargets({ last: [{ weightKg: 6, reps: 12 }], range: { min: 8, max: 12 }, sets: 1, unit: 'metric', increment: own, tired: true });
    expect(t?.weightKg).toBe(5);
    expect(comebackLoad(5, 0, 40 * 86_400_000, 'metric', own).weightKg).toBe(4);
    expect(dropSetLoad(8, 'metric', own)).toBe(6);
  });

  it('drops anything odd from a synced map', () => {
    expect(sanitizeWeightSteps({ 'catalog:1': 1, b: '2', c: -1, d: 900, '': 1 })).toEqual({ 'catalog:1': 1 });
    expect(sanitizeWeightSteps([1])).toEqual({});
  });
});
