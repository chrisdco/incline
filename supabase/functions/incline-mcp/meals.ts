import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { recordActivity, takeSnapshot, type RecordInput } from './activity.ts';
import {
  describeItem,
  editMealId,
  isMealType,
  mealChanges,
  mealName,
  MEAL_TYPE_LABEL,
  parseEditMeal,
  parseLogMeal,
  parseMealRange,
  readMealItems,
  sameMeal,
  shapeMeal,
  shapeMealList,
  type Meal,
} from '../_shared/contracts/nutrition/meals.ts';

/**
 * Meals (contracts/nutrition/meals.ts, table `meal_logs`). Claude adds and
 * corrects them here; the phone pulls them with everything else it syncs and
 * writes them to Health Connect.
 */
type Result = { ok: true; data: unknown } | { ok: false; error: string };
type Args = Record<string, unknown>;

interface Ctx {
  db: SupabaseClient;
  userId: string;
  client?: string;
  label?: string;
  tokenId?: string | null;
}

const COLUMNS = 'id, meal_type, eaten_at, items';
/** Per list_meals call; one more is read to know whether something was left out. */
const MAX_MEALS = 200;
/** A client that lost the answer sends the same call again. */
const RETRY_WINDOW_MS = 5 * 60_000;

function toMeal(r: Record<string, unknown>): Meal {
  return {
    id: String(r.id),
    meal_type: isMealType(r.meal_type) ? r.meal_type : 'snack',
    eaten_at: new Date(String(r.eaten_at)).toISOString(),
    items: readMealItems(r.items),
  };
}

const record = (ctx: Ctx, a: Omit<RecordInput, 'userId' | 'tokenId' | 'client' | 'kind'>) =>
  recordActivity(ctx.db, { ...a, kind: 'meal', userId: ctx.userId, tokenId: ctx.tokenId ?? null, client: ctx.label ?? ctx.client ?? 'AI app' });

export async function logMeal(ctx: Ctx, args: Args): Promise<Result> {
  const now = Date.now();
  const parsed = parseLogMeal(args, now, () => crypto.randomUUID());
  if (!parsed.ok) return parsed;
  const { mealType, eatenAt, items } = parsed.value;
  const { data: recent, error: readError } = await ctx.db
    .from('meal_logs')
    .select(COLUMNS)
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .gte('created_at', new Date(now - RETRY_WINDOW_MS).toISOString())
    .limit(20);
  if (readError) return { ok: false, error: 'could not save the meal' };
  const twin = (recent ?? []).map(toMeal).find((m) =>
    sameMeal(m, { meal_type: mealType, items }) && Math.abs(Date.parse(m.eaten_at) - eatenAt) <= RETRY_WINDOW_MS);
  if (twin) {
    const { id, ...meal } = shapeMeal(twin);
    return {
      ok: true,
      data: { meal_id: id, already_logged: true, ...meal, note: 'This exact meal was logged a moment ago, so nothing was added. If they really had it twice, change the amounts with edit_meal.' },
    };
  }

  const at = new Date(now).toISOString();
  const meal: Meal = { id: crypto.randomUUID(), meal_type: mealType, eaten_at: new Date(eatenAt).toISOString(), items };
  const { error } = await ctx.db
    .from('meal_logs')
    .insert({ ...meal, user_id: ctx.userId, source: `mcp:${ctx.client ?? 'client'}`.slice(0, 60), created_at: at, updated_at: at });
  if (error) return { ok: false, error: 'could not save the meal' };
  await record(ctx, {
    tool: 'log_meal',
    targetId: meal.id,
    targetName: `${MEAL_TYPE_LABEL[mealType].toLowerCase()}: ${mealName(items)}`,
    changes: items.map(describeItem),
    snapshot: null,
    appliedAt: at,
  });
  const { id, ...shaped } = shapeMeal(meal);
  return {
    ok: true,
    data: {
      meal_id: id,
      already_logged: false,
      ...shaped,
      note: 'Saved in Incline. The phone copies it to Health Connect the next time Incline is open there, if "Save meals" is on in Settings → Health. The user can undo it in Settings → Connected AI.',
    },
  };
}

export async function listMeals(ctx: Ctx, args: Args): Promise<Result> {
  const range = parseMealRange(args, Date.now());
  if (!range.ok) return range;
  const { data, error } = await ctx.db
    .from('meal_logs')
    .select(COLUMNS)
    .eq('user_id', ctx.userId)
    .is('deleted_at', null)
    .gte('eaten_at', new Date(range.value.since).toISOString())
    .lt('eaten_at', new Date(range.value.until).toISOString())
    .order('eaten_at', { ascending: false })
    .limit(MAX_MEALS + 1);
  if (error) return { ok: false, error: 'could not read meals' };
  const meals = (data ?? []).map(toMeal);
  return { ok: true, data: shapeMealList(meals.slice(0, MAX_MEALS), meals.length > MAX_MEALS) };
}

export async function editMeal(ctx: Ctx, args: Args): Promise<Result> {
  const mealId = editMealId(args);
  if (!mealId) return { ok: false, error: 'meal_id is required (from list_meals)' };
  const { data, error: readError } = await ctx.db
    .from('meal_logs')
    .select(COLUMNS)
    .eq('user_id', ctx.userId)
    .eq('id', mealId)
    .is('deleted_at', null)
    .maybeSingle();
  if (readError) return { ok: false, error: 'could not read the meal' };
  if (!data) return { ok: false, error: 'no such meal; use list_meals' };
  const meal = toMeal(data);
  const parsed = parseEditMeal(args, meal, Date.now(), () => crypto.randomUUID());
  if (!parsed.ok) return parsed;
  const edit = parsed.value;
  const changes = mealChanges(meal, edit);
  if (!changes.length) return { ok: true, data: { meal_id: mealId, applied: false, changes: [], note: 'Nothing would change.' } };
  if (!edit.apply) {
    return { ok: true, data: { meal_id: mealId, applied: false, changes, note: 'Preview only, nothing saved. Show the user these changes; call again with apply: true after they agree.' } };
  }

  const snapshot = await takeSnapshot(ctx.db, ctx.userId, 'meal', mealId);
  if (!snapshot) return { ok: false, error: 'could not load the meal; nothing was saved' };
  const now = new Date().toISOString();
  const { error } = await ctx.db
    .from('meal_logs')
    .update({ ...(edit.next ?? { deleted_at: now }), updated_at: now })
    .eq('user_id', ctx.userId)
    .eq('id', mealId);
  if (error) return { ok: false, error: 'could not save the meal; nothing was saved' };
  const shown = edit.next ?? meal;
  await record(ctx, {
    tool: 'edit_meal',
    targetId: mealId,
    targetName: `${MEAL_TYPE_LABEL[shown.meal_type].toLowerCase()}: ${mealName(shown.items)}`,
    changes,
    snapshot,
    appliedAt: now,
  });
  return { ok: true, data: { meal_id: mealId, applied: true, changes, note: 'Saved. The phone updates Health Connect the next time Incline is open there. The user can undo it in Settings → Connected AI.' } };
}
