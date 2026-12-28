import { openDatabase } from '../client';
import { newUuid } from '@/lib/uuid';
import { enqueueSync } from '@/sync/outbox';
import { mutate } from '../write';
import { labelledToCanonical } from '@/lib/units';

/** Log bodyweight typed in `inputLabel` ('kg' | 'lb'); stored canonical kg. `recordedAt` defaults to now (a missed day can be back-dated). */
export async function addBodyweightEntry(value: number, inputLabel: string, recordedAt?: number): Promise<void> {
  const weight = labelledToCanonical(value, inputLabel);
  const unit = 'kg';
  const now = Date.now();
  const at = recordedAt ?? now;
  const uuid = newUuid();
  await mutate(['bodyweight_entries'], async (tx) => {
    await tx.runAsync(
      'INSERT INTO bodyweight_entries (weight, unit, recorded_at, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      weight, unit, at, uuid, now, now,
    );
    await enqueueSync('bodyweight_entries', uuid, 'upsert', {
      weight,
      unit,
      recorded_at: at,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    }, tx);
  });
}

/** Newest first, all of them unless `limit` is given. Canonical kg (rows synced from an older build may still carry 'lb'). */
export async function getBodyweightEntries(limit = -1): Promise<{ id: number; weight: number; unit: string; recordedAt: number }[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ id: number; weight: number; unit: string; recorded_at: number }>(
    'SELECT id, weight, unit, recorded_at FROM bodyweight_entries WHERE deleted_at IS NULL ORDER BY recorded_at DESC LIMIT ?',
    limit,
  );
  return rows.map((r) => ({
    id: r.id,
    weight: labelledToCanonical(r.weight, r.unit),
    unit: 'kg',
    recordedAt: r.recorded_at,
  }));
}

export async function getLatestBodyweight(): Promise<number | null> {
  const db = await openDatabase();
  const row = await db.getFirstAsync<{ weight: number; unit: string }>(
    'SELECT weight, unit FROM bodyweight_entries WHERE deleted_at IS NULL ORDER BY recorded_at DESC LIMIT 1',
  );
  return row ? labelledToCanonical(row.weight, row.unit) : null;
}

export async function deleteBodyweightEntry(id: number): Promise<void> {
  const now = Date.now();
  await mutate(['bodyweight_entries'], async (tx) => {
    const row = await tx.getFirstAsync<{ uuid: string | null }>(
      'SELECT uuid FROM bodyweight_entries WHERE id = ?',
      id,
    );
    await tx.runAsync(
      'UPDATE bodyweight_entries SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now, now, id,
    );
    if (row?.uuid) {
      await enqueueSync('bodyweight_entries', row.uuid, 'delete', {
        updated_at: now,
        deleted_at: now,
      }, tx);
    }
  });
}

/** Undo for deleteBodyweightEntry: back in the list and re-synced. */
export async function restoreBodyweightEntry(id: number): Promise<void> {
  const now = Date.now();
  await mutate(['bodyweight_entries'], async (tx) => {
    await tx.runAsync('UPDATE bodyweight_entries SET deleted_at = NULL, updated_at = ? WHERE id = ?', now, id);
    const row = await tx.getFirstAsync<{ uuid: string | null; weight: number; unit: string; recorded_at: number; created_at: number }>(
      'SELECT uuid, weight, unit, recorded_at, created_at FROM bodyweight_entries WHERE id = ?',
      id,
    );
    if (row?.uuid) {
      await enqueueSync('bodyweight_entries', row.uuid, 'upsert', {
        weight: row.weight,
        unit: row.unit,
        recorded_at: row.recorded_at,
        created_at: row.created_at,
        updated_at: now,
        deleted_at: null,
      }, tx);
    }
  });
}

/** Health readings this close to an existing entry (kept or deleted) are the same weigh-in. */
const IMPORT_MATCH_MS = 10 * 60_000;

/**
 * Health platform weigh-ins → bodyweight entries (HEALTH.md). Dedupe is by
 * time against every row, deleted ones too, so a weigh-in the user deleted
 * never comes back. One read, one transaction. Returns how many were added.
 */
export async function importHealthWeights(samples: readonly { at: number; value: number }[]): Promise<number> {
  const valid = samples.filter((s) => Number.isFinite(s.value) && s.value >= 20 && s.value <= 400 && Number.isFinite(s.at));
  if (!valid.length) return 0;
  const from = Math.min(...valid.map((s) => s.at)) - IMPORT_MATCH_MS;
  const to = Math.max(...valid.map((s) => s.at)) + IMPORT_MATCH_MS;
  const db = await openDatabase();
  const existing = (
    await db.getAllAsync<{ recorded_at: number }>('SELECT recorded_at FROM bodyweight_entries WHERE recorded_at BETWEEN ? AND ?', from, to)
  ).map((r) => r.recorded_at);
  const fresh: { at: number; value: number }[] = [];
  for (const s of valid) {
    const taken = [...existing, ...fresh.map((f) => f.at)];
    if (!taken.some((t) => Math.abs(t - s.at) <= IMPORT_MATCH_MS)) fresh.push(s);
  }
  if (!fresh.length) return 0;
  const now = Date.now();
  await mutate(['bodyweight_entries'], async (tx) => {
    for (const s of fresh) {
      const uuid = newUuid();
      const weight = Math.round(s.value * 100) / 100;
      await tx.runAsync(
        'INSERT INTO bodyweight_entries (weight, unit, recorded_at, uuid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        weight, 'kg', s.at, uuid, now, now,
      );
      await enqueueSync('bodyweight_entries', uuid, 'upsert', {
        weight,
        unit: 'kg',
        recorded_at: s.at,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      }, tx);
    }
  });
  return fresh.length;
}
