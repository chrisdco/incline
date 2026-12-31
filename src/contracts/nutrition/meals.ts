/**
 * Meals (issue #549, docs/decisions/HEALTH.md "Meals"): what one is, its
 * limits, and how Claude's arguments become one. Pure, shared by the MCP
 * server (which stores them), the phone (which writes them to the health
 * store) and any screen that lists them.
 *
 * A meal is one row with its foods inside: they are always read, changed and
 * undone together. Each food keeps its own id, because the health store gets
 * one record per food and an edit has to find the same one again.
 */

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_TYPE_LABEL: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** One food in a meal, totals for the amount eaten (not per 100 g). */
export interface MealItem extends Macros {
  id: string;
  name: string;
  /** How much, in the user's words: "3 pieces", "1 katori", "200 g". */
  amount: string;
}

export interface Meal {
  id: string;
  meal_type: MealType;
  /** ISO time. */
  eaten_at: string;
  items: MealItem[];
}

export const MAX_MEAL_ITEMS = 20;
/** Per food. Far above any real plate; catches a slipped decimal or joules sent as kcal. */
export const MEAL_LIMITS: Record<keyof Macros, number> = { kcal: 5000, protein_g: 500, carbs_g: 1000, fat_g: 500 };
/** How far back a meal can be logged, and how far back the phone looks when saving is switched on. */
export const MEAL_BACKDATE_DAYS = 30;
const FUTURE_SLACK_MS = 60 * 60_000;
const DAY_MS = 86_400_000;
const MACROS = ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const round1 = (n: number) => Math.round(n * 10) / 10;

function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

export function isMealType(v: unknown): v is MealType {
  return typeof v === 'string' && (MEAL_TYPES as readonly string[]).includes(v);
}

export function mealTotals(items: readonly Macros[]): Macros {
  const sum = (k: keyof Macros) => round1(items.reduce((n, i) => n + i[k], 0));
  return { kcal: Math.round(sum('kcal')), protein_g: sum('protein_g'), carbs_g: sum('carbs_g'), fat_g: sum('fat_g') };
}

/** "Chapati, dal and rice". */
export function mealName(items: readonly Pick<MealItem, 'name'>[]): string {
  const names = items.map((i) => i.name);
  if (names.length <= 1) return names[0] ?? 'Meal';
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
}

/** Stored foods as they should be; a damaged one is left out instead of breaking the list it is in. */
export function readMealItems(raw: unknown): MealItem[] {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((i): MealItem[] => {
    if (!isRecord(i) || typeof i.id !== 'string' || !i.id || typeof i.name !== 'string' || !i.name) return [];
    const n = (k: keyof Macros) => (typeof i[k] === 'number' && Number.isFinite(i[k]) && (i[k] as number) >= 0 ? (i[k] as number) : 0);
    return [{ id: i.id, name: i.name, amount: typeof i.amount === 'string' ? i.amount : '', kcal: n('kcal'), protein_g: n('protein_g'), carbs_g: n('carbs_g'), fat_g: n('fat_g') }];
  });
}

/** Foods from a tool call. An id the meal already has is kept, so the health store changes that record instead of adding one. */
function parseItems(raw: unknown, newId: () => string, before: readonly MealItem[] = []): Parsed<MealItem[]> {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'items must be a non-empty array' };
  if (raw.length > MAX_MEAL_ITEMS) return { ok: false, error: `at most ${MAX_MEAL_ITEMS} items` };
  const out: MealItem[] = [];
  const free = new Map(before.map((i) => [i.id, i]));
  for (const [i, item] of raw.entries()) {
    if (!isRecord(item)) return { ok: false, error: `items[${i}] must be an object` };
    const name = cleanText(item.name, 80);
    if (!name) return { ok: false, error: `items[${i}] needs a name` };
    const macros = {} as Macros;
    for (const k of MACROS) {
      const v = item[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return { ok: false, error: `items[${i}] (${name}) needs ${k}, 0 or more` };
      if (v > MEAL_LIMITS[k]) return { ok: false, error: `items[${i}] (${name}): ${k} ${v} is more than one food can have (${MEAL_LIMITS[k]}). Totals are for the amount eaten; energy is in kcal.` };
      macros[k] = round1(v);
    }
    const same = [...free.values()].find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (same) free.delete(same.id);
    out.push({ id: same?.id ?? newId(), name, amount: cleanText(item.amount, 40), ...macros });
  }
  return { ok: true, value: out };
}

/** An ISO time that says its offset. "13:30" alone would be stored as UTC, hours away from the meal. */
function parseTime(raw: unknown, key: string): Parsed<number> {
  const ok = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(raw);
  const at = ok ? Date.parse(raw) : NaN;
  if (!Number.isFinite(at)) return { ok: false, error: `${key} must be an ISO time with the user's UTC offset, e.g. 2026-12-31T13:30:00+05:30` };
  return { ok: true, value: at };
}

function offsetOf(iso: string): number {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

/** "2026-12-31 13:30" as a clock at that offset shows it. */
const clockTime = (iso: string, offsetMin: number) => new Date(Date.parse(iso) + offsetMin * 60_000).toISOString().slice(0, 16).replace('T', ' ');

function parseEatenAt(raw: unknown, now: number): Parsed<number> {
  const at = parseTime(raw, 'eaten_at');
  if (!at.ok) return at;
  if (at.value > now + FUTURE_SLACK_MS) return { ok: false, error: 'eaten_at is in the future; log a meal once it is eaten' };
  if (at.value < now - MEAL_BACKDATE_DAYS * DAY_MS) return { ok: false, error: `eaten_at is more than ${MEAL_BACKDATE_DAYS} days ago` };
  return at;
}

export interface LogMealInput {
  mealType: MealType;
  eatenAt: number;
  items: MealItem[];
}

const MEAL_TYPE_ERROR = `meal_type must be one of ${MEAL_TYPES.join(', ')}`;

export function parseLogMeal(raw: unknown, now: number, newId: () => string): Parsed<LogMealInput> {
  if (!isRecord(raw)) return { ok: false, error: 'arguments must be an object' };
  if (!isMealType(raw.meal_type)) return { ok: false, error: MEAL_TYPE_ERROR };
  const at = raw.eaten_at === undefined ? { ok: true as const, value: now } : parseEatenAt(raw.eaten_at, now);
  if (!at.ok) return at;
  const items = parseItems(raw.items, newId);
  if (!items.ok) return items;
  return { ok: true, value: { mealType: raw.meal_type, eatenAt: at.value, items: items.value } };
}

export interface EditMealInput {
  mealId: string;
  remove: boolean;
  apply: boolean;
  /** Offset of the time they gave, for showing times as they know them. */
  offsetMin: number;
  /** The meal as it should be; null when it is being removed. */
  next: Omit<Meal, 'id'> | null;
}

/** Which meal an edit is about; the rest needs the stored meal (parseEditMeal). */
export function editMealId(raw: unknown): string | null {
  const id = isRecord(raw) ? cleanText(raw.meal_id, 64) : '';
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export function parseEditMeal(raw: unknown, meal: Meal, now: number, newId: () => string): Parsed<EditMealInput> {
  if (!isRecord(raw)) return { ok: false, error: 'arguments must be an object' };
  const apply = raw.apply === true;
  const touched = ['meal_type', 'eaten_at', 'items'].filter((k) => raw[k] !== undefined);
  if (raw.remove === true) {
    if (touched.length) return { ok: false, error: 'remove takes the whole meal away; pass it without other changes' };
    return { ok: true, value: { mealId: meal.id, remove: true, apply, offsetMin: 0, next: null } };
  }
  if (!touched.length) return { ok: false, error: 'nothing to change: pass meal_type, eaten_at, items or remove' };
  if (raw.meal_type !== undefined && !isMealType(raw.meal_type)) return { ok: false, error: MEAL_TYPE_ERROR };
  const at = raw.eaten_at === undefined ? null : parseEatenAt(raw.eaten_at, now);
  if (at && !at.ok) return at;
  const items = raw.items === undefined ? null : parseItems(raw.items, newId, meal.items);
  if (items && !items.ok) return items;
  return {
    ok: true,
    value: {
      mealId: meal.id,
      remove: false,
      apply,
      offsetMin: at ? offsetOf(String(raw.eaten_at)) : 0,
      next: {
        meal_type: isMealType(raw.meal_type) ? raw.meal_type : meal.meal_type,
        eaten_at: at ? new Date(at.value).toISOString() : meal.eaten_at,
        items: items ? items.value : meal.items,
      },
    },
  };
}

/** "Dal, 1 katori: 180 kcal, 9 g protein, 24 g carbs, 5 g fat". */
export function describeItem(i: MealItem): string {
  return `${i.name}${i.amount ? `, ${i.amount}` : ''}: ${Math.round(i.kcal)} kcal, ${i.protein_g} g protein, ${i.carbs_g} g carbs, ${i.fat_g} g fat`;
}

/** What an edit changes, in plain words, for the preview and the activity list. */
export function mealChanges(before: Meal, edit: EditMealInput): string[] {
  if (!edit.next) return [`Remove ${MEAL_TYPE_LABEL[before.meal_type].toLowerCase()}: ${mealName(before.items)}`];
  const next = edit.next;
  const out: string[] = [];
  if (next.meal_type !== before.meal_type) out.push(`${MEAL_TYPE_LABEL[before.meal_type]} → ${MEAL_TYPE_LABEL[next.meal_type]}`);
  if (Date.parse(next.eaten_at) !== Date.parse(before.eaten_at)) out.push(`Time: ${clockTime(before.eaten_at, edit.offsetMin)} → ${clockTime(next.eaten_at, edit.offsetMin)}`);
  const old = new Map(before.items.map((i) => [i.id, i]));
  const kept = new Set(next.items.map((i) => i.id));
  for (const i of next.items) {
    const was = old.get(i.id);
    if (!was) out.push(`Add ${describeItem(i)}`);
    else if (describeItem(was) !== describeItem(i) || was.kcal !== i.kcal) out.push(`${describeItem(was)} → ${describeItem(i)}`);
  }
  for (const i of before.items) if (!kept.has(i.id)) out.push(`Remove ${i.name}`);
  const [a, b] = [mealTotals(before.items), mealTotals(next.items)];
  if (out.length && a.kcal !== b.kcal) out.push(`Total: ${a.kcal} → ${b.kcal} kcal`);
  return out;
}

/** Same foods and amounts: what a client that sends a call twice produces. */
export function sameMeal(a: Pick<Meal, 'meal_type' | 'items'>, b: Pick<Meal, 'meal_type' | 'items'>): boolean {
  const key = (m: Pick<Meal, 'meal_type' | 'items'>) =>
    JSON.stringify([m.meal_type, m.items.map((i) => [i.name, i.amount, i.kcal, i.protein_g, i.carbs_g, i.fat_g])]);
  return key(a) === key(b);
}

export const MEAL_RANGE_DAYS = 31;

export function parseMealRange(raw: unknown, now: number): Parsed<{ since: number; until: number }> {
  const args = isRecord(raw) ? raw : {};
  const until = args.until === undefined ? { ok: true as const, value: now + FUTURE_SLACK_MS } : parseTime(args.until, 'until');
  if (!until.ok) return until;
  const since = args.since === undefined ? { ok: true as const, value: until.value - 7 * DAY_MS } : parseTime(args.since, 'since');
  if (!since.ok) return since;
  if (since.value >= until.value) return { ok: false, error: 'since must be before until' };
  if (until.value - since.value > MEAL_RANGE_DAYS * DAY_MS + FUTURE_SLACK_MS) return { ok: false, error: `at most ${MEAL_RANGE_DAYS} days at a time` };
  return { ok: true, value: { since: since.value, until: until.value } };
}

export function shapeMeal(m: Meal) {
  return {
    id: m.id,
    meal_type: m.meal_type,
    eaten_at: m.eaten_at,
    items: m.items.map(({ id: _id, ...i }) => i),
    totals: mealTotals(m.items),
  };
}

export function shapeMealList(meals: readonly Meal[], more: boolean) {
  return {
    meals: meals.map(shapeMeal),
    totals: mealTotals(meals.flatMap((m) => m.items)),
    ...(more ? { more: true } : {}),
    note: more
      ? 'There are more meals in this range than fit here, so the totals are not complete. Ask for a shorter range.'
      : 'Meals logged from Claude only; food logged in other apps is not here. Values are estimates.',
  };
}
