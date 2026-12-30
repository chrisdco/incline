/**
 * Different crowds, same engine (PLANS.md §7): builder presets for people
 * starting out, short on time or coming back, the comeback load rule, and
 * what to offer when a plan ends. Pure; app, web, MCP and Ask share it.
 */
import { KG_PER_LB, type Unit } from '../mcp/tools';
import type { StepRule } from '../coaching/load-step';
import type { PlanExperience } from './rules';
import type { PlanReport } from './plan-report';

export type CrowdId = 'beginner' | 'time_poor' | 'returning';

export interface CrowdPreset {
  id: CrowdId;
  label: string;
  /** One line under the label, in the person's words. */
  blurb: string;
  weeks: number;
  days: number;
  minutes: number;
  /** Set only where the crowd implies it (a beginner plan is a beginner plan). */
  experience?: PlanExperience;
  /** Sent to the builder as the intent when the person types none. */
  intent: string;
}

export const CROWD_PRESETS: readonly CrowdPreset[] = [
  {
    id: 'beginner',
    label: 'Just starting',
    blurb: '3 full-body days, learn the main lifts',
    weeks: 4,
    days: 3,
    minutes: 45,
    experience: 'beginner',
    intent: 'New to lifting: full-body days, the main lifts done well, simple progressions',
  },
  {
    id: 'time_poor',
    label: 'Short on time',
    blurb: '2 days, 30 minutes each',
    weeks: 4,
    days: 2,
    minutes: 30,
    intent: 'Short on time: two 30-minute sessions a week, big compound lifts first',
  },
  {
    id: 'returning',
    label: 'Coming back',
    blurb: 'Ease back in after a break',
    weeks: 4,
    days: 3,
    minutes: 45,
    intent: 'Coming back after a break: ease in with moderate volume, build back up',
  },
];

export function crowdPreset(id: string | null | undefined): CrowdPreset | null {
  return CROWD_PRESETS.find((c) => c.id === id) ?? null;
}

/**
 * Comeback loads (Bosquet 2013, A): strength holds for about 4 weeks off,
 * then drops. A lift not done for 4+ weeks starts ~10% under its last weight.
 */
export const COMEBACK_RULES = { version: 1, gapDays: 28, factor: 0.9 } as const;

const DAY = 86_400_000;

/**
 * Round down to a loadable step of the unit on the plates: 2.5 kg from 20 kg
 * up, else 0.5 kg; 5 lb from 45 lb up, else 1 lb. `rule` is the lift's own
 * steps (load-step.ts).
 */
export function roundLoadDown(kg: number, unit: Unit = 'metric', rule?: StepRule): number {
  const perUnit = unit === 'imperial' ? KG_PER_LB : 1;
  const [bar, plates, small] = unit === 'imperial' ? [45, 5, 1] : [20, 2.5, 0.5];
  const shown = kg / perUnit;
  const r = typeof rule === 'number' ? { increment: rule } : rule ?? {};
  // The person's own step holds at every weight; a gym's plates only from the bar up.
  const own = 'source' in r && r.source === 'own';
  const step =
    r.light && shown <= r.light.upTo + 1e-6 ? r.light.step : own || shown >= bar - 1e-6 ? (r.increment != null && r.increment > 0 ? r.increment : plates) : small;
  return Math.floor(shown / step + 1e-6) * step * perUnit;
}

/** The weight to start from, given the last weight and when it was lifted. */
export function comebackLoad(
  weightKg: number,
  lastAt: number | null,
  now: number,
  unit: Unit = 'metric',
  rule?: StepRule,
): { weightKg: number; lighter: boolean } {
  if (!(weightKg > 0) || lastAt === null || now - lastAt < COMEBACK_RULES.gapDays * DAY) return { weightKg, lighter: false };
  const w = roundLoadDown(weightKg * COMEBACK_RULES.factor, unit, rule);
  return w > 0 && w < weightKg ? { weightKg: w, lighter: true } : { weightKg, lighter: false };
}

/** What to offer when a plan ends (the final report). */
export interface NextPlanOffer {
  /** Fewer, shorter sessions fit better: the time-poor preset, or none. */
  crowd: CrowdId | null;
  text: string;
}

export const NEXT_PLAN_RULES = { version: 1, lowAdherence: 0.5 } as const;

export function nextPlanOffer(report: Pick<PlanReport, 'final' | 'adherence' | 'lifts'>): NextPlanOffer | null {
  if (!report.final) return null;
  const { done, due } = report.adherence;
  const rate = due > 0 ? done / due : 0;
  if (due > 0 && rate < NEXT_PLAN_RULES.lowAdherence) {
    return { crowd: 'time_poor', text: `${done} of ${due} sessions done. A plan with fewer, shorter sessions may fit your weeks better.` };
  }
  const up = report.lifts.filter((l) => l.changeKg !== null && l.changeKg > 0).length;
  return {
    crowd: null,
    text: up ? `Run it again to keep building on it, or start a new plan.` : `Run it again, or start a new plan with different lifts.`,
  };
}

/** Tool output (MCP, Ask). */
export function shapeNextPlanOffer(o: NextPlanOffer | null) {
  return o ? { suggested_preset: o.crowd ? crowdPreset(o.crowd)?.label ?? null : null, text: o.text } : null;
}
