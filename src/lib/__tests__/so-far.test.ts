import { describe, expect, it } from 'vitest';

import { compareLast7, compareSoFar, sessionsSoFarNote, soFarNote } from '@/contracts/progress/so-far';

describe('compareSoFar', () => {
  it('compares a half-done week with the same days, not the whole week', () => {
    const s = compareSoFar([1000, 0, 0, 1160, null, null, null], [1000, 0, 0, 1000, 3000, 0, 0], 3);
    expect(s).toEqual({ volume: 2160, deltaPct: 8, through: 3 });
    expect(soFarNote(s, 'week', 'Thursday')).toEqual({ change: '8% more', text: 'than by Thursday last week' });
  });
  it('leaves today out until you have trained', () => {
    const s = compareSoFar([1000, 0, 0], [1000, 0, 2000], 2);
    expect(s).toEqual({ volume: 1000, deltaPct: 0, through: 1 });
    expect(soFarNote(s, 'week', 'Tuesday')).toEqual({ text: 'Same as by Tuesday last week' });
  });
  it('counts workouts against the same days', () => {
    const s = { ...compareSoFar([900], [1000], 0), sessions: { now: 1, before: 2 } };
    expect(sessionsSoFarNote(s, 'week')).toBe('1 workout, 2 by then');
    expect(sessionsSoFarNote({ ...s, sessions: { now: 2, before: 2 } }, 'week')).toBe('2 workouts, the same by then');
    expect(sessionsSoFarNote({ ...s, sessions: { now: 1, before: 0 } }, 'week')).toBe('1 workout');
    expect(sessionsSoFarNote({ ...s, sessions: { now: 0, before: 0 } }, 'week')).toBeNull();
    expect(sessionsSoFarNote(compareLast7(1, 1), 'last7')).toBeNull();
  });
  it('never invents a comparison', () => {
    expect(soFarNote(compareSoFar([0], [5000], 0), 'week', 'Sunday')).toEqual({ text: 'No weight logged yet this week.' });
    expect(soFarNote(compareSoFar([500], [0], 0), 'month', 'Nov 1')).toBeNull();
    expect(soFarNote(compareLast7(900, 1000), 'last7', '')).toEqual({ change: '10% less', text: 'than the 7 days before' });
  });
});
