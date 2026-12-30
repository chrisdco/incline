import { describe, expect, it } from 'vitest';

import { loadSteps, sanitizeWeightSteps, stepShown, stepSource } from '@/contracts/coaching/load-step';
import { nextSetTargets } from '@/contracts/coaching/set-targets';
import { comebackLoad } from '@/contracts/plans/crowds';
import { dropSetLoad } from '../plates';
import { suggestNextLoad } from '../overload';

const each = loadSteps({ unit: 'metric', dumbbell: 'each' });
const up = (kg: number, rule = each) => stepShown(kg, 'metric', 1, rule);
const down = (kg: number, rule = each) => stepShown(kg, 'metric', -1, rule);

describe('weight steps', () => {
  it('light dumbbells go up by 1 kg, heavier ones by 2.5', () => {
    expect([4, 5, 9, 10, 12.5].map((w) => up(w))).toEqual([5, 6, 10, 12.5, 15]);
  });

  it('comes back down the same way, never jumping over 10', () => {
    expect([12.5, 11, 10, 6, 1].map((w) => down(w))).toEqual([10, 10, 9, 5, 0]);
  });

  it('counts both dumbbells when that is what the weight means', () => {
    const total = loadSteps({ unit: 'metric', dumbbell: 'total' });
    expect([8, 18, 20].map((w) => up(w, total))).toEqual([10, 20, 22.5]);
  });

  it('leaves a barbell or machine as it was', () => {
    const bar = loadSteps({ unit: 'metric', dumbbell: null });
    expect(up(7.5, bar)).toBe(10);
    expect(stepSource(7.5, bar)).toBe('standard');
  });

  it('a rack that goes by 2.5 all the way down keeps 2.5', () => {
    const coarse = loadSteps({ unit: 'metric', dumbbell: 'each', seen: [7.5, 5] });
    expect(up(5, coarse)).toBe(7.5);
    // 7.5 beside a 6: this rack has the small ones too.
    expect(up(6, loadSteps({ unit: 'metric', dumbbell: 'each', seen: [7.5, 6] }))).toBe(7);
  });

  it('the person’s own step wins at every weight', () => {
    const own = loadSteps({ unit: 'metric', dumbbell: 'each', own: 2, gym: 5 });
    expect([up(8, own), up(12, own), up(30, own)]).toEqual([10, 14, 32]);
    expect(stepSource(12, own)).toBe('own');
  });

  it('pounds: 2.5 up to 20, then 5', () => {
    const lb = loadSteps({ unit: 'imperial', dumbbell: 'each' });
    expect([5, 17.5, 20].map((w) => stepShown(w, 'imperial', 1, lb))).toEqual([7.5, 20, 25]);
  });

  it('a lateral raise at 5 kg is asked for 6, and says so', () => {
    const s = suggestNextLoad({
      exerciseId: 1, exerciseName: 'Lateral raise', lastWorkingSets: [{ weight: 5, reps: 15 }, { weight: 5, reps: 15 }],
      targetRepsMin: 10, targetRepsMax: 15, targetSets: 2, unit: 'metric', increment: each,
    });
    expect(s.weight).toBe(6);
    expect(s.reasonText).toContain('add 1 kg');
  });

  it('tired, back from a break and drop sets land on weights the rack has', () => {
    const [t] = nextSetTargets({ last: [{ weightKg: 6, reps: 12 }], range: { min: 8, max: 12 }, sets: 1, unit: 'metric', increment: each, tired: true });
    expect(t?.weightKg).toBe(5);
    expect(comebackLoad(5, 0, 40 * 86_400_000, 'metric', each).weightKg).toBe(4);
    expect(dropSetLoad(8, 'metric', each)).toBe(6);
  });

  it('drops anything odd from a synced map', () => {
    expect(sanitizeWeightSteps({ 'catalog:1': 1, b: '2', c: -1, d: 900, '': 1 })).toEqual({ 'catalog:1': 1 });
    expect(sanitizeWeightSteps([1])).toEqual({});
  });
});
