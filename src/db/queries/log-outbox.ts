/** On its own because the sync engine needs it too, without the rest of sessions.ts. */
import { enqueueSync } from '@/sync/outbox';

import type { Tx } from '../write';
import type { LogRow } from './helpers';

/** Enqueue upserts (or deletes, for tombstoned logs) for a batch of logs: one SELECT. */
export async function enqueueLogUpserts(tx: Tx, logIds: number[]): Promise<void> {
  if (logIds.length === 0) return;
  const placeholders = logIds.map(() => '?').join(',');
  const logs = await tx.getAllAsync<LogRow & { template_uuid: string | null }>(
    `SELECT w.*, t.uuid as template_uuid
     FROM workout_logs w
     LEFT JOIN workout_templates t ON t.id = w.template_id AND t.is_custom = 1
     WHERE w.id IN (${placeholders})`,
    ...logIds,
  );
  for (const log of logs) {
    if (!log.uuid) continue;
    await enqueueSync(
      'workout_logs',
      log.uuid,
      log.deleted_at ? 'delete' : 'upsert',
      {
        template_uuid: log.template_uuid,
        gym_uuid: log.gym_uuid ?? null,
        audience: log.audience ?? null,
        name: log.name,
        started_at: log.started_at,
        ended_at: log.ended_at,
        duration_seconds: log.duration_seconds,
        total_volume: log.total_volume,
        unit: log.unit,
        notes: log.notes,
        created_at: log.created_at,
        updated_at: log.updated_at,
        deleted_at: log.deleted_at,
      },
      tx,
    );
  }
}
