import { tablesVersion } from '../../changes';
import { openDatabase } from '../../client';
import { estimated1RM } from '../../calc';
import { isSetType } from '../../types';
import {
  allTimeLeaderboard,
  celebrationEventCount,
  celebrationPrExercisesByLog,
  collapseRecordsByExercise,
  foldRecords,
  windowCelebrationPrs,
  type PrSetInput,
} from '@/coaching/pr';
import type { PR, PrKind } from '../../types';

export const WORKING_PR_PREDICATE = `
  s.completed = 1 AND s.deleted_at IS NULL AND s.weight > 0 AND s.reps > 0
  AND (s.set_type IS NULL OR s.set_type = 'working')
  AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
`;

interface PrSetRow {
  setId: number;
  workoutLogId: number;
  exerciseId: number;
  exerciseName: string;
  setIndex: number;
  weight: number;
  reps: number;
  setType: string | null;
  createdAt: number;
}

function mapRow(r: PrSetRow): PrSetInput & { exerciseName: string } {
  return {
    exerciseId: r.exerciseId,
    workoutLogId: r.workoutLogId,
    setIndex: r.setIndex,
    weight: r.weight,
    reps: r.reps,
    completed: true,
    setType: isSetType(r.setType) ? r.setType : 'working',
    createdAt: r.createdAt,
    exerciseName: r.exerciseName,
    setId: r.setId,
  };
}

/** Oldest workout first. A set belongs to its workout's time, whenever it was typed. */
async function loadWorkingPrSets(): Promise<(PrSetInput & { exerciseName: string })[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<PrSetRow>(
    `SELECT s.id as setId, s.workout_log_id as workoutLogId, s.exercise_id as exerciseId, e.name as exerciseName,
            s.set_index as setIndex, s.weight, s.reps, s.set_type as setType, w.started_at as createdAt
     FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     JOIN exercises e ON e.id = s.exercise_id
     WHERE ${WORKING_PR_PREDICATE}
     ORDER BY w.started_at, w.id, s.set_index, s.id`,
  );
  return rows.map(mapRow);
}

function nameMap(rows: { exerciseId: number; exerciseName: string }[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const r of rows) names.set(r.exerciseId, r.exerciseName);
  return names;
}

export async function getAllTimePrLeaderboard(): Promise<PR[]> {
  const snap = await loadPrSnapshot();
  return allTimeLeaderboard(snap.records, snap.bests, snap.names);
}

export async function getProgressPrStats(): Promise<{ prs: PR[]; prEventCount: number }> {
  const snap = await loadPrSnapshot();
  return {
    prs: allTimeLeaderboard(snap.records, snap.bests, snap.names),
    prEventCount: celebrationEventCount(snap.records),
  };
}

export async function getCelebrationPrEventCount(): Promise<number> {
  const snap = await loadPrSnapshot();
  return celebrationEventCount(snap.records);
}

export async function getCelebrationPrsInWindow(
  startMs: number,
  endMs: number,
  limit?: number,
): Promise<PR[]> {
  const snap = await loadPrSnapshot();
  const prs = windowCelebrationPrs(snap.records, startMs, endMs, snap.names);
  return limit != null ? prs.slice(0, limit) : prs;
}

export async function getPeriodPrs(startMs: number, endMs: number | null): Promise<PR[]> {
  const snap = await loadPrSnapshot();
  if (endMs == null) return allTimeLeaderboard(snap.records, snap.bests, snap.names);
  return windowCelebrationPrs(snap.records, startMs, endMs, snap.names);
}

type PrSnapshot = ReturnType<typeof foldRecords> & { names: Map<number, string> };

const PR_TABLES = ['set_entries', 'workout_logs', 'exercises'];
let snapshot: { version: number; db: unknown; data: Promise<PrSnapshot> } | null = null;

/**
 * Records over the whole history. Every feed page, both recaps, Progress and
 * the profile need them, so they are worked out once until a set, a workout or
 * an exercise changes.
 */
async function loadPrSnapshot(): Promise<PrSnapshot> {
  const db = await openDatabase();
  const version = tablesVersion(PR_TABLES);
  if (snapshot?.version === version && snapshot.db === db) return snapshot.data;
  const data = loadWorkingPrSets().then((rows) => ({ ...foldRecords(rows), names: nameMap(rows) }));
  const mine = { version, db, data };
  snapshot = mine;
  data.catch(() => {
    if (snapshot === mine) snapshot = null;
  });
  return data;
}

export type WorkoutPr = {
  exerciseId: number;
  exerciseName: string;
  weight: number;
  reps: number;
  estimated1RM: number;
  kinds: PrKind[];
  /** The set that made the record (summary marks that row). */
  setId: number | null;
  /** Best set of the lift before this workout; null the first time. */
  previous: { weight: number; reps: number } | null;
};

export async function getWorkoutPrs(logId: number): Promise<WorkoutPr[]> {
  const rows = await loadWorkingPrSets();
  const { records } = foldRecords(rows);
  const names = nameMap(rows);
  // Rows come oldest first, so "before" is everything up to this workout's first set.
  const firstOfLog = rows.findIndex((r) => r.workoutLogId === logId);
  const previous = new Map<number, PrSetInput>();
  for (const r of rows.slice(0, Math.max(0, firstOfLog))) {
    const best = previous.get(r.exerciseId);
    if (!best || estimated1RM(r.weight, r.reps) > estimated1RM(best.weight, best.reps)) previous.set(r.exerciseId, r);
  }
  const before = (id: number) => {
    const p = previous.get(id);
    return p ? { weight: p.weight, reps: p.reps } : null;
  };
  return collapseRecordsByExercise(records.filter((r) => r.workoutLogId === logId))
    .map((r) => ({
      exerciseId: r.exerciseId,
      exerciseName: names.get(r.exerciseId) ?? 'Exercise',
      weight: r.weight,
      reps: r.reps,
      estimated1RM: r.estimated1RM,
      kinds: r.kinds,
      setId: r.setId ?? null,
      previous: before(r.exerciseId),
    }))
    .sort((a, b) => b.weight - a.weight);
}

export async function getWorkoutPrCount(logId: number): Promise<number> {
  const prs = await getWorkoutPrs(logId);
  return prs.length;
}

/** Exercise ids with a celebration PR, per session (feed cards mark those rows). */
export async function getCelebrationPrExercises(logIds: number[]): Promise<Map<number, Set<number>>> {
  const out = new Map<number, Set<number>>();
  if (logIds.length === 0) return out;
  const { records } = await loadPrSnapshot();
  const byLog = celebrationPrExercisesByLog(records);
  for (const id of logIds) out.set(id, byLog.get(id) ?? new Set());
  return out;
}
