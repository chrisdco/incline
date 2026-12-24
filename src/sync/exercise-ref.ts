import { openDatabase } from '@/db/client';
import type { Tx } from '@/db/write';
import type { ExerciseRef } from '@/sync/types';

/** Resolve a local exercise id into a stable sync reference. */
export async function exerciseRefForId(exerciseId: number, tx?: Tx): Promise<ExerciseRef> {
  const db = tx ?? (await openDatabase());
  const row = await db.getFirstAsync<ExerciseRefRow>(
    'SELECT is_custom, uuid, external_id FROM exercises WHERE id = ?',
    exerciseId,
  );
  return exerciseRefFromRow(exerciseId, row);
}

export interface ExerciseRefRow {
  is_custom: number;
  uuid: string | null;
  external_id: string | null;
}

/** Pure half of exerciseRefForId, for callers that already joined `exercises`. */
export function exerciseRefFromRow(exerciseId: number, row: ExerciseRefRow | null): ExerciseRef {
  if (!row) return { ref: 'unknown' };
  if (row.is_custom) {
    if (!row.uuid) return { ref: 'unknown' };
    return { ref: 'custom', exerciseUuid: row.uuid };
  }
  if (row.external_id) return { ref: 'catalog', externalId: row.external_id };
  // Built-ins store `seed:<id>` since migration 029 (#196). This only covers a
  // row that somehow missed it, and yields the same key; never 'unknown',
  // which would push a ref no device can resolve.
  return { ref: 'catalog', externalId: `seed:${exerciseId}` };
}

/**
 * Stable string key for an exercise across devices ('custom:<uuid>' or
 * 'catalog:<external id>'), used where a ref must key a map — e.g. the
 * synced per-exercise weight unit. Null when the exercise has no sync identity.
 */
export function exerciseRefKey(ref: ExerciseRef): string | null {
  if (ref.ref === 'custom') return `custom:${ref.exerciseUuid}`;
  if (ref.ref === 'catalog') return `catalog:${ref.externalId}`;
  return null;
}

/** Ref key straight from row columns (no query). */
export function exerciseRefKeyFromRow(exerciseId: number, row: ExerciseRefRow): string | null {
  return exerciseRefKey(exerciseRefFromRow(exerciseId, row));
}

/** Resolve a sync exercise ref to a local integer id (creates nothing). */
export async function resolveExerciseRef(ref: ExerciseRef): Promise<number | null> {
  const db = await openDatabase();
  if (ref.ref === 'custom') {
    const row = await db.getFirstAsync<{ id: number }>(
      // Deleted ones too: sets logged with it are still history.
      'SELECT id FROM exercises WHERE uuid = ?',
      ref.exerciseUuid,
    );
    return row?.id ?? null;
  }
  if (ref.ref === 'catalog') {
    const row = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM exercises WHERE external_id = ? ORDER BY deleted_at IS NOT NULL LIMIT 1',
      ref.externalId,
    );
    if (row) return row.id;
    // Legacy: a built-in not yet backfilled. Only ever a seed row, never
    // whatever exercise happens to hold that integer id (#196).
    if (ref.externalId.startsWith('seed:')) {
      const id = Number(ref.externalId.slice(5));
      if (!Number.isInteger(id)) return null;
      const seed = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM exercises WHERE id = ? AND is_custom = 0 AND source = 'seed' AND external_id IS NULL AND deleted_at IS NULL",
        id,
      );
      return seed?.id ?? null;
    }
    return null;
  }
  return null;
}
