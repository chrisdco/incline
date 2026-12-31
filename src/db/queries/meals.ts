import { isMealType, readMealItems, type MealItem, type MealType } from '@/contracts/nutrition/meals';
import { openDatabase } from '@/db/client';
import { mutate, type Tx } from '@/db/write';
import { enqueueSync } from '@/sync/outbox';

/**
 * Meals on this phone (migrations/036_meals.ts). Claude adds and corrects them
 * on the server and sync brings them here; the phone can only take one away.
 */
interface MealRow {
  uuid: string;
  meal_type: string;
  eaten_at: number;
  items: string;
  source: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  health_version: number;
  health_keys: string;
  health_sent: number;
}

export interface PhoneMeal {
  uuid: string;
  mealType: MealType;
  eatenAt: number;
  items: MealItem[];
  /** The health store has this version of it. */
  inHealth: boolean;
}

const RECENT_MEALS = 5;

export async function listRecentMeals(limit = RECENT_MEALS): Promise<PhoneMeal[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<MealRow>('SELECT * FROM meal_logs WHERE deleted_at IS NULL ORDER BY eaten_at DESC, id DESC LIMIT ?', limit);
  return rows.map((r) => ({
    uuid: r.uuid,
    mealType: isMealType(r.meal_type) ? r.meal_type : 'snack',
    eatenAt: r.eaten_at,
    items: readMealItems(r.items),
    inHealth: r.health_version === r.updated_at,
  }));
}

/** Remove a meal, or put it back (`deletedAt` null). */
export async function setMealDeleted(uuid: string, deletedAt: number | null): Promise<void> {
  await mutate(['meal_logs'], async (tx) => {
    const now = Date.now();
    // Always later than what the health store has, so the change is not mistaken for that version.
    await tx.runAsync('UPDATE meal_logs SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE uuid = ?', deletedAt, now, uuid);
    await enqueueMeal(tx, uuid);
  });
}

async function enqueueMeal(tx: Tx, uuid: string): Promise<void> {
  const r = await tx.getFirstAsync<MealRow>('SELECT * FROM meal_logs WHERE uuid = ?', uuid);
  if (!r) return;
  const { meal_type, eaten_at, items, source, created_at, updated_at, deleted_at } = r;
  await enqueueSync('meal_logs', uuid, 'upsert', { meal_type, eaten_at, items, source, created_at, updated_at, deleted_at }, tx);
}

export interface MealForHealth {
  uuid: string;
  mealType: MealType;
  eatenAt: number;
  items: MealItem[];
  deleted: boolean;
  version: number;
  /**
   * The version to give its records. Not simply `version`: that is a time from
   * whichever clock made the edit, and the store ignores a lower number.
   */
  send: number;
  /** Records this phone has put in the health store for it. */
  keys: string[];
}

function readKeys(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Meals the health store doesn't have as they are now: new, changed, or deleted
 * while still there. No floor: saving is off, so only what was deleted.
 */
export async function listMealsForHealth(floorEatenAt: number | null, limit: number): Promise<MealForHealth[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<MealRow>(
    `SELECT * FROM meal_logs
      WHERE health_version <> updated_at AND ${
        floorEatenAt == null ? "health_keys <> '[]' AND deleted_at IS NOT NULL" : "(health_keys <> '[]' OR (deleted_at IS NULL AND eaten_at >= ?))"
      }
      ORDER BY eaten_at, id LIMIT ?`,
    ...(floorEatenAt == null ? [limit] : [floorEatenAt, limit]),
  );
  return rows.map((r) => ({
    uuid: r.uuid,
    mealType: isMealType(r.meal_type) ? r.meal_type : 'snack',
    eatenAt: r.eaten_at,
    items: readMealItems(r.items),
    deleted: r.deleted_at != null,
    version: r.updated_at,
    send: Math.max(r.updated_at, r.health_sent + 1),
    keys: readKeys(r.health_keys),
  }));
}

/** Not synced: only this phone knows what its own health store holds. */
export async function markMealsInHealth(done: readonly { uuid: string; version: number; keys: readonly string[]; send: number }[]): Promise<void> {
  if (done.length === 0) return;
  await mutate(['meal_logs'], async (tx) => {
    for (const m of done) {
      await tx.runAsync('UPDATE meal_logs SET health_version = ?, health_keys = ?, health_sent = ? WHERE uuid = ?', m.version, JSON.stringify(m.keys), m.send, m.uuid);
    }
  });
}

/** Saving was switched on (again): write everything recent once more, in case it was cleared there meanwhile. */
export async function forgetMealsInHealth(): Promise<void> {
  await mutate(['meal_logs'], (tx) => tx.runAsync('UPDATE meal_logs SET health_version = 0').then(() => undefined));
}
