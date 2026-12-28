/**
 * Merge two records of the same lift (contracts/catalog/same-lift): every
 * logged set and routine row of `fromId` moves to `intoId`, so history, PRs
 * and the next-weight suggestion come from one place. User-confirmed, one
 * transaction, synced, and undoable (the moved row ids come back for Undo).
 *
 * Not moved: per-exercise preferences and past coaching decisions keyed on
 * the old exercise stay as they were (they describe what happened then).
 */
import { twinOf } from '@/contracts/catalog/same-lift';

import { openDatabase } from '../client';
import { mutate, type Tx } from '../write';
import { enqueueSetUpserts } from './set-outbox';
import { enqueueTemplateExerciseUpsert } from './templates';

export interface MergeResult {
  fromId: number;
  intoId: number;
  setIds: number[];
  routineRowIds: number[];
}

export interface SameLiftCandidate {
  exerciseId: number;
  name: string;
  sets: number;
  routines: number;
}

/** Sets and routine rows of one exercise, in one query each. */
async function counts(ids: number[]): Promise<Map<number, { sets: number; routines: number }>> {
  const out = new Map<number, { sets: number; routines: number }>();
  if (!ids.length) return out;
  const db = await openDatabase();
  const ph = ids.map(() => '?').join(',');
  const [sets, rows] = await Promise.all([
    db.getAllAsync<{ exercise_id: number; n: number }>(
      `SELECT s.exercise_id, COUNT(*) AS n FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE s.exercise_id IN (${ph}) AND s.deleted_at IS NULL AND s.completed = 1 AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       GROUP BY s.exercise_id`,
      ...ids,
    ),
    db.getAllAsync<{ exercise_id: number; n: number }>(
      `SELECT te.exercise_id, COUNT(DISTINCT te.template_id) AS n FROM template_exercises te JOIN workout_templates t ON t.id = te.template_id
       WHERE te.exercise_id IN (${ph}) AND te.deleted_at IS NULL AND t.deleted_at IS NULL
       GROUP BY te.exercise_id`,
      ...ids,
    ),
  ]);
  for (const id of ids) out.set(id, { sets: 0, routines: 0 });
  for (const r of sets) out.get(r.exercise_id)!.sets = r.n;
  for (const r of rows) out.get(r.exercise_id)!.routines = r.n;
  return out;
}

/**
 * The other record of this lift when it has history or sits in a routine;
 * null when there is nothing to merge. Two queries.
 */
export async function getSameLiftCandidate(exerciseId: number): Promise<SameLiftCandidate | null> {
  const db = await openDatabase();
  const me = await db.getFirstAsync<{ external_id: string | null }>('SELECT external_id FROM exercises WHERE id = ?', exerciseId);
  const twin = twinOf(me?.external_id);
  if (!twin) return null;
  const other = await db.getFirstAsync<{ id: number; name: string }>('SELECT id, name FROM exercises WHERE external_id = ? AND deleted_at IS NULL', twin);
  if (!other) return null;
  const c = (await counts([other.id])).get(other.id)!;
  return c.sets || c.routines ? { exerciseId: other.id, name: other.name, ...c } : null;
}

async function move(tx: Tx, setIds: number[], routineRowIds: number[], to: number, now: number): Promise<void> {
  for (let i = 0; i < setIds.length; i += 400) {
    const chunk = setIds.slice(i, i + 400);
    await tx.runAsync(`UPDATE set_entries SET exercise_id = ?, updated_at = ? WHERE id IN (${chunk.map(() => '?').join(',')})`, to, now, ...chunk);
  }
  if (routineRowIds.length) {
    await tx.runAsync(
      `UPDATE template_exercises SET exercise_id = ?, updated_at = ? WHERE id IN (${routineRowIds.map(() => '?').join(',')})`,
      to,
      now,
      ...routineRowIds,
    );
  }
  for (let i = 0; i < setIds.length; i += 400) await enqueueSetUpserts(tx, setIds.slice(i, i + 400));
  for (const id of routineRowIds) await enqueueTemplateExerciseUpsert(tx, id);
}

/** Move every set and routine row of `fromId` onto `intoId`. */
export async function mergeExerciseHistory(fromId: number, intoId: number): Promise<MergeResult> {
  if (fromId === intoId) return { fromId, intoId, setIds: [], routineRowIds: [] };
  return mutate(['set_entries', 'template_exercises', 'workout_templates', 'exercises'], async (tx) => {
    const sets = await tx.getAllAsync<{ id: number }>('SELECT id FROM set_entries WHERE exercise_id = ? AND deleted_at IS NULL', fromId);
    const rows = await tx.getAllAsync<{ id: number }>('SELECT id FROM template_exercises WHERE exercise_id = ? AND deleted_at IS NULL', fromId);
    const result = { fromId, intoId, setIds: sets.map((r) => r.id), routineRowIds: rows.map((r) => r.id) };
    await move(tx, result.setIds, result.routineRowIds, intoId, Date.now());
    return result;
  });
}

/** Undo a merge: the same rows go back to the record they came from. */
export async function undoExerciseMerge(m: MergeResult): Promise<void> {
  await mutate(['set_entries', 'template_exercises', 'workout_templates', 'exercises'], async (tx) => {
    await move(tx, m.setIds, m.routineRowIds, m.fromId, Date.now());
  });
}
