import { describe, expect, it } from 'vitest';

import { sortRoutineSummaries } from '../exercise-filters';
import { formatLastDone, formatPlannedDay } from '../last-done';
import { muscleThumbView } from '../muscle-thumb';
import type { TemplateSummary } from '@/db/queries';

const now = new Date(2026, 11, 22, 9, 0).getTime();
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

describe('formatLastDone', () => {
  it('counts calendar days, not 24-hour blocks', () => {
    expect(formatLastDone(at(22, 1), now)).toBe('Done today');
    expect(formatLastDone(at(21, 23), now)).toBe('Done yesterday');
    expect(formatLastDone(at(16), now)).toBe('Done 6 days ago');
  });
  it('switches to weeks, months, and says when there is nothing', () => {
    expect(formatLastDone(at(8), now)).toBe('Done 2 weeks ago');
    expect(formatLastDone(new Date(2026, 8, 1).getTime(), now)).toBe('Done 3 months ago');
    expect(formatLastDone(new Date(2025, 1, 1).getTime(), now)).toBe('Done over a year ago');
    expect(formatLastDone(null, now)).toBe('Not done yet');
  });
});

describe('formatPlannedDay', () => {
  it('names near days and dates far ones', () => {
    expect(formatPlannedDay(at(22, 0), now)).toBe('Today');
    expect(formatPlannedDay(at(23, 0), now)).toBe('Tomorrow');
    expect(formatPlannedDay(at(25, 0), now)).toBe(new Date(at(25)).toLocaleDateString(undefined, { weekday: 'long' }));
    expect(formatPlannedDay(at(31, 0), now)).toContain('31');
  });
});

describe('muscleThumbView', () => {
  it('shows the part of the body the routine trains', () => {
    expect(muscleThumbView(['chest', 'shoulders', 'triceps'])).toEqual({ side: 'front', half: 'upper' });
    expect(muscleThumbView(['back', 'biceps'])).toEqual({ side: 'back', half: 'upper' });
    expect(muscleThumbView(['quads', 'hamstrings'])).toEqual({ side: 'front', half: 'lower' });
    expect(muscleThumbView(['hamstrings', 'glutes', 'quads'])).toEqual({ side: 'back', half: 'lower' });
  });
  it('has no picture without a drawable muscle', () => {
    expect(muscleThumbView([])).toBeNull();
    expect(muscleThumbView(['full_body'])).toBeNull();
  });
});

describe('sortRoutineSummaries recent', () => {
  it('puts the last done or last changed routine first', () => {
    const item = (id: number, updatedAt: number, lastDoneAt: number | null) =>
      ({ template: { id, name: String(id), updatedAt }, lastDoneAt }) as TemplateSummary;
    const order = sortRoutineSummaries([item(1, 10, null), item(2, 1, 50), item(3, 80, 5)], 'recent');
    expect(order.map((i) => i.template.id)).toEqual([3, 2, 1]);
  });
});
