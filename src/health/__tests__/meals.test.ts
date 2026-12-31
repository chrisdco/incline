/** Meal arguments, the record a food becomes, and the test meal's three taps. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db/kv', () => ({ kvStorage: {} }));

import { mealChanges, mealName, parseEditMeal, parseLogMeal, parseMealRange, readMealItems, shapeMealList, type Meal } from '@/contracts/nutrition/meals';
import { OUTPUT_SCHEMAS } from '@/contracts/mcp/output-schemas';
import { check } from '../../../evals/lib/schema-check';
import { createHealthConnectPort, nutritionRecord } from '../health-connect';
import { advanceTestMeal, NO_TEST_MEAL } from '../test-meal';
import type { HealthFood } from '../types';

const NOW = Date.parse('2026-12-31T09:00:00Z');
let n = 0;
const id = () => `id${++n}`;
const item = (over: Record<string, unknown> = {}) => ({ name: 'Dal', amount: '1 katori', kcal: 180, protein_g: 9, carbs_g: 24, fat_g: 5, ...over });

describe('log_meal arguments', () => {
  it('defaults to now, cleans text and rounds', () => {
    const r = parseLogMeal({ meal_type: 'lunch', items: [item({ name: ' Dal\n ', kcal: 180.04 })] }, NOW, id);
    expect(r).toMatchObject({ ok: true, value: { mealType: 'lunch', eatenAt: NOW, items: [{ name: 'Dal', kcal: 180 }] } });
  });
  it('wants an offset, so 13:30 is never stored hours away', () => {
    expect(parseLogMeal({ meal_type: 'lunch', eaten_at: '2026-12-31T13:30:00', items: [item()] }, NOW, id)).toMatchObject({ ok: false });
    expect(parseLogMeal({ meal_type: 'lunch', eaten_at: '2026-12-31T13:30:00+05:30', items: [item()] }, NOW, id)).toMatchObject({ ok: true, value: { eatenAt: Date.parse('2026-12-31T08:00:00Z') } });
  });
  it.each([
    ['a missing value', { items: [item({ protein_g: undefined })] }],
    ['a negative value', { items: [item({ kcal: -1 })] }],
    ['joules sent as kcal', { items: [item({ kcal: 753000 })] }],
    ['no foods', { items: [] }],
    ['a meal type of its own', { meal_type: 'brunch', items: [item()] }],
    ['tomorrow', { eaten_at: '2027-01-01T13:00:00Z', items: [item()] }],
    ['months ago', { eaten_at: '2026-06-01T13:00:00Z', items: [item()] }],
  ])('refuses %s', (_name, args) => {
    expect(parseLogMeal({ meal_type: 'lunch', ...args }, NOW, id).ok).toBe(false);
  });
});

describe('edit_meal arguments', () => {
  const meal: Meal = { id: 'm', meal_type: 'lunch', eaten_at: '2026-12-31T08:00:00.000Z', items: [{ ...item(), id: 'a' }, { ...item(), id: 'b' }] };
  it('keeps ids by name, each once', () => {
    const r = parseEditMeal({ items: [item(), item(), item()] }, meal, NOW, () => 'new');
    expect(r.ok && r.value.next!.items.map((i) => i.id)).toEqual(['a', 'b', 'new']);
  });
  it('shows a moved meal in the time it was given in', () => {
    const r = parseEditMeal({ eaten_at: '2026-12-31T12:15:00+05:30' }, meal, NOW, id);
    expect(r.ok && mealChanges(meal, r.value)).toEqual(['Time: 2026-12-31 13:30 → 2026-12-31 12:15']);
  });
  it('remove stands alone, and nothing is not an edit', () => {
    expect(parseEditMeal({ remove: true, meal_type: 'snack' }, meal, NOW, id).ok).toBe(false);
    expect(parseEditMeal({ apply: true }, meal, NOW, id).ok).toBe(false);
  });
});

describe('reading meals', () => {
  it('a damaged row never breaks the list', () => {
    expect(readMealItems('{oops')).toEqual([]);
    expect(readMealItems([null, { id: 'a' }, { id: 'a', name: 'Dal', kcal: 'x' }])).toEqual([{ id: 'a', name: 'Dal', amount: '', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }]);
  });
  it('range: a week by default, a month at most', () => {
    expect(parseMealRange({}, NOW).ok).toBe(true);
    expect(parseMealRange({ since: '2026-01-01T00:00:00Z' }, NOW).ok).toBe(false);
    expect(parseMealRange({ since: '2026-12-31T00:00:00Z', until: '2026-12-30T00:00:00Z' }, NOW).ok).toBe(false);
  });
  it('names and list output match what tools promise', () => {
    expect(mealName(['A', 'B', 'C', 'D'].map((name) => ({ name })))).toBe('A, B and 2 more');
    const out = shapeMealList([{ id: 'm', meal_type: 'lunch', eaten_at: 'x', items: [{ ...item(), id: 'a' }] }], false);
    expect(check(OUTPUT_SCHEMAS.list_meals!, JSON.parse(JSON.stringify(out)))).toEqual([]);
    expect(out.meals[0]!.items[0]).not.toHaveProperty('id');
  });
});

const food: HealthFood = { key: 'k', name: 'Dal', mealType: 'lunch', at: NOW, kcal: 180, proteinG: 9, carbsG: 24, fatG: 5, version: 7 };

describe('the Health Connect record', () => {
  it('says its units, its meal, that it was typed in, and ends after it starts', () => {
    expect(nutritionRecord(food)).toEqual({
      recordType: 'Nutrition', name: 'Dal', mealType: 2,
      startTime: '2026-12-31T09:00:00.000Z', endTime: '2026-12-31T09:01:00.000Z',
      energy: { value: 180, unit: 'kilocalories' }, protein: { value: 9, unit: 'grams' },
      totalCarbohydrate: { value: 24, unit: 'grams' }, totalFat: { value: 5, unit: 'grams' },
      metadata: { clientRecordId: 'k', clientRecordVersion: 7, recordingMethod: 3 },
    });
  });
  it('without Health Connect every food call says no instead of throwing', async () => {
    const port = createHealthConnectPort();
    expect(await Promise.all([port.canWriteFoods(), port.requestWriteFoods(), port.writeFoods([food]), port.deleteFoods(['k'])])).toEqual([false, false, false, false]);
  });
});

describe('the test meal', () => {
  it('is sent, changed in place with a higher version, then removed', async () => {
    const sent: HealthFood[] = [];
    const gone: string[] = [];
    const port = { writeFoods: async (f: readonly HealthFood[]) => (sent.push(...f), true), deleteFoods: async (k: readonly string[]) => (gone.push(...k), true) };
    const one = (await advanceTestMeal(port, NO_TEST_MEAL, 1000))!;
    const two = (await advanceTestMeal(port, one, 2000))!;
    expect(await advanceTestMeal(port, two, 3000)).toEqual(NO_TEST_MEAL);
    expect(sent.map((f) => [f.key, f.at, f.kcal, f.version])).toEqual([['incline-test-meal', 1000, 123, 1000], ['incline-test-meal', 1000, 456, 2000]]);
    expect(gone).toEqual(['incline-test-meal']);
  });
  it('a refusal keeps the step', async () => {
    expect(await advanceTestMeal({ writeFoods: async () => false, deleteFoods: async () => false }, NO_TEST_MEAL)).toBeNull();
  });
});
