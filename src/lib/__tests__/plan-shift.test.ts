import { describe, expect, it } from 'vitest';

import {
  awayOffer,
  dayOf,
  NO_ADJUSTMENTS,
  planCalendar,
  sanitizeAdjustments,
  todaySession,
  weekdayOfDay,
  withPostpone,
  withRestore,
  withSkip,
  ymdOfDay,
  type ShiftSlot,
} from '@/contracts/plans/plan-shift';
import { pickNextWorkout } from '@/contracts/plans/next-workout';

// 2026-12-14 is a Monday.
const MON = dayOf('2026-12-14');
const ppl = (weeks: number): ShiftSlot<string>[] =>
  Array.from({ length: weeks }, (_, i) => [
    { week: i + 1, day: 1, routineId: 'push', name: 'Push' },
    { week: i + 1, day: 3, routineId: 'pull', name: 'Pull' },
    { week: i + 1, day: 5, routineId: 'legs', name: 'Legs' },
  ]).flat();
const MUSCLES: Record<string, string[]> = { push: ['chest', 'shoulders'], pull: ['back'], legs: ['quads'], fb: ['chest', 'back', 'quads'] };
const muscles = (id: string) => MUSCLES[id];
const at = (cal: ReturnType<typeof planCalendar<string>>, name: string, week?: number) =>
  cal.sessions.find((s) => s.name === name && (week === undefined || s.week === week))!;

describe('day numbers', () => {
  it('round-trips dates and weekdays', () => {
    expect(ymdOfDay(MON)).toBe('2026-12-14');
    expect(weekdayOfDay(MON)).toBe(1);
    expect(weekdayOfDay(MON + 6)).toBe(7);
  });
});

describe('planCalendar: this week', () => {
  it('keeps every session on its day when nothing is missed', () => {
    const cal = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [], today: MON, muscles });
    expect(cal.week).toBe(1);
    expect(at(cal, 'Push', 1)).toMatchObject({ date: MON, status: 'today', movedFrom: null });
    expect(at(cal, 'Legs', 1)).toMatchObject({ date: MON + 4, status: 'upcoming' });
  });

  it('moves a missed session to today and pushes the rest in order', () => {
    // Missed Monday's Push; it's Tuesday.
    const cal = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [], today: MON + 1, muscles });
    expect(at(cal, 'Push', 1)).toMatchObject({ date: MON + 1, status: 'today', movedFrom: MON });
    // Pull stays Wednesday (no shared muscles with Push), Legs stays Friday.
    expect(at(cal, 'Pull', 1)).toMatchObject({ date: MON + 2, movedFrom: null });
    expect(at(cal, 'Legs', 1)).toMatchObject({ date: MON + 4, movedFrom: null });
  });

  it('never puts a moved session the day after the same muscles', () => {
    const fb: ShiftSlot<string>[] = [1, 3, 5].map((day) => ({ week: 1, day, routineId: 'fb', name: `FB${day}` }));
    const cal = planCalendar({ startDay: MON, weeks: 1, slots: fb, workouts: [], today: MON + 1, muscles });
    expect(at(cal, 'FB1').date).toBe(MON + 1); // Tue
    expect(at(cal, 'FB3').date).toBe(MON + 3); // Thu, not Wed right after
    expect(at(cal, 'FB5').date).toBe(MON + 5); // Sat
  });

  it("drops what can't fit instead of stacking", () => {
    const six: ShiftSlot<string>[] = [1, 2, 3, 4, 5, 6].map((day) => ({ week: 1, day, routineId: `r${day}`, name: `D${day}` }));
    // Missed Mon and Tue; it's Wednesday: 6 sessions, 5 days left.
    const cal = planCalendar({ startDay: MON, weeks: 1, slots: six, workouts: [], today: MON + 2 });
    expect(cal.sessions.map((s) => s.date)).toEqual([MON + 2, MON + 3, MON + 4, MON + 5, MON + 6, null]);
    expect(at(cal, 'D6').status).toBe('wont_fit');
    expect(cal.sessions.filter((s) => s.date !== null).length).toBe(5);
  });

  it('matches by routine first, so doing Pull early counts as Pull', () => {
    const cal = planCalendar({
      startDay: MON,
      weeks: 1,
      slots: ppl(1),
      workouts: [{ day: MON, routineId: 'pull', name: 'Pull' }],
      today: MON + 1,
      muscles,
    });
    expect(at(cal, 'Pull')).toMatchObject({ status: 'done', date: MON, movedFrom: MON + 2 });
    expect(at(cal, 'Push')).toMatchObject({ status: 'today', date: MON + 1, movedFrom: MON });
  });

  it('counts any workout on a planned day for that day', () => {
    const cal = planCalendar({ startDay: MON, weeks: 1, slots: ppl(1), workouts: [{ day: MON, routineId: null }], today: MON + 1 });
    expect(at(cal, 'Push').status).toBe('done');
    expect(cal.extra).toBe(0);
  });

  it('a workout on a free day without a plan routine is extra', () => {
    const cal = planCalendar({ startDay: MON, weeks: 1, slots: ppl(1), workouts: [{ day: MON + 1, routineId: 'arms' }], today: MON + 2 });
    expect(cal.extra).toBe(1);
    // Missed Push takes today (Wed); Pull slides to Thursday: order kept.
    expect(at(cal, 'Push')).toMatchObject({ status: 'today', date: MON + 2 });
    expect(at(cal, 'Pull')).toMatchObject({ date: MON + 3, movedFrom: MON + 2 });
  });

  it('a trained day is taken', () => {
    // Trained something else today (extra); missed Push moves past today.
    const cal = planCalendar({ startDay: MON, weeks: 1, slots: ppl(1), workouts: [{ day: MON + 1, routineId: 'arms' }], today: MON + 1, muscles });
    expect(at(cal, 'Push').date).toBe(MON + 2);
    expect(at(cal, 'Pull').date).toBe(MON + 3);
  });
});

describe('planCalendar: skips and not today', () => {
  it('skip frees the slot; not today moves it to tomorrow', () => {
    const key = `${ymdOfDay(MON)}#0`;
    const skipped = planCalendar({ startDay: MON, weeks: 1, slots: ppl(1), workouts: [], today: MON, adjust: withSkip(NO_ADJUSTMENTS, key, MON) });
    expect(at(skipped, 'Push')).toMatchObject({ status: 'skipped', date: null });
    expect(todaySession(skipped, MON)).toBeNull();

    const later = planCalendar({ startDay: MON, weeks: 1, slots: ppl(1), workouts: [], today: MON, adjust: withPostpone(NO_ADJUSTMENTS, key, MON), muscles });
    expect(at(later, 'Push')).toMatchObject({ date: MON + 1, movedFrom: MON, status: 'upcoming' });
    expect(at(later, 'Pull').date).toBe(MON + 2);

    const back = withRestore(withSkip(NO_ADJUSTMENTS, key, MON), key, MON);
    expect(back.skips).toEqual([]);
  });

  it('sanitizes stored adjustments', () => {
    expect(sanitizeAdjustments('{"skips":["2026-12-14#0","bad"],"postpones":[{"key":"2026-12-14#1","to":"2026-12-15"},{"key":"x"}],"keepDates":true}')).toEqual({
      v: 1,
      skips: ['2026-12-14#0'],
      postpones: [{ key: '2026-12-14#1', to: '2026-12-15' }],
      keepDates: true,
    });
    expect(sanitizeAdjustments('nope')).toEqual(NO_ADJUSTMENTS);
  });
});

describe('planCalendar: pauses', () => {
  it('a whole missed week pauses the plan and moves the end', () => {
    // Week 1 done, nothing in calendar week 2; now in calendar week 3.
    const cal = planCalendar({
      startDay: MON,
      weeks: 4,
      slots: ppl(4),
      workouts: [{ day: MON, routineId: 'push' }, { day: MON + 2, routineId: 'pull' }, { day: MON + 4, routineId: 'legs' }],
      today: MON + 14,
    });
    expect(cal.pauses).toEqual([MON + 7]);
    expect(cal.week).toBe(2);
    expect(cal.weekStart).toBe(MON + 14);
    expect(cal.endsOn).toBe(MON + 5 * 7 - 1);
    expect(cal.away).toBe(1);
  });

  it('keep dates turns pausing off', () => {
    const cal = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [], today: MON + 14, adjust: { ...NO_ADJUSTMENTS, keepDates: true } });
    expect(cal.pauses).toEqual([]);
    expect(cal.week).toBe(3);
    expect(cal.sessions.filter((s) => s.status === 'missed').length).toBe(6);
  });

  it('offers pick up / restart after two weeks away, lighter after four', () => {
    const two = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [{ day: MON, routineId: 'push' }], today: MON + 21 });
    expect(two.away).toBe(2);
    expect(awayOffer(two)).toMatchObject({ weeks: 2, lighter: false });
    const five = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [{ day: MON, routineId: 'push' }], today: MON + 42 });
    expect(awayOffer(five)).toMatchObject({ weeks: 5, lighter: true });
    // Training again this week clears it.
    const back = planCalendar({ startDay: MON, weeks: 4, slots: ppl(4), workouts: [{ day: MON, routineId: 'push' }, { day: MON + 21, routineId: 'push' }], today: MON + 21 });
    expect(back.away).toBe(0);
  });

  it('finishes after the last plan week, pauses included', () => {
    const all = Array.from({ length: 2 }, (_, w) => [0, 2, 4].map((o) => ({ day: MON + w * 7 + o, routineId: null }))).flat();
    expect(planCalendar({ startDay: MON, weeks: 2, slots: ppl(2), workouts: all, today: MON + 14 }).finished).toBe(true);
    expect(planCalendar({ startDay: MON, weeks: 2, slots: ppl(2), workouts: all, today: MON + 13 }).finished).toBe(false);
  });
});

describe('planCalendar: a chosen start day', () => {
  it('before the start nothing is due and weeks follow the start day', () => {
    const wed = MON + 2;
    const cal = planCalendar({ startDay: wed, weeks: 2, slots: ppl(2), workouts: [], today: MON });
    expect(cal.started).toBe(false);
    expect(cal.week).toBe(1);
    // Week runs Wed..Tue: Pull (Wed), Legs (Fri), Push (Mon).
    expect(cal.sessions.filter((s) => s.week === 1).map((s) => s.name)).toEqual(['Pull', 'Legs', 'Push']);
    expect(cal.sessions[0]!.date).toBe(wed);
  });

  it('next workout suggests from history until the start, then follows the plan', () => {
    const base = {
      today: { day: MON, weekdayMon1: 1 },
      recent: [{ routineId: 'arms', startedAt: 0 }],
      fallbackRoutineId: null,
      now: 0,
    };
    const program = { name: 'PPL', weeks: 2, startedDay: MON + 7, slots: ppl(2), workouts: [] };
    const before = pickNextWorkout<string>({ ...base, program });
    expect(before).toMatchObject({ source: 'suggested', routineId: 'arms', program: { startsOn: '2026-12-21' } });
    const missed = pickNextWorkout<string>({ ...base, today: { day: MON + 8, weekdayMon1: 2 }, program });
    expect(missed).toMatchObject({ source: 'program', routineId: 'push', program: { movedFrom: '2026-12-21' } });
  });
});
