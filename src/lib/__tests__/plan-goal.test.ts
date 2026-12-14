import { describe, expect, it } from 'vitest';

import { keyLiftProgress, normalizeLiftKey, planEndDay, sanitizeKeyLifts, shapePlanGoal, weeksUntil, type KeyLift } from '@/contracts/plans/plan-goal';
import { pickNextWorkout, planIsFinished, programWeek } from '@/contracts/plans/next-workout';

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 1);
const end = planEndDay(start, 8);

describe('sanitizeKeyLifts', () => {
  it('keeps at most three valid, unique lifts and clamps targets', () => {
    const raw = JSON.stringify([
      { key: 'catalog:seed:1', name: 'Squat', target: { kg: 140, reps: 1 } },
      { key: 'catalog:seed:1', name: 'dup' },
      { key: 'bad', name: 'x' },
      { key: 'custom:abc', name: 'Hip thrust', target: { kg: -5, reps: 3 } },
      { key: 'catalog:seed:2', name: 'Bench' },
      { key: 'catalog:seed:3', name: 'Fourth' },
    ]);
    const out = sanitizeKeyLifts(raw);
    expect(out.map((l) => l.key)).toEqual(['catalog:seed:1', 'custom:abc', 'catalog:seed:2']);
    expect(out[0]!.target).toEqual({ kg: 140, reps: 1 });
    expect(out[1]!.target).toBeUndefined();
  });

  it('returns [] for junk', () => {
    expect(sanitizeKeyLifts('not json')).toEqual([]);
    expect(sanitizeKeyLifts(null)).toEqual([]);
  });
});

describe('keyLiftProgress', () => {
  const lift: KeyLift = { key: 'catalog:seed:1', name: 'Squat', target: { kg: 120, reps: 1 } };

  it('is on track when the best e1RM follows the line', () => {
    const sets = [
      { at: start - 3 * DAY, weightKg: 100, reps: 1 },
      { at: start + 27 * DAY, weightKg: 110, reps: 1 },
    ];
    const p = keyLiftProgress(lift, sets, start, end, start + 28 * DAY);
    expect(p.startE1rm).toBe(100);
    expect(p.status).toBe('on_track');
  });

  it('is behind when nothing moved halfway through', () => {
    const sets = [
      { at: start - 3 * DAY, weightKg: 100, reps: 1 },
      { at: start + 27 * DAY, weightKg: 100, reps: 1 },
    ];
    expect(keyLiftProgress(lift, sets, start, end, start + 28 * DAY).status).toBe('behind');
  });

  it('reports reached, no target and no data', () => {
    expect(keyLiftProgress(lift, [{ at: start + DAY, weightKg: 125, reps: 1 }], start, end, start + 2 * DAY).status).toBe('reached');
    expect(keyLiftProgress({ ...lift, target: undefined }, [{ at: start + DAY, weightKg: 90, reps: 3 }], start, end, start + 2 * DAY).status).toBe('no_target');
    expect(keyLiftProgress(lift, [], start, end, start + DAY).status).toBe('no_data');
  });

  it('ignores sets after now', () => {
    const p = keyLiftProgress(lift, [{ at: start + 10 * DAY, weightKg: 130, reps: 1 }], start, end, start + 5 * DAY);
    expect(p.status).toBe('no_data');
  });
});

describe('plan dates', () => {
  it('ends on the last day and fits weeks to a date', () => {
    expect(planEndDay(start, 4)).toBe(start + 27 * DAY);
    expect(weeksUntil(start, start + 55 * DAY)).toBe(8);
    expect(weeksUntil(start, start)).toBe(1);
  });
});

describe('plan end and shapes', () => {
  it('holds the last week and marks the plan finished after its last day', () => {
    expect(programWeek(100, 127, 4)).toBe(4);
    expect(planIsFinished(100, 127, 4)).toBe(false);
    expect(planIsFinished(100, 128, 4)).toBe(true);
  });

  it('suggests instead of scheduling once the plan is over', () => {
    const pick = pickNextWorkout<number>({
      // Week 1 was trained (a week with nothing done would pause the plan instead).
      program: { name: 'Block', weeks: 1, startedDay: 0, slots: [{ week: 1, day: 1, routineId: 7 }], workouts: [{ day: 4, routineId: 7 }] },
      today: { day: 14, weekdayMon1: 1 },
      recent: [],
      fallbackRoutineId: 3,
      now: 0,
      alive: () => true,
    });
    expect(pick.source).toBe('suggested');
    expect(pick.program?.finished).toBe(true);
    expect(pick.routineId).toBe(3);
  });

  it('shapes goal and key lifts for tools, and normalizes legacy seed keys', () => {
    expect(normalizeLiftKey('catalog:seed_2')).toBe('catalog:seed:2');
    expect(shapePlanGoal(null, null, [])).toBeUndefined();
    const out = shapePlanGoal('strength', 'maintain', [{ key: 'catalog:seed:2', name: 'Squat', target: { kg: 120, reps: 1 } }]);
    expect(out?.goal).toBe('Get stronger');
    expect(out?.key_lifts?.[0]).toMatchObject({ name: 'Squat', target: '120 kg x 1' });
  });
});
