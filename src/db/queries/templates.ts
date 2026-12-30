import { suggestRoutine } from '@/contracts/plans/next-workout';
import { typicalDuration, type TypicalDuration } from '@/contracts/templates/last-done';
import { openDatabase } from '../client';
import { usualRepRange } from '@/contracts/coaching/set-targets';
import { countsAsRoutineSet } from '@/contracts/templates/session-changes';
import { clampWarmups } from '@/contracts/templates/warmups';
import { newUuid } from '@/lib/uuid';
import { enqueueSync } from '@/sync/outbox';
import { exerciseRefForId } from '@/sync/exercise-ref';
import { mutate, type Tx } from '../write';
import { scaleDeloadSets } from '@/coaching/deload';
import type { Difficulty, MuscleGroup, TemplateExercise, WorkoutTemplate } from '../types';
import {
  mapExerciseRows,
  mapTemplate,
  type ExerciseRow,
  type TemplateExerciseRow,
  type TemplateRow,
} from './helpers';

export async function listTemplates(): Promise<WorkoutTemplate[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<TemplateRow>(
    'SELECT * FROM workout_templates WHERE deleted_at IS NULL ORDER BY name',
  );
  return rows.map((t) => mapTemplate(t, []));
}

export async function getTemplate(id: number): Promise<WorkoutTemplate | null> {
  const db = await openDatabase();
  const t = await db.getFirstAsync<TemplateRow>(
    'SELECT * FROM workout_templates WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  if (!t) return null;
  const teRows = await db.getAllAsync<TemplateExerciseRow>(
    'SELECT * FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL ORDER BY sort_order',
    id,
  );
  // One batched exercise load (4 queries) instead of getExercise per row.
  const exerciseIds = [...new Set(teRows.map((te) => te.exercise_id))];
  const exerciseRows = exerciseIds.length
    ? await db.getAllAsync<ExerciseRow>(
        `SELECT * FROM exercises WHERE id IN (${exerciseIds.map(() => '?').join(',')}) AND deleted_at IS NULL`,
        ...exerciseIds,
      )
    : [];
  const exerciseById = new Map((await mapExerciseRows(db, exerciseRows)).map((e) => [e.id, e]));
  const exercises: TemplateExercise[] = teRows.map((te) => ({
    id: te.id,
    templateId: te.template_id,
    exerciseId: te.exercise_id,
    sortOrder: te.sort_order,
    targetSets: te.target_sets,
    targetRepsMin: te.target_reps_min,
    targetRepsMax: te.target_reps_max,
    restSeconds: te.rest_seconds,
    notes: te.notes,
    supersetGroup: te.superset_group ?? null,
    warmupSets: te.warmup_sets ?? 0,
    exercise: exerciseById.get(te.exercise_id),
  }));
  return mapTemplate(t, exercises);
}

export interface TemplateSummary {
  template: WorkoutTemplate;
  exerciseCount: number;
  muscleFocus: MuscleGroup[];
  /** First few exercise names (for previews). */
  exerciseNames: string[];
  /** Start of the last finished workout from this routine; null when never done. */
  lastDoneAt: number | null;
  /** From the last few finished workouts; null until there is one. */
  typical: TypicalDuration | null;
}

/** Workouts the usual time is taken from: recent enough to follow a changed routine. */
const TYPICAL_FROM = 5;

/** Usual time per routine, in one query for any number of routines. */
export async function getTypicalDurations(templateIds: readonly number[]): Promise<Map<number, TypicalDuration>> {
  const out = new Map<number, TypicalDuration>();
  if (templateIds.length === 0) return out;
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ template_id: number; s: number }>(
    `SELECT template_id, s FROM (
       SELECT template_id, duration_seconds AS s,
              ROW_NUMBER() OVER (PARTITION BY template_id ORDER BY started_at DESC) AS rn
       FROM workout_logs
       WHERE template_id IN (${templateIds.map(() => '?').join(',')})
         AND ended_at IS NOT NULL AND deleted_at IS NULL AND duration_seconds > 0
     ) WHERE rn <= ${TYPICAL_FROM}`,
    ...templateIds,
  );
  const byId = new Map<number, number[]>();
  for (const r of rows) byId.set(r.template_id, [...(byId.get(r.template_id) ?? []), r.s]);
  for (const [id, seconds] of byId) {
    const t = typicalDuration(seconds);
    if (t) out.set(id, t);
  }
  return out;
}

export async function listTemplateSummaries(): Promise<TemplateSummary[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<TemplateRow>(
    'SELECT * FROM workout_templates WHERE deleted_at IS NULL ORDER BY name',
  );
  if (rows.length === 0) return [];
  // Five batched queries total (was three per template). Rows arrive in
  // template sort order so per-template muscles/names keep their order.
  const ids = rows.map((t) => t.id);
  const placeholders = ids.map(() => '?').join(',');
  const exRows = await db.getAllAsync<{ template_id: number; name: string; primary_muscle: string }>(
    `SELECT te.template_id, e.name, e.primary_muscle
     FROM template_exercises te JOIN exercises e ON e.id = te.exercise_id
     WHERE te.template_id IN (${placeholders}) AND te.deleted_at IS NULL AND e.deleted_at IS NULL
     ORDER BY te.template_id, te.sort_order`,
    ...ids,
  );
  const countRows = await db.getAllAsync<{ template_id: number; c: number }>(
    `SELECT template_id, COUNT(*) as c FROM template_exercises
     WHERE template_id IN (${placeholders}) AND deleted_at IS NULL GROUP BY template_id`,
    ...ids,
  );
  const lastRows = await db.getAllAsync<{ template_id: number; at: number }>(
    `SELECT template_id, MAX(started_at) as at FROM workout_logs
     WHERE template_id IN (${placeholders}) AND ended_at IS NOT NULL AND deleted_at IS NULL
     GROUP BY template_id`,
    ...ids,
  );
  const typicalById = await getTypicalDurations(ids);
  const lastById = new Map(lastRows.map((r) => [r.template_id, r.at]));
  const countById = new Map(countRows.map((r) => [r.template_id, r.c]));
  const musclesById = new Map<number, Set<MuscleGroup>>();
  const namesById = new Map<number, string[]>();
  for (const r of exRows) {
    if (!musclesById.has(r.template_id)) musclesById.set(r.template_id, new Set());
    musclesById.get(r.template_id)!.add(r.primary_muscle as MuscleGroup);
    const names = namesById.get(r.template_id) ?? [];
    if (names.length < 4) names.push(r.name);
    namesById.set(r.template_id, names);
  }
  const out: TemplateSummary[] = rows.map((t) => ({
    template: mapTemplate(t, []),
    exerciseCount: countById.get(t.id) ?? 0,
    muscleFocus: [...(musclesById.get(t.id) ?? [])],
    exerciseNames: namesById.get(t.id) ?? [],
    lastDoneAt: lastById.get(t.id) ?? null,
    typical: typicalById.get(t.id) ?? null,
  }));
  return out;
}

export async function getSuggestedTemplate(now = Date.now()): Promise<WorkoutTemplate | null> {
  const db = await openDatabase();
  const recent = await db.getAllAsync<{ routineId: number; startedAt: number }>(
    `SELECT w.template_id AS routineId, w.started_at AS startedAt FROM workout_logs w
     JOIN workout_templates t ON t.id = w.template_id AND t.deleted_at IS NULL
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     ORDER BY w.started_at DESC LIMIT 60`,
  );
  const first = recent.length
    ? null
    : await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM workout_templates WHERE deleted_at IS NULL ORDER BY is_custom DESC, name ASC LIMIT 1',
      );
  const id = suggestRoutine(recent, now, first?.id ?? null);
  return id == null ? null : getTemplate(id);
}

export async function enqueueTemplateUpsert(tx: Tx, templateId: number): Promise<void> {
  const t = await tx.getFirstAsync<TemplateRow>('SELECT * FROM workout_templates WHERE id = ?', templateId);
  if (!t?.uuid || !t.is_custom) return;
  await enqueueSync('user_templates', t.uuid, 'upsert', {
    name: t.name,
    description: t.description,
    category: t.category,
    difficulty: t.difficulty,
    estimated_minutes: t.estimated_minutes,
    created_at: t.created_at,
    updated_at: t.updated_at,
    deleted_at: t.deleted_at,
  }, tx);
}

export async function enqueueTemplateExerciseUpsert(tx: Tx, teId: number): Promise<void> {
  const te = await tx.getFirstAsync<TemplateExerciseRow & { template_uuid: string | null; is_custom: number }>(
    `SELECT te.*, t.uuid as template_uuid, t.is_custom as is_custom
     FROM template_exercises te
     JOIN workout_templates t ON t.id = te.template_id
     WHERE te.id = ?`,
    teId,
  );
  if (!te?.uuid || !te.is_custom || !te.template_uuid) return;
  const exRef = await exerciseRefForId(te.exercise_id, tx);
  await enqueueSync('user_template_exercises', te.uuid, te.deleted_at ? 'delete' : 'upsert', {
    template_uuid: te.template_uuid,
    exercise_ref: exRef,
    sort_order: te.sort_order,
    target_sets: te.target_sets,
    target_reps_min: te.target_reps_min,
    target_reps_max: te.target_reps_max,
    rest_seconds: te.rest_seconds,
    notes: te.notes,
    superset_group: te.superset_group ?? null,
    warmup_sets: te.warmup_sets ?? 0,
    updated_at: te.updated_at,
    deleted_at: te.deleted_at,
  }, tx);
}

export const TEMPLATE_TABLES = ['workout_templates', 'template_exercises'] as const;

/** One row of a whole-routine write. `id` keeps an existing row (and its rest, notes, superset). */
export interface TemplateStateRow {
  id?: number;
  exerciseId: number;
  sets: number;
  repsMin: number;
  repsMax: number;
  /** Omitted: an existing row keeps its rest; a new row gets 90 s. */
  restSeconds?: number;
  /** Omitted: an existing row keeps its warm-ups; a new row gets none. */
  warmups?: number;
}

export interface TemplateSnapshot {
  name: string;
  rows: TemplateExerciseRow[];
}

export async function snapshotTemplate(tx: Tx, templateId: number): Promise<TemplateSnapshot | null> {
  const t = await tx.getFirstAsync<{ name: string }>(
    'SELECT name FROM workout_templates WHERE id = ? AND deleted_at IS NULL',
    templateId,
  );
  if (!t) return null;
  const rows = await tx.getAllAsync<TemplateExerciseRow>(
    'SELECT * FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL ORDER BY sort_order',
    templateId,
  );
  return { name: t.name, rows };
}

/**
 * Moves a routine to `rows` in one pass (AI template edits). Rows left out
 * are soft-deleted, even on built-in routines, so a revert can bring them
 * back exactly. Returns the ids it inserted.
 */
export async function writeTemplateState(
  tx: Tx,
  templateId: number,
  name: string,
  rows: TemplateStateRow[],
  current: TemplateExerciseRow[],
): Promise<number[]> {
  const now = Date.now();
  const keep = new Set(rows.flatMap((r) => (r.id ? [r.id] : [])));
  for (const row of current) {
    if (keep.has(row.id)) continue;
    await tx.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, row.id);
    await enqueueTemplateExerciseUpsert(tx, row.id);
  }
  const live = new Set(current.map((r) => r.id));
  const inserted: number[] = [];
  for (const [i, row] of rows.entries()) {
    if (row.id && live.has(row.id)) {
      await tx.runAsync(
        `UPDATE template_exercises SET exercise_id = ?, sort_order = ?, target_sets = ?, target_reps_min = ?,
         target_reps_max = ?, rest_seconds = COALESCE(?, rest_seconds), warmup_sets = COALESCE(?, warmup_sets),
         updated_at = ? WHERE id = ?`,
        row.exerciseId, i, row.sets, row.repsMin, row.repsMax, row.restSeconds ?? null, row.warmups ?? null, now, row.id,
      );
      await enqueueTemplateExerciseUpsert(tx, row.id);
    } else {
      const res = await tx.runAsync(
        `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, warmup_sets, notes, uuid, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
        templateId, row.exerciseId, i, row.sets, row.repsMin, row.repsMax, row.restSeconds ?? 90, row.warmups ?? 0, newUuid(), now,
      );
      inserted.push(res.lastInsertRowId);
      await enqueueTemplateExerciseUpsert(tx, res.lastInsertRowId);
    }
  }
  await tx.runAsync('UPDATE workout_templates SET name = ?, updated_at = ? WHERE id = ?', name, now, templateId);
  await enqueueTemplateUpsert(tx, templateId);
  return inserted;
}

/** Puts a routine back to a snapshot: restores every row in it, soft-deletes `inserted`. */
export async function restoreTemplateSnapshot(
  tx: Tx,
  templateId: number,
  before: TemplateSnapshot,
  inserted: number[],
): Promise<void> {
  const now = Date.now();
  for (const id of inserted) {
    await tx.runAsync(
      'UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE id = ? AND template_id = ?',
      now, now, id, templateId,
    );
    await enqueueTemplateExerciseUpsert(tx, id);
  }
  for (const row of before.rows) {
    await tx.runAsync(
      `UPDATE template_exercises SET exercise_id = ?, sort_order = ?, target_sets = ?, target_reps_min = ?,
       target_reps_max = ?, rest_seconds = ?, notes = ?, superset_group = ?, warmup_sets = ?, deleted_at = NULL, updated_at = ?
       WHERE id = ? AND template_id = ?`,
      row.exercise_id, row.sort_order, row.target_sets, row.target_reps_min, row.target_reps_max,
      row.rest_seconds, row.notes, row.superset_group ?? null, row.warmup_sets ?? 0, now, row.id, templateId,
    );
    await enqueueTemplateExerciseUpsert(tx, row.id);
  }
  await tx.runAsync('UPDATE workout_templates SET name = ?, updated_at = ? WHERE id = ?', before.name, now, templateId);
  await enqueueTemplateUpsert(tx, templateId);
}

/**
 * A new custom routine from `rows` (AI versions). Rows with an `id` copy that
 * source row's rest, notes and superset; new rows get 90 s rest.
 */
export async function insertTemplateCopy(
  tx: Tx,
  sourceId: number,
  name: string,
  rows: TemplateStateRow[],
  estimatedMinutes: number,
): Promise<number | null> {
  const source = await tx.getFirstAsync<TemplateRow>(
    'SELECT * FROM workout_templates WHERE id = ? AND deleted_at IS NULL',
    sourceId,
  );
  if (!source) return null;
  const sourceRows = await tx.getAllAsync<TemplateExerciseRow>(
    'SELECT * FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL',
    sourceId,
  );
  const byId = new Map(sourceRows.map((r) => [r.id, r]));
  const now = Date.now();
  const res = await tx.runAsync(
    `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    name, source.description ?? '', source.category ?? 'strength', source.difficulty ?? 'intermediate',
    sanitizeEstimatedMinutes(estimatedMinutes), newUuid(), now, now,
  );
  const templateId = res.lastInsertRowId;
  await enqueueTemplateUpsert(tx, templateId);
  for (const [i, row] of rows.entries()) {
    const from = row.id ? byId.get(row.id) : undefined;
    const child = await tx.runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, superset_group, warmup_sets, uuid, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      templateId, row.exerciseId, i, row.sets, row.repsMin, row.repsMax,
      row.restSeconds ?? from?.rest_seconds ?? 90, from?.notes ?? '', from?.superset_group ?? null,
      row.warmups ?? from?.warmup_sets ?? 0, newUuid(), now,
    );
    await enqueueTemplateExerciseUpsert(tx, child.lastInsertRowId);
  }
  return templateId;
}

/** Soft-deletes a custom routine and its rows inside `tx` (sync sees deletes). */
export async function softDeleteCustomTemplate(tx: Tx, id: number): Promise<void> {
  const t = await tx.getFirstAsync<TemplateRow>('SELECT * FROM workout_templates WHERE id = ? AND is_custom = 1', id);
  if (!t) return;
  const now = Date.now();
  const children = await tx.getAllAsync<{ id: number; uuid: string | null }>(
    'SELECT id, uuid FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL',
    id,
  );
  await tx.runAsync(
    'UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE template_id = ? AND deleted_at IS NULL',
    now, now, id,
  );
  for (const child of children) {
    if (child.uuid) await enqueueSync('user_template_exercises', child.uuid, 'delete', { updated_at: now, deleted_at: now }, tx);
  }
  await tx.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  if (t.uuid) await enqueueSync('user_templates', t.uuid, 'delete', { updated_at: now, deleted_at: now }, tx);
}

/** Sanitize routine duration to a sane 5–240 min window. */
export function sanitizeEstimatedMinutes(value: unknown, fallback = 45): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(240, Math.max(5, Math.round(value)));
}

/** `difficulty` null = the person's own level. */
export async function createTemplate(
  name: string,
  description: string,
  difficulty: Difficulty | null,
  estimatedMinutes = 45,
): Promise<number> {
  return mutate(TEMPLATE_TABLES, (tx) => insertTemplate(tx, name, description, difficulty, estimatedMinutes));
}

async function insertTemplate(
  tx: Tx,
  name: string,
  description: string,
  difficulty: Difficulty | null,
  estimatedMinutes: number,
): Promise<number> {
  const now = Date.now();
  const res = await tx.runAsync(
    `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at)
     VALUES (?, ?, 'strength', COALESCE(?, (SELECT experience_level FROM user_profile WHERE id = 1), 'beginner'), ?, 1, ?, ?, ?)`,
    name, description, difficulty, sanitizeEstimatedMinutes(estimatedMinutes), newUuid(), now, now,
  );
  await enqueueTemplateUpsert(tx, res.lastInsertRowId);
  return res.lastInsertRowId;
}

export type NewTemplateExercise = Pick<
  TemplateExercise,
  'exerciseId' | 'targetSets' | 'targetRepsMin' | 'targetRepsMax' | 'restSeconds' | 'notes' | 'supersetGroup' | 'warmupSets'
>;

/** A new routine with its exercises in one write: all of it is saved, or none, so trying again never makes a second. */
export async function createTemplateWithExercises(
  name: string,
  description: string,
  difficulty: Difficulty | null,
  estimatedMinutes: number,
  exercises: readonly NewTemplateExercise[],
): Promise<number> {
  return mutate(TEMPLATE_TABLES, async (tx) => {
    const templateId = await insertTemplate(tx, name, description, difficulty, estimatedMinutes);
    const now = Date.now();
    // The editor's group ids are only unique on screen; stored ones count from 1, like linking a saved routine.
    const groups = new Map<number, number>();
    for (const [i, ex] of exercises.entries()) {
      if (ex.supersetGroup != null && !groups.has(ex.supersetGroup)) groups.set(ex.supersetGroup, groups.size + 1);
      const res = await tx.runAsync(
        `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, superset_group, warmup_sets, uuid, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        templateId, ex.exerciseId, i, ex.targetSets, ex.targetRepsMin, ex.targetRepsMax, ex.restSeconds,
        ex.notes?.trim() ? ex.notes : '', ex.supersetGroup != null ? groups.get(ex.supersetGroup)! : null,
        clampWarmups(ex.warmupSets), newUuid(), now,
      );
      await enqueueTemplateExerciseUpsert(tx, res.lastInsertRowId);
    }
    return templateId;
  });
}

export async function updateTemplate(id: number, patch: Partial<Pick<WorkoutTemplate, 'name' | 'description' | 'difficulty' | 'estimatedMinutes'>>): Promise<void> {
  const sets: string[] = [];
  const args: (string | number)[] = [];
  if (patch.name !== undefined) { sets.push('name = ?'); args.push(patch.name); }
  if (patch.description !== undefined) { sets.push('description = ?'); args.push(patch.description); }
  if (patch.difficulty !== undefined) { sets.push('difficulty = ?'); args.push(patch.difficulty); }
  if (patch.estimatedMinutes !== undefined) { sets.push('estimated_minutes = ?'); args.push(patch.estimatedMinutes); }
  if (sets.length === 0) return;
  sets.push('updated_at = ?');
  args.push(Date.now());
  args.push(id);
  await mutate(TEMPLATE_TABLES, async (tx) => {
    await tx.runAsync(`UPDATE workout_templates SET ${sets.join(', ')} WHERE id = ?`, ...args);
    await enqueueTemplateUpsert(tx, id);
  });
}

export async function deleteTemplate(id: number): Promise<void> {
  const hiddenSeed = await mutate(TEMPLATE_TABLES, async (tx) => {
    const t = await tx.getFirstAsync<TemplateRow>('SELECT * FROM workout_templates WHERE id = ?', id);
    if (!t) return null;
    if (!t.is_custom) {
      await hideSeedTemplates(tx, [id]);
      return id;
    }
    await softDeleteCustomTemplate(tx, id);
    return null;
  });
  // Built-in routines have no cloud row to tombstone (#195): the delete travels
  // as the synced `hiddenSeedTemplates` pref, which other devices apply.
  if (hiddenSeed != null) {
    const { useSettings } = await import('@/store/settings-store');
    useSettings.getState().hideSeedTemplate(hiddenSeed);
  }
}

/**
 * Soft-delete built-in routines (#195). Never a hard delete: past workouts keep
 * their link, and program days aren't cascaded away (they show as "Workout",
 * the same as a deleted custom routine). Idempotent; custom ids are ignored.
 */
export async function hideSeedTemplates(tx: Tx, ids: readonly number[]): Promise<void> {
  const now = Date.now();
  for (const id of ids) {
    const t = await tx.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_templates WHERE id = ? AND is_custom = 0 AND deleted_at IS NULL',
      id,
    );
    if (!t) continue;
    await tx.runAsync(
      'UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE template_id = ? AND deleted_at IS NULL',
      now, now, id,
    );
    await tx.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  }
}

export async function addExerciseToTemplate(
  templateId: number,
  exerciseId: number,
  targetSets: number,
  targetRepsMin: number,
  targetRepsMax: number,
  restSeconds: number,
): Promise<number> {
  const now = Date.now();
  const uuid = newUuid();
  return mutate(TEMPLATE_TABLES, async (tx) => {
    const maxOrder = await tx.getFirstAsync<{ m: number }>(
      'SELECT COALESCE(MAX(sort_order), -1) as m FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL',
      templateId,
    );
    const nextOrder = (maxOrder?.m ?? -1) + 1;
    const res = await tx.runAsync(
      `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, uuid, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
      templateId, exerciseId, nextOrder, targetSets, targetRepsMin, targetRepsMax, restSeconds, uuid, now,
    );
    const id = res.lastInsertRowId;
    await tx.runAsync('UPDATE workout_templates SET updated_at = ? WHERE id = ?', now, templateId);
    await enqueueTemplateUpsert(tx, templateId);
    await enqueueTemplateExerciseUpsert(tx, id);
    return id;
  });
}

export async function updateTemplateExercise(
  id: number,
  patch: Partial<Pick<TemplateExercise, 'targetSets' | 'targetRepsMin' | 'targetRepsMax' | 'restSeconds' | 'notes' | 'supersetGroup' | 'warmupSets'>>,
): Promise<void> {
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  if (patch.warmupSets !== undefined) { sets.push('warmup_sets = ?'); args.push(clampWarmups(patch.warmupSets)); }
  if (patch.targetSets !== undefined) { sets.push('target_sets = ?'); args.push(patch.targetSets); }
  if (patch.targetRepsMin !== undefined) { sets.push('target_reps_min = ?'); args.push(patch.targetRepsMin); }
  if (patch.targetRepsMax !== undefined) { sets.push('target_reps_max = ?'); args.push(patch.targetRepsMax); }
  if (patch.restSeconds !== undefined) { sets.push('rest_seconds = ?'); args.push(patch.restSeconds); }
  if (patch.notes !== undefined) { sets.push('notes = ?'); args.push(patch.notes); }
  if (patch.supersetGroup !== undefined) { sets.push('superset_group = ?'); args.push(patch.supersetGroup); }
  if (sets.length === 0) return;
  const now = Date.now();
  sets.push('updated_at = ?');
  args.push(now);
  args.push(id);
  await mutate(TEMPLATE_TABLES, async (tx) => {
    await tx.runAsync(`UPDATE template_exercises SET ${sets.join(', ')} WHERE id = ?`, ...args);
    await enqueueTemplateExerciseUpsert(tx, id);
  });
}

export async function removeTemplateExercise(id: number): Promise<void> {
  const now = Date.now();
  await mutate(TEMPLATE_TABLES, async (tx) => {
    const te = await tx.getFirstAsync<TemplateExerciseRow & { is_custom: number }>(
      `SELECT te.*, t.is_custom as is_custom FROM template_exercises te
       JOIN workout_templates t ON t.id = te.template_id WHERE te.id = ?`,
      id,
    );
    if (!te) return;
    if (!te.is_custom) {
      await tx.runAsync('DELETE FROM template_exercises WHERE id = ?', id);
      return;
    }
    await tx.runAsync(
      'UPDATE template_exercises SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now, now, id,
    );
    await enqueueTemplateExerciseUpsert(tx, id);
  });
}

export async function reorderTemplateExercises(templateId: number, exerciseIds: number[]): Promise<void> {
  const now = Date.now();
  await mutate(TEMPLATE_TABLES, async (tx) => {
    for (let i = 0; i < exerciseIds.length; i++) {
      await tx.runAsync(
        'UPDATE template_exercises SET sort_order = ?, updated_at = ? WHERE id = ? AND template_id = ?',
        i, now, exerciseIds[i], templateId,
      );
      await enqueueTemplateExerciseUpsert(tx, exerciseIds[i]);
    }
    await tx.runAsync('UPDATE workout_templates SET updated_at = ? WHERE id = ?', now, templateId);
    await enqueueTemplateUpsert(tx, templateId);
  });
}

/** Link two adjacent template exercises into one superset group. */
export async function linkTemplateExerciseWithNext(templateExerciseId: number): Promise<void> {
  const db = await openDatabase();
  const te = await db.getFirstAsync<TemplateExerciseRow>(
    'SELECT * FROM template_exercises WHERE id = ? AND deleted_at IS NULL',
    templateExerciseId,
  );
  if (!te) return;
  const next = await db.getFirstAsync<TemplateExerciseRow>(
    `SELECT * FROM template_exercises
     WHERE template_id = ? AND deleted_at IS NULL AND sort_order > ?
     ORDER BY sort_order ASC LIMIT 1`,
    te.template_id,
    te.sort_order,
  );
  if (!next) return;

  let groupId = te.superset_group ?? next.superset_group;
  if (groupId == null) {
    const max = await db.getFirstAsync<{ m: number | null }>(
      'SELECT MAX(superset_group) as m FROM template_exercises WHERE template_id = ?',
      te.template_id,
    );
    groupId = (max?.m ?? 0) + 1;
  }
  await updateTemplateExercise(te.id, { supersetGroup: groupId });
  await updateTemplateExercise(next.id, { supersetGroup: groupId });
}

export async function unlinkTemplateExercise(templateExerciseId: number): Promise<void> {
  await updateTemplateExercise(templateExerciseId, { supersetGroup: null });
}

/** Copy a routine (custom or seed) into a new custom template with the same exercises. */
export async function duplicateTemplate(sourceId: number): Promise<number> {
  const source = await getTemplate(sourceId);
  if (!source) throw new Error('Template not found');
  const copyName = `${source.name} (copy)`;
  const newId = await createTemplate(copyName, source.description, source.difficulty, source.estimatedMinutes);
  for (const te of source.exercises ?? []) {
    const teId = await addExerciseToTemplate(
      newId,
      te.exerciseId,
      te.targetSets,
      te.targetRepsMin,
      te.targetRepsMax,
      te.restSeconds,
    );
    if (te.notes?.trim() || te.warmupSets > 0) {
      await updateTemplateExercise(teId, {
        ...(te.notes?.trim() ? { notes: te.notes } : null),
        ...(te.warmupSets > 0 ? { warmupSets: te.warmupSets } : null),
      });
    }
  }
  return newId;
}

/** User-confirmed deload copy: fewer sets, original routine unchanged. */
export async function createDeloadTemplate(sourceId: number): Promise<number> {
  const source = await getTemplate(sourceId);
  if (!source) throw new Error('Template not found');
  const copyName = source.name.startsWith('Deload') ? source.name : `Deload — ${source.name}`;
  const newId = await createTemplate(
    copyName,
    'Reduced-volume week. Your original routine was not changed.',
    source.difficulty,
    source.estimatedMinutes,
  );
  for (const te of source.exercises ?? []) {
    const teId = await addExerciseToTemplate(
      newId,
      te.exerciseId,
      scaleDeloadSets(te.targetSets),
      te.targetRepsMin,
      te.targetRepsMax,
      te.restSeconds,
    );
    if (te.notes?.trim()) {
      await updateTemplateExercise(teId, { notes: te.notes });
    }
  }
  return newId;
}

/**
 * Create a custom template from a finished workout's completed exercises.
 * Sets, warm-ups and reps come from what was logged; drops don't count, and
 * one odd set doesn't move the rep range (TRAINING-RULES.md "Your usual reps").
 */
export async function createTemplateFromWorkoutLog(logId: number): Promise<number> {
  const db = await openDatabase();
  const log = await db.getFirstAsync<{ name: string; duration_seconds: number }>(
    'SELECT name, duration_seconds FROM workout_logs WHERE id = ? AND deleted_at IS NULL',
    logId,
  );
  if (!log) throw new Error('Workout not found');

  const logged = await db.getAllAsync<{
    exercise_id: number;
    reps: number;
    set_type: string | null;
    rest_seconds: number | null;
  }>(
    `SELECT exercise_id, reps, set_type, rest_seconds FROM set_entries
     WHERE workout_log_id = ? AND completed = 1 AND deleted_at IS NULL
     ORDER BY id`,
    logId,
  );
  const byExercise = new Map<number, { reps: number[]; warmups: number; rest: number | null }>();
  for (const s of logged) {
    const row = byExercise.get(s.exercise_id) ?? { reps: [], warmups: 0, rest: null };
    if (countsAsRoutineSet(s.set_type)) row.reps.push(s.reps);
    else if (s.set_type === 'warmup') row.warmups += 1;
    if (s.rest_seconds != null) row.rest = Math.max(row.rest ?? 0, s.rest_seconds);
    byExercise.set(s.exercise_id, row);
  }
  const rows = [...byExercise].map(([exerciseId, r]) => ({ exerciseId, ...r }));
  if (rows.length === 0) throw new Error('No completed sets to save');

  const name = log.name?.trim() ? `${log.name} template` : 'Saved workout';
  const templateId = await createTemplate(
    name,
    'Saved from a completed workout',
    null,
    log.duration_seconds > 0 ? log.duration_seconds / 60 : 45,
  );

  for (const row of rows) {
    const range = usualRepRange(row.reps) ?? usualRepRange([8])!;
    const teId = await addExerciseToTemplate(
      templateId,
      row.exerciseId,
      Math.max(1, row.reps.length),
      range.min,
      range.max,
      row.rest ?? 90,
    );
    if (row.warmups > 0) await updateTemplateExercise(teId, { warmupSets: row.warmups });
  }
  return templateId;
}
