import { describe, expect, it } from 'vitest';

import { resolveDumbbellLoad, sanitizeDumbbellLoads } from '@/contracts/coaching/dumbbell-load';
import { shapeExerciseHistory, shapeWorkoutDetail } from '@/contracts/mcp/shape';
import { pickAccountPrefs } from '@/sync/account-prefs';

describe('dumbbell load', () => {
  it('labels dumbbell exercises only, override beats the account default', () => {
    expect(resolveDumbbellLoad('barbell', { 'catalog:seed:1': 'total' }, 'catalog:seed:1', 'total')).toBeNull();
    expect(resolveDumbbellLoad('dumbbell', {}, 'catalog:seed:2', undefined)).toBe('each');
    expect(resolveDumbbellLoad('dumbbell', {}, 'catalog:seed:2', 'total')).toBe('total');
    expect(resolveDumbbellLoad('Dumbbell', { 'catalog:seed:2': 'each' }, 'catalog:seed:2', 'total')).toBe('each');
  });

  it('drops malformed synced entries and round-trips through account prefs', () => {
    expect(sanitizeDumbbellLoads({ a: 'total', b: 'both', c: 3, '': 'each' })).toEqual({ a: 'total' });
    const p = pickAccountPrefs({ dumbbellLoadDefault: 'total', exerciseDumbbellLoads: { 'custom:x': 'each', y: 'nope' } });
    expect(p.dumbbellLoadDefault).toBe('total');
    expect(p.exerciseDumbbellLoads).toEqual({ 'custom:x': 'each' });
    expect(pickAccountPrefs({}).dumbbellLoadDefault).toBe('each');
  });

  it('MCP / Ask history says what the number means', () => {
    expect(shapeExerciseHistory('DB Curl', [], 'metric', 5, 'total')).toMatchObject({ weight_is: 'both dumbbells combined' });
    expect(shapeExerciseHistory('Bench', [], 'metric', 5)).not.toHaveProperty('weight_is');
  });

  it('MCP / Ask get_workout labels dumbbell exercises, keeps set type and dirty reps', () => {
    const log = { id: '7', name: 'Push', startedAt: '2026-12-01T10:00:00Z', durationSeconds: 3000, volumeKg: 1000, notes: null };
    const out = shapeWorkoutDetail(
      log,
      [
        { exerciseKey: 'a', exercise: 'DB Press', weightKg: 20, reps: 10, completed: true, setType: 'warmup' },
        { exerciseKey: 'a', exercise: 'DB Press', weightKg: 30, reps: 8, completed: true, repQuality: 'dirty' },
        { exerciseKey: 'b', exercise: 'Bench', weightKg: 80, reps: 5, completed: false, setType: 'working' },
      ],
      'metric',
      (key) => (key === 'a' ? 'each' : null),
    );
    expect(out).toMatchObject({ id: '7', minutes: 50, unit: 'kg' });
    expect(out.notes).toBeUndefined();
    expect(out.exercises).toEqual([
      {
        exercise: 'DB Press',
        weight_is: 'per dumbbell (one hand)',
        sets: [
          { weight: 20, reps: 10, done: true, type: 'warmup' },
          { weight: 30, reps: 8, done: true, dirty: true },
        ],
      },
      { exercise: 'Bench', sets: [{ weight: 80, reps: 5, done: false }] },
    ]);
  });
});
