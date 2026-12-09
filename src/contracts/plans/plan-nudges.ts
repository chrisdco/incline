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

export function planNudges(input: PlanNudgeInput): PlanNudge[] {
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
