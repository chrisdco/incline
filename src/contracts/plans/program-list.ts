/**
 * The user's programs as Claude (MCP list_programs) and Ask read them. One
 * shape for both surfaces: weeks, whether it's the active one (and which week
 * today falls in), and the schedule as one line per week, with identical
 * consecutive weeks folded ("Weeks 1-4") so a 16-week block stays short.
 */
import { planIsFinished, programWeek } from './next-workout';
import { shapePlanOverview, type PlanOverview } from './plan-overview';
import type { BodyTrend } from './arcs';
import { shapePlanGoal, type BodyGoal, type KeyLift, type KeyLiftProgress, type PlanGoal } from './plan-goal';

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface ProgramListInput {
  id: string;
  name: string;
  description: string | null;
  weeks: number;
  /** Day number (dayNumberOf) the program was started, when it's the active one. */
  activeSinceDay: number | null;
  /** `name` null: a bundled workout this surface can't name. */
  slots: { week: number; day: number; sortOrder: number; name: string | null }[];
  /** The active plan's overview (phases, this week, adherence, sets vs band), when the surface computed it. */
  overview?: PlanOverview | null;
  goal?: PlanGoal | null;
  bodyGoal?: BodyGoal | null;
  /** Progress for the active plan; plain lifts (targets only) for the others. */
  keyLifts?: readonly (KeyLift | KeyLiftProgress)[];
  /** Daily steps habit (arcs). */
  stepsGoal?: number | null;
  /** Active plan with a body goal: the weigh-in trend. */
  bodyTrend?: BodyTrend | null;
}

export function scheduleLines(weeks: number, slots: ProgramListInput['slots']): string[] {
  const perWeek: string[] = [];
  for (let w = 1; w <= weeks; w++) {
    const days = slots
      .filter((s) => s.week === w)
      .sort((a, b) => a.day - b.day || a.sortOrder - b.sortOrder)
      .map((s) => `${WEEKDAY[s.day - 1] ?? s.day} ${s.name ?? 'bundled workout'}`);
    perWeek.push(days.length ? days.join(', ') : 'rest');
  }
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i <= perWeek.length; i++) {
    if (i < perWeek.length && perWeek[i] === perWeek[start]) continue;
    const label = i - start === 1 ? `Week ${start + 1}` : `Weeks ${start + 1}-${i}`;
    out.push(`${label}: ${perWeek[start]}`);
    start = i;
  }
  return out;
}

export function shapeProgramList(programs: readonly ProgramListInput[], todayDay: number) {
  return {
    programs: programs.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description || undefined,
      weeks: p.weeks,
      active: p.activeSinceDay !== null || undefined,
      current_week: p.activeSinceDay !== null ? p.overview?.week ?? programWeek(p.activeSinceDay, todayDay, p.weeks) : undefined,
      finished: p.activeSinceDay !== null && (p.overview ? p.overview.finished : planIsFinished(p.activeSinceDay, todayDay, p.weeks)) ? true : undefined,
      schedule: scheduleLines(p.weeks, p.slots),
      plan: p.overview ? shapePlanOverview(p.overview) : undefined,
      goal: shapePlanGoal(p.goal ?? null, p.bodyGoal ?? null, p.keyLifts ?? [], { stepsGoal: p.stepsGoal ?? null, bodyTrend: p.bodyTrend ?? null }),
    })),
    note: "The user calls these plans. Only the user's own plans; bundled ones from the app aren't listed. Days are Mon-Sun. The active plan carries `plan`: its phase, this week day by day, adherence and sets per muscle vs the target band; lead with its headline. `goal` carries the plan's goal and key lifts; for the active plan each lift has a status (ahead, on_track, behind, reached, no_target, no_data) against a straight line from its start to the target e1RM by the plan's end. `goal.body_trend` (active plan with a body goal) is the weigh-in trend vs the goal's weekly range; `goal.steps_goal` is a daily walk habit (steps live on the phone, not here). A finished plan schedules nothing until the user runs it again.",
  };
}
