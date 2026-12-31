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

/** Meals the health store doesn't have as they are now: new, changed, or deleted while still there. */
export async function listMealsForHealth(floorEatenAt: number, limit: number): Promise<MealForHealth[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<MealRow>(
    `SELECT * FROM meal_logs
      WHERE health_version <> updated_at AND (health_keys <> '[]' OR (deleted_at IS NULL AND eaten_at >= ?))
      ORDER BY eaten_at, id LIMIT ?`,
    floorEatenAt,
    limit,
  );
  return rows.map((r) => ({
    uuid: r.uuid,
    mealType: isMealType(r.meal_type) ? r.meal_type : 'snack',
    eatenAt: r.eaten_at,
    items: readMealItems(r.items),
    deleted: r.deleted_at != null,
    version: r.updated_at,
    keys: readKeys(r.health_keys),
  }));
}

/** Not synced: only this phone knows what its own health store holds. */
export async function markMealsInHealth(done: readonly { uuid: string; version: number; keys: readonly string[] }[]): Promise<void> {
  if (done.length === 0) return;
  await mutate(['meal_logs'], async (tx) => {
    for (const m of done) {
      await tx.runAsync('UPDATE meal_logs SET health_version = ?, health_keys = ? WHERE uuid = ?', m.version, JSON.stringify(m.keys), m.uuid);
    }
  });
}

/** Saving was switched on (again): write everything recent once more, in case it was cleared there meanwhile. */
export async function forgetMealsInHealth(): Promise<void> {
  await mutate(['meal_logs'], (tx) => tx.runAsync('UPDATE meal_logs SET health_version = 0').then(() => undefined));
}
