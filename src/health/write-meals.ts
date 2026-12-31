import type { MealForHealth } from '@/db/queries/meals';

import type { HealthFood, HealthPort } from './types';

/** clientRecordId: one record per food, the same on every phone and through every edit. */
export function foodKey(mealUuid: string, itemId: string): string {
  return `incline-meal-${mealUuid}-${itemId}`;
}

export function toHealthFoods(m: MealForHealth): HealthFood[] {
  return m.items.map((i) => ({
    key: foodKey(m.uuid, i.id),
    name: i.amount ? `${i.name} (${i.amount})` : i.name,
    mealType: m.mealType,
    at: m.eatenAt,
    kcal: i.kcal,
    proteinG: i.protein_g,
    carbsG: i.carbs_g,
    fatG: i.fat_g,
    version: m.send,
  }));
}

/**
 * One pass of "Save meals": write new and changed meals, take away foods and
 * meals that are gone, then remember what is there. Writes replace by key, so
 * a pass that stops half-way is simply repeated. The record ids and the version
 * are noted before the write: if the app is killed in between, a later delete
 * still knows what may have to go, and a later write still has a higher number.
 * With `floor` null (saving is off) only deletes go through.
 */
export async function syncMealsToHealth(deps: {
  port: Pick<HealthPort, 'writeFoods' | 'deleteFoods'>;
  list: (floorEatenAt: number | null, limit: number) => Promise<MealForHealth[]>;
  mark: (done: { uuid: string; version: number; keys: string[]; send: number }[]) => Promise<void>;
  floor: number | null;
  batch?: number;
}): Promise<{ written: number; deleted: number; ok: boolean }> {
  const batch = deps.batch ?? 25;
  let written = 0;
  let deleted = 0;
  // Bounded: at most 10 batches per pass; the rest go next pass.
  for (let i = 0; i < 10; i += 1) {
    const meals = await deps.list(deps.floor, batch);
    if (meals.length === 0) break;
    const plans = meals.map((m) => {
      const foods = m.deleted ? [] : toHealthFoods(m);
      const keys = foods.map((f) => f.key);
      return { m, foods, keys, gone: m.keys.filter((k) => !keys.includes(k)) };
    });
    const done = (p: (typeof plans)[number]) => ({ uuid: p.m.uuid, version: p.m.version, keys: p.keys, send: p.m.send });
    const writes = plans.filter((p) => p.foods.length > 0);
    if (writes.length > 0) {
      // Version 0 = "not there yet": listed again until the write below is confirmed.
      await deps.mark(writes.map((p) => ({ ...done(p), version: 0, keys: [...new Set([...p.m.keys, ...p.keys])] })));
      if (!(await deps.port.writeFoods(writes.flatMap((p) => p.foods)))) return { written, deleted, ok: false };
    }
    // Finished meals first, so a delete that is refused holds up nobody else.
    await deps.mark(plans.filter((p) => p.gone.length === 0).map(done));
    const cleanups = plans.filter((p) => p.gone.length > 0);
    if (cleanups.length > 0) {
      if (!(await deps.port.deleteFoods(cleanups.flatMap((p) => p.gone)))) return { written, deleted, ok: false };
      await deps.mark(cleanups.map(done));
    }
    written += plans.filter((p) => !p.m.deleted).length;
    deleted += plans.filter((p) => p.m.deleted).length;
    if (meals.length < batch) break;
  }
  return { written, deleted, ok: true };
}
