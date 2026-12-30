import { beforeEach, describe, expect, it, vi } from 'vitest';

import { demoClient } from '../../../web/src/lib/demo/db';
import { demoTables } from '../../../web/src/lib/demo/fixtures';
import { importBatchAction } from '../../../web/src/lib/import-actions';
import { getAllTimeVolume, getBodyweight, getDashboard, getExerciseHistory, getKeyLiftProgress, getMuscleSplit, getPlanOverview, getPlanReport, getRecords, getTrainingDays, getWorkingVolumesForLogs } from '../../../web/src/lib/queries';
import { savePref } from '../../../web/src/lib/save-pref';
import { okToLeave, setUnsaved } from '../../../web/src/lib/unsaved';

/** The web's reads and import against the demo database, which hands out 1000 rows at most like the real one. */
const fail = vi.hoisted(() => ({ on: null as null | ((table: string, op: string) => boolean) }));
const zone = vi.hoisted(() => ({ tz: 'UTC' }));
const who = vi.hoisted(() => ({ id: 'me' }));

vi.mock('server-only', () => ({}));
// By path: next is installed for the web only.
vi.mock('../../../web/node_modules/next/cache.js', () => ({ revalidatePath: () => {} }));
vi.mock('../../../web/node_modules/next/headers.js', () => ({ headers: async () => ({ get: () => zone.tz }) }));
vi.mock('../../../web/src/lib/supabase', () => ({
  supabaseForUser: async () => {
    const real = demoClient();
    const from = (table: string) => {
      const query = real.from(table) as unknown as Record<string, unknown>;
      // The op is the first call of a query: select, insert, update…
      return new Proxy(query, {
        get: (target, op: string) => {
          if (fail.on?.(table, op)) {
            const broken: unknown = new Proxy({}, { get: (_, key) => (key === 'then' ? (done: (v: unknown) => void) => done({ data: null, error: { message: 'x' } }) : () => broken) });
            return () => broken;
          }
          return (target[op] as (...a: unknown[]) => unknown).bind(target);
        },
      });
    };
    return { userId: who.id, supabase: { ...real, from } };
  },
}));

type Row = Record<string, unknown>;
const tables = () => (globalThis as unknown as { __inclineDemoDb: Record<string, Row[]> }).__inclineDemoDb;
const DAY = 86_400_000;
const BENCH = 'seed:1';

/** `workouts` of 20 bench sets of 10 x 10 kg, two days apart, the newest an hour ago. */
function fill(workouts: number) {
  const now = Date.now() - 3_600_000;
  for (let w = 0; w < workouts; w++) {
    const at = new Date(now - w * 2 * DAY).toISOString();
    const log = `log-${String(w).padStart(4, '0')}`;
    tables().workout_logs!.push({ id: log, user_id: 'me', name: 'Push', started_at: at, ended_at: at, duration_seconds: 60, total_volume: 5, unit: 'metric', notes: '', template_id: null, deleted_at: null });
    for (let s = 0; s < 20; s++) {
      tables().set_entries!.push({
        id: `${log}-${String(s).padStart(2, '0')}`, user_id: 'me', workout_log_id: log, ref_type: 'catalog', catalog_external_id: BENCH, user_exercise_id: null,
        set_index: s, weight: 10, reps: 10, completed: true, set_type: 'working', deleted_at: null, created_at: new Date().toISOString(),
      });
    }
  }
}

beforeEach(() => {
  fail.on = null;
  zone.tz = 'UTC';
  who.id = 'me';
  (globalThis as unknown as { __inclineDemoDb: Record<string, Row[]> }).__inclineDemoDb = {
    profiles: [{ user_id: 'me', name: 'Me', unit: 'metric', deleted_at: null }], workout_logs: [], set_entries: [], exercises: [], user_exercises: [], user_preferences: [], bodyweight_entries: [],
  };
});

describe('totals with more than 1000 sets', () => {
  it('every workout counts, in the week and for all time', async () => {
    fill(120);
    const dashboard = await getDashboard();
    expect(dashboard.totalSessions).toBe(120);
    expect(dashboard.last7.volume).toBe(4 * 2000);
    expect(dashboard.recent.map((l) => dashboard.workingVolumeByLog[l.id])).toEqual([2000, 2000, 2000, 2000, 2000]);
    expect(await getAllTimeVolume('metric')).toBe(120 * 2000);
  });

  it('counts past 1000 workouts', async () => {
    fill(1);
    const [log] = tables().workout_logs!;
    for (let i = 0; i < 1100; i++) tables().workout_logs!.push({ ...log, id: `more-${i}` });
    expect((await getDashboard()).totalSessions).toBe(1101);
  });

  it('a workout without sets is left out rather than shown as 0', async () => {
    fill(1);
    tables().set_entries = [];
    expect((await getWorkingVolumesForLogs(['log-0000'], new Map(), 'metric')).has('log-0000')).toBe(false);
  });

  it('a group of workouts with more than 1000 sets is read to the end', async () => {
    fill(1);
    const [set] = tables().set_entries!;
    for (let i = 0; i < 1500; i++) tables().set_entries!.push({ ...set, id: `x-${String(i).padStart(5, '0')}` });
    expect(await getAllTimeVolume('metric')).toBe(1520 * 100);
  });

  it('records keep an old best, and long sets give no e1RM', async () => {
    fill(120);
    Object.assign(tables().set_entries!.at(-1)!, { weight: 100, reps: 5 });
    Object.assign(tables().set_entries!.at(-2)!, { weight: 90, reps: 30 });
    const [bench] = await getRecords('metric');
    expect(bench).toMatchObject({ heaviest: 100, sets: 2400 });
    expect(bench!.bestE1rm).toBeCloseTo(116.67);
    const history = await getExerciseHistory({ ref_type: 'catalog', catalog_external_id: BENCH });
    expect(history).toHaveLength(2400);
    expect(history[0]!.startedAt < history.at(-1)!.startedAt).toBe(true);
  });

  it('muscles go by the day of the workout, not the day a set was saved', async () => {
    fill(120);
    const chest = (await getMuscleSplit(7)).find((m) => m.muscle === 'chest');
    expect(chest?.sets).toBe(80);
  });
});

describe('reads', () => {
  it('days are the viewer’s', async () => {
    fill(1);
    Object.assign(tables().workout_logs![0]!, { started_at: '2026-03-01T20:00:00Z', ended_at: '2026-03-01T21:00:00Z' });
    expect([...(await getTrainingDays(2026)).keys()]).toEqual(['2026-03-01']);
    zone.tz = 'Asia/Kolkata';
    expect([...(await getTrainingDays(2026)).keys()]).toEqual(['2026-03-02']);
  });

  it('bodyweight keeps the newest entries, oldest first', async () => {
    for (let i = 0; i < 10; i++) tables().bodyweight_entries!.push({ id: `b${i}`, user_id: 'me', weight: 70 + i, unit: 'kg', recorded_at: new Date(i * DAY).toISOString(), deleted_at: null });
    expect((await getBodyweight(3)).map((b) => b.weight)).toEqual([77, 78, 79]);
  });

  it('a failed load is an error, not an empty account', async () => {
    fail.on = (table) => table === 'workout_logs';
    await expect(getDashboard()).rejects.toThrow("Couldn't load");
  });

  it('key lifts and the plan report date sets by their workout and use the person’s unit', async () => {
    const demo = demoTables(false);
    // As after an import: every set was saved just now.
    for (const s of demo.set_entries!) s.created_at = new Date().toISOString();
    demo.profiles![0]!.unit = 'imperial';
    (globalThis as unknown as { __inclineDemoDb: Record<string, Row[]> }).__inclineDemoDb = demo;
    who.id = 'user_demo';
    const plan = demo.user_programs![0]!;
    const overview = await getPlanOverview(plan.id as string);
    const lifts = await getKeyLiftProgress(plan.key_lifts);
    const report = await getPlanReport(overview!, lifts);
    // Bench peaked before the plan started; dated by when they were saved, both numbers would be the same.
    expect(lifts[0]!.startE1rm!).toBeGreaterThan(lifts[0]!.bestE1rm!);
    expect(report!.ready).toBe(true);
    expect(report!.summary).not.toMatch(/ kg/);
  });

  it('a preference is not saved over ones that could not be read', async () => {
    tables().user_preferences!.push({ user_id: 'me', payload: { weeklyWorkoutGoal: 3 } });
    fail.on = (table, op) => table === 'user_preferences' && op === 'select';
    await expect(savePref({ mascot: 'off' })).rejects.toThrow();
    fail.on = null;
    await savePref({ mascot: 'off' });
    expect(tables().user_preferences).toHaveLength(1);
    expect(tables().user_preferences![0]!.payload).toEqual({ weeklyWorkoutGoal: 3, mascot: 'off' });
  });
});

describe('import', () => {
  const custom = (name: string, equipment: string, notes = '') => ({ ref: { kind: 'custom', name, equipment }, fallbackName: name, notes, sets: [{ weight: 20, reps: 8, rpe: null, setType: 'working' }] });
  const batch = {
    targetUnit: 'kg',
    workouts: [{ title: 'Arms', startIso: '2024-05-01T10:00:00.000Z', endIso: '2024-05-01T11:00:00.000Z', notes: 'Good one', fileUnit: 'kg', exercises: [custom('Curl (Barbell)', 'barbell', 'Slow'), custom('Curl (Dumbbell)', 'dumbbell')] }],
  };
  const live = (table: string) => tables()[table]!.filter((r) => r.deleted_at == null);

  it('a workout whose sets fail is taken back, and importing again brings it whole', async () => {
    fail.on = (table, op) => table === 'set_entries' && op === 'insert';
    const first = await importBatchAction(batch);
    expect(first.importedWorkouts).toBe(0);
    expect(first.failed[0]!.error).toContain('Import again');
    expect(live('workout_logs')).toEqual([]);

    fail.on = null;
    expect(await importBatchAction(batch)).toMatchObject({ importedWorkouts: 1, importedSets: 2, skippedExisting: 0 });
    expect(live('workout_logs')).toHaveLength(1);
    expect(live('workout_logs')[0]!.notes).toBe('Good one\nCurl (Barbell): Slow');
    expect(live('set_entries').map((s) => s.created_at)).toEqual(['2024-05-01T10:00:00.000Z', '2024-05-01T10:00:00.000Z']);
    expect(await importBatchAction(batch)).toMatchObject({ importedWorkouts: 0, skippedExisting: 1 });
  });

  it('says so when a workout could not be taken back', async () => {
    fail.on = (table, op) => (table === 'set_entries' && op === 'insert') || (table === 'workout_logs' && op === 'update');
    expect((await importBatchAction(batch)).failed[0]!.error).toContain('still in Workouts');
  });

  it('a workout left empty by an import that was cut off is brought in whole', async () => {
    await importBatchAction(batch);
    tables().set_entries = [];
    expect(await importBatchAction(batch)).toMatchObject({ importedWorkouts: 1, importedSets: 2, skippedExisting: 0 });
    expect(live('workout_logs')).toHaveLength(1);
  });

  it('stops when it cannot tell what is already here', async () => {
    fail.on = (table, op) => table === 'workout_logs' && op === 'select';
    await expect(importBatchAction(batch)).rejects.toThrow();
    expect(live('workout_logs')).toEqual([]);
  });

  it('barbell and dumbbell stay two exercises, and a deleted one is not used again', async () => {
    tables().user_exercises!.push({ id: 'gone', user_id: 'me', name: 'Curl (Barbell)', deleted_at: '2024-01-01T00:00:00Z' });
    await importBatchAction(batch);
    const ids = live('set_entries').map((s) => s.user_exercise_id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).not.toContain('gone');
  });
});

describe('leaving an editor', () => {
  it('asks only when something is unsaved', () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('window', { confirm });
    expect(okToLeave()).toBe(true);
    setUnsaved('Discard?');
    expect(okToLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledWith('Discard?');
    setUnsaved(null);
    vi.unstubAllGlobals();
  });
});
