import { describe, expect, it } from 'vitest';

import { lightSets, planSuggestions, stallContext, type AdaptInput } from '@/contracts/plans/plan-adapt';
import { sanitizeAdjustments, withDismissed, withLight } from '@/contracts/plans/plan-shift';

const phases = [1, 2, 3, 4, 5].map((w) => ({ week: w, phase: (w === 5 ? 'deload' : w === 4 ? 'peak' : w === 1 ? 'base' : 'build') as 'base' | 'build' | 'peak' | 'deload' }));
const day = (key: string, status: 'done' | 'today' | 'upcoming') => ({ date: 0, week: 2, day: 1, status, key, movedFrom: null, planned: 'Push', did: null });

const base = (over: Partial<AdaptInput['overview']> = {}, rest: Partial<AdaptInput> = {}): AdaptInput => ({
  overview: {
    week: 2,
    phase: 'build',
    phases,
    started: true,
    finished: false,
    weekStart: 0,
    today: { date: 0, status: 'session', planned: 'Push', did: null, key: '2026-12-14#1', movedFrom: null },
    thisWeek: [day('2026-12-14#0', 'done'), day('2026-12-14#1', 'today'), day('2026-12-14#2', 'upcoming')],
    ...over,
  },
  adjust: null,
  stalls: [],
  readiness: null,
  ...rest,
});

const fatigue = [{ name: 'Bench', cause: 'fatigue_program' }, { name: 'Squat', cause: 'fatigue_program' }];

describe('planSuggestions', () => {
  it('suggests a lighter week for program-wide fatigue, for the sessions still to do', () => {
    const [s] = planSuggestions(base({}, { stalls: fatigue }));
    expect(s).toMatchObject({ kind: 'light_week', id: 'light_week:2026-12-14', light: ['2026-12-14#1', '2026-12-14#2'] });
    expect(s!.body).toMatch(/^Bench and Squat stalled together/);
  });

  it('says hold when the deload is next week', () => {
    const [s] = planSuggestions(base({ week: 4, phase: 'peak' }, { stalls: fatigue }));
    expect(s).toMatchObject({ kind: 'hold_for_deload', light: null });
  });

  it('ignores a single lift stalling on its own', () => {
    expect(planSuggestions(base({}, { stalls: [{ name: 'Bench', cause: 'fatigue_lift' }] }))).toEqual([]);
  });

  it('offers a lighter session when checked in tired, not on a rest day', () => {
    expect(planSuggestions(base({}, { readiness: 'tired' }))[0]).toMatchObject({ kind: 'light_today', light: ['2026-12-14#1'] });
    expect(planSuggestions(base({ today: { date: 0, status: 'rest', planned: null, did: null, key: null, movedFrom: null } }, { readiness: 'tired' }))).toEqual([]);
  });

  it('drops dismissed and already-applied suggestions', () => {
    let a = sanitizeAdjustments({ skips: [], postpones: [] });
    a = withDismissed(a, 'light_today:2026-12-14#1');
    expect(planSuggestions(base({}, { readiness: 'tired', adjust: a }))).toEqual([]);
    const applied = withLight(sanitizeAdjustments({}), ['2026-12-14#1', '2026-12-14#2'], true);
    expect(planSuggestions(base({}, { stalls: fatigue, adjust: applied }))).toEqual([]);
  });

  it('nothing before the start or after the end', () => {
    expect(planSuggestions(base({ started: false }, { readiness: 'tired', stalls: fatigue }))).toEqual([]);
    expect(planSuggestions(base({ finished: true }, { readiness: 'tired', stalls: fatigue }))).toEqual([]);
  });
});

describe('adjustments round-trip and helpers', () => {
  it('keeps light and dismissed through sanitize, drops junk', () => {
    const a = sanitizeAdjustments({ skips: [], postpones: [], light: ['2026-12-14#1', 'bad', 3], dismissed: ['x'] });
    expect(a.light).toEqual(['2026-12-14#1']);
    expect(a.dismissed).toEqual(['x']);
    expect(withLight(a, ['2026-12-14#1'], false).light).toBeUndefined();
  });

  it('halves sets, rounding up, never zero', () => {
    expect([1, 2, 3, 4, 5].map(lightSets)).toEqual([1, 1, 2, 2, 3]);
  });

  it('gives stall context in peak and before a deload only', () => {
    expect(stallContext('peak', 4, phases)).toMatch(/close to the deload/);
    expect(stallContext('build', 2, phases)).toBeNull();
    expect(stallContext('deload', 5, phases)).toMatch(/Deload week/);
  });
});
