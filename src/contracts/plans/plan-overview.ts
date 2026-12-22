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
import { addDays, planProgress, type PlanDay, type PlanProgress } from './plan-progress';
import { awayOffer, currentWeekSessions, localDay, localMidnight, nextSession, todaySession, type PlanAdjustments } from './plan-shift';
import { MAJOR_MUSCLES, TARGET_SETS, weekPlanFor, type PlanExperience, type WeekPlan } from './rules';

export type PlanPhase = 'base' | 'build' | 'peak' | 'deload';

export const PHASE_COPY: Record<PlanPhase, { label: string; hint: string }> = {
  base: { label: 'Base', hint: 'Settle in: stop about 3 reps short and learn the weights.' },
  build: { label: 'Build', hint: 'Add a little each week: stop about 2 reps short.' },
  peak: { label: 'Peak', hint: 'Hardest week of the block: stop about 1 rep short.' },
  deload: { label: 'Deload', hint: 'Lighter on purpose: about half the sets, to recover and train again.' },
};

const DELOAD_NAME = /\bdeload\b/i;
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

export interface ScheduleBlock<T> {
  phase: PlanPhase;
  from: number;
  to: number;
  slots: T[];
}

/**
 * The schedule without repeats: consecutive weeks with the same phase and the
 * same sessions on the same days are one block, so a four-week plan of three
 * routines reads as three short blocks, not twelve rows.
 */
export function scheduleBlocks<T extends { week: number; day: number }>(
  phases: readonly { week: number; phase: PlanPhase }[],
  slots: readonly T[],
  idOf: (slot: T) => string,
): ScheduleBlock<T>[] {
  const byWeek = new Map<number, T[]>();
  for (const s of slots) byWeek.set(s.week, [...(byWeek.get(s.week) ?? []), s]);
  const sign = (list: readonly T[]) => list.map((s) => `${s.day}:${idOf(s)}`).join('|');
  const out: ScheduleBlock<T>[] = [];
  for (const p of phases) {
    const mine = [...(byWeek.get(p.week) ?? [])].sort((a, b) => a.day - b.day);
    const last = out[out.length - 1];
    if (last && last.phase === p.phase && last.to === p.week - 1 && sign(last.slots) === sign(mine)) last.to = p.week;
    else out.push({ phase: p.phase, from: p.week, to: p.week, slots: mine });
  }
  return out;
}

export interface PlanOverviewInput {
  weeks: number;
  /** First day of the plan, local midnight (may be a later day the person chose). */
  startedAt: number;
  /** Scheduled sessions; `name` null when this surface can't name the routine. */
  slots: readonly { week: number; day: number; name: string | null; routineId?: string | number | null }[];
  /** Finished workouts in or around the plan window. */
  workouts: readonly { startedAt: number; name: string | null; routineId?: string | number | null }[];
  now: number;
  experience: PlanExperience;
  /** What the person decided: skips, "not today", keep dates (plan-shift). */
  adjust?: PlanAdjustments | null;
  /** Primary muscles per routine, for the 48 h rule when shifting. */
  muscles?: (routineId: string | number) => readonly string[] | undefined;
  /** Fractional working sets per muscle logged this plan week; null when the surface can't count them. */
  doneSets?: Readonly<Record<string, number>> | null;
  /** Fractional sets per muscle the routines of this plan week prescribe. */
  plannedSets?: Readonly<Record<string, number>> | null;
}

/** A session of this week: where it is now, what was planned, what was done. */
export type PlanWeekDay = PlanDay;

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
    /** Session key, for skip / not today. */
    key: string | null;
    /** Planned for another day (local midnight), when moved here. */
    movedFrom: number | null;
  };
  /** The next session after today that's still to do, if any. */
  next: { date: number; planned: string | null; movedFrom: number | null } | null;
  thisWeek: PlanWeekDay[];
  adherence: { weekDone: number; weekDue: number; weekScheduled: number; done: number; due: number; scheduled: number };
  muscles: MuscleBandRow[] | null;
  deloadWeek: boolean;
  /** False before the start day. */
  started: boolean;
  startsOn: number;
  /** Sessions this week that won't fit before it ends (the week moves on). */
  wontFit: string[];
  /** Weeks away in a row; 2+ offers pick up / restart. */
  away: number;
  /** The person already chose to pick up after this run. */
  pickedUp: boolean;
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
  const today = midnight(input.now);
  const todayDay = localDay(input.now);
  const progress = planProgress<string | number>({
    startedAt: input.startedAt,
    weeks,
    schedule: input.slots,
    workouts: input.workouts,
    now: input.now,
    adjust: input.adjust,
    muscles: input.muscles,
  });
  const cal = progress.calendar;
  const phases = planPhases(weeks, input.slots);
  const week = progress.week;
  const phase = phases[week - 1]?.phase ?? 'build';

  const didToday = joinNames(input.workouts.filter((w) => midnight(w.startedAt) === today).map((w) => w.name));
  const weekKeys = new Set(currentWeekSessions(cal).map((s) => s.key));
  const thisWeek: PlanWeekDay[] = progress.days.filter((d) => weekKeys.has(d.key));

  const t = progress.finished || !progress.started ? null : todaySession(cal, todayDay);
  const todayView: PlanOverview['today'] = {
    date: today,
    status: didToday ? 'done' : t && t.status === 'today' ? 'session' : 'rest',
    planned: t?.name ?? null,
    did: didToday,
    key: t?.status === 'today' ? t.key : null,
    movedFrom: t?.movedFrom != null ? localMidnight(t.movedFrom) : null,
  };
  const n = progress.finished ? null : nextSession(cal, todayDay);
  const next = n && n.date !== null ? { date: localMidnight(n.date), planned: n.name, movedFrom: n.movedFrom === null ? null : localMidnight(n.movedFrom) } : null;

  const adherence = {
    weekDone: thisWeek.filter((d) => d.status === 'done').length,
    weekDue: thisWeek.filter((d) => d.status === 'done' || d.status === 'today' || d.date < today).length,
    weekScheduled: thisWeek.length,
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
    weekStart: progress.weekStart,
    endsOn: progress.endsOn,
    today: todayView,
    next,
    thisWeek,
    adherence,
    muscles,
    deloadWeek: phase === 'deload',
    started: progress.started,
    startsOn: progress.startsOn,
    wontFit: thisWeek.filter((d) => d.status === 'wont_fit').map((d) => d.planned ?? 'Workout'),
    away: progress.away,
    pickedUp: progress.pickedUp,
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
  if (!o.started) return `Starts ${weekdayOf(o.startsOn)} ${ymdOf(o.startsOn)}: ${o.adherence.scheduled} sessions over ${o.totalWeeks} weeks.`;
  if (o.finished) return `Plan complete: ${o.adherence.done} of ${o.adherence.scheduled} sessions done.`;
  const phase = PHASE_COPY[o.phase].label;
  const at = `${phase}, week ${o.week} of ${o.totalWeeks}`;
  const wk = o.adherence.weekScheduled
    ? `${o.adherence.weekDone} of ${o.adherence.weekScheduled} sessions this week`
    : 'no sessions this week';
  const paused = o.progress.pauses.length ? ` Paused ${o.progress.pauses.length} week${o.progress.pauses.length === 1 ? '' : 's'}, so it now ends ${ymdOf(o.endsOn)}.` : '';
  return `${at}: ${wk}.${paused}`;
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
    started: o.started || undefined,
    starts_on: o.started ? undefined : ymdOf(o.startsOn),
    today: {
      status: o.today.status,
      planned: o.today.planned ?? undefined,
      done: o.today.did ?? undefined,
      moved_from: o.today.movedFrom !== null ? weekdayOf(o.today.movedFrom) : undefined,
    },
    next: o.next
      ? { date: ymdOf(o.next.date), weekday: weekdayOf(o.next.date), routine: o.next.planned ?? undefined, moved_from: o.next.movedFrom !== null ? weekdayOf(o.next.movedFrom) : undefined }
      : undefined,
    this_week: o.thisWeek.map((d) => ({
      date: ymdOf(d.date),
      weekday: weekdayOf(d.date),
      routine: d.planned ?? undefined,
      status: d.status,
      done: d.did ?? undefined,
      moved_from: d.movedFrom !== null ? weekdayOf(d.movedFrom) : undefined,
    })),
    wont_fit: o.wontFit.length ? o.wontFit : undefined,
    paused_weeks: o.progress.pauses.length ? o.progress.pauses.map(ymdOf) : undefined,
    weeks_away: o.away >= 2 && !o.pickedUp ? o.away : undefined,
    away_offer: awayOffer(o)?.text,
    adherence: {
      week_done: o.adherence.weekDone,
      week_due: o.adherence.weekDue,
      plan_done: o.adherence.done,
      plan_due: o.adherence.due,
      plan_scheduled: o.adherence.scheduled,
      skipped: o.progress.skipped || undefined,
      moved: o.progress.moved || undefined,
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
      "Phases are the effort ramp (base ~3 reps in reserve, build ~2, peak ~1, deload = half the sets). muscle_sets: this plan week's fractional working sets (primary 1, secondary 0.5) vs the weekly target band for the user's experience; status compares the week's planned sets (else what's done) to the band. Sessions shift: a missed one moves to the next open day this week, pushing the rest in order, one a day, never the day after one that works the same muscles; what can't fit is listed in wont_fit and the week moves on (never stacked). A week with nothing done pauses the plan (paused_weeks) and moves its end date, unless the user chose keep dates. Missed days are information, never a failure.",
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

/**
 * The current plan week's window [from, to) for callers that query sets. Pass
 * the plan's progress (planProgress), since pauses move the weeks.
 */
export function planWeekWindow(p: Pick<PlanProgress, 'weekStart' | 'week'>): { from: number; to: number; week: number } {
  return { from: p.weekStart, to: addDays(p.weekStart, 7), week: p.week };
}
