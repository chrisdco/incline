/**
 * A day at the gym, told as stories and run against the real thing: the live
 * session engine, the real queries and a real SQLite file. Only the phone
 * around them is pretend: `phone.killApp()` drops the process without saving
 * anything (as the OS or a flat battery does) and `phone.openApp()` starts a
 * new one on the same file.
 *
 * What must always hold:
 * - a set the person logged is never lost and never doubled;
 * - the screen (engine state) says what is stored (SQLite);
 * - suggestions never rest on numbers the person corrected or deleted;
 * - volume, records and streaks agree everywhere after an edit.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDbHandle } from '@/db/__tests__/sqlite-adapter';

vi.mock('expo-crypto', () => {
  let n = 0;
  return {
    randomUUID: () => `story-uuid-${++n}`,
    CryptoDigestAlgorithm: { SHA256: 'SHA256' },
    digestStringAsync: async () => 'deadbeef',
  };
});
vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///tmp/',
  makeDirectoryAsync: async () => {},
  copyAsync: async () => {},
  deleteAsync: async () => {},
  getInfoAsync: async () => ({ exists: false }),
}));
vi.mock('@/sync/photo-blobs', () => ({
  checksumFile: async () => 'checksum',
  compressPhotoToJpeg: async () => 'file:///tmp/compressed.jpg',
  enqueuePhotoBlob: async () => {},
  localPhotoPath: () => 'file:///tmp/photo.jpg',
}));

/** Today's plan session is marked lighter. */
const plan = vi.hoisted(() => ({ light: false }));
vi.mock('@/db/queries/programs', async (original) => ({
  ...(await original<typeof import('@/db/queries/programs')>()),
  isLightPlanStart: async () => plan.light,
}));

let mounted: TestDbHandle | null = null;
const handle = async () => {
  if (!mounted) throw new Error('the app is not running');
  return mounted;
};
vi.mock('@/db/client', () => ({
  openDatabase: () => handle(),
  openWriterDatabase: () => handle(),
  isDatabaseReady: () => mounted != null,
  __resetDatabaseCacheForTests: () => {},
}));

import { kvStorage } from '@/db/kv';
import { getExerciseLiftSets, getExercisePRSummaries, getLastSetsForExercises } from '@/db/queries/exercises';
import { clearTodayReadiness, setTodayReadiness } from '@/coaching/readiness-store';
import { getLighterLifts, getSessionSuggestions } from '@/db/queries/coaching/suggestions';
import { getPeriodPrs, getWorkoutPrs } from '@/db/queries/coaching/prs';
import { getRoutineForSession, restoreTemplateVersion, saveWorkoutAsRoutineCopy, updateRoutineFromWorkout } from '@/db/queries/routine-versions';
import { getDailyCalendarMetrics, getProgressStats } from '@/db/queries/progress';
import { getWeeklyRecap } from '@/db/queries/recap';
import * as q from '@/db/queries/sessions';
import { startOfDay } from '@/db/calc';
import { restToResume } from '@/lib/rest-clock';
import { readSavedRest, saveRest } from '@/lib/rest-saved';
import { workingSetVolume } from '@/lib/session-ghost';
import type { Unit } from '@/db/types';
import { createSessionEngine, type SessionEngine, type SessionEngineDeps } from '../engine';

const BENCH = 1;
const ROW = 2;
const DB_PRESS = 3;
const PUSH = 1;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Let the database work already asked for finish. */
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

class Phone {
  dir = mkdtempSync(join(tmpdir(), 'gym-story-'));
  file = join(this.dir, 'incline.db');
  engine!: SessionEngine;
  unit: Unit = 'metric';
  rests: number[] = [];
  restRunning = false;
  toasts: { title: string; description?: string; action?: { label: string; onPress: () => void } }[] = [];
  celebrations = 0;
  /** Set to hold every read of the workout until released (a slow phone). */
  slowRead: Promise<void> | null = null;
  /** Called before each write; may throw, or kill the app. */
  beforeWrite: ((sql: string) => void) | null = null;
  private close = () => {};

  openApp(fresh = false) {
    const t = createTestDatabase({ filename: this.file, skipDdl: !fresh, beforeStatement: (sql) => this.beforeWrite?.(sql) });
    mounted = t.db;
    this.close = t.close;
    const deps: SessionEngineDeps = {
      ...q,
      getWorkoutLog: async (id) => {
        const s = await q.getWorkoutLog(id);
        if (this.slowRead) await this.slowRead;
        return s;
      },
      getLastSetsForExercises,
      getExercisePRSummaries,
      getSessionSuggestions,
      getHistoryStamp: q.getHistoryStamp,
      kvGet: kvStorage.getItem,
      kvSet: kvStorage.setItem,
      routines: { get: getRoutineForSession, update: updateRoutineFromWorkout, saveCopy: saveWorkoutAsRoutineCopy, restore: restoreTemplateVersion },
      settings: () => ({ unit: this.unit, exerciseWeightUnits: {}, showSessionGhost: true, autoStartRest: true, defaultRestSeconds: 90 }),
      notesDebounceMs: 0,
      openRetryMs: 0,
    };
    this.engine = createSessionEngine(deps);
    this.restRunning = false;
    this.engine.bindUi({
      toast: (x) => { this.toasts.push(x); },
      startRest: (s) => { this.rests.push(s); this.restRunning = true; },
      stopRest: () => { this.restRunning = false; },
      celebrate: () => { this.celebrations += 1; },
      isLoaded: (id) => id !== ROW,
    });
  }

  /** The process is gone: nothing gets a chance to save. */
  killApp() {
    this.close();
    mounted = null;
  }

  throwAway() {
    this.killApp();
    rmSync(this.dir, { recursive: true, force: true });
  }

  sets(exerciseId = BENCH) {
    return (this.engine.store.getState().session?.sets ?? []).filter((s) => s.exerciseId === exerciseId);
  }
  /** Type the numbers and tick, as a person does. */
  async log(exerciseId: number, index: number, weight: number, reps: number) {
    const s = this.sets(exerciseId)[index];
    this.engine.changeWeight(s.id, weight);
    this.engine.changeReps(s.id, reps);
    this.engine.toggleComplete(s.id);
    await this.engine.flushWrites();
    wait(2 * MIN);
  }
  async openWorkout(logId: number) {
    await this.engine.open(logId);
    await settle();
    await this.engine.flushWrites();
  }
  async start(templateId: number | null = PUSH, name = 'Push') {
    const logId = await q.startWorkout(templateId, name);
    await this.openWorkout(logId);
    return logId;
  }
  /** A whole Push workout with these bench sets, then out of the gym. */
  async train(bench: [number, number][]) {
    const logId = await this.start();
    for (const [i, [w, r]] of bench.entries()) await this.log(BENCH, i, w, r);
    expect(await this.engine.finish()).toBe(true);
    return logId;
  }
}

let phone: Phone;
const db = () => mounted!;
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

const storedSets = (logId: number, exerciseId = BENCH) =>
  db().getAllAsync<{ weight: number; reps: number; completed: number }>(
    'SELECT weight, reps, completed FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL ORDER BY set_index, id',
    logId, exerciseId,
  );
const logged = async (logId: number, exerciseId = BENCH) =>
  (await storedSets(logId, exerciseId)).filter((s) => s.completed).map((s) => [s.weight, s.reps]);

/** The screen and the database hold the same rows. */
async function expectScreenIsStored(logId: number) {
  await phone.engine.flushWrites();
  await settle();
  const stored = (await q.getWorkoutLog(logId))!.sets.map((s) => [s.id, s.weight, s.reps, s.completed]);
  expect(phone.engine.store.getState().session!.sets.map((s) => [s.id, s.weight, s.reps, s.completed])).toEqual(stored);
}

/** Swap an exercise, as the pick screen does. */
async function swap(logId: number, from: number, to: number) {
  await q.replaceExerciseInWorkout(logId, from, to);
  phone.engine.onReplaced(logId, from, to);
  await phone.engine.refresh();
  await settle();
  await phone.engine.flushWrites();
}

/** What the coach says about the bench press, before the next workout. */
const nextBench = async () => (await getSessionSuggestions([BENCH], PUSH, phone.unit))[0];

async function seed(opts: { benchWarmups?: number; superset?: boolean } = {}) {
  for (const [id, name] of [[BENCH, 'Bench Press'], [ROW, 'Barbell Row'], [DB_PRESS, 'Dumbbell Press']] as const) {
    await db().runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, movement_pattern, equipment, category, default_rest_seconds, created_at, updated_at)
       VALUES (?, ?, 'chest', 'horizontal_push', 'barbell', 'strength', 90, 1, 1)`,
      id, name,
    );
  }
  await db().runAsync(`INSERT INTO workout_templates (id, name, is_custom, uuid, created_at, updated_at) VALUES (1, 'Push', 1, 'tpl-1', 1, 1)`);
  for (const [i, ex] of [BENCH, ROW].entries()) {
    await db().runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, superset_group, warmup_sets, uuid, updated_at)
       VALUES (1, ?, ?, 3, 6, 8, 120, ?, ?, ?, 1)`,
      ex, i, opts.superset ? 1 : null, ex === BENCH ? (opts.benchWarmups ?? 0) : 0, `te-${ex}`,
    );
  }
}

beforeEach(() => {
  // Only the clock is pretend; promises and timers run for real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 5, 18, 0));
  plan.light = false;
  phone = new Phone();
  phone.openApp(true);
});
afterEach(async () => {
  await settle();
  phone.throwAway();
  vi.useRealTimers();
});

describe('the phone lets you down', () => {
  it('locked during rest and the OS kills the app: every ticked set and typed number is still there', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.engine.changeWeight(phone.sets()[1].id, 82.5);
    await phone.engine.flushWrites();
    phone.killApp();

    phone.openApp();
    await phone.openWorkout((await q.getActiveWorkout())!.id);
    expect(phone.sets().map((s) => [s.weight, s.completed])).toEqual([[80, true], [82.5, false], [0, false]]);
    await expectScreenIsStored(logId);
  });

  it('killed during a 2 minute rest, back 40 seconds later: 80 seconds are left', async () => {
    await seed();
    const logId = await phone.start();
    await saveRest({ sessionId: logId, deadline: Date.now() + 120_000, total: 120 });
    phone.killApp();
    wait(40_000);
    phone.openApp();
    const saved = await readSavedRest();
    expect(restToResume(saved, logId, Date.now())).toMatchObject({ remaining: 80 });
    expect(restToResume(saved, logId + 1, Date.now())).toBeNull();
    wait(5 * MIN);
    expect(restToResume(saved, logId, Date.now())).toBeNull();
    await saveRest(null);
    expect(await readSavedRest()).toBeNull();
  });

  it('the battery dies at any moment of Finish: the workout is either still open or fully saved', async () => {
    await seed();
    let logId = 0;
    // Kill before the 1st, 2nd, 3rd... write of Finish until one gets through.
    for (let step = 1; ; step++) {
      if (step === 1) {
        logId = await phone.start();
        await phone.log(BENCH, 0, 80, 8);
        await phone.log(BENCH, 1, 80, 7);
      }
      let n = 0;
      let died = false;
      phone.beforeWrite = () => {
        if (died || ++n === step) {
          if (!died) phone.killApp();
          died = true;
          throw new Error('power off');
        }
      };
      await phone.engine.finish();
      phone.beforeWrite = null;
      if (!died) break;
      phone.openApp();
      expect(await logged(logId)).toEqual([[80, 8], [80, 7]]);
      const log = (await q.getWorkoutLog(logId))!;
      if (log.endedAt != null) break;
      expect(await storedSets(logId)).toHaveLength(3); // the open set is still there too
      await phone.openWorkout(logId);
    }
    expect((await q.getWorkoutLog(logId))!.totalVolume).toBe(80 * 8 + 80 * 7);
  });

  it('killed at any write while a set is typed and ticked: the set and its upload agree, and no set is doubled', async () => {
    await seed();
    const logId = await phone.start();
    let died = 0;
    for (let at = 0; at < 40; at++) {
      const before = phone.sets()[0];
      const want = 60 + at;
      let left = at;
      phone.beforeWrite = (sql) => {
        if (/^(ROLLBACK|PRAGMA)/.test(sql) || left-- > 0) return;
        throw new Error('app killed');
      };
      phone.engine.changeWeight(before.id, want);
      phone.engine.toggleComplete(before.id);
      await phone.engine.flushWrites();
      await settle();
      phone.beforeWrite = null;
      phone.killApp();
      phone.openApp();
      await phone.openWorkout(logId);
      const [now] = await storedSets(logId);
      expect([before.weight, want]).toContain(now.weight);
      const queued = await db().getFirstAsync<{ payload: string }>(
        "SELECT o.payload FROM sync_outbox o JOIN set_entries s ON s.uuid = o.row_uuid WHERE o.table_name = 'set_entries' AND s.id = ?", before.id,
      );
      expect(JSON.parse(queued!.payload)).toMatchObject({ weight: now.weight, completed: now.completed });
      expect((await storedSets(logId)).length).toBe(3);
      await expectScreenIsStored(logId);
      if (left < 0) died += 1;
    }
    expect(died).toBeGreaterThan(5);
    // Forty app restarts: some 12 seconds on a busy PC.
  }, 30_000);

  it('a slow phone: a tick made while the workout is still loading stays ticked', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    // Back to Home and in again: the rows are read once more, slowly.
    let done!: () => void;
    phone.slowRead = new Promise((r) => { done = r; });
    const back = phone.engine.refresh();
    await settle();
    phone.engine.toggleComplete(phone.sets()[1].id);
    phone.engine.removeSet(phone.sets()[2].id);
    phone.slowRead = null;
    done();
    await back;
    expect(phone.sets().map((s) => s.completed)).toEqual([true, true]);
    await expectScreenIsStored(logId);
  });

  it('a slow phone: numbers typed before the targets arrive are not replaced', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 8]]);
    wait(2 * DAY);
    const logId = await q.startWorkout(PUSH, 'Push');
    // The rows are on screen; the person ticks set 1 and types set 2 at once.
    const cached = (await q.getWorkoutLog(logId))!;
    const opening = phone.engine.open(logId, cached);
    phone.engine.toggleComplete(cached.sets[0].id);
    phone.engine.changeWeight(cached.sets[1].id, 70);
    await opening;
    await settle();
    await phone.engine.flushWrites();
    expect(phone.sets().map((s) => s.weight).slice(0, 2)).toEqual([80, 70]);
    await expectScreenIsStored(logId);
  });
});

describe('a slow phone, first tap', () => {
  it('only a weight typed, nothing ticked: that set keeps it, the others get their target', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 8]]);
    wait(2 * DAY);
    const logId = await q.startWorkout(PUSH, 'Push');
    const cached = (await q.getWorkoutLog(logId))!;
    const opening = phone.engine.open(logId, cached);
    phone.engine.changeWeight(cached.sets[0].id, 70);
    await opening;
    await settle();
    expect(phone.sets().map((s) => s.weight)).toEqual([70, 82.5, 82.5]);
    await expectScreenIsStored(logId);
  });
});

describe('fingers slip', () => {
  it('a double tap on the tick logs the set once and leaves it logged', async () => {
    await seed();
    const logId = await phone.start();
    const s = phone.sets()[0];
    phone.engine.changeWeight(s.id, 80);
    phone.engine.changeReps(s.id, 8);
    phone.engine.toggleComplete(s.id);
    wait(180);
    phone.engine.toggleComplete(s.id);
    await phone.engine.flushWrites();
    expect(await logged(logId)).toEqual([[80, 8]]);
    // A second later it is a real change of mind.
    wait(1500);
    phone.engine.toggleComplete(s.id);
    await phone.engine.flushWrites();
    expect(await logged(logId)).toEqual([]);
  });

  it('a set ticked by accident then unticked: its rest stops too', async () => {
    await seed();
    await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    wait(5 * MIN);
    phone.engine.toggleComplete(phone.sets()[1].id);
    expect(phone.restRunning).toBe(true);
    wait(4000);
    phone.engine.toggleComplete(phone.sets()[1].id);
    expect(phone.restRunning).toBe(false);
    // Unticking an old set leaves the rest you are in alone.
    wait(MIN);
    phone.engine.toggleComplete(phone.sets()[1].id);
    phone.engine.toggleComplete(phone.sets()[0].id);
    expect(phone.restRunning).toBe(true);
  });

  it('800 typed for 80, ticked, then fixed: the real record later is still celebrated', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 8]]);
    wait(2 * DAY);
    const logId = await phone.start();
    await phone.log(BENCH, 0, 800, 8);
    expect(phone.engine.store.getState().prs[BENCH].heaviestWeight).toBe(800);
    phone.engine.changeWeight(phone.sets()[0].id, 80);
    await phone.engine.flushWrites();
    expect(phone.engine.store.getState().prs[BENCH].heaviestWeight).toBe(80);
    phone.celebrations = 0;
    await phone.log(BENCH, 1, 85, 8);
    expect(phone.celebrations).toBe(1);
    await phone.engine.finish();
    expect((await getWorkoutPrs(logId))[0]).toMatchObject({ weight: 85, reps: 8 });
  });

  it('the same sets as last time are not a record', async () => {
    await seed();
    // 7 reps: an estimated 1RM that does not come out round.
    await phone.train([[80, 7], [80, 7], [77.5, 10]]);
    wait(2 * DAY);
    const logId = await phone.start();
    phone.celebrations = 0;
    for (const [i, [w, reps]] of ([[80, 7], [80, 7], [77.5, 10]] as const).entries()) await phone.log(BENCH, i, w, reps);
    expect(phone.celebrations).toBe(0);
    await phone.engine.finish();
    expect(await getWorkoutPrs(logId)).toEqual([]);
  });

  it('an exercise removed by mistake comes back with its logged sets', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    await phone.log(ROW, 0, 60, 10);
    await phone.engine.removeExercise(BENCH, 'Bench Press');
    await settle();
    expect(phone.sets()).toEqual([]);
    phone.toasts.at(-1)!.action!.onPress();
    await settle();
    expect(phone.sets().map((x) => x.completed)).toEqual([true, false, false]);
    await expectScreenIsStored(logId);
    await phone.engine.finish();
    expect(await logged(logId)).toEqual([[80, 8]]);
  });

  it('wrong weight noticed three sets later: fixing it changes those sets and nothing else', async () => {
    await seed();
    const logId = await phone.start();
    for (const i of [0, 1, 2]) await phone.log(BENCH, i, 60, 8); // the bar was 15 kg, not 20
    for (const x of phone.sets()) phone.engine.changeWeight(x.id, 55);
    await expectScreenIsStored(logId);
    await phone.engine.finish();
    expect(await logged(logId)).toEqual([[55, 8], [55, 8], [55, 8]]);
    expect((await nextBench()).reason!.sentence).toContain('3×8 at 55 kg');
  });

  it('a double tap on Finish saves one workout', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    const [a, b] = await Promise.all([phone.engine.finish(), phone.engine.finish()]);
    expect([a, b]).toEqual([true, true]);
    expect((await q.listWorkoutLogs()).items.map((l) => l.id)).toEqual([logId]);
    expect(await logged(logId)).toEqual([[80, 8]]);
  });

  it('Undo on "3 sets set to..." leaves a set logged since then alone', async () => {
    await seed();
    const logId = await phone.start();
    await phone.engine.applyTargets(BENCH, [{ weight: 60, reps: 8 }]);
    phone.engine.toggleComplete(phone.sets()[0].id);
    phone.toasts.at(-1)!.action!.onPress();
    await phone.engine.flushWrites();
    expect(await logged(logId)).toEqual([[60, 8]]);
    expect(phone.sets().map((s) => s.weight)).toEqual([60, 0, 0]);
  });

  it('notes written, then all deleted: they are gone after Finish', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.engine.setNotesDraft('left shoulder hurts');
    await phone.engine.commitNotes();
    phone.engine.setNotesDraft('');
    await phone.engine.finish();
    expect((await q.getWorkoutLog(logId))!.notes).toBe('');
  });
});

describe('time does strange things', () => {
  it('left open overnight, finished next morning: it ends at the last set, not 14 hours later', async () => {
    await seed();
    const logId = await phone.start();
    for (let i = 0; i < 3; i++) await phone.log(BENCH, i, 80, 8); // 18:00 to 18:04, then home
    const lastSet = Date.now() - 2 * MIN;
    phone.killApp();
    wait(14 * HOUR);
    phone.openApp();
    await phone.openWorkout(logId);
    phone.toasts = [];
    await phone.engine.finish();
    const log = (await q.getWorkoutLog(logId))!;
    expect(log.endedAt).toBe(lastSet);
    expect(log.durationSeconds).toBe(4 * 60);
    // Nothing changes without a word.
    expect(phone.toasts.map((t) => t.description ?? '').join(' ')).toMatch(/last set/i);
  });

  it('left open overnight, a weight fixed in the morning: the night still does not count', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    await phone.log(BENCH, 1, 80, 8);
    wait(14 * HOUR);
    phone.engine.changeWeight(phone.sets()[0].id, 82.5);
    await phone.engine.flushWrites();
    wait(MIN);
    await phone.engine.finish();
    const log = (await q.getWorkoutLog(logId))!;
    expect(log.durationSeconds).toBeLessThan(10 * 60);
    expect(await logged(logId)).toEqual([[82.5, 8], [80, 8]]);
  });

  it('a long normal workout, and a paused one, keep their real length', async () => {
    await seed();
    const a = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    wait(100 * MIN); // an hour and a half of cardio, never logged
    await phone.engine.finish();
    expect((await q.getWorkoutLog(a))!.durationSeconds).toBe(102 * 60);

    const b = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.engine.pause();
    wait(5 * HOUR);
    phone.engine.resume();
    wait(10 * MIN);
    await phone.engine.finish();
    expect((await q.getWorkoutLog(b))!.durationSeconds).toBe(12 * 60);
  });

  it('the phone clock jumps back an hour mid-workout: it never ends before it began', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    wait(-HOUR);
    await phone.engine.finish();
    const log = (await q.getWorkoutLog(logId))!;
    expect(log.endedAt!).toBeGreaterThanOrEqual(log.startedAt);
    expect(await logged(logId)).toEqual([[80, 8]]);
  });

  it('the clock was 5 hours fast and is put right before Finish: an hour of training is not 0 minutes', async () => {
    await seed();
    const logId = await phone.start();
    for (let i = 0; i < 3; i++) { wait(18 * MIN); await phone.log(BENCH, i, 80, 8); }
    wait(-5 * HOUR);
    await phone.engine.finish();
    expect((await q.getWorkoutLog(logId))!.durationSeconds).toBe(58 * 60);
  });

  it('started 23:50, finished after midnight: one workout, on the evening it started', async () => {
    await seed();
    vi.setSystemTime(new Date(2026, 9, 5, 23, 50));
    const day = startOfDay(Date.now());
    const logId = await phone.start();
    for (let i = 0; i < 3; i++) { await phone.log(BENCH, i, 80, 8); wait(5 * MIN); }
    await phone.engine.finish();
    expect((await q.getWorkoutFeedForDay(day)).map((l) => l.id)).toEqual([logId]);
    expect(await q.getWorkoutFeedForDay(day + DAY)).toEqual([]);
    expect((await getExerciseLiftSets(BENCH)).map((s) => s.date)).toEqual(['2026-10-05', '2026-10-05', '2026-10-05']);
  });
});

describe('the gym is busy', () => {
  it('the bench is taken: swapping it keeps the sets already done and as many sets as were left', async () => {
    await seed({ superset: true });
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    await q.replaceExerciseInWorkout(logId, BENCH, DB_PRESS);
    await phone.engine.refresh();
    expect(await logged(logId)).toEqual([[80, 8]]);
    expect(phone.sets(DB_PRESS)).toHaveLength(2);
    expect(phone.sets(DB_PRESS).every((s) => s.supersetGroup === 1)).toBe(true);
    await expectScreenIsStored(logId);
  });

  it('a superset where one lift has warm-ups: rest starts after each round, not before', async () => {
    await seed({ superset: true, benchWarmups: 2 });
    await phone.start();
    const [w1, w2, b1, b2, b3] = phone.sets(BENCH);
    const [r1, r2, r3] = phone.sets(ROW);
    const rested = (s: { id: number }) => {
      const before = phone.rests.length;
      wait(MIN);
      phone.engine.toggleComplete(s.id);
      return phone.rests.length > before;
    };
    rested(w1); rested(w2);
    // Whichever of the two comes first.
    expect([r1, b1, b2, r2, r3, b3].map(rested)).toEqual([false, true, false, true, false, true]);
  });

  it('one lift of a superset is swapped after round 1: rest still comes after each round, also after a kill', async () => {
    await seed({ superset: true });
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    await phone.log(ROW, 0, 60, 8);
    await swap(logId, BENCH, DB_PRESS);
    const rested = (exerciseId: number, i: number) => {
      const before = phone.rests.length;
      wait(MIN);
      phone.engine.toggleComplete(phone.sets(exerciseId)[i].id);
      return phone.rests.length > before;
    };
    expect([rested(DB_PRESS, 0), rested(ROW, 1)]).toEqual([false, true]);
    await phone.engine.flushWrites();
    await settle();
    phone.killApp();
    phone.openApp();
    await phone.openWorkout(logId);
    expect([rested(DB_PRESS, 1), rested(ROW, 2)]).toEqual([false, true]);
  });

  it('a lighter plan session finished as planned: nothing to ask, the routine keeps its sets', async () => {
    await seed();
    plan.light = true;
    const logId = await phone.start();
    expect(phone.sets()).toHaveLength(2);
    await phone.log(BENCH, 0, 60, 8);
    // One set fewer still says nothing about the routine.
    phone.engine.removeSet(phone.sets()[1].id);
    await phone.engine.flushWrites();
    expect((await phone.engine.routinePlan())!.diff).toEqual({ changes: [], structural: false });
    expect(await phone.engine.finish('update')).toBe(true);
    expect((await getRoutineForSession(PUSH))!.slots.map((s) => s.sets)).toEqual([3, 3]);
    expect(await q.isLightWorkout(logId)).toBe(false);
  });

  it('a lighter plan session with a swap: the swap is offered, with the full number of sets', async () => {
    await seed();
    plan.light = true;
    const logId = await phone.start();
    await swap(logId, BENCH, DB_PRESS);
    expect(phone.sets(DB_PRESS)).toHaveLength(2);
    await phone.log(DB_PRESS, 0, 30, 8);
    const { diff } = (await phone.engine.routinePlan())!;
    expect(diff.changes).toMatchObject([{ kind: 'added', exerciseId: DB_PRESS, sets: 3 }, { kind: 'removed', exerciseId: BENCH }]);
    expect(await phone.engine.finish('update')).toBe(true);
    expect((await getRoutineForSession(PUSH))!.slots.map((s) => [s.exerciseId, s.sets])).toEqual([[DB_PRESS, 3], [ROW, 3]]);
  });

  it('a lighter plan session thrown away leaves no mark behind', async () => {
    await seed();
    plan.light = true;
    const logId = await phone.start();
    expect(await q.isLightWorkout(logId)).toBe(true);
    await phone.engine.discard();
    expect(await q.isLightWorkout(logId)).toBe(false);
  });

  it('the partner lift is skipped for today: the other one still gets its rest', async () => {
    await seed({ superset: true });
    await phone.start();
    phone.engine.skipExercise(ROW);
    phone.engine.toggleComplete(phone.sets()[0].id);
    expect(phone.restRunning).toBe(true);
  });

  it('an extra set for one lift of a superset still gets its rest', async () => {
    await seed({ superset: true });
    await phone.start();
    for (const i of [0, 1, 2]) { await phone.log(BENCH, i, 80, 8); await phone.log(ROW, i, 60, 8); }
    await phone.engine.addSet(BENCH);
    await settle();
    expect(phone.sets()[3].supersetGroup).toBe(1);
    const before = phone.rests.length;
    phone.engine.toggleComplete(phone.sets()[3].id);
    expect(phone.rests.length).toBe(before + 1);
  });

  it('starting another workout by accident does not touch the first', async () => {
    await seed();
    const first = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    wait(MIN);
    const second = await phone.start(null, 'Workout');
    await phone.engine.discard();
    expect((await q.getActiveWorkout())!.id).toBe(first);
    await phone.openWorkout(first);
    expect(await logged(first)).toEqual([[80, 8]]);
    expect(await q.getWorkoutLog(second)).toBeNull();
  });
});

describe('fixing it afterwards', () => {
  it('with warm-ups in it, the volume is the same number on every screen, and deleting it takes it away', async () => {
    await seed({ benchWarmups: 1 });
    const keep = await phone.start();
    await phone.log(BENCH, 0, 40, 10); // warm-up: never part of the volume
    await phone.log(BENCH, 1, 80, 8);
    await phone.engine.finish();
    wait(2 * HOUR);
    const gone = await phone.start(null, 'Extra');
    await q.addExerciseToWorkout(gone, BENCH);
    await phone.engine.refresh();
    await phone.log(BENCH, 0, 90, 5);
    await phone.engine.finish();

    const day = startOfDay(Date.now());
    const everywhere = async () => {
      const stats = await getProgressStats();
      return {
        history: (await q.listWorkoutLogs()).items.reduce((v, l) => v + l.totalVolume, 0),
        feed: (await q.listWorkoutFeedLogs()).items.reduce((v, l) => v + l.totalVolume, 0),
        day: (await q.getWorkoutFeedForDay(day)).reduce((v, l) => v + l.totalVolume, 0),
        calendar: Object.values(await getDailyCalendarMetrics()).reduce((v, d) => v + d.volume, 0),
        allTime: stats.totalVolume,
        week: stats.weeklyVolume.at(-1)!.volume,
        recap: (await getWeeklyRecap(Date.now())).totalVolume,
      };
    };
    const all = (v: number) => ({ history: v, feed: v, day: v, calendar: v, allTime: v, week: v, recap: v });
    expect(await everywhere()).toEqual(all(80 * 8 + 90 * 5));
    expect((await getProgressStats()).streak).toBe(1);
    await q.deleteWorkout(gone);
    expect(await everywhere()).toEqual(all(80 * 8));
    expect((await getExercisePRSummaries([BENCH]))[BENCH].heaviestWeight).toBe(80);
    expect((await nextBench()).weight).toBeLessThanOrEqual(82.5);
    await q.deleteWorkout(keep);
    expect(await everywhere()).toEqual(all(0));
    expect((await getProgressStats()).streak).toBe(0);
  });

  it('a set added, one fixed and one deleted after Finish: every number moves together', async () => {
    await seed();
    const logId = await phone.train([[80, 8], [800, 8], [80, 6]]);
    const [, typo, last] = (await q.getWorkoutLog(logId))!.sets;
    await q.updateSet(typo.id, { weight: 82.5 });
    await q.removeSet(last.id);
    const extra = await q.addSet(logId, BENCH);
    await q.updateSet(extra, { weight: 70, reps: 10, completed: true });

    const volume = 80 * 8 + 82.5 * 8 + 70 * 10;
    const log = (await q.getWorkoutLog(logId))!;
    expect(log.totalVolume).toBe(volume);
    expect(workingSetVolume(log.sets)).toBe(volume);
    expect((await q.listWorkoutLogs()).items[0].totalVolume).toBe(volume);
    expect((await q.listWorkoutFeedLogs()).items[0].totalVolume).toBe(volume);
    expect((await getExerciseLiftSets(BENCH)).reduce((v, s) => v + s.weightKg * s.reps, 0)).toBe(volume);
    expect((await getExercisePRSummaries([BENCH]))[BENCH].heaviestWeight).toBe(82.5);
    expect((await getWorkoutPrs(logId))[0]).toMatchObject({ weight: 82.5 });
    // And the coach works from the fixed numbers.
    expect(Math.max(...(await nextBench()).sets.map((t) => t.weight))).toBeLessThanOrEqual(85);
  });

  it('a set remembered days later counts on the day of its workout, for records too', async () => {
    await seed();
    const monday = await phone.train([[80, 8]]);
    const mondayDay = startOfDay(Date.now());
    wait(2 * DAY);
    const wednesday = await phone.train([[85, 8]]);
    wait(DAY);
    const extra = await q.addSet(monday, BENCH);
    await q.updateSet(extra, { weight: 90, reps: 8, completed: true });

    expect((await getExerciseLiftSets(BENCH)).map((s) => s.date)).toEqual(['2026-10-05', '2026-10-05', '2026-10-07']);
    // 90 on Monday came first, so 85 on Wednesday was no record.
    expect((await getWorkoutPrs(monday))[0]).toMatchObject({ weight: 90 });
    expect(await getWorkoutPrs(wednesday)).toEqual([]);
    expect((await getPeriodPrs(mondayDay, mondayDay + DAY)).map((p) => p.maxWeight)).toEqual([90]);
  });

  it('a workout moved to its real date, a month ago: today starts lighter, as the coach says', async () => {
    await seed();
    const logId = await phone.train([[100, 8], [100, 8], [100, 8]]);
    await q.retimeWorkoutLog(logId, { kind: 'date', startedAt: Date.now() - 40 * DAY });
    const coach = await nextBench();
    expect(coach.reasonCode).toBe('comeback');
    const next = await q.startWorkout(PUSH, 'Push');
    expect((await storedSets(next)).map((s) => s.weight)).toEqual(coach.sets.map((t) => t.weight));
  });
});

describe('what the coach says next time', () => {
  it('"Tired" counts for the whole workout, also past midnight', async () => {
    await seed();
    await phone.train([[100, 8], [100, 8], [100, 8]]);
    wait(3 * DAY);
    const rested = await nextBench();
    const started = Date.now();
    await setTodayReadiness('tired', started);
    const tired = await nextBench();
    expect(tired.weight).toBeLessThan(rested.weight);
    wait(DAY);
    const [open] = await getSessionSuggestions([BENCH], PUSH, 'metric', {}, { now: started });
    expect(open!.sets).toEqual(tired.sets);
    // A workout started now does not carry yesterday's answer.
    expect((await nextBench()).sets).toEqual(rested.sets);
  });

  it('"Go lighter": the workout starts with the weights Home showed, and Undo brings the usual ones back', async () => {
    await seed();
    await phone.train([[100, 8], [100, 8], [100, 8]]);
    wait(3 * DAY);
    await setTodayReadiness('tired');
    const shown = await getLighterLifts(PUSH, 'metric');
    // Only the bench has a weight to lower; the row was never done.
    expect(shown.map((l) => l.exerciseId)).toEqual([BENCH]);
    expect(shown[0]!.to).toBeLessThan(100);
    expect(shown[0]!.to).toBeLessThan(shown[0]!.from);
    const lighter = await q.startWorkout(PUSH, 'Push');
    expect((await storedSets(lighter)).map((s) => s.weight)).toEqual([97.5, 97.5, 97.5]);
    expect(shown[0]!.to).toBe(97.5);
    await q.deleteWorkout(lighter);
    await clearTodayReadiness();
    const usual = await q.startWorkout(PUSH, 'Push');
    expect((await storedSets(usual)).map((s) => s.weight)).toEqual([100, 100, 100]);
  });

  it('"Go lighter" after weeks away does not lower a comeback a second time', async () => {
    await seed();
    await phone.train([[100, 8], [100, 8], [100, 8]]);
    wait(40 * DAY);
    const back = (await nextBench()).sets;
    await setTodayReadiness('tired');
    expect(await getLighterLifts(PUSH, 'metric')).toEqual([]);
    const next = await q.startWorkout(PUSH, 'Push');
    expect((await storedSets(next)).map((s) => s.weight)).toEqual(back.map((t) => t.weight));
  });

  it('a workout left open past the comeback line keeps the targets it started with', async () => {
    await seed();
    await phone.train([[100, 8], [100, 8], [100, 8]]);
    wait(26 * DAY);
    const started = Date.now();
    const atStart = await nextBench();
    wait(6 * DAY);
    const [open] = await getSessionSuggestions([BENCH], PUSH, 'metric', {}, { now: started });
    expect(open!.sets).toEqual(atStart.sets);
    expect(open!.reasonCode).not.toBe('comeback');
    // A workout started now does come back lighter.
    expect((await nextBench()).reasonCode).toBe('comeback');
  });

  it('stopped after one good set: no extra weight, and the reason says why', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 7]]);
    wait(2 * DAY);
    await phone.train([[82.5, 8]]); // the phone rang; 1 of 3 sets
    const s = await nextBench();
    expect(s.sets).toEqual([{ weight: 82.5, reps: 8 }, { weight: 82.5, reps: 8 }, { weight: 82.5, reps: 8 }]);
    expect(s.reasonText).toMatch(/1 of 3 sets/);
    expect(s.reason!.sentence).toMatch(/1 of 3 sets/);
  });

  it('800 typed for 80 and never noticed: the next workout is not built on 800', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 7]]);
    wait(2 * DAY);
    await phone.train([[80, 8], [80, 8], [80, 8]]);
    wait(2 * DAY);
    await phone.train([[80, 8], [800, 8], [80, 8]]);
    wait(2 * DAY);
    const s = await nextBench();
    expect(Math.max(...s.sets.map((t) => t.weight))).toBeLessThanOrEqual(82.5);
    expect(s.reason!.sentence).toMatch(/800 kg.*looks like a typo/);
    const next = await phone.start();
    expect((await storedSets(next)).every((x) => x.weight <= 82.5)).toBe(true);
  });

  it('a pound lifter: the weight on the bar is the weight shown, and steps are 5 lb', async () => {
    phone.unit = 'imperial';
    await seed();
    await db().runAsync(`INSERT INTO user_profile (name, goal, unit, experience_level, updated_at) VALUES ('A', 'strength', 'imperial', 'intermediate', 1)`);
    const lb = (n: number) => n * 0.45359237;
    await phone.train([[lb(135), 8], [lb(135), 8], [lb(135), 8]]);
    const s = await nextBench();
    expect(s.sets.map((t) => Math.round((t.weight / lb(1)) * 100) / 100)).toEqual([140, 140, 140]);
    expect(s.reason!.sentence).toContain('3×8 at 135 lb');
  });
});

describe('rest: the header, the timer and the routine agree', () => {
  const rest = (exerciseId: number) => phone.engine.store.getState().restSeconds[exerciseId];
  const routineRest = async () => (await getRoutineForSession(PUSH))!.slots.map((s) => s.restSeconds);

  it('Off picked while its rest runs: the timer stops, for one exercise and for all', async () => {
    await seed();
    await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.engine.setRest(ROW, 0);
    expect(phone.restRunning).toBe(true); // another exercise's rest is not this one
    phone.engine.setRest(BENCH, 0);
    expect(phone.restRunning).toBe(false);
    phone.engine.setRest(BENCH, 60);
    await phone.log(BENCH, 1, 80, 8);
    expect(phone.restRunning).toBe(true);
    phone.engine.setRestForAll(0);
    expect(phone.restRunning).toBe(false);
  });

  it('Off for all, then an exercise is swapped and one added: they are Off too, also after a kill', async () => {
    await seed();
    const logId = await phone.start();
    phone.engine.setRestForAll(0);
    await q.replaceExerciseInWorkout(logId, ROW, DB_PRESS);
    phone.killApp();
    phone.openApp();
    await phone.openWorkout(logId);
    expect(rest(DB_PRESS)).toBe(0);
    await phone.log(DB_PRESS, 0, 30, 8);
    expect(phone.rests).toEqual([]);
  });

  it('a swapped exercise keeps the rest of the one it replaces', async () => {
    await seed();
    const logId = await phone.start();
    phone.engine.setRest(BENCH, 0);
    await q.replaceExerciseInWorkout(logId, BENCH, DB_PRESS);
    phone.engine.onReplaced(logId, BENCH, DB_PRESS);
    await phone.engine.refresh();
    expect(rest(DB_PRESS)).toBe(0);
    await phone.log(DB_PRESS, 0, 30, 8);
    expect(phone.rests).toEqual([]);
  });

  it('killed during a rest, reopened, Off picked: the resumed rest stops', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.killApp();
    phone.openApp();
    await phone.openWorkout(logId);
    phone.restRunning = true; // the rest bar picked it up again (use-rest-timer.ts)
    phone.engine.setRest(BENCH, 0);
    expect(phone.restRunning).toBe(false);
  });

  it('the set or exercise that started the rest is removed: the rest ends', async () => {
    await seed();
    await phone.start();
    await phone.log(BENCH, 0, 80, 8);
    phone.engine.removeSet(phone.sets()[0].id);
    expect(phone.restRunning).toBe(false);
    await phone.engine.flushWrites();
    await phone.log(BENCH, 0, 80, 8);
    expect(phone.restRunning).toBe(true);
    await phone.engine.removeExercise(BENCH, 'Bench Press');
    expect(phone.restRunning).toBe(false);
  });

  it('rest changed in the routine during the workout: the workout follows, and Finish does not put the old one back', async () => {
    await seed();
    await phone.start();
    phone.engine.setRest(ROW, 60);
    await phone.log(BENCH, 0, 80, 8);
    await db().runAsync('UPDATE template_exercises SET rest_seconds = 0 WHERE exercise_id = ?', BENCH);
    await db().runAsync('UPDATE template_exercises SET rest_seconds = 180 WHERE exercise_id = ?', ROW);
    await phone.engine.refresh();
    expect([rest(BENCH), rest(ROW)]).toEqual([0, 60]); // picked here beats the routine
    await db().runAsync('UPDATE template_exercises SET rest_seconds = 45 WHERE exercise_id = ?', BENCH);
    expect(await phone.engine.finish()).toBe(true);
    expect(await routineRest()).toEqual([45, 60]);
  });
});

describe('odd sets', () => {
  it('a set added after a warm-up or a drop starts from the last working set', async () => {
    await seed();
    const logId = await phone.start(null, 'Free');
    await q.addExerciseToWorkout(logId, BENCH);
    await phone.engine.refresh();
    await phone.log(BENCH, 0, 80, 8);
    await phone.engine.addWarmUp(BENCH);
    await phone.engine.addSet(BENCH);
    await settle();
    expect((await storedSets(logId)).at(-1)).toMatchObject({ weight: 80, reps: 8 });
    await phone.engine.addDrop(phone.sets().at(-1)!.id);
    await settle();
    await phone.engine.addSet(BENCH);
    await settle();
    expect((await storedSets(logId)).at(-1)).toMatchObject({ weight: 80, reps: 8 });
  });

  it('a drop set shows right under the set it belongs to, not at the end', async () => {
    await seed();
    await phone.start();
    await phone.engine.addDrop(phone.sets()[0].id);
    await settle();
    expect(phone.sets().map((s) => s.setType ?? 'working')).toEqual(['working', 'drop', 'working', 'working']);
  });

  it('skipped today, then swapped in or added again: it is no longer collapsed as skipped', async () => {
    await seed();
    const logId = await phone.start();
    phone.engine.skipExercise(BENCH);
    phone.engine.skipExercise(ROW);
    await phone.engine.removeExercise(ROW, 'Barbell Row');
    await q.addExerciseToWorkout(logId, ROW);
    await phone.engine.refresh();
    await q.replaceExerciseInWorkout(logId, ROW, BENCH);
    phone.engine.onReplaced(logId, ROW, BENCH);
    expect(phone.engine.store.getState().skipped).toEqual([]);
  });

  it('ticked without its numbers: it still counts as done, and it is said once per exercise', async () => {
    await seed();
    const logId = await phone.start();
    await phone.log(BENCH, 0, 0, 5);
    await phone.log(BENCH, 1, 0, 5);
    await phone.log(ROW, 0, 0, 5);
    expect(phone.toasts.map((t) => t.title)).toEqual(['That set has no weight yet']);
    await phone.log(ROW, 1, 0, 0);
    expect(phone.toasts.at(-1)).toMatchObject({ title: 'That set has no reps yet', description: 'Tap the dash next to Barbell Row to add them.' });
    expect(await logged(logId)).toEqual([[0, 5], [0, 5]]);
  });

  it('a failed set of 0 reps: no record, and next time does not ask for 0 reps', async () => {
    await seed();
    await phone.train([[80, 8], [90, 0]]);
    expect((await getExercisePRSummaries([BENCH]))[BENCH].heaviestWeight).toBe(80);
    wait(2 * DAY);
    const next = await q.startWorkout(PUSH, 'Push');
    expect((await storedSets(next)).every((s) => s.reps > 0)).toBe(true);
  });
});

describe('something else changes while the workout is open', () => {
  it("last workout's typo is fixed, or that workout deleted: last time and records follow", async () => {
    await seed();
    await phone.train([[80, 8]]);
    wait(2 * DAY);
    const typo = await phone.train([[800, 8]]);
    wait(2 * DAY);
    await phone.start();
    const seen = () => {
      const s = phone.engine.store.getState();
      return [s.lastSets[BENCH][0].weight, s.prs[BENCH].heaviestWeight];
    };
    expect(seen()).toEqual([800, 800]);
    const [row] = (await q.getWorkoutLog(typo))!.sets;
    await q.updateSet(row.id, { weight: 85 });
    await phone.engine.refresh();
    expect(seen()).toEqual([85, 85]);
    wait(MIN);
    await q.discardWorkout(typo);
    await phone.engine.refresh();
    expect(seen()).toEqual([80, 80]);
  });

  it('switched to pounds mid-workout: the weights stay, the target becomes one the plates can make', async () => {
    await seed();
    await phone.train([[80, 8], [80, 8], [80, 8]]);
    wait(2 * DAY);
    await phone.start();
    await phone.log(BENCH, 0, 82.5, 8);
    const before = phone.sets().map((s) => s.weight);
    phone.unit = 'imperial';
    await phone.engine.refresh();
    await settle();
    expect(phone.sets().map((s) => s.weight)).toEqual(before);
    const lbs = phone.engine.store.getState().suggestions[BENCH].sets[0].weight / 0.45359237;
    expect(Math.abs(lbs / 5 - Math.round(lbs / 5))).toBeLessThan(0.01);
  });
});
