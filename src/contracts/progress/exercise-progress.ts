/**
 * One lift's progress over a range: the numbers behind the exercise
 * Progress tab (app), the web exercise page and MCP/Ask exercise history.
 * Pure functions over working sets, so every surface says the same thing.
 *
 * Dates are local calendar days ('YYYY-MM-DD'); weights are kg. e1RM is
 * Epley, the same formula as the app's charts (`coaching/progression.e1rm`).
 */
import { e1rm } from '../coaching/progression';
import type { SectionDef } from '../layout/sections';

/**
 * The Progress tab's sections, in default order. App and web both resolve
 * the person's saved layout (prefs.sectionLayouts['exercise.progress'])
 * against this list. Charts and the two analyses below records stay app-only
 * on the web for now; web shows overview, rep bests and records.
 */
export const EXERCISE_PROGRESS_SECTIONS: readonly SectionDef[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'e1rm', label: 'Estimated 1RM' },
  { id: 'volume', label: 'Best set volume' },
  { id: 'heaviest', label: 'Heaviest weight' },
  { id: 'repBests', label: 'Best weight by reps' },
  { id: 'records', label: 'Records' },
  { id: 'frequency', label: 'Sets per week', defaultHidden: true },
  { id: 'mix', label: 'Rep ranges', defaultHidden: true },
];

export type ProgressRange = '1m' | '3m' | '1y' | 'all';

export const PROGRESS_RANGES: readonly { value: ProgressRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
];

export const DEFAULT_PROGRESS_RANGE: ProgressRange = '3m';

/** Words for the window before the range, used beside a change ("vs previous 3 months"). */
export const PREVIOUS_SPAN: Record<ProgressRange, string> = {
  '1m': 'vs previous month',
  '3m': 'vs previous 3 months',
  '1y': 'vs previous year',
  all: 'since your first session',
};

/** One completed working set. */
export interface LiftSet {
  date: string;
  weightKg: number;
  reps: number;
}

/** One day's best for the lift. */
export interface LiftDay {
  date: string;
  bestE1rm: number;
  heaviestKg: number;
  /** Best single set's weight × reps. */
  bestSetVolume: number;
  /** The set behind `bestE1rm`. */
  bestWeightKg: number;
  bestReps: number;
  /** Most reps in one set (bodyweight lifts have no load to chart). */
  mostReps: number;
  sets: number;
}

const DAY_MS = 86_400_000;
const RANGE_DAYS: Record<Exclude<ProgressRange, 'all'>, number> = { '1m': 30, '3m': 91, '1y': 365 };

/** Rep counts the "best weight for N reps" table reports. */
export const REP_BEST_TARGETS = [1, 3, 5, 8, 10, 12] as const;

/** Rep-range buckets for the mix: strength, hypertrophy, endurance. */
export const REP_MIX_BUCKETS = [
  { id: 'low', label: '1–5 reps', min: 1, max: 5 },
  { id: 'mid', label: '6–12 reps', min: 6, max: 12 },
  { id: 'high', label: '13+ reps', min: 13, max: Infinity },
] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

function dayMs(date: string): number {
  // Noon UTC: day arithmetic without DST edges.
  return Date.parse(`${date}T12:00:00Z`);
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return isoDay(dayMs(date) + days * DAY_MS);
}

/** First day inside the range, or null for 'all'. */
export function rangeStart(range: ProgressRange, today: string): string | null {
  if (range === 'all') return null;
  return addDays(today, -(RANGE_DAYS[range] - 1));
}

/** Group sets by day, oldest first. Sets without reps are dropped. */
export function liftDays(sets: readonly LiftSet[]): LiftDay[] {
  const byDay = new Map<string, LiftDay>();
  for (const s of sets) {
    if (!(s.reps > 0) || !(s.weightKg >= 0)) continue;
    const est = e1rm(s.weightKg, s.reps);
    let d = byDay.get(s.date);
    if (!d) {
      d = { date: s.date, bestE1rm: 0, heaviestKg: 0, bestSetVolume: 0, bestWeightKg: 0, bestReps: 0, mostReps: 0, sets: 0 };
      byDay.set(s.date, d);
    }
    d.sets += 1;
    d.heaviestKg = Math.max(d.heaviestKg, s.weightKg);
    d.bestSetVolume = Math.max(d.bestSetVolume, round2(s.weightKg * s.reps));
    d.mostReps = Math.max(d.mostReps, s.reps);
    if (est > d.bestE1rm || (d.bestE1rm === 0 && d.bestReps === 0)) {
      d.bestE1rm = est;
      d.bestWeightKg = s.weightKg;
      d.bestReps = s.reps;
    }
  }
  return [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function daysInRange(days: readonly LiftDay[], start: string | null): LiftDay[] {
  return start ? days.filter((d) => d.date >= start) : [...days];
}

export interface ProgressOverview {
  sessions: number;
  sets: number;
  /** Best e1RM in the range (kg); 0 for a bodyweight lift. */
  bestE1rm: number;
  /** What it's compared with: the window before the range, or the first session for 'all'. */
  compareE1rm: number | null;
  changeKg: number | null;
  changePct: number | null;
  /** Most reps in one set in the range, for lifts with no load. */
  mostReps: number;
  /** Sessions per week across the range (one decimal). */
  perWeek: number;
}

/**
 * The headline: best e1RM in the range against the equal window before it
 * (or, for 'all', the first session). No comparison when there's nothing
 * honest to compare with.
 */
export function progressOverview(days: readonly LiftDay[], range: ProgressRange, today: string): ProgressOverview {
  const start = rangeStart(range, today);
  const inRange = daysInRange(days, start);
  const bestE1rm = Math.max(0, ...inRange.map((d) => d.bestE1rm));
  let compareE1rm: number | null = null;
  if (start) {
    const prevStart = addDays(start, -RANGE_DAYS[range as Exclude<ProgressRange, 'all'>]);
    const prev = days.filter((d) => d.date >= prevStart && d.date < start);
    if (prev.length) compareE1rm = Math.max(...prev.map((d) => d.bestE1rm));
  } else if (inRange.length >= 2) {
    compareE1rm = inRange[0]!.bestE1rm;
  }
  const comparable = compareE1rm != null && compareE1rm > 0 && bestE1rm > 0 && inRange.length > 0;
  const changeKg = comparable ? round2(bestE1rm - compareE1rm!) : null;
  const changePct = comparable ? Math.round(((bestE1rm - compareE1rm!) / compareE1rm!) * 1000) / 10 : null;
  const spanDays = start
    ? RANGE_DAYS[range as Exclude<ProgressRange, 'all'>]
    : inRange.length
      ? Math.max(7, (dayMs(today) - dayMs(inRange[0]!.date)) / DAY_MS + 1)
      : 7;
  return {
    sessions: inRange.length,
    sets: inRange.reduce((n, d) => n + d.sets, 0),
    bestE1rm: round2(bestE1rm),
    compareE1rm: comparable ? round2(compareE1rm!) : null,
    changeKg,
    changePct,
    mostReps: Math.max(0, ...inRange.map((d) => d.mostReps)),
    perWeek: Math.round((inRange.length / (spanDays / 7)) * 10) / 10,
  };
}

export interface RepBest {
  reps: number;
  /** Heaviest weight lifted for at least `reps` reps in the range. */
  weightKg: number;
  date: string;
  /** How much it beat the best before the range; null if not beaten or no range. */
  gainKg: number | null;
}

/**
 * Best weight for at least N reps, for each N in REP_BEST_TARGETS that has a
 * set in the range. A 100 kg × 6 counts as a 5-rep best too.
 */
export function repBests(sets: readonly LiftSet[], range: ProgressRange, today: string): RepBest[] {
  const start = rangeStart(range, today);
  const out: RepBest[] = [];
  for (const target of REP_BEST_TARGETS) {
    let best: LiftSet | null = null;
    let before = 0;
    for (const s of sets) {
      if (s.reps < target || !(s.weightKg > 0)) continue;
      if (start && s.date < start) {
        before = Math.max(before, s.weightKg);
      } else if (!best || s.weightKg > best.weightKg || (s.weightKg === best.weightKg && s.date < best.date)) {
        best = s;
      }
    }
    if (!best) continue;
    out.push({
      reps: target,
      weightKg: best.weightKg,
      date: best.date,
      gainKg: start && before > 0 && best.weightKg > before ? round2(best.weightKg - before) : null,
    });
  }
  return out;
}

export interface RepMixSlice {
  id: (typeof REP_MIX_BUCKETS)[number]['id'];
  label: string;
  sets: number;
  /** Whole percent of the range's sets. */
  pct: number;
}

/** Share of working sets in each rep range. */
export function repMix(sets: readonly LiftSet[], range: ProgressRange, today: string): RepMixSlice[] {
  const start = rangeStart(range, today);
  const counts = REP_MIX_BUCKETS.map(() => 0);
  let total = 0;
  for (const s of sets) {
    if (start && s.date < start) continue;
    if (!(s.reps > 0)) continue;
    const i = REP_MIX_BUCKETS.findIndex((b) => s.reps >= b.min && s.reps <= b.max);
    if (i < 0) continue;
    counts[i] += 1;
    total += 1;
  }
  return REP_MIX_BUCKETS.map((b, i) => ({
    id: b.id,
    label: b.label,
    sets: counts[i]!,
    pct: total ? Math.round((counts[i]! / total) * 100) : 0,
  }));
}

export interface FrequencyBucket {
  /** First day of the week or month. */
  start: string;
  sessions: number;
  sets: number;
}

/**
 * Sessions and sets per week (1M, 3M) or per month (1Y, All), every bucket
 * in the range included so the bars span the chart.
 */
export function liftFrequency(
  days: readonly LiftDay[],
  range: ProgressRange,
  today: string,
  weekStartsOn: 'monday' | 'sunday' = 'monday',
): { by: 'week' | 'month'; buckets: FrequencyBucket[] } {
  const by = range === '1m' || range === '3m' ? 'week' : 'month';
  const start = rangeStart(range, today) ?? days[0]?.date ?? today;
  const keyOf = (date: string): string => {
    if (by === 'month') return `${date.slice(0, 7)}-01`;
    const dow = new Date(dayMs(date)).getUTCDay();
    const back = weekStartsOn === 'monday' ? (dow + 6) % 7 : dow;
    return addDays(date, -back);
  };
  const buckets: FrequencyBucket[] = [];
  const index = new Map<string, FrequencyBucket>();
  let cursor = keyOf(start);
  const last = keyOf(today);
  // A year of months or ~14 weeks at most; 'all' is capped to the last 24 months.
  if (by === 'month') {
    const minMonth = keyOf(addDays(today, -730));
    if (cursor < minMonth) cursor = minMonth;
  }
  while (cursor <= last) {
    const b = { start: cursor, sessions: 0, sets: 0 };
    buckets.push(b);
    index.set(cursor, b);
    if (by === 'week') cursor = addDays(cursor, 7);
    else {
      const [y, m] = cursor.split('-').map(Number) as [number, number];
      cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    }
  }
  for (const d of days) {
    const b = index.get(keyOf(d.date));
    if (!b) continue;
    b.sessions += 1;
    b.sets += d.sets;
  }
  return { by, buckets };
}

export interface RecordMoment {
  date: string;
  e1rm: number;
  weightKg: number;
  reps: number;
  /** Over the previous best e1RM. */
  gainKg: number;
}

/**
 * Days that set a new best e1RM, newest first, within the range. The first
 * session ever is a baseline, not a record.
 */
export function recordTimeline(days: readonly LiftDay[], range: ProgressRange, today: string, limit = 8): RecordMoment[] {
  const start = rangeStart(range, today);
  const out: RecordMoment[] = [];
  let best = 0;
  days.forEach((d, i) => {
    if (i > 0 && d.bestE1rm > best && best > 0 && (!start || d.date >= start)) {
      out.push({ date: d.date, e1rm: d.bestE1rm, weightKg: d.bestWeightKg, reps: d.bestReps, gainKg: round2(d.bestE1rm - best) });
    }
    best = Math.max(best, d.bestE1rm);
  });
  return out.reverse().slice(0, limit);
}

/** Everything the Progress tab shows, in one call (MCP/Ask use this too). */
export interface ExerciseProgress {
  range: ProgressRange;
  overview: ProgressOverview;
  repBests: RepBest[];
  repMix: RepMixSlice[];
  records: RecordMoment[];
}

export function exerciseProgress(sets: readonly LiftSet[], range: ProgressRange, today: string): ExerciseProgress {
  const days = liftDays(sets);
  return {
    range,
    overview: progressOverview(days, range, today),
    repBests: repBests(sets, range, today),
    repMix: repMix(sets, range, today),
    records: recordTimeline(days, range, today),
  };
}
