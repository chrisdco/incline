/**
 * The plan report (PLANS.md §8): shown at the end of a plan and as "So far"
 * from week 2, on app, web, MCP (`get_plan_report`) and Ask. Pure: every
 * surface gathers the same inputs and gets the same numbers and sentence.
 * Ask may reword the sentence, never the numbers.
 *
 * Built to be tuned from use: REPORT_RULES holds every threshold, and the
 * report carries `rulesVersion` so a change can be compared before/after.
 */
import { beatsKg } from '../coaching/load-step';
import { e1rm } from '../coaching/progression';
import { toUnit, unitLabel, type Unit } from '../mcp/tools';
import { bandStatus, fractionalSets, type BandStatus, type PlanPhase } from './plan-overview';
import type { PlanProgress } from './plan-progress';
import type { KeyLiftProgress } from './plan-goal';
import { MAJOR_MUSCLES, TARGET_SETS, type PlanExperience } from './rules';

export const REPORT_RULES = {
  version: 1,
  /** The report appears from this plan week ("So far"). */
  fromWeek: 2,
  /** Adherence at or above this reads as "kept"; below `low` as "patchy". */
  adherence: { good: 0.8, low: 0.5 },
  /** A lift change smaller than this (fraction) reads as "held". */
  liftFlat: 0.01,
} as const;

export interface PlanReportInput {
  progress: Pick<PlanProgress, 'days' | 'week' | 'totalWeeks' | 'finished' | 'started' | 'startsOn' | 'endsOn' | 'pauses'>;
  phases: readonly { week: number; phase: PlanPhase }[];
  experience: PlanExperience;
  /** Key lifts (plan-goal keyLiftProgress), when the plan has any. */
  lifts: readonly KeyLiftProgress[];
  /**
   * Working sets of every exercise trained in the plan, from any date (sets
   * before the start are the baseline for records). Null when the surface
   * can't read sets; the volume and records sections are then left out.
   */
  sets: readonly ReportSet[] | null;
  now: number;
  /** Bodyweight entries inside the plan window (kg), any order. */
  bodyweight: readonly { at: number; kg: number }[];
  /** Display unit of the summary sentence; every number in the report stays kg. */
  unit?: Unit;
}

export interface ReportSet {
  /** Stable exercise key (any form, as long as one exercise has one key). */
  key: string;
  name: string;
  at: number;
  weightKg: number;
  reps: number;
  primary: string | null;
  secondary: readonly string[];
}

const DAY_MS = 86_400_000;

/**
 * The plan week a moment falls in, or null before the start, after the end
 * or in a paused week. Plan weeks are 7-day blocks from the start day;
 * a paused calendar week doesn't count.
 */
export function planWeekOf(at: number, p: Pick<PlanProgress, 'startsOn' | 'pauses' | 'totalWeeks'>): number | null {
  if (at < p.startsOn) return null;
  // Whole days since the start; the hour of slack absorbs a DST change.
  const k = Math.floor(Math.floor((at - p.startsOn) / DAY_MS + 1 / 24) / 7);
  const blockStart = p.startsOn + k * 7 * DAY_MS;
  const pausedBefore = p.pauses.filter((d) => d < blockStart - DAY_MS / 2).length;
  if (p.pauses.some((d) => Math.abs(d - blockStart) < DAY_MS / 2)) return null;
  const w = k + 1 - pausedBefore;
  return w >= 1 && w <= p.totalWeeks ? w : null;
}

/** Exercises whose best e1RM inside the plan beat their best before it, newest first. */
export function recordsInPlan(sets: readonly ReportSet[], start: number, now: number): { name: string; at: number }[] {
  const before = new Map<string, number>();
  const inPlan = new Map<string, { v: number; at: number; name: string }>();
  for (const s of sets) {
    const v = e1rm(s.weightKg, s.reps);
    if (!(v > 0) || s.at > now) continue;
    if (s.at < start) before.set(s.key, Math.max(before.get(s.key) ?? 0, v));
    else {
      const cur = inPlan.get(s.key);
      if (!cur || v > cur.v) inPlan.set(s.key, { v, at: s.at, name: s.name });
    }
  }
  const out: { name: string; at: number }[] = [];
  // Only a lift with history before the plan can set a record in it.
  for (const [key, best] of inPlan) if (beatsKg(best.v, before.get(key) ?? Infinity)) out.push({ name: best.name, at: best.at });
  return out.sort((a, b) => b.at - a.at);
}

export interface PhaseAdherence {
  phase: PlanPhase;
  from: number;
  to: number;
  done: number;
  /** Sessions due in this phase so far (skipped ones excluded). */
  due: number;
  skipped: number;
  moved: number;
  missed: number;
}

export interface PhaseMuscles {
  phase: PlanPhase;
  from: number;
  to: number;
  /** Average weekly sets per major muscle over the phase's started weeks. */
  muscles: { muscle: string; avg: number; status: BandStatus | null }[];
}

export interface LiftChange {
  key: string;
  name: string;
  startE1rm: number | null;
  bestE1rm: number | null;
  changeKg: number | null;
  changePct: number | null;
}

export interface PlanReport {
  rulesVersion: number;
  /** "So far" (plan still running) or the final report. */
  final: boolean;
  /** False before week 2 of a running plan: too early to say anything. */
  ready: boolean;
  weeks: { covered: number; total: number };
  band: [number, number];
  adherence: { done: number; due: number; skipped: number; moved: number; missed: number; byPhase: PhaseAdherence[] };
  muscles: PhaseMuscles[] | null;
  lifts: LiftChange[];
  records: { count: number; latest: { name: string; at: number }[] };
  bodyweight: { startKg: number; endKg: number; changeKg: number } | null;
  summary: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function spansOf(phases: readonly { week: number; phase: PlanPhase }[], upTo: number) {
  const out: { phase: PlanPhase; from: number; to: number }[] = [];
  for (const p of phases) {
    if (p.week > upTo) break;
    const last = out[out.length - 1];
    if (last && last.phase === p.phase && last.to === p.week - 1) last.to = p.week;
    else out.push({ phase: p.phase, from: p.week, to: p.week });
  }
  return out;
}

export function planReport(input: PlanReportInput): PlanReport {
  const { progress } = input;
  const covered = progress.finished ? progress.totalWeeks : Math.max(0, progress.started ? progress.week : 0);
  const spans = spansOf(input.phases, Math.max(1, covered));
  const band = TARGET_SETS[input.experience];

  // Adherence per phase, from the shifted calendar (contracts/plans/plan-shift).
  const byPhase: PhaseAdherence[] = spans.map((s) => ({ ...s, done: 0, due: 0, skipped: 0, moved: 0, missed: 0 }));
  const phaseOfWeek = (w: number) => byPhase.find((p) => w >= p.from && w <= p.to);
  for (const d of progress.days) {
    const p = phaseOfWeek(d.week);
    if (!p) continue;
    if (d.status === 'skipped') { p.skipped++; continue; }
    if (d.status === 'upcoming' || d.status === 'today') continue;
    p.due++;
    if (d.status === 'done') p.done++;
    else p.missed++;
    if (d.movedFrom != null && d.status === 'done') p.moved++;
  }
  const sum = (k: keyof Pick<PhaseAdherence, 'done' | 'due' | 'skipped' | 'moved' | 'missed'>) => byPhase.reduce((a, p) => a + p[k], 0);

  // Volume per phase: average of the phase's started weeks, deloads not judged.
  let muscles: PhaseMuscles[] | null = null;
  if (input.sets) {
    const rowsByWeek = new Map<number, { sets: number; primary: string | null; secondary: readonly string[] }[]>();
    for (const s of input.sets) {
      if (s.at > input.now) continue;
      const w = planWeekOf(s.at, progress);
      if (w == null) continue;
      const list = rowsByWeek.get(w) ?? [];
      list.push({ sets: 1, primary: s.primary, secondary: s.secondary });
      rowsByWeek.set(w, list);
    }
    const ws: Record<number, Record<string, number>> = {};
    for (const [w, rows] of rowsByWeek) ws[w] = fractionalSets(rows);
    muscles = spans.map((s) => {
      const weeks: number[] = [];
      for (let w = s.from; w <= Math.min(s.to, covered); w++) weeks.push(w);
      const avg = (m: string) => (weeks.length ? weeks.reduce((a, w) => a + (ws[w]?.[m] ?? 0), 0) / weeks.length : 0);
      return {
        ...s,
        muscles: MAJOR_MUSCLES.map((m) => {
          const a = Math.round(avg(m) * 2) / 2;
          return { muscle: m, avg: a, status: s.phase === 'deload' ? null : bandStatus(a, band) };
        }),
      };
    });
  }

  const lifts: LiftChange[] = input.lifts.map((l) => {
    const ok = l.startE1rm != null && l.bestE1rm != null && l.startE1rm > 0;
    return {
      key: l.key,
      name: l.name,
      startE1rm: l.startE1rm,
      bestE1rm: l.bestE1rm,
      changeKg: ok ? r1(l.bestE1rm! - l.startE1rm!) : null,
      changePct: ok ? r1(((l.bestE1rm! - l.startE1rm!) / l.startE1rm!) * 100) : null,
    };
  });

  let bodyweight: PlanReport['bodyweight'] = null;
  if (input.bodyweight.length >= 2) {
    const bw = [...input.bodyweight].sort((a, b) => a.at - b.at);
    const s = bw[0]!.kg;
    const e = bw[bw.length - 1]!.kg;
    bodyweight = { startKg: r1(s), endKg: r1(e), changeKg: r1(e - s) };
  }

  const adherence = { done: sum('done'), due: sum('due'), skipped: sum('skipped'), moved: sum('moved'), missed: sum('missed'), byPhase };
  const final = progress.finished;
  const ready = final || covered >= REPORT_RULES.fromWeek;
  const report: PlanReport = {
    rulesVersion: REPORT_RULES.version,
    final,
    ready,
    weeks: { covered, total: progress.totalWeeks },
    band: [band[0], band[1]],
    adherence,
    muscles,
    lifts,
    records: (() => {
      const rec = input.sets ? recordsInPlan(input.sets, progress.startsOn, input.now) : [];
      return { count: rec.length, latest: rec.slice(0, 5) };
    })(),
    bodyweight,
    summary: '',
  };
  report.summary = reportSummary(report, input.unit);
  return report;
}

/** One sentence, numbers only from the report, weights in `unit`. */
export function reportSummary(r: PlanReport, unit: Unit = 'metric'): string {
  const load = (kg: number) => `${toUnit(Math.abs(kg), unit)} ${unitLabel(unit)}`;
  if (!r.ready) return 'Too early for a report: it starts after your first full week.';
  const lead = r.final ? `Plan done: ${r.weeks.total} weeks` : `So far: week ${r.weeks.covered} of ${r.weeks.total}`;
  const parts: string[] = [];
  const { done, due } = r.adherence;
  if (due > 0) {
    const rate = done / due;
    const word = rate >= REPORT_RULES.adherence.good ? 'kept' : rate >= REPORT_RULES.adherence.low ? 'mostly kept' : 'patchy';
    parts.push(`${done} of ${due} sessions (${word})`);
  }
  const moved = r.lifts.filter((l) => l.changePct != null);
  if (moved.length) {
    const best = moved.reduce((a, b) => (b.changePct! > a.changePct! ? b : a));
    if (best.changePct! / 100 >= REPORT_RULES.liftFlat) parts.push(`${best.name} up ${load(best.changeKg!)} e1RM (${best.changePct}%)`);
    else parts.push('key lifts held');
  }
  if (r.records.count) parts.push(`${r.records.count} record${r.records.count === 1 ? '' : 's'}`);
  if (r.bodyweight && Math.abs(r.bodyweight.changeKg) >= 0.5) {
    parts.push(`bodyweight ${r.bodyweight.changeKg > 0 ? '+' : '-'}${load(r.bodyweight.changeKg)}`);
  }
  return parts.length ? `${lead}. ${parts.join(', ')}.` : `${lead}.`;
}

/** Compact shape for MCP and Ask (contracts/mcp/shape style: plain, small). */
export function shapePlanReport(r: PlanReport) {
  return {
    final: r.final,
    ready: r.ready,
    weeks_covered: r.weeks.covered,
    weeks_total: r.weeks.total,
    summary: r.summary,
    adherence: {
      done: r.adherence.done,
      due: r.adherence.due,
      skipped: r.adherence.skipped,
      moved: r.adherence.moved,
      missed: r.adherence.missed,
      by_phase: r.adherence.byPhase.map((p) => ({ phase: p.phase, weeks: `${p.from}-${p.to}`, done: p.done, due: p.due, skipped: p.skipped })),
    },
    key_lifts: r.lifts.map((l) => ({ name: l.name, start_e1rm_kg: l.startE1rm, best_e1rm_kg: l.bestE1rm, change_kg: l.changeKg, change_pct: l.changePct })),
    sets_per_muscle_by_phase: r.muscles?.map((p) => ({
      phase: p.phase,
      weeks: `${p.from}-${p.to}`,
      band: r.band,
      muscles: p.muscles.filter((m) => m.avg > 0 || m.status === 'below').map((m) => ({ muscle: m.muscle, avg_sets: m.avg, status: m.status })),
    })) ?? null,
    records: { count: r.records.count, latest: r.records.latest.map((x) => ({ name: x.name, date: new Date(x.at).toISOString().slice(0, 10) })) },
    bodyweight: r.bodyweight ? { start_kg: r.bodyweight.startKg, end_kg: r.bodyweight.endKg, change_kg: r.bodyweight.changeKg } : null,
    rules_version: r.rulesVersion,
  };
}
