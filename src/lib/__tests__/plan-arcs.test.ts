import { describe, expect, it } from 'vitest';

import { ARC_PRESETS, arcPreset, bandLine, bodyTrend, sanitizeStepsGoal, seasonName, shapeBodyTrend, stepsLine } from '@/contracts/plans/arcs';

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 1);
const series = (kg0: number, perWeek: number, days: number[]) => days.map((d) => ({ at: start + d * DAY, kg: kg0 + (perWeek * d) / 7 }));

describe('bodyTrend', () => {
  it('needs 3 weigh-ins over a week', () => {
    const t = bodyTrend('lose', series(80, -0.6, [0, 2]), start, start + 3 * DAY);
    expect(t.status).toBe('no_data');
    expect(t.weighIns).toBe(2);
  });

  it('calls a 0.75%/wk loss on track for a cut', () => {
    const t = bodyTrend('lose', series(80, -0.6, [0, 3, 7, 10, 14]), start, start + 14 * DAY);
    expect(t.status).toBe('on_track');
    expect(t.weeklyKg).toBeCloseTo(-0.6, 1);
  });

  it('flags gaining during a cut and losing too fast', () => {
    expect(bodyTrend('lose', series(80, 0.3, [0, 4, 8, 12]), start, start + 12 * DAY).status).toBe('wrong_way');
    expect(bodyTrend('lose', series(80, -1.5, [0, 4, 8, 12]), start, start + 12 * DAY).status).toBe('too_fast');
  });

  it('uses a recent weigh-in from before the plan as the baseline', () => {
    const entries = [{ at: start - 3 * DAY, kg: 70 }, ...series(70, 0.25, [4, 9, 14])];
    const t = bodyTrend('gain', entries, start, start + 14 * DAY);
    expect(t.startKg).toBe(70);
    expect(t.status).toBe('on_track');
  });
});

describe('arc presets and copy', () => {
  it('has the five arcs with a valid default length', () => {
    expect(ARC_PRESETS.map((a) => a.id)).toEqual(['build', 'cut', 'strong', 'season', 'comeback']);
    for (const a of ARC_PRESETS) expect(a.weekOptions).toContain(a.weeks);
    expect(arcPreset('cut')?.bodyGoal).toBe('lose');
    expect(arcPreset('nope')).toBeNull();
  });

  it('names the season by the start month', () => {
    expect(seasonName(new Date(2026, 11, 10).getTime())).toBe('Winter arc');
    expect(seasonName(new Date(2026, 5, 10).getTime())).toBe('Summer arc');
  });

  it('spells out ranges and steps', () => {
    expect(bandLine('gain')).toBe('+0.25% to +0.5% a week');
    expect(bandLine('lose')).toBe('−0.5% to −1% a week');
    expect(bandLine('maintain')).toBe('within ±0.25% a week');
    expect(stepsLine(9000, 8000)).toContain('done');
    expect(sanitizeStepsGoal(500)).toBeNull();
    expect(sanitizeStepsGoal('8000')).toBe(8000);
    const shaped = shapeBodyTrend('lose', bodyTrend('lose', [], start, start));
    expect(shaped.summary).toBe('Log a few weigh-ins');
  });
});
