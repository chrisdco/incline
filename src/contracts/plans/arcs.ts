/**
 * Arcs (PLANS.md §12): named presets over a plan's goal + body goal + length,
 * plus the bodyweight trend that a body goal adds and an optional daily steps
 * habit. Pure TS; the app, web, MCP and Ask read the same rules.
 *
 * Bodyweight rates are ranges, never a single "should": gain ~0.25–0.5 %/wk
 * (lean-gain guidance, Iraki et al. 2019), lose ~0.5–1 %/wk (strength kept
 * best at slower rates, Helms et al. 2014), maintain within ±0.25 %/wk.
 */
import type { BodyGoal, PlanGoal } from './plan-goal';

export const ARC_IDS = ['build', 'cut', 'strong', 'season', 'comeback'] as const;
export type ArcId = (typeof ARC_IDS)[number];

export interface ArcPreset {
  id: ArcId;
  label: string;
  /** One line under the label: what it's for, in the person's words. */
  blurb: string;
  goal: PlanGoal;
  bodyGoal: BodyGoal | null;
  weeks: number;
  /** Lengths the picker offers. */
  weekOptions: readonly number[];
  /** Default daily steps target, when the arc carries the habit. */
  stepsGoal: number | null;
  /** What "on track" headlines for this arc. */
  headline: string;
}

export const ARC_PRESETS: readonly ArcPreset[] = [
  {
    id: 'build',
    label: 'Build muscle',
    blurb: 'Grow with enough sets per muscle and a slow, steady gain.',
    goal: 'muscle',
    bodyGoal: 'gain',
    weeks: 10,
    weekOptions: [8, 10, 12],
    stepsGoal: null,
    headline: 'Sets per muscle in range, bodyweight up slowly',
  },
  {
    id: 'cut',
    label: 'Cut',
    blurb: 'Lose fat and keep your strength while you do.',
    goal: 'strength',
    bodyGoal: 'lose',
    weeks: 8,
    weekOptions: [6, 8, 10, 12],
    stepsGoal: 8000,
    headline: 'Key lifts held, bodyweight down steadily',
  },
  {
    id: 'strong',
    label: 'Get strong',
    blurb: 'Push your key lifts toward a target by the last week.',
    goal: 'strength',
    bodyGoal: 'maintain',
    weeks: 8,
    weekOptions: [6, 8, 10, 12],
    stepsGoal: null,
    headline: 'Key lifts toward target',
  },
  {
    id: 'season',
    label: 'Season arc',
    blurb: 'A winter or summer of showing up: sessions, streak and a daily walk.',
    goal: 'general',
    bodyGoal: null,
    weeks: 12,
    weekOptions: [8, 10, 12],
    stepsGoal: 8000,
    headline: 'Sessions done and the streak',
  },
  {
    id: 'comeback',
    label: 'Comeback',
    blurb: 'Ease back in after time off, lighter loads first.',
    goal: 'general',
    bodyGoal: 'maintain',
    weeks: 4,
    weekOptions: [4, 6],
    stepsGoal: null,
    headline: 'Sessions done',
  },
];

export function arcPreset(id: unknown): ArcPreset | null {
  return ARC_PRESETS.find((a) => a.id === id) ?? null;
}

/** "Winter arc" / "Summer arc" for the season preset by the start month (north). */
export function seasonName(startMs: number): string {
  const m = new Date(startMs).getMonth();
  return m >= 4 && m <= 8 ? 'Summer arc' : 'Winter arc';
}

/** Weekly change as a share of bodyweight, per body goal: [low, high]. */
export const BODY_RATE_BAND: Record<BodyGoal, readonly [number, number]> = {
  gain: [0.0025, 0.005],
  lose: [-0.01, -0.005],
  maintain: [-0.0025, 0.0025],
};

export type BodyTrendStatus = 'on_track' | 'too_fast' | 'too_slow' | 'wrong_way' | 'no_data';

export interface BodyTrend {
  status: BodyTrendStatus;
  /** First weigh-in at or after the plan start (else the last one before). */
  startKg: number | null;
  /** Average of the last 7 days of weigh-ins. */
  currentKg: number | null;
  /** Fitted change per week, kg and share of start. */
  weeklyKg: number | null;
  weeklyPct: number | null;
  band: readonly [number, number];
  weighIns: number;
}

export interface WeighIn {
  at: number;
  kg: number;
}

const DAY = 86_400_000;

/**
 * Bodyweight trend over the plan so far: a least-squares slope through the
 * weigh-ins since `start` (one from just before counts as the baseline), so a
 * single heavy morning doesn't flip the status. Needs 3 weigh-ins over 7+ days.
 */
export function bodyTrend(bodyGoal: BodyGoal, entries: readonly WeighIn[], start: number, now: number): BodyTrend {
  const band = BODY_RATE_BAND[bodyGoal];
  const sorted = entries.filter((e) => e.kg > 0 && e.at <= now).sort((a, b) => a.at - b.at);
  const before = sorted.filter((e) => e.at < start).at(-1);
  const pts = [...(before && start - before.at <= 14 * DAY ? [before] : []), ...sorted.filter((e) => e.at >= start)];
  const empty: BodyTrend = { status: 'no_data', startKg: pts[0]?.kg ?? null, currentKg: null, weeklyKg: null, weeklyPct: null, band, weighIns: pts.length };
  if (pts.length < 3 || pts.at(-1)!.at - pts[0]!.at < 7 * DAY) {
    const recent = pts.filter((p) => p.at >= now - 7 * DAY);
    return { ...empty, currentKg: recent.length ? avg(recent.map((p) => p.kg)) : null };
  }
  const xs = pts.map((p) => (p.at - pts[0]!.at) / (7 * DAY));
  const ys = pts.map((p) => p.kg);
  const mx = avg(xs);
  const my = avg(ys);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const startKg = pts[0]!.kg;
  const pct = slope / startKg;
  const recent = pts.filter((p) => p.at >= now - 7 * DAY);
  const [lo, hi] = band;
  let status: BodyTrendStatus;
  if (pct >= lo && pct <= hi) status = 'on_track';
  else if (bodyGoal === 'gain') status = pct < 0 ? 'wrong_way' : pct > hi ? 'too_fast' : 'too_slow';
  else if (bodyGoal === 'lose') status = pct > 0 ? 'wrong_way' : pct < lo ? 'too_fast' : 'too_slow';
  else status = Math.abs(pct) > 0.0075 ? 'wrong_way' : pct > hi ? 'too_fast' : 'too_slow';
  return {
    status,
    startKg,
    currentKg: round1(recent.length ? avg(recent.map((p) => p.kg)) : pts.at(-1)!.kg),
    weeklyKg: round2(slope),
    weeklyPct: Math.round(pct * 10000) / 10000,
    band,
    weighIns: pts.length,
  };
}

export const BODY_TREND_COPY: Record<BodyGoal, Record<BodyTrendStatus, string>> = {
  gain: { on_track: 'Gaining steadily', too_fast: 'Gaining faster than the range', too_slow: 'Gaining slower than the range', wrong_way: 'Trending down', no_data: 'Log a few weigh-ins' },
  lose: { on_track: 'Losing steadily', too_fast: 'Losing faster than the range', too_slow: 'Losing slower than the range', wrong_way: 'Trending up', no_data: 'Log a few weigh-ins' },
  maintain: { on_track: 'Holding steady', too_fast: 'Drifting up', too_slow: 'Drifting down', wrong_way: 'Moving away from steady', no_data: 'Log a few weigh-ins' },
};

/** "0.25–0.5% a week": the band in words. */
export function bandLine(goal: BodyGoal): string {
  const [lo, hi] = BODY_RATE_BAND[goal];
  const f = (n: number) => `${Math.abs(n * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
  if (goal === 'maintain') return `within ±${f(hi)} a week`;
  return goal === 'gain' ? `+${f(lo)} to +${f(hi)} a week` : `−${f(hi)} to −${f(lo)} a week`;
}

/** Tool-output shape (MCP list_programs, Ask). */
export function shapeBodyTrend(goal: BodyGoal, t: BodyTrend) {
  return {
    status: t.status,
    summary: BODY_TREND_COPY[goal][t.status],
    target_rate: bandLine(goal),
    start_kg: t.startKg ?? undefined,
    current_kg: t.currentKg ?? undefined,
    weekly_change_kg: t.weeklyKg ?? undefined,
    weigh_ins: t.weighIns,
  };
}

/** Steps habit for today, when the plan carries one. */
export function stepsLine(steps: number | null, goal: number): string {
  if (steps == null) return `Daily walk: ${goal.toLocaleString()} steps`;
  return steps >= goal ? `${steps.toLocaleString()} steps today · done` : `${steps.toLocaleString()} of ${goal.toLocaleString()} steps today`;
}

const avg = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A stored steps target: whole steps 1,000–50,000, else none. */
export function sanitizeStepsGoal(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 1000 && n <= 50000 ? Math.round(n) : null;
}
