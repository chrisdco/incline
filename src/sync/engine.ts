import { sanitizeStepsGoal } from '@/contracts/plans/arcs';
import { dayOf, localMidnight, sanitizeAdjustments } from '@/contracts/plans/plan-shift';
import { isMealType, readMealItems } from '@/contracts/nutrition/meals';
import { asRepQuality } from '@/contracts/coaching/rep-quality';
import { DEFAULT_ACCOUNT_VISIBILITY, compactVisibility, isAccountVisibility, resolveVisibility } from '@/contracts/social/visibility';
import { missingSetVolumeSql, parsePinnedLifts } from '@/db/queries/helpers';
import type { SupabaseClient } from '@supabase/supabase-js';

import { openDatabase } from '@/db/client';
import { captureError } from '@/lib/error-sink';
import { newUuid } from '@/lib/uuid';
import { buildSearchText } from '@/lib/exercise-search';
import type { SyncTable } from './types';
import { quarantinedOutboxCount } from './outbox';
import { assertSyncOwner, getTableCursors, setSyncStatus, setTableCursor, syncEpoch, SyncStaleError } from './state';
import { getSyncClient, syncBackendReady, type GetToken } from './supabase-auth';
import { resolveExerciseRef } from './exercise-ref';
import {
  asNum,
  asNumOrNull,
  asSetType,
  asStr,
  cloudToExerciseRef,
  cloudToTemplateRef,
  isoToMs,
} from './mappers';
import { baseKey, mergePulled, readBases, readPending, saveBases, settlePending } from './merge';
import { PULL_TABLES } from './tables';
import type { ApplyStatus } from './cursor';
import { MAX_PUSH_ATTEMPTS, pushOutbox, supabasePushRpc } from './push';
import { prefetchFirstPages, pullTable, supabasePullSource } from './pull';
import { resolveTemplateRef } from './template-ref';
import { keepFinished } from './keep-finished';
import { drainPhotoBlobs, enqueuePhotoBlob, localPhotoPath } from './photo-blobs';
import { File } from 'expo-file-system';
import { kvStorage } from '@/db/kv';
import { ACTIVE_PROGRAM_KEY } from '@/db/queries/programs';
import { applyRemoteAccountPrefs, useSettings } from '@/store/settings-store';
import { enqueueLogUpserts } from '@/db/queries/log-outbox';
import { hideSeedTemplates } from '@/db/queries/templates';
import type { Tx } from '@/db/write';
import { isBodyGoal, isPlanGoal, sanitizeKeyLifts } from '@/contracts/plans/plan-goal';
import { ACCOUNT_PREFS_UPDATED_AT_KEY } from './account-prefs';

/** Apply pulled rows. The server's row wins, except where this phone has a newer edit waiting to go up (merge.ts). */
export async function applyRemoteRows(
  table: SyncTable,
  rows: Record<string, unknown>[],
  userId: string,
): Promise<ApplyStatus[]> {
  const ids = rows.map((r) => asStr(r.id ?? r.user_id));
  const pending = await readPending(table, ids);
  const bases = pending.size > 0 ? await readBases(table, ids) : new Map<string, Record<string, unknown>>();
  const statuses: ApplyStatus[] = [];
  const applied: [string, Record<string, unknown>][] = [];
  const added = table === 'set_entries' ? await addNewSets(rows.filter((_, i) => !pending.has(ids[i]))) : null;
  for (const [i, remote] of rows.entries()) {
    const key = baseKey(table, ids[i]);
    const edit = pending.get(key);
    const merged = edit ? mergePulled(table, remote, edit, bases.get(key) ?? null) : { row: remote, keep: {} };
    const status = merged ? (added?.get(ids[i]) ?? await writeRemoteRow(table, merged.row, userId)) : 'ok';
    statuses.push(status);
    if (status !== 'ok') {
      // Kept although it can't be shown yet: the workout's total counts it (missingSetVolumeSql).
      if (table === 'set_entries') applied.push([ids[i], remote]);
      continue;
    }
    applied.push([ids[i], remote]);
    if (edit && merged) await settlePending(edit, merged.keep);
  }
  await saveBases(table, applied);
  return statuses;
}

export async function applyRemoteRow(
  table: SyncTable,
  remote: Record<string, unknown>,
  userId: string,
): Promise<ApplyStatus> {
  return (await applyRemoteRows(table, [remote], userId))[0];
}

const SET_CHUNK = 100;

/**
 * The sets of a page this phone doesn't have yet, all in a few statements: a
 * new phone downloads every set of every year. Sets it does have are left out
 * of the answer and go one by one. Same rules as the set branch of
 * writeRemoteRow, which inserts through here too.
 */
async function addNewSets(rows: Record<string, unknown>[]): Promise<Map<string, ApplyStatus>> {
  const out = new Map<string, ApplyStatus>();
  if (rows.length === 0) return out;
  const db = await openDatabase();
  const idsByUuid = async (table: 'set_entries' | 'workout_logs', uuids: string[]) => {
    const found = await db.getAllAsync<{ id: number; uuid: string }>(
      `SELECT id, uuid FROM ${table} WHERE uuid IN (${uuids.map(() => '?').join(',')})`,
      ...uuids,
    );
    return new Map(found.map((r) => [r.uuid, r.id]));
  };
  const have = await idsByUuid('set_entries', rows.map((r) => asStr(r.id)));
  const logs = await idsByUuid('workout_logs', [...new Set(rows.map((r) => asStr(r.workout_log_id)))]);
  const exercises = new Map<string, number | null>();

  const values: (string | number | null)[][] = [];
  for (const remote of rows) {
    const id = asStr(remote.id);
    if (have.has(id)) continue;
    if (isoToMs(remote.deleted_at as string | null)) {
      out.set(id, 'ok');
      continue;
    }
    const logId = logs.get(asStr(remote.workout_log_id));
    const ref = cloudToExerciseRef(remote as never);
    const refKey = JSON.stringify(ref);
    if (logId != null && !exercises.has(refKey)) exercises.set(refKey, await resolveExerciseRef(ref));
    const exId = exercises.get(refKey);
    if (logId == null || exId == null) {
      out.set(id, 'blocked');
      continue;
    }
    const updatedAt = isoToMs(asStr(remote.updated_at)) ?? Date.now();
    values.push([
      logId,
      exId,
      asNum(remote.set_index),
      asNum(remote.weight),
      asNum(remote.reps),
      remote.completed ? 1 : 0,
      asNumOrNull(remote.rest_seconds),
      asNumOrNull(remote.superset_group),
      asSetType(remote.set_type),
      asNumOrNull(remote.rpe),
      asRepQuality(remote.rep_quality),
      id,
      isoToMs(asStr(remote.created_at)) ?? updatedAt,
      updatedAt,
    ]);
    out.set(id, 'ok');
  }
  for (let i = 0; i < values.length; i += SET_CHUNK) {
    const chunk = values.slice(i, i + SET_CHUNK);
    await db.runAsync(
      `INSERT INTO set_entries (workout_log_id, exercise_id, set_index, weight, reps, completed, rest_seconds, superset_group, set_type, rpe, rep_quality, uuid, created_at, updated_at)
       VALUES ${chunk.map((v) => `(${v.map(() => '?').join(', ')})`).join(', ')}`,
      ...chunk.flat(),
    );
  }
  return out;
}

/** Write one cloud row into its local table, whatever is there now. */
async function writeRemoteRow(
  table: SyncTable,
  remote: Record<string, unknown>,
  userId: string,
): Promise<ApplyStatus> {
  const db = await openDatabase();
  const updatedAt = isoToMs(asStr(remote.updated_at)) ?? Date.now();
  const deletedAt = isoToMs(remote.deleted_at as string | null);

  if (table === 'profiles') {
    const local = await db.getFirstAsync<{ uuid: string | null }>('SELECT uuid FROM user_profile WHERE id = 1');
    const remoteHandle = remote.handle == null ? null : asStr(remote.handle);
    const uuid = local?.uuid ?? newUuid();
    await db.runAsync(
      `INSERT INTO user_profile (id, name, goal, bodyweight, unit, experience_level, onboarding_completed, avatar_url, uuid, deleted_at, updated_at,
         handle, bio, account_visibility, visibility, pinned_lifts)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, goal = excluded.goal, bodyweight = excluded.bodyweight,
         unit = excluded.unit, experience_level = excluded.experience_level,
         onboarding_completed = excluded.onboarding_completed, avatar_url = excluded.avatar_url,
         uuid = excluded.uuid, deleted_at = excluded.deleted_at, updated_at = excluded.updated_at,
         handle = excluded.handle, bio = excluded.bio, account_visibility = excluded.account_visibility,
         visibility = excluded.visibility, pinned_lifts = excluded.pinned_lifts`,
      asStr(remote.name),
      asStr(remote.goal, 'build_muscle'),
      asNumOrNull(remote.bodyweight),
      asStr(remote.unit, 'metric'),
      asStr(remote.experience_level, 'intermediate'),
      remote.onboarding_completed ? 1 : 0,
      remote.avatar_url == null ? null : asStr(remote.avatar_url),
      uuid,
      deletedAt,
      updatedAt,
      remoteHandle,
      asStr(remote.bio, ''),
      isAccountVisibility(remote.account_visibility) ? remote.account_visibility : DEFAULT_ACCOUNT_VISIBILITY,
      JSON.stringify(compactVisibility(resolveVisibility(remote.visibility))),
      JSON.stringify(parsePinnedLifts(remote.pinned_lifts)),
    );
    return 'ok';
  }

  if (table === 'user_active_program') {
    const localRaw = await kvStorage.getItem(ACTIVE_PROGRAM_KEY);
    let localUpdated = 0;
    if (localRaw) {
      try {
        const parsed = JSON.parse(localRaw) as { updatedAt?: number };
        localUpdated = parsed.updatedAt ?? 0;
      } catch {
        localUpdated = 0;
      }
    }
    if (localUpdated > updatedAt) return 'ok';
    if (deletedAt) {
      await kvStorage.removeItem(ACTIVE_PROGRAM_KEY);
      return 'ok';
    }
    // starts_on is the calendar date the phone chose; trust it within a day of
    // started_at (an older app re-activating leaves a stale one behind).
    const startedIso = isoToMs(asStr(remote.started_at)) ?? updatedAt;
    const startsOn = typeof remote.starts_on === 'string' && /^\d{4}-\d{2}-\d{2}/.test(remote.starts_on) ? localMidnight(dayOf(remote.starts_on.slice(0, 10))) : null;
    const startedAt = startsOn !== null && Math.abs(startsOn - startedIso) <= 36 * 3_600_000 ? startsOn : startedIso;
    const adjustments = sanitizeAdjustments(remote.adjustments);
    const customUuid = remote.custom_program_id ? asStr(remote.custom_program_id) : '';
    const seedId = asNumOrNull(remote.seed_program_id);
    let programId: number | null = null;
    if (customUuid) {
      const p = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM programs WHERE uuid = ? AND is_custom = 1 AND deleted_at IS NULL',
        customUuid,
      );
      if (!p) return 'blocked';
      programId = p.id;
    } else if (seedId != null) {
      const p = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM programs WHERE id = ? AND is_custom = 0 AND deleted_at IS NULL',
        seedId,
      );
      if (!p) return 'blocked';
      programId = p.id;
    } else {
      await kvStorage.removeItem(ACTIVE_PROGRAM_KEY);
      return 'ok';
    }
    await kvStorage.setItem(
      ACTIVE_PROGRAM_KEY,
      JSON.stringify({ programId, startedAt, adjustments, updatedAt }),
    );
    return 'ok';
  }

  if (table === 'user_preferences') {
    const raw = await kvStorage.getItem(ACCOUNT_PREFS_UPDATED_AT_KEY);
    const localUpdated = raw ? Number(raw) : 0;
    if (Number.isFinite(localUpdated) && localUpdated > updatedAt) return 'ok';
    const payload =
      remote.payload && typeof remote.payload === 'object'
        ? (remote.payload as Record<string, unknown>)
        : remote;
    applyRemoteAccountPrefs(payload);
    // Built-in routines deleted on another device (#195): the pref is their tombstone.
    await hideSeedTemplates(db as unknown as Tx, useSettings.getState().hiddenSeedTemplates);
    await kvStorage.setItem(ACCOUNT_PREFS_UPDATED_AT_KEY, String(updatedAt));
    return 'ok';
  }

  const id = asStr(remote.id);
  if (table === 'user_exercises') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM exercises WHERE uuid = ?',
      id,
    );
    if (local) {
      await db.runAsync(
        `UPDATE exercises SET name = ?, primary_muscle = ?, movement_pattern = ?, equipment = ?, category = ?,
         is_compound = ?, tips = ?, search_text = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asStr(remote.name),
        asStr(remote.primary_muscle),
        remote.movement_pattern == null ? null : asStr(remote.movement_pattern),
        asStr(remote.equipment),
        asStr(remote.category),
        remote.is_compound ? 1 : 0,
        asStr(remote.tips),
        buildSearchText({
          name: asStr(remote.name),
          primaryMuscle: asStr(remote.primary_muscle),
          equipment: asStr(remote.equipment),
          pattern: remote.movement_pattern == null ? null : asStr(remote.movement_pattern),
          category: asStr(remote.category),
        }),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else {
      // Deleted ones too: past workouts still point at them.
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO exercises (name, primary_muscle, movement_pattern, equipment, category, is_compound, is_custom, source, tips, search_text, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 'custom', ?, ?, ?, ?, ?, ?)`,
        asStr(remote.name),
        asStr(remote.primary_muscle),
        remote.movement_pattern == null ? null : asStr(remote.movement_pattern),
        asStr(remote.equipment),
        asStr(remote.category),
        remote.is_compound ? 1 : 0,
        asStr(remote.tips),
        buildSearchText({
          name: asStr(remote.name),
          primaryMuscle: asStr(remote.primary_muscle),
          equipment: asStr(remote.equipment),
          pattern: remote.movement_pattern == null ? null : asStr(remote.movement_pattern),
          category: asStr(remote.category),
        }),
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'user_templates') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_templates WHERE uuid = ?',
      id,
    );
    if (local) {
      await db.runAsync(
        `UPDATE workout_templates SET name = ?, description = ?, category = ?, difficulty = ?, estimated_minutes = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asStr(remote.name),
        asStr(remote.description),
        asStr(remote.category, 'strength'),
        asStr(remote.difficulty, 'intermediate'),
        asNum(remote.estimated_minutes, 45),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else {
      // Deleted ones too: past workouts still point at them.
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO workout_templates (name, description, category, difficulty, estimated_minutes, is_custom, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        asStr(remote.name),
        asStr(remote.description),
        asStr(remote.category, 'strength'),
        asStr(remote.difficulty, 'intermediate'),
        asNum(remote.estimated_minutes, 45),
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'user_template_exercises') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM template_exercises WHERE uuid = ?',
      id,
    );
    if (!local && deletedAt) return 'ok';
    const template = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_templates WHERE uuid = ?',
      asStr(remote.template_id),
    );
    if (!template) return 'blocked';
    const exId = await resolveExerciseRef(cloudToExerciseRef(remote as never));
    if (exId == null && !deletedAt) return 'blocked';
    if (local) {
      await db.runAsync(
        `UPDATE template_exercises SET exercise_id = COALESCE(?, exercise_id), sort_order = ?, target_sets = ?, target_reps_min = ?, target_reps_max = ?, rest_seconds = ?, notes = ?, superset_group = ?, warmup_sets = COALESCE(?, warmup_sets), updated_at = ?, deleted_at = ? WHERE id = ?`,
        exId,
        asNum(remote.sort_order),
        asNum(remote.target_sets, 3),
        asNum(remote.target_reps_min, 8),
        asNum(remote.target_reps_max, 12),
        asNum(remote.rest_seconds, 90),
        asStr(remote.notes),
        asNumOrNull(remote.superset_group),
        // A cloud without the 028 column sends no key: keep the local count.
        'warmup_sets' in remote ? asNum(remote.warmup_sets) : null,
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt && exId != null) {
      await db.runAsync(
        `INSERT INTO template_exercises (template_id, exercise_id, sort_order, target_sets, target_reps_min, target_reps_max, rest_seconds, notes, superset_group, warmup_sets, uuid, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        template.id,
        exId,
        asNum(remote.sort_order),
        asNum(remote.target_sets, 3),
        asNum(remote.target_reps_min, 8),
        asNum(remote.target_reps_max, 12),
        asNum(remote.rest_seconds, 90),
        asStr(remote.notes),
        asNumOrNull(remote.superset_group),
        asNum(remote.warmup_sets),
        id,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'workout_logs') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_logs WHERE uuid = ?',
      id,
    );
    let templateId: number | null = null;
    if (remote.template_id) {
      const t = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM workout_templates WHERE uuid = ?',
        asStr(remote.template_id),
      );
      templateId = t?.id ?? null;
      // Made a moment ago on another phone. Without it this phone would save the workout as having no routine.
      if (templateId == null && !deletedAt) return 'blocked';
    }
    const startedAt = isoToMs(asStr(remote.started_at)) ?? updatedAt;
    const endedAt = isoToMs(remote.ended_at as string | null);
    // A cloud without the 022 column sends no key: keep the local tag.
    const hasGym = 'gym_uuid' in remote;
    const gymUuid = remote.gym_uuid ? asStr(remote.gym_uuid) : null;
    if (local) {
      await db.runAsync(
        `UPDATE workout_logs SET template_id = ?, gym_uuid = CASE WHEN ? THEN ? ELSE gym_uuid END, name = ?, started_at = ?, ended_at = ?, duration_seconds = ?, total_volume = ?, unit = ?, notes = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        templateId,
        hasGym ? 1 : 0,
        gymUuid,
        asStr(remote.name),
        startedAt,
        endedAt,
        asNum(remote.duration_seconds),
        asNum(remote.total_volume),
        asStr(remote.unit, 'metric'),
        asStr(remote.notes),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO workout_logs (template_id, gym_uuid, name, started_at, ended_at, duration_seconds, total_volume, unit, notes, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        templateId,
        gymUuid,
        asStr(remote.name),
        startedAt,
        endedAt,
        asNum(remote.duration_seconds),
        asNum(remote.total_volume),
        asStr(remote.unit, 'metric'),
        asStr(remote.notes),
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'set_entries') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM set_entries WHERE uuid = ?',
      id,
    );
    if (!local) return (await addNewSets([remote])).get(id)!;
    const log = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_logs WHERE uuid = ?',
      asStr(remote.workout_log_id),
    );
    if (!log) return 'blocked';
    const exId = await resolveExerciseRef(cloudToExerciseRef(remote as never));
    if (exId == null && !deletedAt) return 'blocked';
    await db.runAsync(
      `UPDATE set_entries SET exercise_id = COALESCE(?, exercise_id), set_index = ?, weight = ?, reps = ?, completed = ?, rest_seconds = ?, superset_group = ?, set_type = ?, rpe = ?, rep_quality = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
      exId,
      asNum(remote.set_index),
      asNum(remote.weight),
      asNum(remote.reps),
      remote.completed ? 1 : 0,
      asNumOrNull(remote.rest_seconds),
      asNumOrNull(remote.superset_group),
      asSetType(remote.set_type),
      asNumOrNull(remote.rpe),
      asRepQuality(remote.rep_quality),
      updatedAt,
      deletedAt,
      local.id,
    );
    return 'ok';
  }

  if (table === 'bodyweight_entries') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM bodyweight_entries WHERE uuid = ?',
      id,
    );
    const recordedAt = isoToMs(asStr(remote.recorded_at)) ?? updatedAt;
    if (local) {
      await db.runAsync(
        `UPDATE bodyweight_entries SET weight = ?, unit = ?, recorded_at = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asNum(remote.weight),
        asStr(remote.unit, 'kg'),
        recordedAt,
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO bodyweight_entries (weight, unit, recorded_at, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        asNum(remote.weight),
        asStr(remote.unit, 'kg'),
        recordedAt,
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'gyms') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM gyms WHERE uuid = ?',
      id,
    );
    // Cloud `plates` is jsonb (an array); local keeps the JSON text.
    const plates = JSON.stringify(Array.isArray(remote.plates) ? remote.plates : []);
    const unit = asStr(remote.unit, 'metric');
    if (local) {
      await db.runAsync(
        `UPDATE gyms SET name = ?, unit = ?, bar_weight = ?, plates = ?, sort_order = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asStr(remote.name, 'Gym'),
        unit,
        asNum(remote.bar_weight),
        plates,
        asNum(remote.sort_order),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO gyms (uuid, name, unit, bar_weight, plates, sort_order, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        asStr(remote.name, 'Gym'),
        unit,
        asNum(remote.bar_weight),
        plates,
        asNum(remote.sort_order),
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'coach_memory') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM coach_memory WHERE uuid = ?',
      id,
    );
    const lastUsed = isoToMs(remote.last_used_at as string | null);
    const expires = isoToMs(remote.expires_at as string | null);
    const confidence = remote.confidence == null ? 1 : asNum(remote.confidence);
    const sourceRef = remote.source_ref == null ? null : asStr(remote.source_ref);
    if (local) {
      await db.runAsync(
        `UPDATE coach_memory SET kind = ?, text = ?, source = ?, source_ref = ?, confidence = ?, status = ?,
           last_used_at = ?, expires_at = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asStr(remote.kind), asStr(remote.text), asStr(remote.source), sourceRef, confidence, asStr(remote.status),
        lastUsed, expires, updatedAt, deletedAt, local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO coach_memory (uuid, kind, text, source, source_ref, confidence, status, created_at, last_used_at,
           expires_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, asStr(remote.kind), asStr(remote.text), asStr(remote.source), sourceRef, confidence, asStr(remote.status),
        created, lastUsed, expires, updatedAt, deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'meal_logs') {
    const local = await db.getFirstAsync<{ id: number }>('SELECT id FROM meal_logs WHERE uuid = ?', id);
    // Cloud `items` is jsonb; local keeps the JSON text. health_* are this phone's own and stay.
    const items = JSON.stringify(readMealItems(remote.items));
    const eatenAt = isoToMs(asStr(remote.eaten_at)) ?? updatedAt;
    const mealType = isMealType(remote.meal_type) ? remote.meal_type : 'snack';
    if (local) {
      await db.runAsync(
        'UPDATE meal_logs SET meal_type = ?, eaten_at = ?, items = ?, source = ?, updated_at = ?, deleted_at = ? WHERE id = ?',
        mealType, eatenAt, items, asStr(remote.source), updatedAt, deletedAt, local.id,
      );
    } else if (!deletedAt) {
      await db.runAsync(
        `INSERT INTO meal_logs (uuid, meal_type, eaten_at, items, source, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id, mealType, eatenAt, items, asStr(remote.source), isoToMs(asStr(remote.created_at)) ?? updatedAt, updatedAt, deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'progression_decisions') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM progression_decisions WHERE uuid = ?',
      id,
    );
    // Cloud `params` is jsonb; local keeps the JSON text.
    const params = remote.params == null ? null : JSON.stringify(remote.params);
    const resolvedAt = isoToMs(remote.resolved_at as string | null);
    const resume = remote.resume_after_sessions == null ? null : asNum(remote.resume_after_sessions);
    if (local) {
      await db.runAsync(
        `UPDATE progression_decisions SET exercise_ref = ?, exercise_name = ?, remedy = ?, params = ?, status = ?, source = ?,
           rationale = ?, rule_version = ?, resume_after_sessions = ?, resolved_at = ?, updated_at = ?, deleted_at = ?
         WHERE id = ?`,
        asStr(remote.exercise_ref),
        asStr(remote.exercise_name),
        asStr(remote.remedy),
        params,
        asStr(remote.status),
        asStr(remote.source),
        asStr(remote.rationale),
        asStr(remote.rule_version),
        resume,
        resolvedAt,
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO progression_decisions (uuid, exercise_ref, exercise_name, remedy, params, status, source, rationale,
           rule_version, resume_after_sessions, created_at, resolved_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        asStr(remote.exercise_ref),
        asStr(remote.exercise_name),
        asStr(remote.remedy),
        params,
        asStr(remote.status),
        asStr(remote.source),
        asStr(remote.rationale),
        asStr(remote.rule_version),
        resume,
        created,
        resolvedAt,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'body_measurements') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM body_measurements WHERE uuid = ?',
      id,
    );
    const recordedAt = isoToMs(asStr(remote.recorded_at)) ?? updatedAt;
    if (local) {
      await db.runAsync(
        `UPDATE body_measurements SET metric = ?, value = ?, unit = ?, recorded_at = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        asStr(remote.metric),
        asNum(remote.value),
        asStr(remote.unit, 'cm'),
        recordedAt,
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO body_measurements (metric, value, unit, recorded_at, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        asStr(remote.metric),
        asNum(remote.value),
        asStr(remote.unit, 'cm'),
        recordedAt,
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'user_programs') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM programs WHERE uuid = ?',
      id,
    );
    if (local) {
      await db.runAsync(
        `UPDATE programs SET name = ?, description = ?, weeks = ?, goal = ?, body_goal = ?, key_lifts = ?, steps_goal = ?, updated_at = ?, deleted_at = ? WHERE id = ? AND is_custom = 1`,
        asStr(remote.name),
        asStr(remote.description),
        asNum(remote.weeks, 4),
        isPlanGoal(remote.goal) ? remote.goal : null,
        isBodyGoal(remote.body_goal) ? remote.body_goal : null,
        JSON.stringify(sanitizeKeyLifts(remote.key_lifts)),
        sanitizeStepsGoal(remote.steps_goal),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO programs (name, description, weeks, goal, body_goal, key_lifts, steps_goal, is_custom, uuid, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        asStr(remote.name),
        asStr(remote.description),
        asNum(remote.weeks, 4),
        isPlanGoal(remote.goal) ? remote.goal : null,
        isBodyGoal(remote.body_goal) ? remote.body_goal : null,
        JSON.stringify(sanitizeKeyLifts(remote.key_lifts)),
        sanitizeStepsGoal(remote.steps_goal),
        id,
        created,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'user_program_workouts') {
    const local = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM program_workouts WHERE uuid = ?',
      id,
    );
    if (!local && deletedAt) return 'ok';
    const program = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM programs WHERE uuid = ? AND is_custom = 1',
      asStr(remote.program_id),
    );
    if (!program) return 'blocked';
    const templateId = await resolveTemplateRef(cloudToTemplateRef(remote as never));
    if (templateId == null && !deletedAt) return 'blocked';
    if (local) {
      await db.runAsync(
        `UPDATE program_workouts SET program_id = ?, template_id = COALESCE(?, template_id), week = ?, day = ?, sort_order = ?, updated_at = ?, deleted_at = ? WHERE id = ?`,
        program.id,
        templateId,
        asNum(remote.week, 1),
        asNum(remote.day, 1),
        asNum(remote.sort_order),
        updatedAt,
        deletedAt,
        local.id,
      );
    } else if (!deletedAt && templateId != null) {
      await db.runAsync(
        `INSERT INTO program_workouts (program_id, template_id, week, day, sort_order, uuid, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        program.id,
        templateId,
        asNum(remote.week, 1),
        asNum(remote.day, 1),
        asNum(remote.sort_order),
        id,
        updatedAt,
        deletedAt,
      );
    }
    return 'ok';
  }

  if (table === 'workout_photos') {
    const local = await db.getFirstAsync<{
      id: number;
      uri: string;
    }>('SELECT id, uri FROM workout_photos WHERE uuid = ?', id);
    if (!local && deletedAt) return 'ok';
    const log = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM workout_logs WHERE uuid = ?',
      asStr(remote.workout_log_id),
    );
    if (!log) return 'blocked';
    const storagePath = remote.storage_path ? asStr(remote.storage_path) : null;
    if (storagePath?.startsWith('http')) return 'ok';
    const dest = localPhotoPath(log.id, id);
    const keepLocal =
      local?.uri && !local.uri.startsWith('http') && new File(local.uri).exists
        ? local.uri
        : dest;
    if (local) {
      await db.runAsync(
        `UPDATE workout_photos SET workout_log_id = ?, storage_path = ?, content_type = ?, byte_size = ?, checksum = ?, sort_order = ?, updated_at = ?, deleted_at = ?, uri = ? WHERE id = ?`,
        log.id,
        storagePath,
        asStr(remote.content_type, 'image/jpeg'),
        asNumOrNull(remote.byte_size),
        remote.checksum == null ? null : asStr(remote.checksum),
        asNum(remote.sort_order),
        updatedAt,
        deletedAt,
        keepLocal,
        local.id,
      );
    } else if (!deletedAt) {
      const created = isoToMs(asStr(remote.created_at)) ?? updatedAt;
      await db.runAsync(
        `INSERT INTO workout_photos (workout_log_id, uri, sort_order, uuid, created_at, updated_at, deleted_at, storage_path, content_type, byte_size, checksum)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        log.id,
        dest,
        asNum(remote.sort_order),
        id,
        created,
        updatedAt,
        deletedAt,
        storagePath,
        asStr(remote.content_type, 'image/jpeg'),
        asNumOrNull(remote.byte_size),
        remote.checksum == null ? null : asStr(remote.checksum),
      );
    }
    if (!deletedAt && storagePath && !new File(keepLocal).exists) {
      // Same connection, so this joins applyPage's transaction (#138).
      await enqueuePhotoBlob(id, 'download', storagePath, db);
    }
    return 'ok';
  }

  void userId;
  return 'ok';
}

/**
 * One pull write, only while the data is still this account's. Asked twice:
 * before BEGIN, so a stopped run never opens a transaction next to the new
 * one's on the shared connection, and inside it, to catch a wipe in between.
 */
async function ownedTransaction(
  db: Awaited<ReturnType<typeof openDatabase>>,
  stillOwner: () => Promise<void>,
  write: () => Promise<void>,
): Promise<void> {
  await stillOwner();
  await db.withTransactionAsync(async () => {
    await stillOwner();
    await write();
  });
}

/** Apply one pulled page in a single SQLite transaction (#140): all-or-nothing per page. */
async function applyPage(
  table: SyncTable,
  rows: Record<string, unknown>[],
  userId: string,
  stillOwner: () => Promise<void>,
): Promise<ApplyStatus[]> {
  const db = await openDatabase();
  const statuses: ApplyStatus[] = [];
  await ownedTransaction(db, stillOwner, async () => {
    statuses.push(...(await applyRemoteRows(table, rows, userId)));
  });
  return statuses;
}

/**
 * A finished workout stores the sum of its sets. When two phones each change a
 * set, neither phone's sum counts both, so add up again what just came in. The
 * result is the same on every phone; it uploads only if the server's differs.
 */
async function settlePulledVolumes(logUuids: string[]): Promise<void> {
  const db = await openDatabase();
  const off: { id: number; v: number }[] = [];
  for (let i = 0; i < logUuids.length; i += 500) {
    const chunk = logUuids.slice(i, i + 500);
    off.push(...(await db.getAllAsync<{ id: number; v: number }>(
      `SELECT w.id, COALESCE(SUM(s.weight * s.reps), 0) + ${missingSetVolumeSql('w.uuid')} AS v
       FROM workout_logs w
       LEFT JOIN set_entries s ON s.workout_log_id = w.id AND s.completed = 1 AND s.deleted_at IS NULL
       WHERE w.uuid IN (${chunk.map(() => '?').join(',')}) AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       GROUP BY w.id HAVING ABS(v - w.total_volume) > 0.01`,
      ...chunk,
    )));
  }
  for (const { id, v } of off) {
    await db.runAsync('UPDATE workout_logs SET total_volume = ?, updated_at = ? WHERE id = ?', v, Date.now(), id);
  }
  await enqueueLogUpserts(db as unknown as Tx, off.map((r) => r.id));
}

async function pullAll(client: SupabaseClient, userId: string, stillOwner: () => Promise<void>): Promise<void> {
  // If local profile is still an empty placeholder, always fetch the cloud row
  // (ignores cursor). Fixes account-switch races where workouts pulled but name did not.
  const db = await openDatabase();
  const localProfile = await db.getFirstAsync<{ name: string; onboarding_completed: number }>(
    'SELECT name, onboarding_completed FROM user_profile WHERE id = 1 AND deleted_at IS NULL',
  );
  const needsProfileHydrate =
    !localProfile || (!(localProfile.name ?? '').trim() && !localProfile.onboarding_completed);
  if (needsProfileHydrate) {
    const res = await client.from('profiles').select('*').eq('user_id', userId).maybeSingle();
    if (res.error) throw res.error;
    if (res.data) {
      await applyPage('profiles', [res.data as Record<string, unknown>], userId, stillOwner);
      // Someone who used Incline before, on a phone that is new to them: old news stays in the changelog.
      if (res.data.name || res.data.onboarding_completed) useSettings.getState().markWhatsNewSeen();
    }
  }

  const cursors = await getTableCursors(PULL_TABLES.map((t) => t.table));
  const specs = PULL_TABLES.filter((spec) => !(spec.table === 'profiles' && needsProfileHydrate));
  const source = prefetchFirstPages(
    supabasePullSource(client, userId),
    specs.map((spec) => ({ spec, cursor: cursors[spec.table] })),
  );
  // Not on a first read of everything: old workouts keep the sum they were saved with.
  const catchingUp = cursors.set_entries.ts != null;
  const touched = new Set<string>();
  for (const spec of specs) {
    await pullTable(
      spec,
      cursors[spec.table],
      source,
      (table, rows) => {
        if (table === 'set_entries') for (const r of rows) touched.add(asStr(r.workout_log_id));
        if (table === 'workout_logs') for (const r of rows) touched.add(asStr(r.id));
        return applyPage(table, rows, userId, stillOwner);
      },
      (cursor) =>
        ownedTransaction(db, stillOwner, () => setTableCursor(spec.table, cursor)),
    );
  }
  if (touched.size > 0 && catchingUp) await ownedTransaction(db, stillOwner, () => settlePulledVolumes([...touched]));
}

let _running: { userId: string; epoch: number } | null = null;

export interface SyncResult {
  ok: boolean;
  pushed: number;
  error?: string;
}

/**
 * Push outbox then pull remote changes. Safe to call frequently; coalesces
 * concurrent runs. A run left over from before a sign-out or switch doesn't
 * count: it stops at its next step, and the new account syncs right away.
 */
export async function runSync(opts: {
  userId: string;
  getToken: GetToken;
}): Promise<SyncResult> {
  const epoch = syncEpoch();
  if (_running && _running.userId === opts.userId && _running.epoch === epoch) return { ok: true, pushed: 0 };
  if (!syncBackendReady()) {
    return { ok: false, pushed: 0, error: 'Supabase not configured' };
  }

  const run = { userId: opts.userId, epoch };
  _running = run;
  return syncOnce(opts, () => assertSyncOwner(opts.userId, epoch)).finally(() => {
    if (_running === run) _running = null;
  });
}

async function syncOnce(
  opts: { userId: string; getToken: GetToken },
  stillOwner: () => Promise<void>,
): Promise<SyncResult> {
  await setSyncStatus({ status: 'syncing', lastError: null });

  try {
    // Token pre-flight is local: a misconfigured / wrong-audience token stops
    // here with a clear status and never touches outbox attempts (#201).
    const auth = await getSyncClient(opts.getToken, opts.userId);
    if (!auth.ok) {
      await setSyncStatus({ status: 'error', lastError: auth.reason });
      return { ok: false, pushed: 0, error: auth.reason };
    }
    const client = auth.client;

    const logs = PULL_TABLES.find((t) => t.table === 'workout_logs')!;
    await keepFinished(
      (ids) => supabasePullSource(client, opts.userId).fetchByIds(logs, ids),
      () => pullAll(client, opts.userId, stillOwner),
      stillOwner,
    );
    await stillOwner();

    const { pushed, tableErrors } = await pushOutbox(opts.userId, supabasePushRpc(client), stillOwner);
    await stillOwner();
    await setSyncStatus({ lastPushAt: Date.now() });

    await pullAll(client, opts.userId, stillOwner);
    await stillOwner();

    void drainPhotoBlobs(opts).catch((err) => captureError(err, { where: 'photos.drain' }));
    void import('@/lib/messages')
      .then((m) => m.sendWaiting(client))
      .catch((err) => captureError(err, { where: 'messages.drain' }));
    // Lazy: the recorder pulls in React Native, which the data-layer tests can't load.
    void import('@/lib/telemetry/events')
      .then((m) => m.uploadAppEvents(client, opts.userId))
      .catch((err) => captureError(err, { where: 'events.drain' }));

    // A table whose push call failed outright is retried next run; the
    // others already went out. Surface it rather than reporting idle.
    const pushError = tableErrors.find((e) => !e.blockedBy);
    if (pushError) {
      await setSyncStatus({ status: 'error', lastError: pushError.message, lastPullAt: Date.now() });
      return { ok: false, pushed, error: pushError.message };
    }

    const parked = await quarantinedOutboxCount(MAX_PUSH_ATTEMPTS);
    await setSyncStatus({
      status: 'idle',
      lastError: parked > 0
        ? `${parked} change${parked === 1 ? '' : 's'} could not upload — editing ${parked === 1 ? 'it' : 'them'} again retries`
        : null,
      lastPullAt: Date.now(),
    });

    return { ok: true, pushed };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Stopped by a sign-out or switch: the status row is the next account's now.
    const stopped = await stillOwner().then(() => false, (e) => e instanceof SyncStaleError);
    if (stopped) return { ok: false, pushed: 0, error: message };
    console.warn('[sync] runSync failed', err);
    await setSyncStatus({ status: 'error', lastError: message });
    return { ok: false, pushed: 0, error: message };
  }
}

/**
 * Local profile is filled in (named or onboarded), so the app can open on
 * local data while sync runs behind it. Same test pullAll uses to decide a
 * profile needs hydrating from the cloud.
 */
export async function isLocalProfileReady(): Promise<boolean> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ name: string | null; onboarding_completed: number }>(
    'SELECT name, onboarding_completed FROM user_profile WHERE id = 1 AND deleted_at IS NULL',
  );
  return !!row && (!!(row.name ?? '').trim() || !!row.onboarding_completed);
}

/** True when local has no completed workouts and no custom data (candidate for full hydrate). */
export async function isLocalUserDataEmpty(): Promise<boolean> {
  const db = await openDatabase();
  const logs = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM workout_logs WHERE deleted_at IS NULL',
  );
  const customs = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM exercises WHERE is_custom = 1 AND deleted_at IS NULL',
  );
  const templates = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM workout_templates WHERE is_custom = 1 AND deleted_at IS NULL',
  );
  const measurements = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM body_measurements WHERE deleted_at IS NULL',
  );
  const programs = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM programs WHERE is_custom = 1 AND deleted_at IS NULL',
  );
  return (
    (logs?.c ?? 0) === 0 &&
    (customs?.c ?? 0) === 0 &&
    (templates?.c ?? 0) === 0 &&
    (measurements?.c ?? 0) === 0 &&
    (programs?.c ?? 0) === 0
  );
}
