/**
 * Where you stand in the active plan, one read for every surface: the app's
 * plan screen, the web plan page, MCP list_programs and Ask
 * (docs/decisions/PLANS.md §3, §5). Pure and derived from synced data (the
 * program, its slots, the activation day and finished workouts), so nothing
 * new is stored, and a coach view can run it on a friend's rows later.
 *
 * - Phases (Base / Build / Peak / Deload) are the PROGRAMMING §3 effort ramp
 *   named: deload weeks are the weeks whose sessions are all deload routines.
 * - Adherence is sessions done of sessions due (planProgress rules).
 * - Sets per muscle compare this plan week against the PROGRAMMING §2 band
 *   for the person's experience.
 */
import { addDays, planProgress, type PlanDayStatus, type PlanProgress } from './plan-progress';
import { MAJOR_MUSCLES, TARGET_SETS, weekPlanFor, type PlanExperience, type WeekPlan } from './rules';

export type PlanPhase = 'base' | 'build' | 'peak' | 'deload';

export const PHASE_COPY: Record<PlanPhase, { label: string; hint: string }> = {
  base: { label: 'Base', hint: 'Settle in: stop about 3 reps short and learn the weights.' },
  build: { label: 'Build', hint: 'Add a little each week: stop about 2 reps short.' },
  peak: { label: 'Peak', hint: 'Hardest week of the block: stop about 1 rep short.' },
  deload: { label: 'Deload', hint: 'Lighter on purpose: about half the sets, to recover and train again.' },
};

const DELOAD_NAME = /\bdeload\b/i;
const DAY = 86_400_000;
const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function phaseOf(w: Pick<WeekPlan, 'kind' | 'rir'>): PlanPhase {
  if (w.kind === 'deload') return 'deload';
  return w.rir >= 3 ? 'base' : w.rir <= 1 ? 'peak' : 'build';
}

/** Weeks whose sessions are all deload routines (the builder names them "… (Deload)"). */
export function deloadWeeksFromSlots(weeks: number, slots: readonly { week: number; name: string | null }[]): number[] {
  const out: number[] = [];
  for (let w = 1; w <= weeks; w++) {
    const names = slots.filter((s) => s.week === w).map((s) => s.name ?? '');
    if (names.length && names.every((n) => DELOAD_NAME.test(n))) out.push(w);
  }
  return out;
}

export function planPhases(weeks: number, slots: readonly { week: number; name: string | null }[]): { week: number; phase: PlanPhase }[] {
  return weekPlanFor(Math.max(1, weeks), deloadWeeksFromSlots(weeks, slots)).map((w) => ({ week: w.week, phase: phaseOf(w) }));
}

export interface PhaseSpan {
  phase: PlanPhase;
  from: number;
  to: number;
}

/** Consecutive weeks of one phase folded ("Weeks 2-3 · Build"). */
export function phaseSpans(phases: readonly { week: number; phase: PlanPhase }[]): PhaseSpan[] {
  const out: PhaseSpan[] = [];
  for (const p of phases) {
    const last = out[out.length - 1];
    if (last && last.phase === p.phase && last.to === p.week - 1) last.to = p.week;
    else out.push({ phase: p.phase, from: p.week, to: p.week });
  }
  return out;
}

export interface PlanOverviewInput {
  weeks: number;
  /** Activation day, local midnight. */
  startedAt: number;
  /** Scheduled sessions; `name` null when this surface can't name the routine. */
  slots: readonly { week: number; day: number; name: string | null }[];
  /** Finished workouts in or around the plan window. */
  workouts: readonly { startedAt: number; name: string | null }[];
  now: number;
  experience: PlanExperience;
  /** Fractional working sets per muscle logged this plan week; null when the surface can't count them. */
  doneSets?: Readonly<Record<string, number>> | null;
  /** Fractional sets per muscle the routines of this plan week prescribe. */
  plannedSets?: Readonly<Record<string, number>> | null;
}

export interface PlanWeekDay {
  /** Local midnight. */
  date: number;
  /** 1 = Monday. */
  day: number;
  status: PlanDayStatus;
  /** Routines scheduled that day, joined. */
  planned: string | null;
  /** What was actually logged that day, joined. */
  did: string | null;
}

export type BandStatus = 'below' | 'in' | 'above';

export interface MuscleBandRow {
  muscle: string;
  /** Fractional sets logged this plan week, to the nearest half. */
  done: number;
  /** Fractional sets this week's routines prescribe; null when unknown. */
  planned: number | null;
  band: [number, number];
  /** The week's plan (or, without one, what was done) against the band. */
  status: BandStatus;
}

export interface PlanOverview {
  progress: PlanProgress;
  week: number;
  totalWeeks: number;
  finished: boolean;
  phase: PlanPhase;
  phases: { week: number; phase: PlanPhase }[];
  spans: PhaseSpan[];
  /** First day of the current plan week (local midnight). */
  weekStart: number;
  /** Last day of the plan (local midnight). */
  endsOn: number;
  today: {
    date: number;
    /** `session`: something to train; `done`: trained today; `rest`: nothing scheduled. */
    status: 'session' | 'done' | 'rest';
    planned: string | null;
    did: string | null;
  };
  /** The next scheduled day after today that isn't done, if any. */
  next: { date: number; planned: string | null } | null;
  thisWeek: PlanWeekDay[];
  adherence: { weekDone: number; weekDue: number; weekScheduled: number; done: number; due: number; scheduled: number };
  muscles: MuscleBandRow[] | null;
  deloadWeek: boolean;
}

function midnight(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const joinNames = (names: readonly (string | null)[]): string | null => {
  const named = [...new Set(names.filter((n): n is string => !!n))];
  return named.length ? named.join(' + ') : names.length ? 'Workout' : null;
};

const half = (n: number) => Math.round(n * 2) / 2;

export function bandStatus(sets: number, band: readonly [number, number]): BandStatus {
  return sets < band[0] ? 'below' : sets > band[1] ? 'above' : 'in';
}

export function planOverview(input: PlanOverviewInput): PlanOverview {
  const weeks = Math.max(1, input.weeks);
  const anchor = midnight(input.startedAt);
  const today = midnight(input.now);
  const progress = planProgress({
    startedAt: anchor,
    weeks,
    schedule: input.slots.map((s) => ({ week: s.week, day: s.day })),
    workouts: input.workouts.map((w) => w.startedAt),
    now: input.now,
  });
  const phases = planPhases(weeks, input.slots);
  const week = progress.week;
  const phase = phases[week - 1]?.phase ?? 'build';
  const weekStart = addDays(anchor, (week - 1) * 7);

  const didOn = new Map<number, (string | null)[]>();
  for (const w of input.workouts) {
    const d = midnight(w.startedAt);
    didOn.set(d, [...(didOn.get(d) ?? []), w.name]);
  }
  const plannedOn = (wk: number, day: number) => joinNames(input.slots.filter((s) => s.week === wk && s.day === day).map((s) => s.name));
  const didAt = (date: number) => (didOn.has(date) ? joinNames(didOn.get(date)!) : null);

  const thisWeek: PlanWeekDay[] = progress.days
    .filter((d) => d.week === week)
    .map((d) => ({ date: d.date, day: d.day, status: d.status, planned: plannedOn(d.week, d.day), did: didAt(d.date) }));

  const todayRow = progress.finished ? undefined : thisWeek.find((d) => d.date === today);
  const didToday = didAt(today);
  const todayView: PlanOverview['today'] = {
    date: today,
    status: didToday ? 'done' : todayRow ? 'session' : 'rest',
    planned: todayRow?.planned ?? null,
    did: didToday,
  };
  const nextDay = progress.days.find((d) => d.date > today && d.status !== 'done');
  const next = nextDay ? { date: nextDay.date, planned: plannedOn(nextDay.week, nextDay.day) } : null;

  const weekDays = progress.days.filter((d) => d.week === week);
  const adherence = {
    weekDone: weekDays.filter((d) => d.status === 'done').length,
    weekDue: weekDays.filter((d) => d.date <= today).length,
    weekScheduled: weekDays.length,
    done: progress.done,
    due: progress.due,
    scheduled: progress.scheduled,
  };

  let muscles: MuscleBandRow[] | null = null;
  if (input.doneSets) {
    const band = TARGET_SETS[input.experience];
    muscles = MAJOR_MUSCLES.map((m) => {
      const done = half(input.doneSets?.[m] ?? 0);
      const planned = input.plannedSets ? half(input.plannedSets[m] ?? 0) : null;
      return { muscle: m, done, planned, band: [band[0], band[1]], status: bandStatus(planned ?? done, band) };
    });
  }

  return {
    progress,
    week,
    totalWeeks: weeks,
    finished: progress.finished,
    phase,
    phases,
    spans: phaseSpans(phases),
    weekStart,
    endsOn: addDays(anchor, weeks * 7 - 1),
    today: todayView,
    next,
    thisWeek,
    adherence,
    muscles,
    deloadWeek: phase === 'deload',
  };
}

/** Local calendar date (YYYY-MM-DD) of a local-midnight ms. */
export function ymdOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function weekdayOf(ms: number): string {
  const d = new Date(ms).getDay();
  return WEEKDAY[d === 0 ? 6 : d - 1]!;
}

/** One plain sentence on where the plan stands; every surface leads with it. */
export function planHeadline(o: PlanOverview): string {
  if (o.finished) return `Plan complete: ${o.adherence.done} of ${o.adherence.scheduled} sessions done.`;
  const phase = PHASE_COPY[o.phase].label;
  const at = `${phase}, week ${o.week} of ${o.totalWeeks}`;
  const wk = o.adherence.weekScheduled
    ? `${o.adherence.weekDone} of ${o.adherence.weekScheduled} sessions this week`
    : 'no sessions this week';
  return `${at}: ${wk}.`;
}

/** Tool shape (MCP list_programs' active plan and Ask), snake_case like the other tools. */
export function shapePlanOverview(o: PlanOverview) {
  return {
    headline: planHeadline(o),
    phase: o.phase,
    phase_hint: PHASE_COPY[o.phase].hint,
    week: o.week,
    total_weeks: o.totalWeeks,
    finished: o.finished,
    ends_on: ymdOf(o.endsOn),
    today: { status: o.today.status, planned: o.today.planned ?? undefined, done: o.today.did ?? undefined },
    next: o.next ? { date: ymdOf(o.next.date), weekday: weekdayOf(o.next.date), routine: o.next.planned ?? undefined } : undefined,
    this_week: o.thisWeek.map((d) => ({
      date: ymdOf(d.date),
      weekday: weekdayOf(d.date),
      routine: d.planned ?? undefined,
      status: d.status,
      done: d.did ?? undefined,
    })),
    adherence: {
      week_done: o.adherence.weekDone,
      week_due: o.adherence.weekDue,
      plan_done: o.adherence.done,
      plan_due: o.adherence.due,
      plan_scheduled: o.adherence.scheduled,
      streak: o.progress.streak,
      best_streak: o.progress.bestStreak,
    },
    muscle_sets: o.muscles
      ? o.muscles.map((m) => ({
          muscle: m.muscle,
          done: m.done,
          planned: m.planned ?? undefined,
          target: `${m.band[0]}-${m.band[1]}`,
          status: m.status,
        }))
      : undefined,
    phases: o.spans.map((s) => `${s.from === s.to ? `Week ${s.from}` : `Weeks ${s.from}-${s.to}`}: ${PHASE_COPY[s.phase].label}`),
    note:
      "Phases are the effort ramp (base ~3 reps in reserve, build ~2, peak ~1, deload = half the sets). muscle_sets: this plan week's fractional working sets (primary 1, secondary 0.5) vs the weekly target band for the user's experience; status compares the week's planned sets (else what's done) to the band. Missed days are information, never a failure.",
  };
}

/** Fractional sets per muscle for a list of rows (sets × primary 1, secondary 0.5). */
export function fractionalSets(rows: readonly { sets: number; primary: string | null; secondary: readonly string[] }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.primary && r.primary !== 'other') out[r.primary] = (out[r.primary] ?? 0) + r.sets;
    for (const m of r.secondary) if (m !== r.primary && m !== 'other') out[m] = (out[m] ?? 0) + r.sets * 0.5;
  }
  return out;
}

/** The plan-week window [from, to) for the current week, for callers that query sets. */
export function planWeekWindow(startedAt: number, weeks: number, now: number): { from: number; to: number; week: number } {
  const anchor = midnight(startedAt);
  const elapsed = Math.max(0, Math.round((midnight(now) - anchor) / DAY));
  const week = Math.min(Math.max(1, weeks), Math.floor(elapsed / 7) + 1);
  const from = addDays(anchor, (week - 1) * 7);
  return { from, to: addDays(from, 7), week };
}
