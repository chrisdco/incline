/**
 * What to train next, one rule for every surface: the app's Home "Today"
 * card, the web dashboard, get_training_summary (Claude via MCP, web Ask) and
 * the app's Ask. An active program's slot for today wins (the week cycles from
 * the activation day, Mon = 1); no slot today is a rest day; otherwise the
 * routine you last finished, else your most-used routine in the last 30 days,
 * else your first routine. Pure: callers load rows and the local calendar day.
 */

const DAY = 86_400_000;
const FREQUENT_WINDOW = 30 * DAY;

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
  program: { name: string; weeks: number; startedDay: number; slots: readonly ProgramSlot<Id>[] } | null;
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
  program: { name: string; week: number; day: number; finished?: boolean } | null;
  restDay: boolean;
  routineId: Id | null;
}

/**
 * Last finished, else most used in 30 days, else the fallback. `alive` drops
 * routines deleted since they were trained (callers that can't tell pass none).
 */
export function suggestRoutine<Id>(
  recent: readonly { routineId: Id; startedAt: number }[],
  now: number,
  fallback: Id | null,
  alive: (id: Id) => boolean = () => true,
): Id | null {
  const last = recent[0]?.routineId;
  if (last !== undefined && alive(last)) return last;
  const counts = new Map<Id, number>();
  for (const r of recent) if (r.startedAt >= now - FREQUENT_WINDOW && alive(r.routineId)) counts.set(r.routineId, (counts.get(r.routineId) ?? 0) + 1);
  let best: Id | null = null;
  let bestCount = 0;
  for (const [id, c] of counts) if (c > bestCount) [best, bestCount] = [id, c];
  return best ?? fallback;
}

export function pickNextWorkout<Id>(input: NextWorkoutInput<Id>): NextWorkoutPick<Id> {
  const p = input.program;
  if (p && p.weeks >= 1) {
    const week = programWeek(p.startedDay, input.today.day, p.weeks);
    if (planIsFinished(p.startedDay, input.today.day, p.weeks)) {
      // A finished plan schedules nothing; suggest from history and say so.
      return {
        source: 'suggested',
        program: { name: p.name, week, day: input.today.weekdayMon1, finished: true },
        restDay: false,
        routineId: suggestRoutine(input.recent, input.now, input.fallbackRoutineId, input.alive),
      };
    }
    const slot = p.slots.find((s) => s.week === week && s.day === input.today.weekdayMon1);
    const program = { name: p.name, week, day: input.today.weekdayMon1 };
    if (!slot) return { source: 'program', program, restDay: true, routineId: null };
    if (slot.routineId !== null) return { source: 'program', program, restDay: false, routineId: slot.routineId };
    return { source: 'program', program, restDay: false, routineId: suggestRoutine(input.recent, input.now, input.fallbackRoutineId, input.alive) };
  }
  return { source: 'suggested', program: null, restDay: false, routineId: suggestRoutine(input.recent, input.now, input.fallbackRoutineId, input.alive) };
}

/** The tool-output shape (MCP get_training_summary and Ask), snake_case like the other tools. */
export function shapeNextWorkout(pick: NextWorkoutPick<string | number>, routine: { id: string | number; name: string } | null) {
  return {
    source: pick.source,
    program: pick.program
      ? { name: pick.program.name, week: pick.program.week, weekday: pick.program.day, finished: pick.program.finished || undefined }
      : null,
    rest_day: pick.restDay,
    routine: pick.restDay || !routine ? null : { id: String(routine.id), name: routine.name },
    note: pick.restDay
      ? "The active program has no workout today."
      : pick.program?.finished
        ? 'The active plan is finished; suggesting from recent training. The user can run it again or pick a new plan.'
        : pick.source === 'program'
        ? "Today's slot in the active program."
        : 'Suggested: the routine last finished, else the most used this month, else the first.',
  };
}
