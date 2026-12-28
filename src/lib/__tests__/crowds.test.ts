import { describe, expect, it } from 'vitest';

import { comebackLoad, CROWD_PRESETS, crowdPreset, nextPlanOffer, roundLoadDown } from '@/contracts/plans/crowds';
import { BEGINNER_MAX_DAYS, DAYS_RANGE, MINUTES_RANGE } from '@/contracts/plans/plan-build';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 14);
const report = (done: number, due: number, changeKg: number | null = null) => ({
  final: true,
  adherence: { done, due, skipped: 0, moved: 0, missed: due - done, byPhase: [] },
  lifts: [{ key: 'a', name: 'Bench', startE1rm: 80, bestE1rm: 82, changeKg, changePct: null }],
});

describe('crowd presets', () => {
  it('stay inside the builder ranges', () => {
    for (const c of CROWD_PRESETS) {
      expect(c.days).toBeGreaterThanOrEqual(DAYS_RANGE[0]);
      expect(c.days).toBeLessThanOrEqual(c.experience === 'beginner' ? BEGINNER_MAX_DAYS : DAYS_RANGE[1]);
      expect(c.minutes).toBeGreaterThanOrEqual(MINUTES_RANGE[0]);
      expect(c.intent.length).toBeLessThanOrEqual(300);
    }
    expect(crowdPreset('time_poor')?.days).toBe(2);
    expect(crowdPreset('nope')).toBeNull();
  });
});

describe('comebackLoad', () => {
  it('lands on plates a pound lifter has, not on 2.5 kg steps shown in lb', () => {
    const lb = (kg: number) => Math.round((kg / 0.45359237) * 100) / 100;
    const back = (from: number, increment?: number) =>
      lb(comebackLoad(from * 0.45359237, NOW - 60 * DAY, NOW, 'imperial', increment).weightKg);
    expect(back(135)).toBe(120);
    expect(back(225)).toBe(200);
    expect(back(225, 10)).toBe(200);
    expect(back(50)).toBe(45);
    expect(back(20)).toBe(18);
  });

  it('keeps the weight under 4 weeks off', () => {
    expect(comebackLoad(100, NOW - 27 * DAY, NOW)).toEqual({ weightKg: 100, lighter: false });
  });
  it('starts ~10% lighter after 4+ weeks, rounded down to a loadable step', () => {
    expect(comebackLoad(100, NOW - 30 * DAY, NOW)).toEqual({ weightKg: 90, lighter: true });
    expect(comebackLoad(62.5, NOW - 60 * DAY, NOW)).toEqual({ weightKg: 55, lighter: true });
    expect(comebackLoad(12, NOW - 60 * DAY, NOW)).toEqual({ weightKg: 10.5, lighter: true });
  });
  it('leaves empty or unknown history alone', () => {
    expect(comebackLoad(0, NOW - 60 * DAY, NOW).lighter).toBe(false);
    expect(comebackLoad(50, null, NOW).lighter).toBe(false);
    expect(roundLoadDown(1)).toBe(1);
  });
});

describe('nextPlanOffer', () => {
  it('is null while the plan runs', () => {
    expect(nextPlanOffer({ ...report(5, 6), final: false })).toBeNull();
  });
  it('suggests fewer, shorter sessions when under half got done', () => {
    expect(nextPlanOffer(report(4, 12))).toMatchObject({ crowd: 'time_poor' });
  });
  it('offers run it again otherwise', () => {
    expect(nextPlanOffer(report(10, 12, 2.5))).toMatchObject({ crowd: null });
    expect(nextPlanOffer(report(10, 12, 2.5))!.text).toMatch(/keep building/);
  });
});
