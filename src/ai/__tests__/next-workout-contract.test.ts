import { describe, expect, it } from 'vitest';

import { dayNumberOf, pickNextWorkout, restDayCopy, programWeek, shapeNextWorkout, suggestRoutine } from '@/contracts/plans/next-workout';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const DAY = 86_400_000;
const today = { day: dayNumberOf('2026-12-01'), weekdayMon1: 2 };

describe('next workout (app, web, MCP, Ask)', () => {
  it('cycles program weeks from the activation day', () => {
    expect(programWeek(100, 100, 4)).toBe(1);
    expect(programWeek(100, 107, 4)).toBe(2);
    expect(programWeek(100, 128, 4)).toBe(4);
    expect(programWeek(100, 90, 4)).toBe(1);
  });

  it("takes today's program slot, or calls a rest day", () => {
    const program = { name: 'PPL', weeks: 2, startedDay: today.day - 8, slots: [{ week: 2, day: 2, routineId: 'push' }] };
    expect(pickNextWorkout({ program, today, recent: [], fallbackRoutineId: null, now: NOW })).toEqual({
      source: 'program',
      program: { name: 'PPL', week: 2, day: 2 },
      restDay: false,
      routineId: 'push',
    });
    const rest = pickNextWorkout({ program: { ...program, slots: [] }, today, recent: [], fallbackRoutineId: 'a', now: NOW });
    expect(rest.restDay).toBe(true);
    expect(shapeNextWorkout(rest, null).routine).toBeNull();
  });

  it('names the next session when nothing is left today, and tells a rest day from a finished one', () => {
    const program = { name: 'PPL', weeks: 2, startedDay: today.day - 1, slots: [{ week: 1, day: 2, routineId: 'push' }, { week: 1, day: 4, routineId: 'legs' }] };
    const done = pickNextWorkout({ program: { ...program, workouts: [{ day: today.day, routineId: 'push' }] }, today, recent: [], fallbackRoutineId: null, now: NOW });
    expect(done).toMatchObject({ restDay: true, doneToday: true, routineId: null, upNext: { routineId: 'legs', inDays: 2 } });
    const rest = pickNextWorkout({ program: { ...program, slots: [program.slots[1]!] }, today, recent: [], fallbackRoutineId: null, now: NOW });
    expect(rest.doneToday).toBeUndefined();
    expect(rest.upNext).toEqual({ routineId: 'legs', inDays: 2 });
    expect(restDayCopy(true, { name: 'Legs', inDays: 2, weekday: 'Thursday' })).toEqual({ title: 'Done for today', line: 'Legs is next, on Thursday.' });
    expect(restDayCopy(false, { name: 'Legs', inDays: 1, weekday: 'Wednesday' })).toEqual({ title: 'Rest day', line: 'Legs is next, tomorrow.' });
    expect(restDayCopy(false, null).line).toBe('Nothing else is planned.');
  });

  it('falls back to the suggestion for a slot it cannot resolve', () => {
    const program = { name: 'Bundled', weeks: 1, startedDay: today.day, slots: [{ week: 1, day: 2, routineId: null }] };
    const pick = pickNextWorkout({ program, today, recent: [{ routineId: 'legs', startedAt: NOW - DAY }], fallbackRoutineId: null, now: NOW });
    expect(pick).toMatchObject({ source: 'program', restDay: false, routineId: 'legs' });
  });

  it('suggests last finished, then most used this month among live routines, then the first', () => {
    const recent = [
      { routineId: 'gone', startedAt: NOW - DAY },
      { routineId: 'b', startedAt: NOW - 2 * DAY },
      { routineId: 'c', startedAt: NOW - 3 * DAY },
      { routineId: 'c', startedAt: NOW - 4 * DAY },
    ];
    expect(suggestRoutine(recent, NOW, 'z')).toBe('gone');
    expect(suggestRoutine(recent, NOW, 'z', (id) => id !== 'gone')).toBe('c');
    expect(suggestRoutine([], NOW, 'z')).toBe('z');
  });
});
