/**
 * How long the app's reads and writes take with three years of history (600
 * workouts, 12,000 sets). PLANS=1 also prints the full scans.
 *
 *   npx vitest run --config scripts/perf/vitest.config.mts
 */
import { test, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '../../src/db/__tests__/sqlite-adapter';

vi.mock('expo-crypto', () => ({
  randomUUID: () => crypto.randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
  digestStringAsync: async () => 'deadbeef',
}));
vi.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///tmp/' }));
vi.mock('@/sync/photo-blobs', () => ({ enqueuePhotoBlob: async () => {}, drainPhotoBlobs: async () => {}, localPhotoPath: () => '' }));

vi.mock('expo-file-system', () => ({}));
vi.mock('@/lib/env', () => ({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '' }));
vi.mock('@/sync/supabase-auth', () => ({}));
vi.mock('@/store/settings-store', () => ({}));
vi.mock('@/lib/telemetry/track', () => ({ track: () => {} }));
const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/db/client', () => ({
  openDatabase: async () => h.db,
  openWriterDatabase: async () => h.db,
  isDatabaseReady: () => true,
}));

import { emitTablesChanged } from '@/db/changes';
import { ensureSyncSchema } from '@/db/ensure-sync-schema';
import * as exercises from '@/db/queries/exercises';
import * as programs from '@/db/queries/programs';
import * as progress from '@/db/queries/progress';
import * as progression from '@/db/queries/progression-read';
import * as profilePage from '@/db/queries/profile-page';
import * as recap from '@/db/queries/recap';
import * as sessions from '@/db/queries/sessions';
import * as templates from '@/db/queries/templates';
import { importWorkouts } from '@/db/queries/import';
import type { PlannedWorkout } from '@/lib/import/plan';
import { applyRemoteRows } from '@/sync/engine';
import * as outbox from '@/sync/outbox';
import { PULL_PAGE } from '@/sync/pull';

const DAY = 86_400_000;
const WORKOUTS = 600;

async function fill(db: TestDbHandle, history = true): Promise<void> {
  const now = Date.now();
  const muscles = ['chest', 'back', 'quads', 'shoulders', 'biceps', 'triceps', 'hamstrings', 'glutes'];
  await db.execAsync('BEGIN');
  for (let e = 1; e <= 1300; e++) {
    await db.runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, equipment, category, external_id, uuid, created_at, updated_at)
       VALUES (?, ?, ?, 'barbell', 'strength', ?, ?, ?, ?)`,
      e, `Lift ${e}`, muscles[e % 8], `ext-${e}`, `ex-${e}`, now, now,
    );
    await db.runAsync('INSERT INTO exercise_secondary_muscles (exercise_id, muscle) VALUES (?, ?)', e, muscles[(e + 3) % 8]);
  }
  for (let t = 1; t <= 6; t++) {
    await db.runAsync(
      `INSERT INTO workout_templates (id, name, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
       VALUES (?, ?, 'strength', 'intermediate', 60, 1, ?, ?, ?)`,
      t, `Routine ${t}`, `tpl-${t}`, now, now,
    );
    for (let i = 0; i < 5; i++) {
      await db.runAsync(
        `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, uuid)
         VALUES (?, ?, ?, 4, 6, 10, ?)`,
        t, (t - 1) * 5 + i + 1, i, `te-${t}-${i}`,
      );
    }
  }
  for (let w = 1; history && w <= WORKOUTS; w++) {
    const at = now - Math.round((WORKOUTS - w + 1) * 1.8 * DAY);
    const t = (w % 6) + 1;
    await db.runAsync(
      `INSERT INTO workout_logs (id, template_id, name, started_at, ended_at, duration_seconds, uuid, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 3600, ?, ?, ?)`,
      w, t, `Routine ${t}`, at, at + 3_600_000, `log-${w}`, at, at,
    );
    for (let s = 0; s < 20; s++) {
      await db.runAsync(
        `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, uuid, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        w, (t - 1) * 5 + Math.floor(s / 4) + 1, s % 4, 60 + Math.floor(w / 40) * 2.5 - (w % 5) * 2.5, 6 + ((s + w) % 5), `set-${w}-${s}`, at, at,
      );
    }
  }
  await db.execAsync('COMMIT');
}

const LIFTS = Array.from({ length: 30 }, (_, i) => `Lift ${i + 1}`);

function importFile(): PlannedWorkout[] {
  return Array.from({ length: WORKOUTS }, (_, w) => {
    const startedAt = Date.now() - (WORKOUTS - w) * 1.8 * DAY;
    return {
      name: `Workout ${w}`, startedAt, endedAt: startedAt + 3_600_000, notes: '',
      exercises: Array.from({ length: 5 }, (_, e) => ({
        importName: LIFTS[((w % 6) * 5 + e)]!,
        sets: Array.from({ length: 4 }, (_, s) => ({ weightKg: 60 + s, reps: 8, setType: 'working' as const, rpe: null })),
      })),
    } as PlannedWorkout;
  });
}

function cloudHistory(): ['workout_logs' | 'set_entries', Record<string, unknown>[]][] {
  const logs: Record<string, unknown>[] = [];
  const sets: Record<string, unknown>[] = [];
  for (let w = 0; w < WORKOUTS; w++) {
    const at = new Date(Date.now() - (WORKOUTS - w) * 1.8 * DAY).toISOString();
    const stamps = { created_at: at, updated_at: at, synced_at: at, deleted_at: null, field_times: { '*': at } };
    logs.push({ id: `c-${w}`, template_id: `tpl-${(w % 6) + 1}`, name: 'W', started_at: at, ended_at: at, total_volume: 9000, ...stamps });
    for (let s = 0; s < 20; s++) {
      sets.push({
        id: `c-${w}-${s}`, workout_log_id: `c-${w}`, ref_type: 'catalog', catalog_external_id: `ext-${(w % 6) * 5 + Math.floor(s / 4) + 1}`,
        set_index: s % 4, weight: 60, reps: 8, completed: true, set_type: 'working', ...stamps,
      });
    }
  }
  return [['workout_logs', logs], ['set_entries', sets]];
}

test('three years of history', { timeout: 60_000 }, async () => {
  let { db, close } = createTestDatabase();
  const seen = new Map<string, unknown[]>();
  let calls = 0;
  let rows = 0;
  h.db = {
    execAsync: (sql: string) => db.execAsync(sql),
    withTransactionAsync: (task: () => Promise<unknown>) => db.withTransactionAsync(task),
    getAllAsync: async (sql: string, ...p: unknown[]) => {
      calls++;
      seen.set(sql, p);
      const out = await db.getAllAsync(sql, ...p);
      rows += out.length;
      return out;
    },
    getFirstAsync: async (sql: string, ...p: unknown[]) => (calls++, seen.set(sql, p), db.getFirstAsync(sql, ...p)),
    runAsync: async (sql: string, ...p: unknown[]) => (calls++, db.runAsync(sql, ...p)),
  };
  await ensureSyncSchema(h.db as never);
  await fill(db);

  const results: Record<string, unknown>[] = [];
  const time = async (what: string, fn: () => Promise<unknown>, runs = 7) => {
    const ms: number[] = [];
    for (let i = 0; i < runs; i++) {
      calls = rows = 0;
      seen.clear();
      const from = performance.now();
      await fn();
      ms.push(performance.now() - from);
    }
    results.push({ what, 'median ms': +ms.sort((a, b) => a - b)[runs >> 1]!.toFixed(1), statements: calls, rows });
    if (!process.env.PLANS) return;
    for (const [sql, p] of seen) {
      const plan = await db.getAllAsync<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, ...p);
      const scans = plan.map((r) => r.detail).filter((d) => d.startsWith('SCAN') && !/json_each|CONSTANT/.test(d));
      if (scans.length) console.log(what, '|', scans.join('; '), '|', sql.replace(/\s+/g, ' ').slice(0, 160));
    }
  };

  await time('home: routines', () => templates.listTemplateSummaries());
  await time('home: next routine', () => templates.getSuggestedTemplate());
  await time('home: week streak', () => progress.getWeeklyConsistency(4));
  await time('home: stalled lifts', () => progression.getProgressionReview());
  await time('home: plan slot', () => programs.getTodayProgramSlot());
  await time('home: weekly recap', () => recap.getWeeklyRecap());
  await time('home: monthly recap', () => recap.getMonthlyRecap());
  await time('feed: first page', () => sessions.listWorkoutFeedLogs());
  // What Home reads again after Finish, once five pages were scrolled.
  await time('feed: five pages', async () => {
    emitTablesChanged(['workout_logs']);
    for (let p = 0; p < 5; p++) await sessions.listWorkoutFeedLogs(p * 20);
  });
  await time('home: after a finish', async () => {
    emitTablesChanged(['workout_logs']);
    await Promise.all([sessions.listWorkoutFeedLogs(), recap.getWeeklyRecap(), progress.getProgressStats()]);
  });
  await time('progress: 8 weeks', () => progress.getProgressStats());
  await time('progress: 3 months', () => progress.getPeriodStats('3m'));
  await time('progress: all', () => progress.getPeriodStats('all'));
  await time('calendar', () => progress.getDailyCalendarMetrics());
  await time('profile page', () => profilePage.getProfilePage([], 1));
  await time('exercise: history', () => exercises.getExerciseHistory(3));
  await time('exercise: bests', () => exercises.getExercisePRSummary(3));
  await time('exercise: rep bests', () => exercises.getExerciseRepRecords(3));
  await time('exercise: series', () => exercises.getExerciseSeries(3));
  await time('picker: catalogue', () => exercises.listExercises());
  await time('picker: recent', () => exercises.getRecentExercises());

  let log = 0;
  await time('start workout', async () => (log = await sessions.startWorkout(1, 'Routine 1')), 1);
  await time('open workout', () => sessions.getWorkoutLog(log));
  await time('last sets', () => exercises.getLastSetsForExercises([1, 2, 3, 4, 5]));
  await time('bests for workout', () => exercises.getExercisePRSummaries([1, 2, 3, 4, 5]));
  const sets = (await sessions.getWorkoutLog(log))!.sets;
  let n = 0;
  await time('tick a set', () => sessions.updateSet(sets[n % sets.length]!.id, { completed: n++ % 2 === 0, weight: 60, reps: 8 }));
  await time('finish', () => sessions.finishWorkout(log), 1);
  for (let i = 0; i < 5000; i++) await outbox.enqueueSync('set_entries', `set-${i % WORKOUTS}-${i}`, 'upsert', {});
  await time('outbox: next batch', () => outbox.listPushableOutbox('set_entries', { afterId: 0, maxAttempts: 8, limit: 100 }));
  await time('outbox: count', () => outbox.outboxCount());
  close();

  const empty = async () => {
    ({ db, close } = createTestDatabase());
    await ensureSyncSchema(h.db as never);
    await fill(db, false);
  };
  await empty();
  await time('import: whole history', () => importWorkouts(importFile(), { exerciseIds: new Map(LIFTS.map((n, i) => [n, i + 1])), equipment: new Map() }), 1);
  close();
  await empty();
  const cloud = cloudHistory();
  await time('new phone: whole history', async () => {
    for (const [table, all] of cloud) {
      for (let i = 0; i < all.length; i += PULL_PAGE) {
        await db.withTransactionAsync(() => applyRemoteRows(table, all.slice(i, i + PULL_PAGE), 'user'));
      }
    }
  }, 1);
  close();
  console.table(results);
});
