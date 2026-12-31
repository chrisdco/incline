/** Saving a friend's workout as a routine, and my own the same way. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseSharedWorkouts } from '@/contracts/social/people';
import { parseCredits, routineFromShared } from '@/contracts/social/save';
import { freeRoutineName } from '@/contracts/templates/from-workout';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

vi.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `test-uuid-${++n}`, CryptoDigestAlgorithm: { SHA256: 'SHA256' }, digestStringAsync: async () => 'deadbeef' };
});

let db: TestDbHandle;
vi.mock('../client', () => ({
  openDatabase: async () => db,
  openWriterDatabase: async () => db,
  isDatabaseReady: () => true,
  __resetDatabaseCacheForTests: () => {},
}));

import { lookAtSharedRoutine, saveSharedRoutine } from '../queries/shared-routines';
import { createDeloadTemplate, createTemplateFromWorkoutLog, createTemplateWithExercises, duplicateTemplate, getTemplate, linkTemplateExerciseWithNext } from '../queries/templates';

const faults: { failOn: RegExp | null } = { failOn: null };
let close = () => {};

const set = (reps: number, kind = 'working') => ({ kind, reps, weight: 60 });
const workout = (exercises: object[]) =>
  parseSharedWorkouts([{ id: 'w1', handle: 'maya', person: 'Maya Lind', name: 'Push day', started_at: '2026-12-30T10:00:00Z', minutes: 50, origin: 'w0', exercises }])[0]!;
const rows = (exercises: object[]) => routineFromShared(workout(exercises));
const from = { name: 'Push day', person: 'Maya Lind', source: 'w0' };
const count = async (sql: string) => (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`))!.n;

beforeEach(async () => {
  faults.failOn = null;
  const t = createTestDatabase(faults);
  db = t.db;
  close = t.close;
  await db.runAsync(`INSERT INTO exercises (id, name, primary_muscle, equipment, category, is_custom, external_id, uuid, created_at, updated_at) VALUES
    (1, 'Bench Press', 'chest', 'barbell', 'strength', 0, 'cat-1', NULL, 1, 1),
    (2, 'Cable Fly', 'chest', 'cable', 'strength', 0, 'cat-2', NULL, 1, 1),
    (3, 'Maya Press', 'chest', 'machine', 'strength', 1, NULL, 'mine-3', 1, 1)`);
});
afterEach(() => close());

describe('saving a friend’s workout', () => {
  it('takes sets, usual reps, rest, warm-ups and supersets, and leaves out drops and weights', () => {
    const [bench, fly, dip] = rows([
      { name: 'Bench', sets: 3, plan: { ref: 'cat-1', warmups: 2, rest: 180, superset: 12 }, list: [set(8), set(8), set(3, 'failure'), set(12, 'drop')] },
      { name: 'Fly', sets: 1, plan: { ref: 'cat-2', warmups: 0, rest: null, superset: 12 }, list: [set(12)] },
      { name: 'Dip', sets: 1, plan: { ref: 'cat-9', warmups: 99, rest: 90000, superset: 13 }, list: [set(0)] },
    ]);
    expect(bench).toMatchObject({ targetSets: 3, targetRepsMin: 6, targetRepsMax: 10, restSeconds: 180, warmupSets: 2, supersetGroup: 12 });
    expect(fly).toMatchObject({ targetSets: 1, restSeconds: 90, supersetGroup: 12 });
    // Its partner wasn't finished: not a superset any more. Nonsense is cut to size.
    expect(dip).toMatchObject({ supersetGroup: null, warmupSets: 10, restSeconds: 3600 });
    expect(JSON.stringify([bench, fly, dip])).not.toMatch(/weight/i);
  });

  it('has nothing to save from an answer without what a routine needs', () => {
    expect(rows([{ name: 'Bench', sets: 1, list: [set(8)] }])).toEqual([]);
  });

  it('finds the same exercise here, adds the ones I don’t have once, and says so first', async () => {
    const plan = rows([
      { name: 'Bench press, their words', sets: 1, plan: { ref: 'cat-1', superset: 5 }, list: [set(5)] },
      { name: 'maya press', sets: 1, plan: { ref: null, superset: 5 }, list: [set(5)] },
      { name: 'Wall Sit', sets: 1, plan: { ref: null, muscle: 'quads', equipment: 'spaceship', pattern: 'nope' }, list: [set(1)] },
      { name: 'Wall sit', sets: 1, plan: { ref: null }, list: [set(1)] },
    ]);
    const look = await lookAtSharedRoutine(plan, from);
    expect(look).toMatchObject({ name: 'Push day', have: null });
    expect(look.rows.map((r) => [r.exerciseId, r.targetSets])).toEqual([[1, 1], [3, 1], [null, 2]]);
    expect(await count('workout_templates')).toBe(0);
    const id = await saveSharedRoutine(plan, { name: 'Push day', minutes: 50, source: 'w0' });
    const saved = (await getTemplate(id))!;
    expect(saved).toMatchObject({ name: 'Push day', estimatedMinutes: 50, sourceWorkout: 'w0' });
    expect(saved.exercises!.map((e) => [e.exercise?.name, e.targetSets, e.supersetGroup])).toEqual([['Bench Press', 1, 1], ['Maya Press', 1, 1], ['Wall Sit', 2, null]]);
    expect(await db.getFirstAsync("SELECT primary_muscle, equipment, movement_pattern, is_custom FROM exercises WHERE name = 'Wall Sit'")).toEqual({ primary_muscle: 'quads', equipment: 'other', movement_pattern: null, is_custom: 1 });
    const sent = await db.getFirstAsync<{ payload: string }>("SELECT payload FROM sync_outbox WHERE table_name = 'user_templates'");
    expect(JSON.parse(sent!.payload)).toMatchObject({ source_workout: 'w0' });

    // Again, after an easier copy of it: I have it, the one I saved,
    await createDeloadTemplate(id);
    // and the next one gets a name of its own.
    expect(await lookAtSharedRoutine(plan, from)).toMatchObject({ name: 'Push day (Maya)', have: { id, name: 'Push day' } });
  });

  it('keeps names in other alphabets apart, and a superset needs two of mine', async () => {
    const plan = rows([
      { name: 'Жим лёжа', sets: 1, plan: { ref: null }, list: [set(5)] },
      { name: 'Тяга блока', sets: 1, plan: { ref: null }, list: [set(5)] },
      { name: 'Bench', sets: 1, plan: { ref: 'cat-1', superset: 5 }, list: [set(5)] },
      { name: 'Bench-Press', sets: 2, plan: { ref: null, superset: 5 }, list: [set(12), set(12)] },
    ]);
    const saved = (await getTemplate(await saveSharedRoutine(plan, { name: 'X', minutes: 1, source: 'w0' })))!;
    expect(saved.exercises!.map((e) => [e.exercise?.name, e.targetSets, e.targetRepsMin, e.targetRepsMax, e.supersetGroup])).toEqual([
      ['Жим лёжа', 1, 3, 7, null], ['Тяга блока', 1, 3, 7, null], ['Bench Press', 3, 3, 14, null],
    ]);
  });

  it('saves all of it or nothing', async () => {
    faults.failOn = /INSERT INTO template_exercises/;
    await expect(saveSharedRoutine(rows([{ name: 'Wall Sit', sets: 1, plan: { ref: null }, list: [set(1)] }]), { name: 'X', minutes: 0, source: 'w0' })).rejects.toThrow();
    faults.failOn = null;
    expect([await count('workout_templates'), await count("exercises WHERE name = 'Wall Sit'"), await count('sync_outbox')]).toEqual([0, 0, 0]);
  });

  it('never takes a name I already use', () => {
    expect(freeRoutineName('Push day', 'Maya Lind', ['push DAY '])).toBe('Push day (Maya)');
    expect(freeRoutineName('Push day', 'Maya Lind', ['Push day', 'Push day (Maya)'])).toBe('Push day (Maya 2)');
    expect(freeRoutineName('x'.repeat(200), '@maya', ['x'.repeat(80)])).toHaveLength(80);
  });

  it('reads who made it, and skips what makes no sense', () => {
    expect(parseCredits([{ id: 'a', handle: 'maya', name: ' ' }, { id: 'b' }, null, 'x'])).toEqual({ a: { handle: 'maya', name: '@maya' } });
    expect(parseCredits({ message: 'no' })).toEqual({});
  });
});

describe('copies of my own', () => {
  const pair = [1, 2].map((exerciseId) => ({ exerciseId, targetSets: 4, targetRepsMin: 5, targetRepsMax: 8, restSeconds: 60, notes: 'slow', supersetGroup: 40, warmupSets: 1 }));
  const shape = async (id: number) => (await getTemplate(id))!.exercises!.map((e) => [e.exerciseId, e.targetSets, e.notes, e.supersetGroup, e.warmupSets]);

  it('duplicating and easing off keep supersets, warm-ups and notes', async () => {
    const id = await createTemplateWithExercises('Push', '', null, 45, pair, 'w0');
    const copy = await duplicateTemplate(id);
    expect(await shape(copy)).toEqual([[1, 4, 'slow', 1, 1], [2, 4, 'slow', 1, 1]]);
    expect((await getTemplate(copy))!.sourceWorkout).toBe('w0');
    const lighter = await shape(await createDeloadTemplate(id));
    expect(lighter.map((r) => [r[3], r[4]])).toEqual([[1, 1], [1, 1]]);
    expect(lighter[0]![1]).toBeLessThan(4);
  });

  it('a routine from my own workout keeps its supersets', async () => {
    await db.runAsync("INSERT INTO workout_logs (id, name, started_at, ended_at, duration_seconds, unit, created_at, updated_at) VALUES (1, 'Push', 1, 2, 60, 'metric', 1, 1)");
    for (const [ex, type] of [[1, 'warmup'], [1, 'working'], [2, 'working']] as const)
      await db.runAsync("INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, set_type, superset_group, created_at, updated_at) VALUES (1, ?, 0, 60, 8, 1, ?, 3, 1, 1)", ex, type);
    expect(await shape(await createTemplateFromWorkoutLog(1))).toEqual([[1, 1, '', 1, 1], [2, 1, '', 1, 0]]);
  });

  it('linking two exercises is one write', async () => {
    const id = await createTemplateWithExercises('Push', '', null, 45, pair.map((p) => ({ ...p, supersetGroup: null })));
    await linkTemplateExerciseWithNext((await getTemplate(id))!.exercises![0]!.id);
    expect((await shape(id)).map((r) => r[3])).toEqual([1, 1]);
  });
});
