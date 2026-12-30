import { asRepQuality, type RepQuality } from '@/contracts/coaching/rep-quality';
import type { Audience } from '@/contracts/social/visibility';
import { addDays } from '@/contracts/plans/plan-progress';
import { comebackLoad } from '@/contracts/plans/crowds';
import { lightSets } from '@/contracts/plans/plan-adapt';
import { track } from '@/lib/telemetry/track';
import { clampWarmups, warmupSeedWeight, warmupStepKg } from '@/contracts/templates/warmups';
import { openDatabase } from '../client';
import { PAGINATION } from '@/constants/config';
import { newUuid } from '@/lib/uuid';
import { dropSetLoad } from '@/coaching/plates';
import type { StepRule } from '@/contracts/coaching/load-step';
import { enqueueSync } from '@/sync/outbox';
import { exerciseRefFromRow } from '@/sync/exercise-ref';
import type { SQLiteDatabase } from 'expo-sqlite';
import { closingTimes, retimeWorkout, type OpenWorkout, type RetimeChange, type RetimeResult } from '@/contracts/workout-time';
import { mutate, type Tx } from '../write';
import type {
  FeedExercise,
  FeedWorkoutLog,
  MuscleGroup,
  Paginated,
  SetType,
  Unit,
  WorkoutLog,
} from '../types';
import { getCelebrationPrExercises } from './coaching/prs';
import { getLighterStart } from './coaching/suggestions';
import { targetAt } from '@/contracts/coaching/set-targets';
import { captureError } from '@/lib/error-sink';
import { bestSet } from '@/contracts/coaching/best-set';
import { exerciseRefKeyFromRow } from '@/sync/exercise-ref';
import { enqueueLogUpserts } from './log-outbox';
import { undelete } from './restore-workout';
import { enqueueSetUpserts, type SetSyncRow } from './set-outbox';
import { deletePhotosForWorkout, deletePhotosForWorkouts, listPhotosForWorkouts } from './photos';
import { getLastSetsForExercise, getLastSetsForExercises } from './exercises';
import { readCurrentGymUuid, writeCurrentGymTx } from './gyms';
import {
  getSessionSets,
  getWorkingVolumes,
  mapLog,
  recomputeVolume,
  type LogRow,
  type SessionWorkout,
  type SetRow,
  type TemplateExerciseRow,
} from './helpers';
import { ghostWorkingSql, type SessionGhost } from '@/lib/session-ghost';
import { volatileKey } from '@/lib/session-volatile';

export type { SessionGhost };

export interface MuscleSplit {
  muscle: MuscleGroup;
  percentage: number;
  sets: number;
}

export async function enqueueLogUpsert(tx: Tx, logId: number): Promise<void> {
  await enqueueLogUpserts(tx, [logId]);
}



/**
 * Stored `total_volume` of an OPEN session is settled once, at finish — the
 * session screen derives live volume in JS, so recomputing (and re-enqueuing
 * the log) on every committed field was pure write amplification. Edits to a
 * finished log still recompute here so history stays honest.
 */
async function settleVolume(
  tx: Tx,
  row: { workout_log_id: number; log_ended_at: number | null } | undefined,
): Promise<void> {
  if (!row || row.log_ended_at == null) return;
  await recomputeVolume(row.workout_log_id, tx);
  await enqueueLogUpsert(tx, row.workout_log_id);
}

/** Calculate the muscle group distribution for a completed workout (by completed set count). */
export async function getWorkoutMuscleSplit(logId: number): Promise<MuscleSplit[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ primary_muscle: string; count: number }>(
    `SELECT e.primary_muscle, COUNT(s.id) as count
     FROM set_entries s
     JOIN exercises e ON e.id = s.exercise_id
     WHERE s.workout_log_id = ? AND s.completed = 1 AND s.deleted_at IS NULL
     GROUP BY e.primary_muscle
     ORDER BY count DESC`,
    logId,
  );
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  if (total === 0) return [];
  return rows.map((r) => ({
    muscle: r.primary_muscle as MuscleGroup,
    percentage: Math.round((r.count / total) * 100),
    sets: r.count,
  }));
}

export async function getActiveWorkout(): Promise<SessionWorkout | null> {
  const db = await openDatabase();
  const log = await db.getFirstAsync<LogRow>(
    'SELECT * FROM workout_logs WHERE ended_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1',
  );
  if (!log) return null;
  return { ...mapLog(log), sets: await getSessionSets(log.id) };
}

/** The open workout and when its last set was ticked, read fresh: is it still going? */
export async function getOpenWorkout(): Promise<OpenWorkout | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ id: number; name: string; started_at: number; last_at: number | null }>(
    `SELECT w.id, w.name, w.started_at,
            (SELECT MAX(s.updated_at) FROM set_entries s
             WHERE s.workout_log_id = w.id AND s.completed = 1 AND s.deleted_at IS NULL) AS last_at
     FROM workout_logs w WHERE w.ended_at IS NULL AND w.deleted_at IS NULL
     ORDER BY w.started_at DESC LIMIT 1`,
  );
  if (!row) return null;
  const kept = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', volatileKey(row.id));
  let paused = false;
  try {
    paused = typeof (JSON.parse(kept?.value ?? 'null') as { pausedAt?: unknown } | null)?.pausedAt === 'number';
  } catch {
    // Unreadable: treat it as not paused, the question changes nothing by itself.
  }
  return { id: row.id, name: row.name, startedAt: row.started_at, lastSetAt: row.last_at, paused };
}

export async function getWorkoutLog(id: number): Promise<SessionWorkout | null> {
  const db = await openDatabase();
  const log = await db.getFirstAsync<LogRow>(
    'SELECT * FROM workout_logs WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  if (!log) return null;
  return { ...mapLog(log), sets: await getSessionSets(log.id) };
}

/** Changes when any other finished workout is edited, moved, deleted or synced in. */
export async function getHistoryStamp(logId: number): Promise<string> {
  const db = await openDatabase();
  const r = await db.getFirstAsync<{ n: number; at: number }>(
    'SELECT COUNT(*) AS n, COALESCE(SUM(updated_at), 0) AS at FROM workout_logs WHERE id != ? AND ended_at IS NOT NULL',
    logId,
  );
  return `${r?.n ?? 0}:${r?.at ?? 0}`;
}

/** kv key: this workout started as a lighter plan session, with half its routine's sets. */
const lightKey = (logId: number) => `session:${logId}:light`;

/** Fewer sets than the routine were planned: at finish that is not a change to it. */
export async function isLightWorkout(logId: number): Promise<boolean> {
  const db = await openDatabase();
  return (await db.getFirstAsync('SELECT 1 AS light FROM kv WHERE key = ?', lightKey(logId))) != null;
}

export async function getRestDefaultsForSession(logId: number): Promise<Record<number, number>> {
  const db = await openDatabase();
  const log = await db.getFirstAsync<{ template_id: number | null }>(
    'SELECT template_id FROM workout_logs WHERE id = ?',
    logId,
  );
  const exRows = await db.getAllAsync<{ exercise_id: number }>(
    'SELECT DISTINCT exercise_id FROM set_entries WHERE workout_log_id = ? AND deleted_at IS NULL',
    logId,
  );
  const ids = exRows.map((e) => e.exercise_id);
  if (ids.length === 0) return {};
  const map: Record<number, number> = {};
  if (log?.template_id != null) {
    const teRows = await db.getAllAsync<{ exercise_id: number; rest_seconds: number }>(
      'SELECT exercise_id, rest_seconds FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL',
      log.template_id,
    );
    for (const te of teRows) map[te.exercise_id] = te.rest_seconds;
  }
  const placeholders = ids.map(() => '?').join(',');
  const exDefaults = await db.getAllAsync<{ id: number; default_rest_seconds: number }>(
    `SELECT id, default_rest_seconds FROM exercises WHERE id IN (${placeholders})`,
    ...ids,
  );
  for (const ex of exDefaults) {
    if (map[ex.id] === undefined) map[ex.id] = ex.default_rest_seconds;
  }
  return map;
}

export async function startWorkout(templateId: number | null, name: string): Promise<number> {
  // Coalesce concurrent same-workout starts (double-tap, StrictMode remount):
  // a repeat joins the in-flight start instead of opening an orphan log that
  // getActiveWorkout would hide. Keyed so a genuinely different start is
  // never swallowed; mutate() serialises the bodies themselves. Intentional
  // second starts go through the UI conflict dialog, which discards first.
  const key = `${templateId ?? 'empty'}|${name}`;
  const running = _starting.get(key);
  if (running) return running;
  const pending = startWorkoutInner(templateId, name);
  _starting.set(key, pending);
  try {
    return await pending;
  } finally {
    if (_starting.get(key) === pending) _starting.delete(key);
  }
}

const _starting = new Map<string, Promise<number>>();

/** The unit on this person's plates: starting loads are rounded in it. */
async function readUnit(db: Pick<SQLiteDatabase, 'getFirstAsync'>): Promise<Unit> {
  const row = await db.getFirstAsync<{ unit: string | null }>(
    'SELECT unit FROM user_profile WHERE deleted_at IS NULL ORDER BY id LIMIT 1',
  );
  return row?.unit === 'imperial' ? 'imperial' : 'metric';
}

async function startWorkoutInner(templateId: number | null, name: string): Promise<number> {
  const db = await openDatabase();
  const now = Date.now();
  const logUuid = newUuid();

  let teRows: TemplateExerciseRow[] = [];
  let lastByExercise: Awaited<ReturnType<typeof getLastSetsForExercises>> = {};
  let lastWarmups: Awaited<ReturnType<typeof getLastSetsForExercises>> = {};
  let light = false;
  let lighter: Awaited<ReturnType<typeof getLighterStart>> = null;
  if (templateId != null) {
    teRows = await db.getAllAsync<TemplateExerciseRow>(
      'SELECT * FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL ORDER BY sort_order',
      templateId,
    );
    // Today's plan session marked lighter (plan-adapt): half the working sets.
    // Lazy: programs pulls in the plan calendar, which most starts don't need.
    light = await import('./programs').then((m) => m.isLightPlanStart(templateId, now)).catch(() => false);
    // "Go lighter" on Home: the sets start with the weights it showed.
    lighter = await getLighterStart(templateId, now).catch((e: unknown) => {
      captureError(e, { where: 'start-workout.lighter' });
      return null;
    });
    const ids = teRows.map((te) => te.exercise_id);
    const withWarmups = teRows.filter((te) => (te.warmup_sets ?? 0) > 0).map((te) => te.exercise_id);
    [lastByExercise, lastWarmups] = await Promise.all([
      getLastSetsForExercises(ids),
      withWarmups.length ? getLastSetsForExercises(withWarmups, 'warmup') : Promise.resolve({}),
    ]);
  }

  return mutate(['workout_logs', 'set_entries', 'kv'], async (tx) => {
    // New workouts are tagged with the current gym (#243); none = untagged.
    const gymUuid = await readCurrentGymUuid(tx);
    const unit = await readUnit(tx);
    const res = await tx.runAsync(
      `INSERT INTO workout_logs (template_id, name, started_at, ended_at, duration_seconds, total_volume, unit, notes, gym_uuid, uuid, created_at, updated_at) VALUES (?, ?, ?, NULL, 0, 0, 'metric', '', ?, ?, ?, ?)`,
      templateId, name, now, gymUuid, logUuid, now, now,
    );
    const logId = res.lastInsertRowId;
    if (light) await tx.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, '1')", lightKey(logId));
    const setIds: number[] = [];
    for (const te of teRows) {
      const last = lastByExercise[te.exercise_id] ?? [];
      // Back after 4+ weeks off this lift (PLANS §7, crowds): start ~10% under last time.
      const lastAt = last[0]?.createdAt ?? null;
      const load = (kg: number) => comebackLoad(kg, lastAt, now, unit).weightKg;
      const aims = lighter?.get(te.exercise_id) ?? [];
      const first = targetAt(aims, 0)?.weight || load(last[0]?.weight ?? 0);
      // Routine warm-ups first (WORK-QUEUE 7): last time's warm-ups, else a
      // ramp to the first working weight. Working sets follow, seeded as before.
      const warmups = clampWarmups(te.warmup_sets);
      const lastW = lastWarmups[te.exercise_id] ?? [];
      for (let w = 0; w < warmups; w++) {
        const setRes = await tx.runAsync(
          `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, set_type, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, 'warmup', ?, ?, ?, ?)`,
          logId, te.exercise_id, w,
          lastW[w] ? load(lastW[w].weight) : warmupSeedWeight(first, w, warmups, unit),
          lastW[w]?.reps ?? 10,
          te.superset_group ?? null, newUuid(), now, now,
        );
        setIds.push(setRes.lastInsertRowId);
      }
      const working = light ? lightSets(te.target_sets) : te.target_sets;
      for (let s = 0; s < working; s++) {
        const aim = targetAt(aims, s);
        const setRes = await tx.runAsync(
          `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?)`,
          logId, te.exercise_id, warmups + s, aim?.weight || load(last[s]?.weight ?? 0), (aim?.weight ? aim.reps : last[s]?.reps) || te.target_reps_min, te.superset_group ?? null, newUuid(), now, now,
        );
        setIds.push(setRes.lastInsertRowId);
      }
    }
    await enqueueLogUpsert(tx, logId);
    await enqueueSetUpserts(tx, setIds);
    return logId;
  });
}

export async function addExerciseToWorkout(
  logId: number,
  exerciseId: number,
  options?: { sortOrder?: number },
): Promise<number> {
  const last = (await getLastSetsForExercise(exerciseId))[0];
  // Same comeback rule as a routine start: 4+ weeks off this lift starts ~10% lighter.
  const seed = last ? { weight: comebackLoad(last.weight, last.createdAt ?? null, Date.now(), await readUnit(await openDatabase())).weightKg, reps: last.reps } : undefined;
  return mutate(['set_entries'], (tx) => insertExerciseSet(tx, logId, exerciseId, seed, options));
}

/** Body of addExerciseToWorkout, composable into a larger mutate(). */
async function insertExerciseSet(
  tx: Tx,
  logId: number,
  exerciseId: number,
  last: { weight: number; reps: number } | undefined,
  slot?: { sortOrder?: number | null; supersetGroup?: number | null },
): Promise<number> {
  const now = Date.now();
  // Past the highest index, not the count: after a deleted set the count is taken.
  const existing = await tx.getFirstAsync<{ next: number | null }>(
    'SELECT MAX(set_index) + 1 as next FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
    logId, exerciseId,
  );
  const setIndex = existing?.next ?? 0;
  const res = await tx.runAsync(
    `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, sort_order, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?)`,
    logId, exerciseId, setIndex, last?.weight ?? 0, last?.reps ?? 0, slot?.sortOrder ?? null, slot?.supersetGroup ?? null, newUuid(), now, now,
  );
  // A new set is incomplete, so volume cannot move: nothing to settle.
  await enqueueSetUpserts(tx, [res.lastInsertRowId]);
  return res.lastInsertRowId;
}

export async function addWarmUpSet(logId: number, exerciseId: number): Promise<number> {
  return mutate(['set_entries'], async (tx) => {
    const now = Date.now();
    const heaviest = await tx.getFirstAsync<SetRow>(
      'SELECT * FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL ORDER BY weight DESC LIMIT 1',
      logId, exerciseId,
    );
    const last = await tx.getFirstAsync<SetRow>(
      'SELECT * FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL ORDER BY set_index DESC LIMIT 1',
      logId, exerciseId,
    );
    const workingWeight = heaviest?.weight ?? 0;
    const step = warmupStepKg(await readUnit(tx));
    const warmUpWeight = Math.max(0, Math.round((workingWeight * 0.5) / step) * step);
    const nextIndex = last ? last.set_index + 1 : 0;
    // Inherit the exercise group's sort slot: without it the new row falls back
    // to COALESCE(id) and splits the group after a reorder.
    const slot = await tx.getFirstAsync<{ sort_order: number | null; superset_group: number | null }>(
      'SELECT MIN(sort_order) as sort_order, MAX(superset_group) as superset_group FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      logId, exerciseId,
    );
    const res = await tx.runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, set_type, sort_order, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, 'warmup', ?, ?, ?, ?, ?)`,
      logId, exerciseId, nextIndex, warmUpWeight, heaviest?.reps ?? 10, slot?.sort_order ?? null, slot?.superset_group ?? null, newUuid(), now, now,
    );
    await enqueueSetUpserts(tx, [res.lastInsertRowId]);
    return res.lastInsertRowId;
  });
}

export async function addSet(logId: number, exerciseId: number): Promise<number> {
  return mutate(['set_entries'], async (tx) => {
    const now = Date.now();
    const last = await tx.getFirstAsync<SetRow>(
      'SELECT * FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL ORDER BY set_index DESC LIMIT 1',
      logId, exerciseId,
    );
    const nextIndex = last ? last.set_index + 1 : 0;
    // A warm-up or drop at the end is lighter on purpose: copy the last full set.
    const from = await tx.getFirstAsync<SetRow>(
      `SELECT * FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL
       ORDER BY COALESCE(set_type, 'working') IN ('warmup', 'drop'), set_index DESC LIMIT 1`,
      logId, exerciseId,
    );
    // Same slot inheritance as warm-ups (see above): keeps the group together.
    const slot = await tx.getFirstAsync<{ sort_order: number | null; superset_group: number | null }>(
      'SELECT MIN(sort_order) as sort_order, MAX(superset_group) as superset_group FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      logId, exerciseId,
    );
    const res = await tx.runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, sort_order, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?, ?)`,
      logId, exerciseId, nextIndex, from?.weight ?? 0, from?.reps ?? 0, slot?.sort_order ?? null, slot?.superset_group ?? null, newUuid(), now, now,
    );
    await enqueueSetUpserts(tx, [res.lastInsertRowId]);
    return res.lastInsertRowId;
  });
}

/**
 * Insert a drop right after `afterSetId` (WORKOUT-SETS.md "Drop sets"): same
 * exercise, ~20% lighter, same reps, set_type 'drop'. Later sets shift down
 * one index so the drop sits under its parent; all moved rows sync.
 */
export async function addDropSet(afterSetId: number, unit: Unit, steps?: StepRule): Promise<number> {
  return mutate(['set_entries'], async (tx) => {
    const now = Date.now();
    const parent = await tx.getFirstAsync<SetRow>('SELECT * FROM set_entries WHERE id = ? AND deleted_at IS NULL', afterSetId);
    if (!parent) throw new Error('set not found');
    const later = await tx.getAllAsync<{ id: number }>(
      'SELECT id FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL AND set_index > ?',
      parent.workout_log_id, parent.exercise_id, parent.set_index,
    );
    const laterIds = later.map((r) => r.id);
    if (laterIds.length) {
      await tx.runAsync(
        `UPDATE set_entries SET set_index = set_index + 1, updated_at = ? WHERE id IN (${laterIds.map(() => '?').join(',')})`,
        now, ...laterIds,
      );
    }
    const res = await tx.runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, set_type, sort_order, superset_group, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, NULL, 'drop', ?, ?, ?, ?, ?)`,
      parent.workout_log_id, parent.exercise_id, parent.set_index + 1, dropSetLoad(parent.weight, unit, steps), parent.reps,
      parent.sort_order ?? null, parent.superset_group ?? null, newUuid(), now, now,
    );
    await enqueueSetUpserts(tx, [res.lastInsertRowId, ...laterIds]);
    return res.lastInsertRowId;
  });
}

export interface SetPatch {
  weight?: number;
  reps?: number;
  completed?: boolean;
  restSeconds?: number | null;
  rpe?: number | null;
  repQuality?: RepQuality | null;
  setType?: SetType;
}

/**
 * Commit one set edit: UPDATE + one SELECT + one outbox row in a single
 * transaction (the log is only touched when the session is already finished).
 */
export async function updateSet(setId: number, patch: SetPatch): Promise<void> {
  const sets: string[] = [];
  const args: (number | string | null)[] = [];
  if (patch.weight !== undefined) { sets.push('weight = ?'); args.push(patch.weight); }
  if (patch.reps !== undefined) { sets.push('reps = ?'); args.push(patch.reps); }
  if (patch.completed !== undefined) { sets.push('completed = ?'); args.push(patch.completed ? 1 : 0); }
  if (patch.restSeconds !== undefined) { sets.push('rest_seconds = ?'); args.push(patch.restSeconds); }
  if (patch.setType !== undefined) { sets.push('set_type = ?'); args.push(patch.setType); }
  // Warm-ups carry no RPE: a hidden leftover would leak into averages and coaching (#166).
  if (patch.setType === 'warmup' && patch.rpe === undefined) { sets.push('rpe = NULL'); }
  if (patch.rpe !== undefined) {
    sets.push('rpe = ?');
    const n = patch.rpe;
    args.push(
      typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) : null,
    );
  }
  if (patch.repQuality !== undefined) { sets.push('rep_quality = ?'); args.push(asRepQuality(patch.repQuality)); }
  if (sets.length === 0) return;
  sets.push('updated_at = ?');
  args.push(Date.now());
  args.push(setId);
  await mutate(['set_entries', 'workout_logs'], async (tx) => {
    await tx.runAsync(`UPDATE set_entries SET ${sets.join(', ')} WHERE id = ?`, ...args);
    const [row] = await enqueueSetUpserts(tx, [setId]);
    await settleVolume(tx, row);
  });
}

export async function removeSet(setId: number): Promise<void> {
  const now = Date.now();
  await mutate(['set_entries', 'workout_logs'], async (tx) => {
    await tx.runAsync(
      'UPDATE set_entries SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now, now, setId,
    );
    const [row] = await enqueueSetUpserts(tx, [setId]);
    await settleVolume(tx, row);
  });
}

/**
 * Remove a whole exercise from a live session (soft-delete its sets).
 * Session-local change: history records what was actually done; the source
 * routine is never touched (a "save changes back to routine" prompt on
 * finish is a separate, deferred flow). Sync-safe: `deleted_at` propagates.
 */
export async function removeExerciseFromWorkout(
  logId: number,
  exerciseId: number,
): Promise<{ removed: number; completed: number; setIds: number[] }> {
  const now = Date.now();
  return mutate(['set_entries', 'workout_logs'], async (tx) => {
    const rows = await tx.getAllAsync<{ id: number; completed: number }>(
      'SELECT id, completed FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      logId, exerciseId,
    );
    if (rows.length === 0) return { removed: 0, completed: 0, setIds: [] };
    await tx.runAsync(
      'UPDATE set_entries SET deleted_at = ?, updated_at = ? WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      now, now, logId, exerciseId,
    );
    const synced = await enqueueSetUpserts(tx, rows.map((r) => r.id));
    await settleVolume(tx, synced[0]);
    return {
      removed: rows.length,
      completed: rows.filter((r) => r.completed === 1).length,
      setIds: rows.map((r) => r.id),
    };
  });
}

/**
 * Replace one exercise with another in a live session. Completed sets stay
 * under the original (history honesty); only incomplete sets are dropped and
 * the replacement takes the original's slot and superset, with as many sets as
 * were left, prefilled from its own history (same comeback rule as a start).
 */
export async function replaceExerciseInWorkout(
  logId: number,
  oldExerciseId: number,
  newExerciseId: number,
): Promise<void> {
  const last = await getLastSetsForExercise(newExerciseId);
  const now = Date.now();
  // One transaction: drop + insert + outbox rows commit together so a kill
  // cannot strand the old incompletes without the replacement (or vice versa).
  await mutate(['set_entries'], async (tx) => {
    const unit = await readUnit(tx);
    const oldPos = await tx.getFirstAsync<{ sort_order: number | null; superset_group: number | null }>(
      'SELECT MIN(sort_order) as sort_order, MAX(superset_group) as superset_group FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      logId, oldExerciseId,
    );
    // Read the display order BEFORE dropping: an old exercise with no
    // completed sets vanishes from set_entries, and an order read afterwards
    // would push the replacement to the end (#169).
    const order = await tx.getAllAsync<{ exercise_id: number }>(
      `SELECT exercise_id FROM set_entries
       WHERE workout_log_id = ? AND deleted_at IS NULL
       GROUP BY exercise_id
       ORDER BY COALESCE(MIN(sort_order), 9223372036854775807), MIN(id)`,
      logId,
    );
    const dropped = await tx.getAllAsync<{ id: number; set_type: string | null }>(
      'SELECT id, set_type FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND completed = 0 AND deleted_at IS NULL',
      logId, oldExerciseId,
    );
    await tx.runAsync(
      'UPDATE set_entries SET deleted_at = ?, updated_at = ? WHERE workout_log_id = ? AND exercise_id = ? AND completed = 0 AND deleted_at IS NULL',
      now, now, logId, oldExerciseId,
    );
    await enqueueSetUpserts(tx, dropped.map((r) => r.id));
    const left = dropped.filter((d) => d.set_type !== 'warmup' && d.set_type !== 'drop').length;
    for (let i = 0; i < Math.max(1, left); i++) {
      const from = last[i] ?? last.at(-1);
      const seed = from && { weight: comebackLoad(from.weight, from.createdAt, now, unit).weightKg, reps: from.reps };
      await insertExerciseSet(tx, logId, newExerciseId, seed, {
        sortOrder: oldPos?.sort_order,
        supersetGroup: oldPos?.superset_group,
      });
    }
    // Renormalize dense 0..n with the replacement at the old slot. Without
    // this the kept completed old sets and the new row share one sort value
    // and the groups interleave. Old completed sets (if any) stay right after.
    const kept = await tx.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) as c FROM set_entries WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
      logId, oldExerciseId,
    );
    const ids = order.map((r) => r.exercise_id).filter((id) => id !== newExerciseId);
    const oldIndex = ids.indexOf(oldExerciseId);
    if (oldIndex === -1) ids.push(newExerciseId);
    else ids.splice(oldIndex, (kept?.c ?? 0) > 0 ? 0 : 1, newExerciseId);
    for (let i = 0; i < ids.length; i++) {
      await tx.runAsync(
        'UPDATE set_entries SET sort_order = ? WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
        i, logId, ids[i],
      );
    }
  });
}

/**
 * Persist a new exercise display order for a session. `sort_order` is
 * device-local display state (never synced, never bumps `updated_at`, so no
 * outbox churn) — a second device falls back to insertion order.
 */
export async function reorderWorkoutExercises(
  logId: number,
  exerciseIdsInOrder: number[],
): Promise<void> {
  await mutate(['set_entries'], async (tx) => {
    for (let i = 0; i < exerciseIdsInOrder.length; i++) {
      await tx.runAsync(
        'UPDATE set_entries SET sort_order = ? WHERE workout_log_id = ? AND exercise_id = ? AND deleted_at IS NULL',
        i, logId, exerciseIdsInOrder[i],
      );
    }
  });
}

/**
 * Re-tag a workout's gym (session chip). The pick also becomes the current
 * gym, so the next workout starts there too. One transaction, one outbox row.
 */
export async function setWorkoutGym(logId: number, gymUuid: string | null): Promise<void> {
  await mutate(['workout_logs', 'kv'], async (tx) => {
    await tx.runAsync('UPDATE workout_logs SET gym_uuid = ?, updated_at = ? WHERE id = ?', gymUuid, Date.now(), logId);
    await enqueueLogUpsert(tx, logId);
    await writeCurrentGymTx(tx, gymUuid);
  });
}

/** The workout behind a server id, e.g. from an inbox note; null: not on this phone. */
export async function findWorkoutByUuid(uuid: string): Promise<number | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM workout_logs WHERE uuid = ? AND deleted_at IS NULL', uuid);
  return row?.id ?? null;
}

/** Who sees this one workout; null follows Privacy. */
export async function setWorkoutAudience(logId: number, audience: Audience | null): Promise<void> {
  await mutate(['workout_logs'], async (tx) => {
    await tx.runAsync('UPDATE workout_logs SET audience = ?, updated_at = ? WHERE id = ?', audience, Date.now(), logId);
    await enqueueLogUpsert(tx, logId);
  });
}

export async function updateWorkoutNotes(logId: number, notes: string): Promise<void> {
  await mutate(['workout_logs'], async (tx) => {
    await tx.runAsync('UPDATE workout_logs SET notes = ?, updated_at = ? WHERE id = ?', notes, Date.now(), logId);
    await enqueueLogUpsert(tx, logId);
  });
}

/**
 * Edit a workout's date, start, finish or duration (contracts/workout-time):
 * the field you didn't touch stays put. Returns the error instead of
 * writing when the change would be invalid.
 */
export async function retimeWorkoutLog(logId: number, change: RetimeChange): Promise<RetimeResult> {
  return mutate(['workout_logs'], async (tx) => {
    const log = await tx.getFirstAsync<LogRow>('SELECT * FROM workout_logs WHERE id = ?', logId);
    if (!log) return { ok: false, error: 'not_finished' } as const;
    const r = retimeWorkout(
      { startedAt: log.started_at, endedAt: log.ended_at, durationSeconds: log.duration_seconds },
      change,
      Date.now(),
    );
    if (!r.ok) return r;
    await tx.runAsync(
      'UPDATE workout_logs SET started_at = ?, ended_at = ?, duration_seconds = ?, updated_at = ? WHERE id = ?',
      r.times.startedAt, r.times.endedAt, r.times.durationSeconds, Date.now(), logId,
    );
    await enqueueLogUpsert(tx, logId);
    return r;
  });
}

/**
 * Close a workout. `endedAtLastSet` is set when it had been left open (over
 * night, say) and was therefore closed at its last set instead of now.
 * `restored`: another device had deleted it meanwhile. Finishing it here comes
 * after that, so it is put back with the sets that were done.
 */
export async function finishWorkout(
  logId: number,
  options?: { pausedMs?: number; notes?: string },
): Promise<{ endedAtLastSet: number | null; restored?: boolean }> {
  // Notes + tombstone + volume + close + outbox rows + the session's volatile
  // kv entry commit atomically (#141): a kill mid-finish must not push a
  // half-closed log or strand pause state for a closed one. This is also
  // where an open session's stored total_volume is settled (see settleVolume).
  return mutate(['workout_logs', 'set_entries', 'kv'], async (tx) => {
    const log = await tx.getFirstAsync<LogRow>('SELECT * FROM workout_logs WHERE id = ?', logId);
    if (!log) return { endedAtLastSet: null };
    const now = Date.now();
    const restored = log.deleted_at != null ? await undelete(tx, logId, log.deleted_at) : [];
    const activity = await tx.getAllAsync<{ at: number }>(
      'SELECT updated_at AS at FROM set_entries WHERE workout_log_id = ? AND completed = 1 AND deleted_at IS NULL',
      logId,
    );
    const { endedAt, durationSeconds: duration, leftOpen } = closingTimes({
      startedAt: log.started_at,
      activity: activity.map((a) => a.at),
      pausedMs: options?.pausedMs ?? 0,
      now,
    });

    const incomplete = await tx.getAllAsync<{ id: number }>(
      `SELECT id FROM set_entries
       WHERE workout_log_id = ? AND completed = 0 AND deleted_at IS NULL`,
      logId,
    );
    if (incomplete.length > 0) {
      await tx.runAsync(
        `UPDATE set_entries SET deleted_at = ?, updated_at = ?
         WHERE workout_log_id = ? AND completed = 0 AND deleted_at IS NULL`,
        now, now, logId,
      );
    }

    await recomputeVolume(logId, tx);
    await tx.runAsync(
      'UPDATE workout_logs SET ended_at = ?, duration_seconds = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?',
      endedAt, duration, options?.notes ?? null, now, logId,
    );
    await tx.runAsync('DELETE FROM kv WHERE key IN (?, ?)', volatileKey(logId), lightKey(logId));
    if (log.deleted_at != null) await enqueueSetUpserts(tx, restored, log.deleted_at);
    await enqueueSetUpserts(tx, incomplete.map((r) => r.id));
    await enqueueLogUpsert(tx, logId);
    const kept = await tx.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM set_entries WHERE workout_log_id = ? AND completed = 1 AND deleted_at IS NULL',
      logId,
    );
    track('workout_finished', { sets: kept?.n ?? 0, minutes: Math.round(duration / 60) });
    return { endedAtLastSet: leftOpen ? endedAt : null, ...(log.deleted_at != null ? { restored: true } : {}) };
  });
}

/** Undo a soft-deleted set within the same session (preserves uuid for sync). */
export async function restoreSet(setId: number): Promise<void> {
  const now = Date.now();
  await mutate(['set_entries', 'workout_logs'], async (tx) => {
    const res = await tx.runAsync(
      'UPDATE set_entries SET deleted_at = NULL, updated_at = ? WHERE id = ?',
      now, setId,
    );
    if (res.changes === 0) return;
    const [row] = await enqueueSetUpserts(tx, [setId]);
    await settleVolume(tx, row);
  });
}

export async function discardWorkout(logId: number): Promise<void> {
  const now = Date.now();
  // DB rows + kv commit atomically; file deletion stays outside (files cannot roll
  // back, and re-running discard on leftover files is idempotent).
  await mutate(['workout_logs', 'set_entries', 'kv'], async (tx) => {
    const sets = await tx.getAllAsync<{ id: number }>(
      'SELECT id FROM set_entries WHERE workout_log_id = ? AND deleted_at IS NULL',
      logId,
    );
    await tx.runAsync(
      'UPDATE set_entries SET deleted_at = ?, updated_at = ? WHERE workout_log_id = ? AND deleted_at IS NULL',
      now, now, logId,
    );
    await tx.runAsync(
      'UPDATE workout_logs SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now, now, logId,
    );
    // Discards from Home / Workouts never pass through the engine, so the
    // volatile entry is dropped here, in the same commit (#141).
    await tx.runAsync('DELETE FROM kv WHERE key IN (?, ?)', volatileKey(logId), lightKey(logId));
    await enqueueSetUpserts(tx, sets.map((s) => s.id));
    await enqueueLogUpsert(tx, logId);
    const log = await tx.getFirstAsync<{ started_at: number; ended_at: number | null }>(
      'SELECT started_at, ended_at FROM workout_logs WHERE id = ?',
      logId,
    );
    // Only an open session being thrown away; deleting old history is not friction.
    if (log && log.ended_at == null) {
      track('workout_discarded', { sets: sets.length, minutes: Math.round((now - log.started_at) / 60000) });
    }
  });
  await deletePhotosForWorkout(logId);
}

/** Optional filters for paginated workout history (Progress → History). */
export type WorkoutLogFilters = {
  /** Inclusive lower bound on `started_at` (ms). Omit for all time. */
  sinceMs?: number;
  templateId?: number;
  exerciseId?: number;
};

export async function listWorkoutLogs(
  offset = 0,
  limit = PAGINATION.pageSize,
  filters: WorkoutLogFilters = {},
): Promise<Paginated<WorkoutLog>> {
  const db = await openDatabase();
  const clauses = ['w.ended_at IS NOT NULL', 'w.deleted_at IS NULL'];
  const params: (number | string)[] = [];

  if (filters.sinceMs != null && filters.sinceMs > 0) {
    clauses.push('w.started_at >= ?');
    params.push(filters.sinceMs);
  }
  if (filters.templateId != null) {
    clauses.push('w.template_id = ?');
    params.push(filters.templateId);
  }
  if (filters.exerciseId != null) {
    clauses.push(
      `EXISTS (
        SELECT 1 FROM set_entries s
        WHERE s.workout_log_id = w.id
          AND s.exercise_id = ?
          AND s.completed = 1
          AND s.deleted_at IS NULL
      )`,
    );
    params.push(filters.exerciseId);
  }

  params.push(limit, offset);
  const rows = await db.getAllAsync<LogRow>(
    `SELECT w.* FROM workout_logs w
     WHERE ${clauses.join(' AND ')}
     ORDER BY w.started_at DESC
     LIMIT ? OFFSET ?`,
    ...params,
  );
  // Lists show working-set volume like every other surface (#165); stored
  // total_volume stays the all-sets record for export/sync.
  const working = await getWorkingVolumes(rows.map((r) => r.id));
  const items = rows.map((r) => ({ ...mapLog(r), totalVolume: working.get(r.id) ?? 0 }));
  const nextOffset = items.length === limit ? offset + limit : null;
  return { items, nextOffset };
}

/** Exercises that appear in at least one completed workout — for history filters. */
export async function listExercisesUsedInHistory(): Promise<{ id: number; name: string }[]> {
  const db = await openDatabase();
  return db.getAllAsync<{ id: number; name: string }>(
    `SELECT DISTINCT e.id, e.name
     FROM exercises e
     JOIN set_entries s ON s.exercise_id = e.id AND s.completed = 1 AND s.deleted_at IS NULL
     JOIN workout_logs w ON w.id = s.workout_log_id AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     WHERE e.deleted_at IS NULL
     ORDER BY e.name COLLATE NOCASE`,
  );
}

export async function listWorkoutFeedLogs(offset = 0, limit: number = PAGINATION.pageSize): Promise<Paginated<FeedWorkoutLog>> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<LogRow>(
    'SELECT * FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT ? OFFSET ?',
    limit,
    offset,
  );
  if (rows.length === 0) return { items: [], nextOffset: null };
  const items = await enrichWorkoutFeed(db, rows);
  const nextOffset = items.length === limit ? offset + limit : null;
  return { items, nextOffset };
}

export async function getWorkoutFeedForDay(dayMs: number): Promise<FeedWorkoutLog[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<LogRow>(
    `SELECT * FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ? ORDER BY started_at DESC`,
    dayMs, addDays(dayMs, 1),
  );
  if (rows.length === 0) return [];
  return enrichWorkoutFeed(db, rows);
}

async function enrichWorkoutFeed(db: SQLiteDatabase, rows: LogRow[]): Promise<FeedWorkoutLog[]> {
  const logIds = rows.map((r) => r.id);
  const placeholders = logIds.map(() => '?').join(',');

  // Same order as the workout itself (getSessionSets), so the card lists
  // exercises in the order they were done.
  const allSets = await db.getAllAsync<SetRow & {
    exercise_name: string;
    ex_is_custom: number;
    ex_uuid: string | null;
    ex_external_id: string | null;
  }>(
    `SELECT s.*, e.name as exercise_name,
            e.is_custom as ex_is_custom, e.uuid as ex_uuid, e.external_id as ex_external_id
     FROM set_entries s
     JOIN exercises e ON e.id = s.exercise_id
     WHERE s.workout_log_id IN (${placeholders}) AND s.deleted_at IS NULL AND s.completed = 1
     ORDER BY s.workout_log_id, COALESCE(s.sort_order, s.id), s.set_index`,
    ...logIds,
  );

  const exerciseIds = [...new Set(allSets.map((s) => s.exercise_id))];
  const imgPlaceholders = exerciseIds.map(() => '?').join(',');
  const imgRows = exerciseIds.length > 0
    ? await db.getAllAsync<{ exercise_id: number; url: string }>(
        `SELECT exercise_id, url FROM exercise_images WHERE exercise_id IN (${imgPlaceholders}) AND is_primary = 1`,
        ...exerciseIds,
      )
    : [];
  const imgMap = new Map<number, string>();
  for (const r of imgRows) imgMap.set(r.exercise_id, r.url);

  type Group = { ex: Omit<FeedExercise, 'best' | 'isPr'>; sets: { weightKg: number; reps: number; setType: string | null }[] };
  const exerciseMap = new Map<number, Map<number, Group>>();
  for (const s of allSets) {
    if (!exerciseMap.has(s.workout_log_id)) exerciseMap.set(s.workout_log_id, new Map());
    const exMap = exerciseMap.get(s.workout_log_id)!;
    let g = exMap.get(s.exercise_id);
    if (!g) {
      g = {
        ex: {
          exerciseId: s.exercise_id,
          exerciseName: s.exercise_name,
          setCount: 0,
          imageUrl: imgMap.get(s.exercise_id) ?? null,
          exerciseRefKey: exerciseRefKeyFromRow(s.exercise_id, {
            is_custom: s.ex_is_custom,
            uuid: s.ex_uuid,
            external_id: s.ex_external_id,
          }),
        },
        sets: [],
      };
      exMap.set(s.exercise_id, g);
    }
    g.ex.setCount++;
    g.sets.push({ weightKg: s.weight, reps: s.reps, setType: s.set_type ?? null });
  }

  const [prExercises, working, photos] = await Promise.all([
    getCelebrationPrExercises(logIds),
    getWorkingVolumes(logIds),
    listPhotosForWorkouts(logIds),
  ]);
  return rows.map((r) => {
    const log = { ...mapLog(r), totalVolume: working.get(r.id) ?? 0 };
    const prs = prExercises.get(r.id) ?? new Set<number>();
    const groups = exerciseMap.get(r.id);
    return {
      ...log,
      exercises: groups
        ? [...groups.values()].map(({ ex, sets }) => {
            const best = bestSet(sets);
            return { ...ex, best: best ? { weight: best.weightKg, reps: best.reps } : null, isPr: prs.has(ex.exerciseId) };
          })
        : [],
      prCount: prs.size,
      photos: photos.get(r.id) ?? [],
    };
  });
}

/** Working-set volume of the previous completed log with the same template (null if none / no template). */
/** False once the same routine was done again: "next time" has then already happened. */
export async function isLatestOfRoutine(templateId: number, startedAt: number): Promise<boolean> {
  const db = await openDatabase();
  const newer = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM workout_logs
     WHERE template_id = ? AND started_at > ? AND ended_at IS NOT NULL AND deleted_at IS NULL LIMIT 1`,
    templateId,
    startedAt,
  );
  return newer == null;
}

export async function getPreviousTemplateVolume(
  logId: number,
): Promise<{ previousVolume: number; deltaPct: number | null; sets: number; previousSets: number } | null> {
  const db = await openDatabase();
  const current = await db.getFirstAsync<{ template_id: number | null; started_at: number }>(
    'SELECT template_id, started_at FROM workout_logs WHERE id = ? AND deleted_at IS NULL',
    logId,
  );
  if (!current?.template_id) return null;

  const prev = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM workout_logs
     WHERE template_id = ? AND id != ? AND ended_at IS NOT NULL AND deleted_at IS NULL
       AND started_at < ?
     ORDER BY started_at DESC LIMIT 1`,
    current.template_id,
    logId,
    current.started_at,
  );
  if (!prev) return null;

  const working = await getWorkingVolumes([logId, prev.id]);
  const currentVolume = working.get(logId) ?? 0;
  const previousVolume = working.get(prev.id) ?? 0;
  let deltaPct: number | null = null;
  if (previousVolume > 0) {
    deltaPct = Math.round(((currentVolume - previousVolume) / previousVolume) * 100);
  }
  const counts = await db.getAllAsync<{ id: number; c: number }>(
    `SELECT workout_log_id AS id, COUNT(*) AS c FROM set_entries
     WHERE workout_log_id IN (?, ?) AND completed = 1 AND deleted_at IS NULL GROUP BY workout_log_id`,
    logId,
    prev.id,
  );
  const setsOf = (id: number) => counts.find((r) => r.id === id)?.c ?? 0;
  return { previousVolume, deltaPct, sets: setsOf(logId), previousSets: setsOf(prev.id) };
}

export async function getSessionGhost(opts: {
  templateId?: number | null;
  name?: string | null;
  beforeStartedAt?: number;
  excludeLogId?: number;
}): Promise<SessionGhost | null> {
  const db = await openDatabase();
  const before = opts.beforeStartedAt ?? Date.now();
  const exclude = opts.excludeLogId ?? -1;

  let prev: { id: number; started_at: number; duration_seconds: number } | null = null;
  if (opts.templateId) {
    prev = await db.getFirstAsync(
      `SELECT id, started_at, duration_seconds FROM workout_logs
       WHERE template_id = ? AND id != ? AND ended_at IS NOT NULL AND deleted_at IS NULL
         AND started_at < ?
       ORDER BY started_at DESC LIMIT 1`,
      opts.templateId,
      exclude,
      before,
    );
  } else if (opts.name) {
    prev = await db.getFirstAsync(
      `SELECT id, started_at, duration_seconds FROM workout_logs
       WHERE template_id IS NULL AND name = ? AND id != ? AND ended_at IS NOT NULL AND deleted_at IS NULL
         AND started_at < ?
       ORDER BY started_at DESC LIMIT 1`,
      opts.name,
      exclude,
      before,
    );
  }
  if (!prev) return null;

  const stats = await db.getFirstAsync<{ v: number; c: number }>(
    `SELECT COALESCE(SUM(s.weight * s.reps), 0) as v, COUNT(*) as c
     FROM set_entries s
     WHERE s.workout_log_id = ? AND ${ghostWorkingSql()}`,
    prev.id,
  );

  return {
    logId: prev.id,
    startedAt: prev.started_at,
    durationSeconds: prev.duration_seconds,
    workingVolume: stats?.v ?? 0,
    workingSetCount: stats?.c ?? 0,
  };
}

export async function deleteWorkout(logId: number): Promise<void> {
  await discardWorkout(logId);
}

/** IN-list size per statement, well under SQLite's bound-parameter limit. */
const CLEAR_CHUNK = 500;

/**
 * Discard every completed workout in one commit (plus one for photos, whose
 * files are removed after it, as in `discardWorkout`). An open session is
 * left alone: the confirm copy promises completed workouts only.
 */
export async function clearWorkoutHistory(): Promise<void> {
  const now = Date.now();
  const logIds = await mutate(['workout_logs', 'set_entries', 'kv'], async (tx) => {
    const logs = await tx.getAllAsync<{ id: number }>(
      'SELECT id FROM workout_logs WHERE deleted_at IS NULL AND ended_at IS NOT NULL',
    );
    const ids = logs.map((l) => l.id);
    for (let i = 0; i < ids.length; i += CLEAR_CHUNK) {
      const chunk = ids.slice(i, i + CLEAR_CHUNK);
      const placeholders = chunk.map(() => '?').join(',');
      const sets = await tx.getAllAsync<{ id: number }>(
        `SELECT id FROM set_entries WHERE workout_log_id IN (${placeholders}) AND deleted_at IS NULL`,
        ...chunk,
      );
      await tx.runAsync(
        `UPDATE set_entries SET deleted_at = ?, updated_at = ? WHERE workout_log_id IN (${placeholders}) AND deleted_at IS NULL`,
        now, now, ...chunk,
      );
      await tx.runAsync(
        `UPDATE workout_logs SET deleted_at = ?, updated_at = ? WHERE id IN (${placeholders})`,
        now, now, ...chunk,
      );
      await tx.runAsync(
        `DELETE FROM kv WHERE key IN (${placeholders})`,
        ...chunk.map((id) => volatileKey(id)),
      );
      const setIds = sets.map((s) => s.id);
      for (let j = 0; j < setIds.length; j += CLEAR_CHUNK) {
        await enqueueSetUpserts(tx, setIds.slice(j, j + CLEAR_CHUNK));
      }
      await enqueueLogUpserts(tx, chunk);
    }
    return ids;
  });
  await deletePhotosForWorkouts(logIds);
}
