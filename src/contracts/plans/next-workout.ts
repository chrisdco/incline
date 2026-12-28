import { nextSession, planCalendar, todaySession, ymdOfDay, type PlanAdjustments } from './plan-shift';

/**
 * What to train next, one rule for every surface: the app's Home "Today"
 * card, the web dashboard, get_training_summary (Claude via MCP, web Ask) and
 * the app's Ask. An active plan's session for today wins (plan-shift: a
 * missed session moves to the next open day, a missed week pauses the plan);
 * no session today is a rest day; otherwise the routine that comes next in your
 * own order (suggestRoutine), else your first routine. Pure: callers load rows and the local calendar day.
 */

const DAY = 86_400_000;
const RECENT_WINDOW = 30 * DAY;
const ROTATION_WINDOW = 14 * DAY;

/** Days since the epoch for a local calendar date (YYYY-MM-DD). */
export function dayNumberOf(ymd: string): number {
  return Math.floor(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / DAY);
}

/**
 * Program week (1-based) for today from the activation day, held at the last
 * week once the plan is over (plans end, PLANS.md §2; see planIsFinished).
 */
export function programWeek(startedDay: number, todayDay: number, weeks: number): number {
  const elapsed = Math.max(0, todayDay - startedDay);
  return Math.min(Math.max(1, weeks), Math.floor(elapsed / 7) + 1);
}

/** True from the day after the plan's last day. "Run it again" re-activates it. */
export function planIsFinished(startedDay: number, todayDay: number, weeks: number): boolean {
  return todayDay - startedDay >= Math.max(1, weeks) * 7;
}

export interface ProgramSlot<Id> {
  week: number;
  /** Mon = 1 .. Sun = 7. */
  day: number;
  /** Null when the slot's routine can't be resolved here (e.g. a bundled template on the web). */
  routineId: Id | null;
}

export interface NextWorkoutInput<Id> {
  program: {
    name: string;
    weeks: number;
    startedDay: number;
    slots: readonly ProgramSlot<Id>[];
    /** Finished workouts since the plan started (day numbers), for shifting (plan-shift). */
    workouts?: readonly { day: number; routineId: Id | null }[];
    adjust?: PlanAdjustments | null;
    muscles?: (routineId: Id) => readonly string[] | undefined;
  } | null;
  today: { day: number; weekdayMon1: number };
  /** Finished workouts that came from a routine, newest first. */
  recent: readonly { routineId: Id; startedAt: number }[];
  /** First routine by the surface's own order, when nothing else applies. */
  fallbackRoutineId: Id | null;
  now: number;
  alive?: (id: Id) => boolean;
}

export interface NextWorkoutPick<Id> {
  source: 'program' | 'suggested';
  program: {
    name: string;
    week: number;
    day: number;
    finished?: boolean;
    /** The plan starts on a later day (YYYY-MM-DD). */
    startsOn?: string;
    /** Today's session was planned for another day (YYYY-MM-DD). */
    movedFrom?: string;
    /** Weeks away in a row (2+ offers pick up / restart). */
    away?: number;
  } | null;
  /** Nothing left to do today: a rest day, or today's session is done. */
  restDay: boolean;
  /** Set with restDay when today's session is what was done. */
  doneToday?: boolean;
  routineId: Id | null;
  /** With restDay: the plan's next session. */
  upNext?: { routineId: Id | null; inDays: number };
}

/** Home's words when nothing is left today. The same in the app and on the web. */
export function restDayCopy(doneToday: boolean, next: { name: string; inDays: number; weekday: string } | null): { title: string; line: string } {
  const when = next && (next.inDays <= 1 ? 'tomorrow' : next.inDays < 7 ? `on ${next.weekday}` : `in ${next.inDays} days`);
  return {
    title: doneToday ? 'Done for today' : 'Rest day',
    line: next ? `${next.name} is next, ${when}.` : 'Nothing else is planned.',
  };
}

/**
 * Follows the person's own order: what they trained after this routine the time
 * before. A, B, A gives B. Not repeated yet: the one of the last two weeks that
 * has waited longest, so A, B gives A. Only one routine: that one again.
 * Nothing in 30 days: the last one ever, else the fallback. `alive` drops
 * routines deleted since they were trained (callers that can't tell pass none).
 */
export function suggestRoutine<Id>(
  recent: readonly { routineId: Id; startedAt: number }[],
  now: number,
  fallback: Id | null,
  alive: (id: Id) => boolean = () => true,
): Id | null {
  const left = recent.filter((r) => alive(r.routineId));
  const lately = left.filter((r) => r.startedAt >= now - RECENT_WINDOW);
  if (lately.length === 0) return left[0]?.routineId ?? fallback;
  const last = lately[0].routineId;
  const before = lately.findIndex((r, i) => i > 0 && r.routineId === last);
  if (before > 0) return lately[before - 1].routineId;
  const waiting = lately.filter((r, i) => r.startedAt >= now - ROTATION_WINDOW && lately.findIndex((o) => o.routineId === r.routineId) === i);
  return waiting.at(-1)?.routineId ?? last;
}

export function pickNextWorkout<Id>(input: NextWorkoutInput<Id>): NextWorkoutPick<Id> {
  const p = input.program;
  const suggest = () => suggestRoutine(input.recent, input.now, input.fallbackRoutineId, input.alive);
  if (p && p.weeks >= 1) {
    const cal = planCalendar<Id>({
      startDay: p.startedDay,
      weeks: p.weeks,
      slots: p.slots.map((s) => ({ ...s, name: null })),
      workouts: p.workouts ?? [],
      today: input.today.day,
      adjust: p.adjust,
      muscles: p.muscles,
    });
    const program = { name: p.name, week: cal.week, day: input.today.weekdayMon1 };
    if (!cal.started) {
      // Not started yet: train as usual until the start day.
      return { source: 'suggested', program: { ...program, startsOn: ymdOfDay(p.startedDay) }, restDay: false, routineId: suggest() };
    }
    if (cal.finished) {
      // A finished plan schedules nothing; suggest from history and say so.
      return { source: 'suggested', program: { ...program, finished: true }, restDay: false, routineId: suggest() };
    }
    const away = cal.away >= 2 && !cal.pickedUp ? { away: cal.away } : {};
    const s = todaySession(cal, input.today.day);
    if (!s || s.status === 'done') {
      const n = nextSession(cal, input.today.day);
      return {
        source: 'program',
        program: { ...program, ...away },
        restDay: true,
        ...(s ? { doneToday: true } : {}),
        routineId: null,
        ...(n ? { upNext: { routineId: n.routineIds[0] ?? null, inDays: n.date! - input.today.day } } : {}),
      };
    }
    const moved = s.movedFrom !== null ? { movedFrom: ymdOfDay(s.movedFrom) } : {};
    const routineId = s.routineIds[0] ?? suggest();
    return { source: 'program', program: { ...program, ...moved, ...away }, restDay: false, routineId };
  }
  return { source: 'suggested', program: null, restDay: false, routineId: suggest() };
}

/** The tool-output shape (MCP get_training_summary and Ask), snake_case like the other tools. */
export function shapeNextWorkout(pick: NextWorkoutPick<string | number>, routine: { id: string | number; name: string } | null) {
  return {
    source: pick.source,
    program: pick.program
      ? {
          name: pick.program.name,
          week: pick.program.week,
          weekday: pick.program.day,
          finished: pick.program.finished || undefined,
          starts_on: pick.program.startsOn,
          moved_from: pick.program.movedFrom,
          weeks_away: pick.program.away,
        }
      : null,
    rest_day: pick.restDay,
    routine: pick.restDay || !routine ? null : { id: String(routine.id), name: routine.name },
    note: pick.program?.startsOn
      ? `The active plan starts on ${pick.program.startsOn}; until then, suggesting from recent training.`
      : pick.restDay
      ? "The active plan has no session left for today (rest day, or today's is done). Missed sessions move to the next open day."
      : pick.program?.finished
        ? 'The active plan is finished; suggesting from recent training. The user can run it again or pick a new plan.'
        : pick.source === 'program'
        ? pick.program?.movedFrom
          ? `Today's session in the active plan, moved from ${pick.program.movedFrom} because that day was missed.`
          : "Today's session in the active plan."
        : 'Suggested: the routine that usually follows the last one, from recent training.',
  };
}
