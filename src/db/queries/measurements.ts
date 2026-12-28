import { openDatabase } from '../client';
import { newUuid } from '@/lib/uuid';
import { enqueueSync } from '@/sync/outbox';
import { mutate } from '../write';
import { labelledToCanonical } from '@/lib/units';
import type { BodyMeasurementEntry, BodyMetric } from '../types';

type CircumferenceMetric = Exclude<BodyMetric, 'bodyweight'>;

/** Log a circumference typed in `inputLabel` ('cm' | 'in'); stored canonical cm. */
export async function addBodyMeasurement(
  metric: CircumferenceMetric,
  typed: number,
  inputLabel: string,
  recordedAt?: number,
): Promise<void> {
  const value = labelledToCanonical(typed, inputLabel);
  const unit = 'cm';
  const now = Date.now();
  const at = recordedAt ?? now;
  const uuid = newUuid();
  await mutate(['body_measurements'], async (tx) => {
    await tx.runAsync(
      `INSERT INTO body_measurements (metric, value, unit, recorded_at, uuid, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      metric,
      value,
      unit,
      at,
      uuid,
      now,
      now,
    );
    await enqueueSync('body_measurements', uuid, 'upsert', {
      metric,
      value,
      unit,
      recorded_at: at,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    }, tx);
  });
}

/** Newest first, all of them unless `limit` is given (SQLite reads -1 as no limit). */
export async function getBodyMeasurements(
  metric: CircumferenceMetric,
  limit = -1,
): Promise<BodyMeasurementEntry[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    metric: string;
    value: number;
    unit: string;
    recorded_at: number;
  }>(
    `SELECT id, metric, value, unit, recorded_at FROM body_measurements
     WHERE deleted_at IS NULL AND metric = ?
     ORDER BY recorded_at DESC LIMIT ?`,
    metric,
    limit,
  );
  return rows.map((r) => ({
    id: r.id,
    metric: r.metric as CircumferenceMetric,
    value: labelledToCanonical(r.value, r.unit),
    unit: 'cm',
    recordedAt: r.recorded_at,
  }));
}

export async function deleteBodyMeasurement(id: number): Promise<void> {
  const now = Date.now();
  await mutate(['body_measurements'], async (tx) => {
    const row = await tx.getFirstAsync<{ uuid: string | null }>(
      'SELECT uuid FROM body_measurements WHERE id = ?',
      id,
    );
    await tx.runAsync(
      'UPDATE body_measurements SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now,
      now,
      id,
    );
    if (row?.uuid) {
      await enqueueSync('body_measurements', row.uuid, 'delete', {
        updated_at: now,
        deleted_at: now,
      }, tx);
    }
  });
}

/** Undo for deleteBodyMeasurement: back in the list and re-synced. */
export async function restoreBodyMeasurement(id: number): Promise<void> {
  const now = Date.now();
  await mutate(['body_measurements'], async (tx) => {
    await tx.runAsync('UPDATE body_measurements SET deleted_at = NULL, updated_at = ? WHERE id = ?', now, id);
    const row = await tx.getFirstAsync<{ uuid: string | null; metric: string; value: number; unit: string; recorded_at: number; created_at: number }>(
      'SELECT uuid, metric, value, unit, recorded_at, created_at FROM body_measurements WHERE id = ?',
      id,
    );
    if (row?.uuid) {
      await enqueueSync('body_measurements', row.uuid, 'upsert', {
        metric: row.metric,
        value: row.value,
        unit: row.unit,
        recorded_at: row.recorded_at,
        created_at: row.created_at,
        updated_at: now,
        deleted_at: null,
      }, tx);
    }
  });
}
