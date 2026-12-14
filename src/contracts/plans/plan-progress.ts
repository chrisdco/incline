/**
 * Plan progress for the active program: which sessions were done, missed,
 * moved or skipped, the streak, pauses, and whether the plan is finished.
 * Pure and derived from logged workouts through the shifting calendar
 * (plan-shift.ts), so there is nothing extra to store beyond what a person
 * decided (skips, "not today", keep dates).
 *
 * Dates here are local-midnight ms (the server's local clock is UTC, so web
 * and MCP get UTC days from the same code).
 */
import { localDay, localMidnight, planCalendar, weekdayOfDay, type PlanAdjustments, type PlanCalendar, type SessionStatus } from './plan-shift';

export type PlanDayStatus = SessionStatus;

export interface PlanDay {
  /** Local midnight of the day it's on now (its planned day when skipped or it won't fit). */
  date: number;
  week: number;
  /** 1 = Monday, of `date`. */
  day: number;
  status: PlanDayStatus;
  /** "<week start>#<index>", for skip / not today. */
  key: string;
  /** Local midnight of the planned day, when it runs on another day. */
  movedFrom: number | null;
  /** The routine(s) planned, joined. */
  planned: string | null;
  /** What was logged, when done. */
  did: string | null;
}

export interface PlanProgress {
  /** Current week, 1-based; equals totalWeeks once finished. */
  week: number;
  totalWeeks: number;
  /** False until the start day (a plan can start on a chosen later day). */
  started: boolean;
  /** Local midnight of the plan's first day. */
  startsOn: number;
  /** First day of the current plan week. */
  weekStart: number;
  /** Last day of the plan, pauses included. */
  endsOn: number;
  /** Sessions in order. */
  days: PlanDay[];
  done: number;
  scheduled: number;
  /** Sessions due so far: past weeks, and this week's up to today. */
  due: number;
  /** Sessions done in a row, counting back from the latest due one. Skips don't break it; a paused week does. */
  streak: number;
  bestStreak: number;
  /** Workouts that didn't count toward a session (they still count, just not toward the plan). */
  extra: number;
  /** Sessions that ran on another day than planned. */
  moved: number;
  skipped: number;
  /** First day of each paused week. */
  pauses: number[];
  /** Paused weeks in a row right before this one (2+ offers pick up / restart). */
  away: number;
  /** Local midnight of the first paused week in that run; null when not away. */
  awaySince: number | null;
  /** The person chose to pick up after this run (the offer stays hidden). */
  pickedUp: boolean;
  /** Keep dates: a missed week doesn't pause the plan. */
  keepDates: boolean;
  finished: boolean;
}

/** Local midnight `n` days after `ms`; calendar math, so DST shifts are safe. */
export function addDays(ms: number, n: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

export interface PlanProgressInput<Id = string | number> {
  startedAt: number;
  weeks: number;
  schedule: readonly { week: number; day: number; routineId?: Id | null; name?: string | null }[];
  /** Finished workouts: start times, or with their routine and name for matching. */
  workouts: readonly (number | { startedAt: number; routineId?: Id | null; name?: string | null })[];
  now: number;
  adjust?: PlanAdjustments | null;
  muscles?: (routineId: Id) => readonly string[] | undefined;
}

export function planProgress<Id = string | number>(input: PlanProgressInput<Id>): PlanProgress & { calendar: PlanCalendar<Id> } {
  const today = localDay(input.now);
  const calendar = planCalendar<Id>({
    startDay: localDay(input.startedAt),
    weeks: input.weeks,
    slots: input.schedule.map((s) => ({ week: s.week, day: s.day, routineId: s.routineId ?? null, name: s.name ?? null })),
    workouts: input.workouts.map((w) =>
      typeof w === 'number' ? { day: localDay(w), routineId: null } : { day: localDay(w.startedAt), routineId: w.routineId ?? null, name: w.name ?? null },
    ),
    today,
    adjust: input.adjust,
    muscles: input.muscles,
  });

  const days: PlanDay[] = calendar.sessions.map((s) => {
    const on = s.date ?? s.home;
    return {
      date: localMidnight(on),
      week: s.week,
      day: weekdayOfDay(on),
      status: s.status,
      key: s.key,
      movedFrom: s.movedFrom === null ? null : localMidnight(s.movedFrom),
      planned: s.name,
      did: s.did,
    };
  });

  // Streak in calendar order; a paused week resets it like a missed session.
  const events = [
    ...calendar.sessions.filter((s) => (s.date ?? s.home) <= today).map((s) => ({ at: s.date ?? s.home, status: s.status })),
    ...calendar.pauses.map((p) => ({ at: p + 6, status: 'missed' as const })),
  ].sort((a, b) => a.at - b.at);
  let streak = 0;
  let bestStreak = 0;
  for (const e of events) {
    if (e.status === 'done') bestStreak = Math.max(bestStreak, ++streak);
    else if (e.status === 'missed') streak = 0;
  }

  const isDue = (s: (typeof calendar.sessions)[number]) =>
    s.status === 'done' || s.status === 'missed' || s.status === 'today' || (s.status === 'skipped' && s.home <= today);
  return {
    week: calendar.week,
    totalWeeks: calendar.totalWeeks,
    started: calendar.started,
    startsOn: localMidnight(localDay(input.startedAt)),
    weekStart: localMidnight(calendar.weekStart),
    endsOn: localMidnight(calendar.endsOn),
    days,
    done: calendar.sessions.filter((s) => s.status === 'done').length,
    scheduled: calendar.sessions.length,
    due: calendar.sessions.filter(isDue).length,
    streak,
    bestStreak,
    extra: calendar.extra,
    moved: calendar.sessions.filter((s) => s.movedFrom !== null).length,
    skipped: calendar.sessions.filter((s) => s.status === 'skipped').length,
    pauses: calendar.pauses.map(localMidnight),
    away: calendar.away,
    awaySince: calendar.awaySince === null ? null : localMidnight(calendar.awaySince),
    pickedUp: calendar.pickedUp,
    keepDates: input.adjust?.keepDates === true,
    finished: calendar.finished,
    calendar,
  };
}
