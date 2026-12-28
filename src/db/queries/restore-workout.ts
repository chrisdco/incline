import { mutate, type Tx } from '../write';
import { recomputeVolume, type LogRow } from './helpers';
import { enqueueLogUpserts } from './log-outbox';
import { enqueueSetUpserts } from './set-outbox';

/**
 * Bring a deleted workout back with the sets that were done. Returns all of
 * those, to enqueue with `backFrom`: the delete of a set can arrive after the
 * workout's own, and would still take it out of the finished workout.
 */
export async function undelete(tx: Tx, logId: number, deletedAt: number): Promise<number[]> {
  // Deleting a workout stamps its sets with the same time; a set removed on its own has another.
  await tx.runAsync(
    'UPDATE set_entries SET deleted_at = NULL WHERE workout_log_id = ? AND completed = 1 AND deleted_at = ?',
    logId, deletedAt,
  );
  await tx.runAsync('UPDATE workout_logs SET deleted_at = NULL WHERE id = ?', logId);
  const done = await tx.getAllAsync<{ id: number }>(
    'SELECT id FROM set_entries WHERE workout_log_id = ? AND completed = 1 AND deleted_at IS NULL',
    logId,
  );
  return done.map((s) => s.id);
}

/**
 * Put back a finished workout that another phone deleted without knowing it
 * was finished (sync/keep-finished.ts). False when there is nothing to put
 * back: not deleted, or no set was done.
 */
export async function restoreDeletedWorkout(uuid: string): Promise<boolean> {
  return mutate(['workout_logs', 'set_entries'], async (tx) => {
    const log = await tx.getFirstAsync<LogRow>('SELECT * FROM workout_logs WHERE uuid = ?', uuid);
    if (log?.deleted_at == null || log.ended_at == null) return false;
    const done = await tx.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM set_entries WHERE workout_log_id = ? AND completed = 1 AND (deleted_at IS NULL OR deleted_at = ?)',
      log.id, log.deleted_at,
    );
    if (!done?.n) return false;
    const now = Date.now();
    const sets = await undelete(tx, log.id, log.deleted_at);
    if (sets.length > 0) {
      await tx.runAsync(`UPDATE set_entries SET updated_at = ? WHERE id IN (${sets.map(() => '?').join(',')})`, now, ...sets);
    }
    await recomputeVolume(log.id, tx);
    await tx.runAsync('UPDATE workout_logs SET updated_at = ? WHERE id = ?', now, log.id);
    await enqueueSetUpserts(tx, sets, log.deleted_at);
    await enqueueLogUpserts(tx, [log.id]);
    return true;
  });
}
