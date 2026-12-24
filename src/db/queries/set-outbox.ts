/** On its own because the sync engine needs it too, without the rest of sessions.ts. */
import { exerciseRefFromRow } from '@/sync/exercise-ref';
import { enqueueSyncMany } from '@/sync/outbox';

import type { Tx } from '../write';
import type { SetRow } from './helpers';

export type SetSyncRow = SetRow & {
  log_uuid: string | null;
  log_ended_at: number | null;
  ex_is_custom: number | null;
  ex_uuid: string | null;
  ex_external_id: string | null;
};

/**
 * Enqueue upserts for a batch of sets: one SELECT (sets + log uuid + the
 * exercise columns the sync ref needs) instead of two per set, then the
 * outbox rows on the same tx. Returns the rows so callers can settle volume.
 * `backFrom`: these came back from a delete made at that time (planEdit).
 */
export async function enqueueSetUpserts(tx: Tx, setIds: number[], backFrom?: number): Promise<SetSyncRow[]> {
  if (setIds.length === 0) return [];
  const placeholders = setIds.map(() => '?').join(',');
  const rows = await tx.getAllAsync<SetSyncRow>(
    `SELECT s.*, w.uuid as log_uuid, w.ended_at as log_ended_at,
            e.is_custom as ex_is_custom, e.uuid as ex_uuid, e.external_id as ex_external_id
     FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     LEFT JOIN exercises e ON e.id = s.exercise_id
     WHERE s.id IN (${placeholders})`,
    ...setIds,
  );
  await enqueueSyncMany('set_entries', rows.flatMap((row) => {
    if (!row.uuid || !row.log_uuid) return [];
    const exRef = exerciseRefFromRow(
      row.exercise_id,
      row.ex_is_custom == null
        ? null
        : { is_custom: row.ex_is_custom, uuid: row.ex_uuid, external_id: row.ex_external_id },
    );
    return [{
      rowUuid: row.uuid,
      op: row.deleted_at ? 'delete' as const : 'upsert' as const,
      payload: {
        workout_log_uuid: row.log_uuid,
        exercise_ref: exRef,
        set_index: row.set_index,
        weight: row.weight,
        reps: row.reps,
        completed: row.completed,
        rest_seconds: row.rest_seconds,
        superset_group: row.superset_group,
        set_type: row.set_type ?? 'working',
        rpe: row.rpe ?? null,
        rep_quality: row.rep_quality ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
      },
    }];
  }), tx, backFrom);
  return rows;
}
