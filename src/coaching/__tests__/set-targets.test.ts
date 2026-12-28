import { describe, expect, it } from 'vitest';

import { detectSetFatigue } from '@/coaching/fatigue';
import { allTimeLeaderboard, foldRecords } from '@/coaching/pr';
import { sessionsWithoutImprovement } from '@/contracts/coaching/progression';
import { nextSetTargets, targetAt, usualRepRange, type DoneSet, type TargetInput } from '@/contracts/coaching/set-targets';
import { longestBreakDays, shapePersonalRecords, type NormSet } from '@/contracts/mcp/shape';

/** Made-up sets shaped like real training patterns (TRAINING-RULES.md). */
const DAY = 86_400_000;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const s = (weightKg: number, reps: number, extra: Partial<DoneSet> = {}): DoneSet => ({ weightKg, reps, ...extra });
const aim = (last: DoneSet[], opts: Partial<TargetInput> = {}) =>
  nextSetTargets({ last, range: { min: 4, max: 8 }, sets: last.length, unit: 'metric', ...opts }).map((t) => `${t.weightKg}x${t.reps} ${t.change}`);

describe('next time, set by set', () => {
  it('a heavy set and a lighter one each add a rep', () => {
    expect(aim([s(75, 6), s(70, 7)])).toEqual(['75x7 add-reps', '70x8 add-reps']);
  });
  it('adds weight only once every set is at the top of the range', () => {
    expect(aim([s(60, 7), s(60, 7)])).toEqual(['60x8 add-reps', '60x8 add-reps']);
    expect(aim([s(60, 8), s(60, 7)])).toEqual(['60x8 add-reps', '60x8 add-reps']);
    expect(aim([s(60, 8), s(60, 8)])).toEqual(['62.5x6 add-load', '62.5x6 add-load']);
  });
  it('a dirty set repeats the same weight and reps', () => {
    expect(aim([s(70, 7), s(70, 7, { dirty: true, rpe: 10 })])).toEqual(['70x7 clean-up', '70x7 clean-up']);
  });
  it('a very hard last set holds, an unrated one does not', () => {
    expect(aim([s(60, 8), s(60, 8, { rpe: 9 })])).toEqual(['60x8 hard-hold', '60x8 hard-hold']);
  });
  it('a back-off weight never climbs to the heavy one', () => {
    expect(aim([s(62.5, 5), s(60, 8)])).toEqual(['62.5x6 add-reps', '60x8 hold']);
  });
  it('extra planned sets repeat the lightest; fewer planned sets keep the first', () => {
    expect(aim([s(75, 6), s(70, 7)], { sets: 3 }).at(-1)).toBe('70x8 add-reps');
    expect(aim([s(75, 6), s(70, 7)], { sets: 1 })).toEqual(['75x7 add-reps']);
  });
  it('a workout cut short keeps the weight; half of the sets is enough to go on', () => {
    expect(aim([s(60, 8)], { sets: 3 })).toEqual(['60x8 cut-short', '60x8 cut-short', '60x8 cut-short']);
    expect(aim([s(60, 8), s(60, 8)], { sets: 4 })[0]).toBe('62.5x6 add-load');
    expect(aim([s(60, 6)], { sets: 3 })[0]).toBe('60x7 add-reps');
  });
  it('a typo is never built on, a real jump is', () => {
    const before = [s(80, 8), s(77.5, 8)];
    expect(aim([s(80, 8), s(800, 8)], { before })).toEqual(['80x8 typo', '80x8 typo']);
    // Every set mistyped: back to the session before.
    expect(aim([s(800, 8), s(800, 8)], { before })).toEqual(['80x8 typo', '80x8 typo']);
    expect(aim([s(120, 8), s(120, 8)], { before })[0]).toBe('122.5x7 add-load');
    // Too little to compare with: believe the person.
    expect(aim([s(60, 8), s(60, 8)], { before: [s(20, 8)] })[0]).toBe('62.5x6 add-load');
  });
  it('starts lighter after four weeks away, and when tired', () => {
    expect(aim([s(100, 5)], { lastAt: NOW - 30 * DAY, now: NOW })).toEqual(['90x5 comeback']);
    expect(aim([s(100, 5)], { tired: true })).toEqual(['97.5x5 tired']);
  });
  it('steps in pounds for a pound lifter', () => {
    const lb = 0.45359237;
    const [t] = nextSetTargets({ last: [s(135 * lb, 8)], range: { min: 4, max: 8 }, sets: 1, unit: 'imperial' });
    expect(t!.weightKg / lb).toBeCloseTo(140, 3);
  });
  it('sets past the plan take the lightest target', () => {
    expect(targetAt([{ weight: 75 }, { weight: 70 }], 4)).toEqual({ weight: 70 });
    expect(targetAt([], 0)).toBeNull();
  });
});

describe('usual reps', () => {
  it('one heavy single does not drag the range down', () => {
    expect(usualRepRange([1, 6, 6])).toEqual({ min: 4, max: 8 });
    expect(usualRepRange([])).toBeNull();
  });
});

describe('reps falling off during a workout', () => {
  const w = (weight: number, reps: number, repQuality: string | null = null) => ({ weight, reps, completed: true, repQuality });
  const range = { min: 4, max: 8 };
  it('never warns about lowering the weight', () => {
    expect(detectSetFatigue([w(75, 6), w(70, 7)], 'metric', range)).toBeNull();
    expect(detectSetFatigue([w(75, 10), w(65, 10)], 'metric')).toBeNull();
  });
  it('speaks when reps collapse, at the same weight or a lighter one', () => {
    expect(detectSetFatigue([w(25, 7, 'dirty'), w(25, 3)], 'metric', range)?.kind).toBe('reps_drop');
    expect(detectSetFatigue([w(75, 6), w(70, 3)], 'metric', range)?.kind).toBe('reps_drop');
  });
  it('is quiet while the set is still in the range', () => {
    expect(detectSetFatigue([w(60, 8), w(60, 5)], 'metric', range)).toBeNull();
  });
});

describe('progress and breaks', () => {
  const day = (i: number, reps: number, topReps: number, topDirty = 0) => ({ at: NOW - i * DAY, weightKg: 60, reps, topReps, topDirty });
  it('a second set catching up is progress', () => {
    expect(sessionsWithoutImprovement([day(1, 7, 14), day(4, 7, 13), day(7, 7, 13)])).toBe(0);
  });
  it('the same reps, now clean, is progress', () => {
    expect(sessionsWithoutImprovement([day(1, 6, 12, 0), day(4, 6, 12, 1), day(7, 6, 12, 2)])).toBe(0);
  });
  it('the same again is not', () => {
    expect(sessionsWithoutImprovement([day(1, 6, 12), day(4, 6, 12), day(7, 6, 12)])).toBe(2);
  });
  const norm = (daysAgo: number, weightKg = 60, reps = 6): NormSet => ({
    logId: String(daysAgo), startedAt: new Date(NOW - daysAgo * DAY).toISOString(), exerciseKey: 'k', exercise: 'Lift',
    weightKg, reps, primaryMuscle: null, secondaryMuscles: [],
  });
  it('finds the longest break, the running one included', () => {
    expect(longestBreakDays([norm(20), norm(5), norm(2)], NOW)).toBe(15);
    expect(longestBreakDays([norm(14), norm(12)], NOW)).toBe(12);
    expect(longestBreakDays([norm(90), norm(60), norm(1), norm(3)], NOW)).toBe(57);
    expect(longestBreakDays([], NOW)).toBe(0);
  });
  it('a record at the same weight keeps the most reps', () => {
    const out = JSON.stringify(shapePersonalRecords([norm(9, 78, 7), norm(5, 78, 8), norm(2, 60, 12)], 'metric', 5));
    expect(out).toContain('8');
    expect(out).not.toMatch(/reps":7/);
  });
  it('the app never pairs the heaviest weight with another set’s reps', () => {
    const set = (weight: number, reps: number, createdAt: number) => ({ exerciseId: 1, weight, reps, completed: true, createdAt });
    const { records, bests } = foldRecords([set(130, 2, 1), set(110, 9, 2), set(130, 3, 3)]);
    expect(allTimeLeaderboard(records, bests, { 1: 'Squat' })[0]).toMatchObject({ maxWeight: 130, maxReps: 3 });
  });
});

describe('comeback in pounds', () => {
  it('starts lighter at a weight the plates can make', () => {
    const now = Date.UTC(2026, 5, 1);
    const targets = nextSetTargets({
      last: [{ weightKg: 225 * 0.45359237, reps: 5 }],
      range: { min: 5, max: 8 },
      sets: 1,
      unit: 'imperial',
      lastAt: now - 40 * 86_400_000,
      now,
    });
    expect(targets[0]!.change).toBe('comeback');
    expect(targets[0]!.weightKg / 0.45359237).toBeCloseTo(200, 6);
  });
});
