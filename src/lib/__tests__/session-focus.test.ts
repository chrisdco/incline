import { describe, expect, it } from 'vitest';

import { finishedExercises, stickyExerciseAt } from '../session-focus';
import type { SetEntry } from '@/db/types';

const spans = new Map([
  [1, { y: 0, height: 400 }],
  [2, { y: 420, height: 400 }],
]);

describe('stickyExerciseAt', () => {
  it('names nothing while a header is in view', () => {
    expect(stickyExerciseAt(0, [1, 2], spans)).toBeNull();
    expect(stickyExerciseAt(425, [1, 2], spans)).toBeNull();
  });
  it('names the exercise whose header is scrolled off', () => {
    expect(stickyExerciseAt(150, [1, 2], spans)).toBe(1);
    expect(stickyExerciseAt(600, [1, 2], spans)).toBe(2);
  });
  it('lets go before the next header arrives, and skips unmeasured blocks', () => {
    expect(stickyExerciseAt(350, [1, 2], spans)).toBeNull();
    expect(stickyExerciseAt(150, [3], spans)).toBeNull();
  });
});

describe('finishedExercises', () => {
  const set = (exerciseId: number, completed: boolean) => ({ exerciseId, completed }) as SetEntry;
  it('folds only exercises with every set done', () => {
    expect(finishedExercises([set(1, true), set(1, true), set(2, true), set(2, false), set(3, false)], 2)).toEqual([1]);
  });
  it('never folds the exercise being worked on', () => {
    expect(finishedExercises([set(1, true), set(2, true)], 2)).toEqual([1]);
  });
});
