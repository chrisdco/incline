import { describe, expect, it } from 'vitest';

import { sortRoutineSummaries } from '../exercise-filters';
import { workoutSentence, formatLastDone, formatPlannedDay, typicalDuration } from '@/contracts/templates/last-done';
import { muscleThumbView } from '../muscle-thumb';
import type { TemplateSummary } from '@/db/queries';

const now = new Date(2026, 11, 22, 9, 0).getTime();
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

describe('formatLastDone', () => {
  it('counts calendar days, not 24-hour blocks', () => {
    expect(formatLastDone(at(22, 1), now)).toBe('Today');
    expect(formatLastDone(at(21, 23), now)).toBe('Yesterday');
    expect(formatLastDone(at(16), now)).toBe('6 days ago');
  });
  it('switches to weeks, months, and says when there is nothing', () => {
    expect(formatLastDone(at(8), now)).toBe('2 weeks ago');
    expect(formatLastDone(new Date(2026, 8, 1).getTime(), now)).toBe('3 months ago');
    expect(formatLastDone(new Date(2025, 1, 1).getTime(), now)).toBe('Over a year ago');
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

describe('typicalDuration', () => {
  it('ignores a workout that was left running', () => {
    expect(typicalDuration([50 * 60, 52 * 60, 9 * 3600])).toEqual({ minutes: 52, sessions: 3 });
  });
  it('takes the middle of an even number, and nothing from nothing', () => {
    expect(typicalDuration([40 * 60, 50 * 60])).toEqual({ minutes: 45, sessions: 2 });
    expect(typicalDuration([0])).toBeNull();
  });
});

describe('workoutSentence', () => {
  const now = new Date(2026, 11, 22, 18).getTime();
  const last = new Date(2026, 11, 8, 2).getTime();

  it('names muscles, time and last done in one sentence', () => {
    expect(workoutSentence({ muscles: ['Back', 'Hamstrings', 'Shoulders'], minutes: 50, lastDoneAt: last, now }))
      .toBe('Back, hamstrings and shoulders, about 50 min. Last done 2 weeks ago.');
  });

  it('stays a sentence when facts are missing', () => {
    expect(workoutSentence({ muscles: ['Chest', 'Back', 'Quads', 'Core'], minutes: null, lastDoneAt: null, now })).toBe('Chest, back, quads and more. Not done yet.');
    expect(workoutSentence({ muscles: [], minutes: 45, lastDoneAt: now, now })).toBe('About 45 min. Last done today.');
    expect(workoutSentence({ muscles: [], minutes: null, lastDoneAt: null, now })).toBe('Not done yet.');
  });
});
