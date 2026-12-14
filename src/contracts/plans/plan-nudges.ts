/**
 * Plan reminders (PLANS.md §12, `plans-nudges`): which local notifications an
 * active plan schedules for the days ahead. Pure; the app schedules them.
 *
 * Rules: opt-in; at most one plan notification a day; rest days and finished
 * plans get nothing; the first session of a new phase says so; a Sunday
 * evening check-in opens the plan. Days are local calendar days.
 */
import { PHASE_COPY, planPhases, type PlanPhase } from './plan-overview';

export interface PlanNudgeInput {
  planName: string;
  weeks: number;
  /** Local midnight (ms) of the day the plan started. */
  startDay: number;
  slots: readonly { week: number; day: number; name: string | null }[];
  /** Local time of day for session reminders. */
  hour: number;
  minute: number;
  now: number;
  /** How many days ahead to schedule (the app re-syncs on open). */
  horizonDays?: number;
  /**
   * The shifted calendar (plan-progress `days`): when given, reminders follow
   * it, so moved, skipped and paused sessions remind on the day they now run.
   */
  days?: readonly { date: number; week: number; status: string; planned: string | null; movedFrom: number | null }[];
}

export type PlanNudgeKind = 'session' | 'phase' | 'checkin';

export interface PlanNudge {
  /** Stable per day, so a re-sync replaces rather than stacks. */
  id: string;
  kind: PlanNudgeKind;
  at: number;
  title: string;
  body: string;
}

export const CHECKIN_HOUR = 19;

/** Calendar-safe: the same local wall-clock time `n` days later (DST-proof). */
function dayAt(startDay: number, n: number, hour: number, minute: number): number {
  const d = new Date(startDay);
  d.setDate(d.getDate() + n);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

function ymd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shortWeekday(ms: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(ms).getDay()]!;
}

/** Reminders from the shifted calendar: one a day, on the day each session now runs. */
function nudgesFromDays(input: PlanNudgeInput & { days: NonNullable<PlanNudgeInput['days']> }): PlanNudge[] {
  const weeks = Math.max(1, input.weeks);
  const phases = new Map(planPhases(weeks, input.slots).map((p) => [p.week, p.phase] as const));
  const horizon = input.horizonDays ?? 8;
  const today = new Date(input.now);
  today.setHours(0, 0, 0, 0);
  const dated = input.days.filter((d) => d.date !== null).toSorted((a, b) => a.date - b.date);
  const out: PlanNudge[] = [];
  for (let i = 0; i <= horizon; i++) {
    const midnight = dayAt(today.getTime(), i, 0, 0);
    const date = ymd(dayAt(today.getTime(), i, 12, 0));
    const sessions = dated.filter((d) => d.date === midnight && (d.status === 'today' || d.status === 'upcoming'));
    if (sessions.length) {
      const at = dayAt(today.getTime(), i, input.hour, input.minute);
      if (at <= input.now) continue;
      const week = sessions[0]!.week;
      const phase = phases.get(week) ?? 'build';
      const before = dated.filter((d) => d.date < midnight && d.status !== 'skipped' && d.status !== 'wont_fit').at(-1);
      const phaseStarts = before !== undefined && (phases.get(before.week) ?? 'build') !== phase;
      const names = sessions.map((s) => s.planned ?? 'Workout').join(' + ');
      const moved = sessions[0]!.movedFrom;
      const first = before === undefined && dated[0]?.date === midnight;
      out.push(
        phaseStarts
          ? { id: `plan-${date}`, kind: 'phase', at, title: `${PHASE_COPY[phase].label} week starts`, body: `${names} today. ${PHASE_COPY[phase].hint}` }
          : {
              id: `plan-${date}`,
              kind: 'session',
              at,
              title: names,
              body: first
                ? `${input.planName} starts today · ${PHASE_COPY[phase].label} week 1 of ${weeks}`
                : `${input.planName} · ${PHASE_COPY[phase].label} week ${week} of ${weeks}${moved !== null ? ` · moved from ${shortWeekday(moved)}` : ''}`,
            },
      );
      continue;
    }
    // Sunday with nothing planned: the weekly check-in, while sessions remain after it.
    const later = dated.find((d) => d.date > midnight);
    const current = dated.filter((d) => d.date <= midnight).at(-1);
    if (new Date(midnight).getDay() === 0 && current && later && later.week > current.week) {
      const at = dayAt(today.getTime(), i, CHECKIN_HOUR, 0);
      if (at <= input.now) continue;
      out.push({
        id: `plan-${date}`,
        kind: 'checkin',
        at,
        title: `${input.planName}: week ${current.week} check-in`,
        body: `See how this week went. Next up: ${PHASE_COPY[phases.get(later.week) ?? 'build'].label} week.`,
      });
    }
  }
  return out;
}

export function planNudges(input: PlanNudgeInput): PlanNudge[] {
  if (input.days) return nudgesFromDays({ ...input, days: input.days });
  const weeks = Math.max(1, input.weeks);
  const total = weeks * 7;
  const phases = new Map(planPhases(weeks, input.slots).map((p) => [p.week, p.phase] as const));
  const horizon = input.horizonDays ?? 8;
  const out: PlanNudge[] = [];
  // Days since start for "today" (local calendar), via wall clock.
  const today = new Date(input.now);
  today.setHours(0, 0, 0, 0);
  const startMidnight = new Date(input.startDay);
  startMidnight.setHours(0, 0, 0, 0);
  const todayIdx = Math.round((today.getTime() - startMidnight.getTime()) / 86_400_000);

  let lastPhase: PlanPhase | null = null;
  for (let i = 0; i < total; i++) {
    const week = Math.floor(i / 7) + 1;
    const phase = phases.get(week) ?? 'build';
    const weekday = ((new Date(dayAt(input.startDay, i, 12, 0)).getDay() + 6) % 7) + 1; // Mon=1
    const sessions = input.slots.filter((s) => s.week === week && s.day === weekday);
    const phaseStarts = sessions.length > 0 && lastPhase !== null && phase !== lastPhase;
    if (sessions.length) lastPhase = phase;
    if (i < todayIdx || i > todayIdx + horizon) continue;

    const date = ymd(dayAt(input.startDay, i, 12, 0));
    if (sessions.length) {
      const at = dayAt(input.startDay, i, input.hour, input.minute);
      if (at <= input.now) continue;
      const names = sessions.map((s) => s.name ?? 'Workout').join(' + ');
      out.push(
        phaseStarts
          ? {
              id: `plan-${date}`,
              kind: 'phase',
              at,
              title: `${PHASE_COPY[phase].label} week starts`,
              body: `${names} today. ${PHASE_COPY[phase].hint}`,
            }
          : {
              id: `plan-${date}`,
              kind: 'session',
              at,
              title: names,
              body: `${input.planName} · ${PHASE_COPY[phase].label} week ${week} of ${weeks}`,
            },
      );
      continue;
    }
    // Sunday with no session: the weekly check-in (not in the last week; the plan screen covers the finish).
    const isSunday = weekday === 7;
    if (isSunday && week < weeks) {
      const at = dayAt(input.startDay, i, CHECKIN_HOUR, 0);
      if (at <= input.now) continue;
      const next = phases.get(week + 1) ?? 'build';
      out.push({
        id: `plan-${date}`,
        kind: 'checkin',
        at,
        title: `${input.planName}: week ${week} check-in`,
        body: `See how this week went. Next up: ${PHASE_COPY[next].label} week.`,
      });
    }
  }
  return out;
}
