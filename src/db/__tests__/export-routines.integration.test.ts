import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

let written = '';
vi.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'cache/', writeAsStringAsync: async (_: string, text: string) => { written = text; } }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async () => {} }));

let currentDb: TestDbHandle | null = null;
vi.mock('../client', () => ({ openDatabase: async () => currentDb! }));

import { shareSelectedExport } from '../queries/export';
import { DEFAULT_EXPORT_SELECTION } from '@/lib/export-data';

let closeDb = () => {};
beforeEach(() => {
  const t = createTestDatabase({ failOn: null });
  currentDb = t.db;
  closeDb = t.close;
});
afterEach(() => closeDb());

it('the phone download holds your own routines, plans and Friends, not the built-in or deleted ones', async () => {
  const db = currentDb!;
  await db.runAsync(`INSERT INTO exercises (id, name, primary_muscle, equipment, movement_pattern, category, is_custom, external_id, created_at, updated_at)
    VALUES (9001, 'Test Press', 'chest', 'barbell', 'horizontal_push', 'strength', 0, 'test-press', 1, 1)`);
  for (const [id, name, custom, deleted] of [[901, 'My push', 1, null], [902, 'Built in', 0, null], [903, 'Gone', 1, 5]] as const) {
    await db.runAsync('INSERT INTO workout_templates (id, name, is_custom, uuid, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)', id, name, custom, `t-${id}`, deleted);
    await db.runAsync(`INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, notes)
      VALUES (?, 9001, 0, 3, 6, 10, 'slow, please')`, id);
  }
  await db.runAsync("INSERT INTO programs (id, name, weeks, is_custom, created_at, updated_at) VALUES (801, 'My plan', 6, 1, 1, 1)");
  await db.runAsync('INSERT INTO program_workouts (program_id, template_id, week, day, sort_order) VALUES (801, 902, 1, 2, 0)');
  const friends = { following: [{ username: 'sam_lifts', name: 'Sam' }], followers: [], requests: [], blocked: [], commentsWritten: [{ text: 'Nice', at: 'x' }], commentsReceived: [] };

  expect((await shareSelectedExport('json', 'all', DEFAULT_EXPORT_SELECTION, friends)).itemCount).toBe(4);
  const file = JSON.parse(written);
  expect(file.routines).toHaveLength(1);
  expect(file.routines[0]).toMatchObject({ name: 'My push', exercises: [{ exerciseName: 'Test Press', sets: 3, repsMin: 6, repsMax: 10 }] });
  expect(file.plans).toMatchObject([{ name: 'My plan', weeks: 6, days: [{ week: 1, day: 2, routine: 'Built in' }] }]);
  expect(file.friends.following).toEqual(friends.following);

  const only = { workouts: false, routines: true, customExercises: false, bodyweight: false, bodyMeasurements: false, friends: false };
  await shareSelectedExport('csv', 'all', only, friends);
  expect(written.split('\n')).toEqual([expect.stringContaining('routine,exercise'), 'My push,Test Press,0,3,6,10,90,,"slow, please"']);
});
