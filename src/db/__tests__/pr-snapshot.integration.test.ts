/** Records are read once per change to the database, and never served stale. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from './sqlite-adapter';

let reader: TestDbHandle;
vi.mock('../client', () => ({ openDatabase: async () => reader }));

import { getAllTimePrLeaderboard, getCelebrationPrsInWindow, getWorkoutPrs } from '../queries/coaching/prs';

let writer: TestDbHandle;
let cleanUp = () => {};
let scans = 0;

beforeEach(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'prs-'));
  const filename = join(dir, 'app.db');
  const w = createTestDatabase({ filename });
  const r = createTestDatabase({ filename, skipDdl: true });
  writer = w.db;
  scans = 0;
  reader = {
    ...r.db,
    getAllAsync: (sql, ...params) => {
      if (sql.includes('FROM set_entries')) scans++;
      return r.db.getAllAsync(sql, ...params);
    },
  };
  cleanUp = () => {
    r.close();
    w.close();
    rmSync(dir, { recursive: true });
  };
  await writer.runAsync(
    "INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, created_at, updated_at) VALUES (1, 'Bench', 'chest', 'horizontal_push', 'barbell', 'strength', 0, 0)",
  );
  await writer.runAsync(
    "INSERT INTO workout_logs (id, name, started_at, ended_at, duration_seconds, total_volume, unit, created_at, updated_at) VALUES (1, 'W', 100, 200, 60, 0, 'metric', 1, 1)",
  );
  await addSet(writer, 0, 80);
});
afterEach(() => cleanUp());

const addSet = (db: TestDbHandle, index: number, weight: number) =>
  db.runAsync(
    "INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, set_type, created_at) VALUES (1, 1, ?, ?, 5, 1, 90, 'working', 1)",
    index,
    weight,
  );
const best = async () => (await getAllTimePrLeaderboard())[0]?.maxWeight;

it('screens that load together share one read', async () => {
  await Promise.all([best(), getCelebrationPrsInWindow(0, 1000)]);
  await getWorkoutPrs(1);
  expect(scans).toBe(1);
});

it('sees a set written on the other connection, and on its own', async () => {
  expect(await best()).toBe(80);
  await addSet(writer, 1, 90);
  expect(await best()).toBe(90);
  await addSet(reader, 2, 100);
  expect(await best()).toBe(100);
  await writer.runAsync('DELETE FROM set_entries WHERE weight = 100');
  expect(await best()).toBe(90);
});
