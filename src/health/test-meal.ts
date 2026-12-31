import { kvStorage } from '@/db/kv';

import type { HealthFood, HealthPort } from './types';

/**
 * A pretend meal straight into the health store, to see on a real phone
 * whether another app (Samsung Health) shows what Incline writes, follows an
 * edit and a delete, and doesn't show it twice (issue #549, HEALTH.md
 * "Meals"). Touches no meal of the user's and nothing on the server.
 */
export type TestMealStep = 'none' | 'sent' | 'changed';

export const TEST_MEAL_COPY: Record<TestMealStep, { title: string; subtitle: string }> = {
  none: { title: 'Send a test meal', subtitle: 'A 123 kcal snack, to see if your other health app shows it' },
  sent: { title: 'Change the test meal', subtitle: 'Sent as 123 kcal. Look for it in your health app, then tap to make it 456' },
  changed: { title: 'Remove the test meal', subtitle: 'Now 456 kcal. Check it changed and is there once, then tap to remove it' },
};

const KEY = 'incline-test-meal';
const STORED = 'health.testMeal';

function food(at: number, kcal: number, version: number): HealthFood {
  return { key: KEY, name: 'Incline test meal', mealType: 'snack', at, kcal, proteinG: 10, carbsG: 10, fatG: 5, version };
}

export interface TestMeal {
  step: TestMealStep;
  /** When it was "eaten"; an edit must keep it. */
  at: number;
}

export const NO_TEST_MEAL: TestMeal = { step: 'none', at: 0 };

export async function readTestMeal(): Promise<TestMeal> {
  const raw = await kvStorage.getItem(STORED);
  const [step, at] = (raw ?? '').split(' ');
  return step === 'sent' || step === 'changed' ? { step, at: Number(at) || 0 } : NO_TEST_MEAL;
}

export async function saveTestMeal(t: TestMeal): Promise<void> {
  if (t.step === 'none') await kvStorage.removeItem(STORED);
  else await kvStorage.setItem(STORED, `${t.step} ${t.at}`);
}

/** The next tap: send, change, remove. Null when the health store refused. */
export async function advanceTestMeal(port: Pick<HealthPort, 'writeFoods' | 'deleteFoods'>, state: TestMeal, now = Date.now()): Promise<TestMeal | null> {
  if (state.step === 'none') return (await port.writeFoods([food(now, 123, now)])) ? { step: 'sent', at: now } : null;
  if (state.step === 'sent') return (await port.writeFoods([food(state.at, 456, now)])) ? { step: 'changed', at: state.at } : null;
  return (await port.deleteFoods([KEY])) ? NO_TEST_MEAL : null;
}
