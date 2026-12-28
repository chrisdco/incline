/**
 * What a plan is for, and whether its key lifts are on track
 * (docs/decisions/PLANS.md §2, §12). Pure: app, web, MCP and Ask all read it.
 *
 * - `goal` picks the headline metric; `body_goal` adds the bodyweight trend.
 * - Key lifts are stored by their stable exercise key (`catalog:<id>` or
 *   `custom:<uuid>`, the same keys sync uses), so every device and the
 *   server resolve the same lift.
 * - On track compares the best e1RM so far against a straight line from the
 *   lift's starting e1RM to its target over the plan's length. Strength gains
 *   are not linear, so there's a tolerance band and "behind" is information,
 *   never a failure.
 */
import { e1rm } from '../coaching/progression';
import { shapeBodyTrend, type BodyTrend } from './arcs';

export const PLAN_GOALS = ['muscle', 'strength', 'general'] as const;
export type PlanGoal = (typeof PLAN_GOALS)[number];

export const BODY_GOALS = ['gain', 'lose', 'maintain'] as const;
export type BodyGoal = (typeof BODY_GOALS)[number];

export const PLAN_GOAL_COPY: Record<PlanGoal, { label: string; headline: string }> = {
  muscle: { label: 'Build muscle', headline: 'Sets per muscle in range' },
  strength: { label: 'Get stronger', headline: 'Key lifts toward target' },
  general: { label: 'Stay consistent', headline: 'Sessions done' },
};

export const BODY_GOAL_COPY: Record<BodyGoal, string> = {
  gain: 'Gaining',
  lose: 'Cutting',
  maintain: 'Maintaining',
};

export const MAX_KEY_LIFTS = 3;

export interface KeyLiftTarget {
  /** Target weight in kg. */
  kg: number;
  /** Reps at that weight; 1 means a single (the target is an e1RM). */
  reps: number;
}

export interface KeyLift {
  /** Stable exercise key: `catalog:<external id>` or `custom:<uuid>`. */
  key: string;
  /** Display name when it was picked, for surfaces that can't resolve the key. */
  name: string;
  target?: KeyLiftTarget;
}

export function isPlanGoal(v: unknown): v is PlanGoal {
  return typeof v === 'string' && (PLAN_GOALS as readonly string[]).includes(v);
}

export function isBodyGoal(v: unknown): v is BodyGoal {
  return typeof v === 'string' && (BODY_GOALS as readonly string[]).includes(v);
}

const KEY = /^(catalog|custom):.+/;

/** Parse stored key lifts (a JSON string or array) into at most three valid entries. */
export function sanitizeKeyLifts(raw: unknown): KeyLift[] {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: KeyLift[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (!item || typeof item !== 'object') continue;
    const { key, name, target } = item as Record<string, unknown>;
    if (typeof key !== 'string' || !KEY.test(key) || seen.has(key)) continue;
    seen.add(key);
    const lift: KeyLift = { key, name: typeof name === 'string' ? name.slice(0, 80) : '' };
    if (target && typeof target === 'object') {
      const { kg, reps } = target as Record<string, unknown>;
      if (typeof kg === 'number' && kg > 0 && kg < 1000 && typeof reps === 'number' && reps >= 1 && reps <= 30) {
        lift.target = { kg: Math.round(kg * 100) / 100, reps: Math.round(reps) };
      }
    }
    out.push(lift);
    if (out.length === MAX_KEY_LIFTS) break;
  }
  return out;
}

export function targetE1rm(t: KeyLiftTarget): number {
  return e1rm(t.kg, t.reps);
}

export type KeyLiftStatus = 'ahead' | 'on_track' | 'behind' | 'reached' | 'no_target' | 'no_data';

export interface KeyLiftProgress {
  key: string;
  name: string;
  target?: KeyLiftTarget;
  status: KeyLiftStatus;
  /** Best e1RM before the plan started (else the first session in it). */
  startE1rm: number | null;
  /** Best e1RM since the plan started. */
  bestE1rm: number | null;
  targetE1rm: number | null;
  /** Where a straight line from start to target says you'd be today. */
  expectedE1rm: number | null;
  /** 0–1 of the way from start to target (clamped). */
  fraction: number | null;
}

/** e1RM within this share of the expected line counts as on track. */
export const ON_TRACK_TOLERANCE = 0.02;

export interface LiftPoint {
  /** ms timestamp of the set (any time in the day). */
  at: number;
  weightKg: number;
  reps: number;
}

/**
 * Progress of one key lift over a plan from `start` (ms) to `end` (ms, the
 * plan's last day) at `now`. `sets` are the lift's working sets, any order.
 */
export function keyLiftProgress(lift: KeyLift, sets: readonly LiftPoint[], start: number, end: number, now: number): KeyLiftProgress {
  let before = 0;
  let firstIn: { at: number; v: number } | null = null;
  let best = 0;
  for (const s of sets) {
    const v = e1rm(s.weightKg, s.reps);
    if (!(v > 0)) continue;
    if (s.at < start) before = Math.max(before, v);
    else if (s.at <= now) {
      best = Math.max(best, v);
      if (!firstIn || s.at < firstIn.at) firstIn = { at: s.at, v };
    }
  }
  const startE1rm = before > 0 ? before : firstIn?.v ?? null;
  const bestE1rm = best > 0 ? best : null;
  const tgt = lift.target ? targetE1rm(lift.target) : null;
  const base = { key: lift.key, name: lift.name, target: lift.target, startE1rm, bestE1rm, targetE1rm: tgt };

  if (tgt == null) return { ...base, status: bestE1rm == null ? 'no_data' : 'no_target', expectedE1rm: null, fraction: null };
  if (startE1rm == null || bestE1rm == null) return { ...base, status: 'no_data', expectedE1rm: null, fraction: null };
  if (bestE1rm >= tgt) return { ...base, status: 'reached', expectedE1rm: tgt, fraction: 1 };

  const span = Math.max(1, end - start);
  const t = Math.min(1, Math.max(0, (now - start) / span));
  const expected = startE1rm + (tgt - startE1rm) * t;
  const gap = tgt - startE1rm;
  const fraction = gap > 0 ? Math.min(1, Math.max(0, (bestE1rm - startE1rm) / gap)) : 1;
  const status: KeyLiftStatus =
    bestE1rm >= expected * (1 + ON_TRACK_TOLERANCE) ? 'ahead' : bestE1rm >= expected * (1 - ON_TRACK_TOLERANCE) ? 'on_track' : 'behind';
  return { ...base, status, expectedE1rm: Math.round(expected * 10) / 10, fraction };
}

export const KEY_LIFT_STATUS_COPY: Record<KeyLiftStatus, string> = {
  ahead: 'Ahead',
  on_track: 'On track',
  behind: 'Behind the line',
  reached: 'Target reached',
  no_target: 'No target set',
  no_data: 'Not logged yet',
};

/** Last day (start of day, ms) of a plan that began on `startDay` and runs `weeks`. */
export function planEndDay(startDay: number, weeks: number): number {
  return startDay + (Math.max(1, weeks) * 7 - 1) * 86_400_000;
}

/** Weeks that fit between `startDay` and a chosen end date ("by 1 March"), 1–16. */
export function weeksUntil(startDay: number, endDay: number): number {
  const days = Math.floor((endDay - startDay) / 86_400_000) + 1;
  return Math.min(16, Math.max(1, Math.round(days / 7)));
}

/**
 * Goals for the bundled plans (seed program ids in src/db/seed.ts). They
 * can't be edited, so their goal and key lifts live here for every surface.
 */
export const BUNDLED_PLAN_GOALS: Record<number, { goal: PlanGoal; keyLifts: KeyLift[] }> = {
  1: {
    goal: 'muscle',
    keyLifts: [
      { key: 'catalog:seed:1', name: 'Barbell Bench Press' },
      { key: 'catalog:seed:2', name: 'Barbell Back Squat' },
      { key: 'catalog:seed:5', name: 'Barbell Bent-Over Row' },
    ],
  },
  2: {
    goal: 'strength',
    keyLifts: [
      { key: 'catalog:seed:2', name: 'Barbell Back Squat' },
      { key: 'catalog:seed:1', name: 'Barbell Bench Press' },
      { key: 'catalog:seed:5', name: 'Barbell Bent-Over Row' },
    ],
  },
};

/** Early builds wrote bundled exercises as `seed_N`; compare keys in one form. */
export function normalizeLiftKey(key: string): string {
  return key.replace(/^catalog:seed_(\d+)$/, 'catalog:seed:$1');
}

/** The tool-output shape (MCP list_programs, Ask), snake_case; weights in kg. */
export function shapePlanGoal(
  goal: PlanGoal | null,
  bodyGoal: BodyGoal | null,
  lifts: readonly (KeyLift | KeyLiftProgress)[],
  extra: { stepsGoal?: number | null; bodyTrend?: BodyTrend | null } = {},
) {
  if (!goal && !bodyGoal && !lifts.length && extra.stepsGoal == null) return undefined;
  return {
    steps_goal: extra.stepsGoal ?? undefined,
    body_trend: bodyGoal && extra.bodyTrend ? shapeBodyTrend(bodyGoal, extra.bodyTrend) : undefined,
    goal: goal ? PLAN_GOAL_COPY[goal].label : undefined,
    body_goal: bodyGoal ? BODY_GOAL_COPY[bodyGoal] : undefined,
    key_lifts: lifts.length
      ? lifts.map((l) => {
          const p = 'status' in l ? l : null;
          return {
            name: l.name,
            target: l.target ? `${l.target.kg} kg x ${l.target.reps}` : undefined,
            status: p ? p.status : undefined,
            est_1rm_kg: p?.bestE1rm != null ? Math.round(p.bestE1rm * 10) / 10 : undefined,
            target_e1rm_kg: p?.targetE1rm != null ? Math.round(p.targetE1rm * 10) / 10 : undefined,
          };
        })
      : undefined,
  };
}
