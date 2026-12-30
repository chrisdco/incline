import { isWorkingSet, muscleCredits } from '@/contracts/coaching/muscle-sets';
import { compareLast7, compareSoFar, type SoFarPeriod } from '@/contracts/progress/so-far';
import { openDatabase } from '../client';
import { getPeriodPrs, getProgressPrStats } from './coaching/prs';
import { estimated1RM, isoDate, startOfWeek } from '../calc';
import { computeBestWeeklyStreak, computeWeeklyStreak, countLocalDays, localDayKey } from '@/lib/consistency';
import { ghostWorkingSql } from '@/lib/session-ghost';
import type {
  DailyVolume,
  MonthlyVolume,
  MuscleDistribution,
  MuscleGroup,
  PeriodStats,
  ProgressRange,
  ProgressStats,
  VolumeSoFar,
  WeeklyVolume,
  WorkoutLog,
} from '../types';
import {
  getWorkingVolumes,
  mapLog,
  type LogRow,
} from './helpers';

/** Consecutive weeks (ending this week) that contain at least one session. */
export async function getStreak(now = Date.now()): Promise<number> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ started_at: number }>('SELECT started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at DESC');
  return computeWeeklyStreak(rows.map((r) => r.started_at), now);
}

export interface WeeklyConsistency {
  weekStartMs: number;
  sessionsThisWeek: number;
  goal: number;
  goalMet: boolean;
  sessionsToGoal: number;
  currentWeeklyStreak: number;
  bestWeeklyStreak: number;
}

/** Sessions in the week containing `now` (Monday-based week bounds). */
export async function getSessionsInWeek(weekStartMs: number): Promise<number> {
  const db = await openDatabase();
  const end = addDays(weekStartMs, 7);
  const row = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?',
    weekStartMs,
    end,
  );
  return row?.c ?? 0;
}

/** Best consecutive weeks-with-session streak ever (Monday-based). */
export async function getBestWeeklyStreak(): Promise<number> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ started_at: number }>(
    'SELECT started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at ASC',
  );
  return computeBestWeeklyStreak(rows.map((r) => r.started_at));
}

export async function getWeeklyConsistency(weeklyGoal: number, now = Date.now()): Promise<WeeklyConsistency> {
  const weekStartMs = startOfWeek(now);
  const sessionsThisWeek = await getSessionsInWeek(weekStartMs);
  const goal = Math.max(0, weeklyGoal);
  const goalMet = goal > 0 && sessionsThisWeek >= goal;
  const sessionsToGoal = goal > 0 ? Math.max(0, goal - sessionsThisWeek) : 0;
  const [currentWeeklyStreak, bestWeeklyStreak] = await Promise.all([
    getStreak(now),
    getBestWeeklyStreak(),
  ]);
  return {
    weekStartMs,
    sessionsThisWeek,
    goal,
    goalMet,
    sessionsToGoal,
    currentWeeklyStreak,
    bestWeeklyStreak,
  };
}

/**
 * Sets per muscle for finished workouts started in [from, to), counted by the
 * shared rule (contracts/coaching/muscle-sets). Kilos stay with the main muscle.
 */
export async function muscleDistributionBetween(from: number, to = Number.MAX_SAFE_INTEGER): Promise<MuscleDistribution[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ exercise_id: number; primary_muscle: string; set_type: string | null; reps: number; n: number; volume: number }>(
    `SELECT s.exercise_id, e.primary_muscle, s.set_type, s.reps, COUNT(*) as n,
       COALESCE(SUM(CASE WHEN ${ghostWorkingSql('s')} THEN s.weight * s.reps ELSE 0 END), 0) as volume
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id JOIN exercises e ON e.id = s.exercise_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL AND s.completed = 1
       AND w.started_at >= ? AND w.started_at < ?
     GROUP BY s.exercise_id, s.set_type, s.reps`,
    from,
    to,
  );
  const helpers = new Map<number, string[]>();
  for (const h of await db.getAllAsync<{ exercise_id: number; muscle: string }>(
    `SELECT exercise_id, muscle FROM exercise_secondary_muscles WHERE exercise_id IN (
       SELECT s.exercise_id FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
       WHERE w.started_at >= ? AND w.started_at < ?)`,
    from,
    to,
  )) {
    helpers.set(h.exercise_id, [...(helpers.get(h.exercise_id) ?? []), h.muscle]);
  }
  const out = new Map<string, MuscleDistribution>();
  for (const r of rows) {
    if (!isWorkingSet({ setType: r.set_type, reps: r.reps })) continue;
    for (const c of muscleCredits(r.primary_muscle, helpers.get(r.exercise_id) ?? [])) {
      const m = out.get(c.muscle) ?? { muscle: c.muscle as MuscleGroup, sets: 0, volume: 0 };
      m.sets += r.n * c.sets;
      if (c.muscle === r.primary_muscle) m.volume += r.volume;
      out.set(c.muscle, m);
    }
  }
  return [...out.values()].sort((a, b) => b.sets - a.sets);
}

export async function getProgressStats(weeks = 8): Promise<ProgressStats> {
  const db = await openDatabase();
  const now = Date.now();
  const weekStart = startOfWeek(now);
  const since = addDays(weekStart, -(weeks - 1) * 7);

  const totals = await db.getFirstAsync<{ c: number; last: number | null }>(
    'SELECT COUNT(*) as c, MAX(started_at) as last FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL',
  );
  // All-time working volume: derived from set rows so warm-ups never inflate
  // milestones or KPIs (stored total_volume keeps the full-sets figure).
  const allTimeWorking = await db.getFirstAsync<{ v: number }>(
    `SELECT COALESCE(SUM(s.weight * s.reps), 0) as v
     FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND ${ghostWorkingSql('s')}`,
  );
  const setCount = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL AND s.completed = 1',
  );

  const logs = await db.getAllAsync<{ id: number; started_at: number }>(
    'SELECT id, started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? ORDER BY started_at',
    since,
  );
  const working = await getWorkingVolumes(logs.map((l) => l.id));
  const buckets: WeeklyVolume[] = [];
  for (let i = 0; i < weeks; i++) {
    const ws = addDays(weekStart, -(weeks - 1 - i) * 7);
    buckets.push({ weekStart: isoDate(ws), volume: 0, sessions: 0 });
  }
  for (const l of logs) {
    const ws = isoDate(startOfWeek(l.started_at));
    const b = buckets.find((x) => x.weekStart === ws);
    if (b) { b.volume += working.get(l.id) ?? 0; b.sessions += 1; }
  }

  const muscleDistribution = await muscleDistributionBetween(since);

  const { prs, prEventCount } = await getProgressPrStats();

  return {
    totalSessions: totals?.c ?? 0,
    totalVolume: allTimeWorking?.v ?? 0,
    totalSets: setCount?.c ?? 0,
    streak: await getStreak(),
    weeklyVolume: buckets,
    muscleDistribution,
    prs,
    prEventCount,
    lastSessionAt: totals?.last ?? null,
  };
}

const DAY_MS = 86_400_000;

/** Inclusive lookback length; `all` has no bound. */
const RANGE_MS: Record<Exclude<ProgressRange, 'all'>, number> = {
  '1w': 7 * DAY_MS,
  '30d': 30 * DAY_MS,
  '3m': 90 * DAY_MS,
  '1y': 365 * DAY_MS,
};

/** How many week buckets to materialize for the volume chart. */
function weeklyBucketCount(range: ProgressRange): number {
  if (range === '1w') return 2;
  if (range === '30d') return 5;
  if (range === '3m') return 13;
  // 1y / all — weekly series is unused; monthly chart is shown instead.
  return 52;
}

function rangeSince(range: ProgressRange, now: number): number {
  if (range === 'all') return 0;
  return now - RANGE_MS[range];
}

function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Time-windowed progress stats used by Progress + Muscle distribution.
 * Returns weekly/monthly volume series, muscle distribution, PRs, and
 * previous-period muscle distribution for radar comparison.
 */
export async function getPeriodStats(range: ProgressRange): Promise<PeriodStats> {
  const db = await openDatabase();
  const now = Date.now();
  const since = rangeSince(range, now);
  const weeks = weeklyBucketCount(range);
  const weekStart = startOfWeek(now);

  // Bucket setup
  const weekly: WeeklyVolume[] = [];
  const weeklyMap = new Map<string, WeeklyVolume>();
  for (let i = 0; i < weeks; i++) {
    const ws = addDays(weekStart, -(weeks - 1 - i) * 7);
    const key = isoDate(ws);
    const bucket = { weekStart: key, volume: 0, sessions: 0 };
    weekly.push(bucket);
    weeklyMap.set(key, bucket);
  }

  const logs = await db.getAllAsync<{ id: number; started_at: number }>(
    'SELECT id, started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? ORDER BY started_at',
    since,
  );
  const working = await getWorkingVolumes(logs.map((l) => l.id));

  const monthlyMap = new Map<string, MonthlyVolume>();
  let totalVolume = 0;
  let sessions = 0;
  const trendLogs: { started_at: number; volume: number }[] = [];
  for (const l of logs) {
    const v = working.get(l.id) ?? 0;
    totalVolume += v;
    sessions += 1;
    trendLogs.push({ started_at: l.started_at, volume: v });
    const wk = isoDate(startOfWeek(l.started_at));
    const wb = weeklyMap.get(wk);
    if (wb) { wb.volume += v; wb.sessions += 1; }
    const mk = monthKey(l.started_at);
    const mb = monthlyMap.get(mk);
    if (mb) { mb.volume += v; mb.sessions += 1; }
    else { monthlyMap.set(mk, { month: mk, volume: v, sessions: 1 }); }
  }
  const monthly = contiguousMonths(monthlyMap, range === 'all' ? logs[0]?.started_at ?? now : now - 11 * 31 * DAY_MS, now);
  const daily = lastDays(trendLogs, now, 7);

  const setCount = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM set_entries s JOIN workout_logs w ON w.id = s.workout_log_id WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND s.deleted_at IS NULL AND s.completed = 1 AND w.started_at >= ?',
    since,
  );

  const muscleDistribution = await muscleDistributionBetween(since);

  let previousMuscleDistribution: MuscleDistribution[] = [];
  if (range !== 'all') {
    const windowMs = RANGE_MS[range];
    const prevSince = since - windowMs;
    previousMuscleDistribution = await muscleDistributionBetween(prevSince, since);
  }

  // Celebration PRs in the window (all-time leaderboard when range is `all`)
  const prs = await getPeriodPrs(since, range === 'all' ? null : now);

  return {
    range,
    sessions,
    totalVolume,
    totalSets: setCount?.c ?? 0,
    streak: await getStreak(),
    weeklyVolume: weekly,
    monthlyVolume: monthly,
    dailyVolume: daily,
    muscleDistribution,
    previousMuscleDistribution,
    prs,
    volumeSoFar: await getVolumeSoFar(range, now),
  };
}

/** Every month from `from` to `now`, zero-filled, so the chart never shows gaps as missing bars. */
export function contiguousMonths(map: Map<string, MonthlyVolume>, from: number, now: number): MonthlyVolume[] {
  const out: MonthlyVolume[] = [];
  const d = new Date(from);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  const end = monthKey(now);
  for (let guard = 0; guard < 600; guard++) {
    const key = monthKey(d.getTime());
    out.push(map.get(key) ?? { month: key, volume: 0, sessions: 0 });
    if (key === end) break;
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

/** The last `n` local days (today last), zero-filled. */
export function lastDays(logs: { started_at: number; volume: number }[], now: number, n: number): DailyVolume[] {
  const out: DailyVolume[] = [];
  const index = new Map<string, DailyVolume>();
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (n - 1));
  for (let i = 0; i < n; i++) {
    const day = isoDate(d.getTime());
    const b = { day, volume: 0, sessions: 0 };
    out.push(b);
    index.set(day, b);
    d.setDate(d.getDate() + 1);
  }
  for (const l of logs) {
    const b = index.get(isoDate(l.started_at));
    if (b) {
      b.volume += l.volume;
      b.sessions += 1;
    }
  }
  return out;
}

const midnight = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);
const addDays = (ts: number, n: number) => {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return d.getTime();
};

/** Volume of the running week (month for 1Y and All, seven days for 7d) against the same days before. */
async function getVolumeSoFar(range: ProgressRange, now: number): Promise<VolumeSoFar> {
  const period: SoFarPeriod = range === '1w' ? 'last7' : range === '1y' || range === 'all' ? 'month' : 'week';
  const today = midnight(now);
  const monthStart = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1);
  const start = period === 'last7' ? addDays(today, -6) : period === 'week' ? startOfWeek(now) : monthStart.getTime();
  const prevStart =
    period === 'month' ? new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1).getTime() : addDays(start, -7);

  const db = await openDatabase();
  const logs = await db.getAllAsync<{ id: number; started_at: number }>(
    'SELECT id, started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at <= ?',
    prevStart,
    now,
  );
  const working = await getWorkingVolumes(logs.map((l) => l.id));
  const current: number[] = [];
  const previous: number[] = [];
  const counts: [number[], number[]] = [[], []];
  for (const l of logs) {
    const [days, from] = l.started_at >= start ? [current, start] : [previous, prevStart];
    // Rounded: a day across a clock change is 23 or 25 hours.
    const i = Math.round((midnight(l.started_at) - from) / DAY_MS);
    days[i] = (days[i] ?? 0) + (working.get(l.id) ?? 0);
    const count = counts[days === current ? 0 : 1];
    count[i] = (count[i] ?? 0) + 1;
  }
  const sum = (d: number[]) => d.reduce((a, v) => a + (v ?? 0), 0);
  if (period === 'last7') {
    return { ...compareLast7(sum(current), sum(previous)), sessions: { now: sum(counts[0]), before: sum(counts[1]) }, period, byDay: '' };
  }
  const soFar = compareSoFar(current, previous, Math.round((today - start) / DAY_MS));
  const day = new Date(addDays(prevStart, Math.max(0, soFar.through)));
  const byDay = day.toLocaleDateString(undefined, period === 'week' ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
  const sessions = { now: sum(counts[0]), before: sum(counts[1].slice(0, Math.max(0, soFar.through + 1))) };
  return { ...soFar, sessions, period, byDay };
}

/** Returns timestamps of local-midnight for each distinct day with completed workouts. */
export async function getWorkoutDays(): Promise<number[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ started_at: number }>(
    'SELECT started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at',
  );
  const seen = new Set<string>();
  const days: number[] = [];
  for (const r of rows) {
    const d = new Date(r.started_at);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    days.push(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
  }
  return days;
}

/**
 * Sum completed session volume per local calendar day.
 * Keys are `YYYY-MM-DD` (local). Multiple sessions on one day are summed.
 */
export async function getDailyVolumeByDate(): Promise<Record<string, number>> {
  const metrics = await getDailyCalendarMetrics();
  const map: Record<string, number> = {};
  for (const [key, m] of Object.entries(metrics)) map[key] = m.volume;
  return map;
}

export interface DailyCalendarMetrics {
  /** Working-set volume for the day (warm-ups excluded). */
  volume: number;
  /** Max estimated 1RM across completed sets that day. */
  intensity: number;
  /** Sum of completed reps that day. */
  reps: number;
  /** Distinct completed sessions that day (presence). */
  sessions: number;
}

/**
 * Per-day training load metrics for calendar heatmaps.
 * Keys are local `YYYY-MM-DD`.
 */
export async function getDailyCalendarMetrics(): Promise<Record<string, DailyCalendarMetrics>> {
  const db = await openDatabase();
  const logs = await db.getAllAsync<{ id: number; started_at: number }>(
    'SELECT id, started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at',
  );
  const working = await getWorkingVolumes(logs.map((l) => l.id));
  const map: Record<string, DailyCalendarMetrics & { _logIds: Set<number> }> = {};

  for (const log of logs) {
    const key = localDayKey(log.started_at);
    let bucket = map[key];
    if (!bucket) {
      bucket = { volume: 0, intensity: 0, reps: 0, sessions: 0, _logIds: new Set() };
      map[key] = bucket;
    }
    if (!bucket._logIds.has(log.id)) {
      bucket._logIds.add(log.id);
      bucket.sessions += 1;
      bucket.volume += working.get(log.id) ?? 0;
    }
  }

  const sets = await db.getAllAsync<{ started_at: number; weight: number; reps: number }>(
    `SELECT w.started_at as started_at, s.weight as weight, s.reps as reps
     FROM set_entries s
     JOIN workout_logs w ON w.id = s.workout_log_id
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL
       AND s.deleted_at IS NULL AND s.completed = 1`,
  );
  for (const s of sets) {
    const key = localDayKey(s.started_at);
    let bucket = map[key];
    if (!bucket) {
      bucket = { volume: 0, intensity: 0, reps: 0, sessions: 0, _logIds: new Set() };
      map[key] = bucket;
    }
    bucket.reps += s.reps ?? 0;
    const e1rm = estimated1RM(s.weight ?? 0, s.reps ?? 0);
    if (e1rm > bucket.intensity) bucket.intensity = e1rm;
  }

  const out: Record<string, DailyCalendarMetrics> = {};
  for (const [key, b] of Object.entries(map)) {
    out[key] = {
      volume: b.volume,
      intensity: b.intensity,
      reps: b.reps,
      sessions: b.sessions,
    };
  }
  return out;
}

/** Returns completed workout logs within a date range (start/end in ms). */
export async function getWorkoutsByDateRange(startMs: number, endMs: number): Promise<WorkoutLog[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<LogRow>(
    `SELECT * FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ? ORDER BY started_at`,
    startMs, endMs,
  );
  return rows.map(mapLog);
}

/** Returns completed workout logs for a specific day (given epoch ms for the day start). */
export async function getWorkoutsForDay(dayMs: number): Promise<WorkoutLog[]> {
  const db = await openDatabase();
  const nextDay = addDays(dayMs, 1);
  const rows = await db.getAllAsync<LogRow>(
    `SELECT * FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ? ORDER BY started_at`,
    dayMs, nextDay,
  );
  return rows.map(mapLog);
}

/**
 * Number of distinct *local* calendar days with a completed workout in a
 * range (#150: `started_at / 86400000` bucketed by UTC day, so a session
 * near midnight counted on the wrong day for non-UTC users).
 */
export async function getWorkoutCountInRange(startMs: number, endMs: number): Promise<number> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ started_at: number }>(
    'SELECT started_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?',
    startMs, endMs,
  );
  return countLocalDays(rows.map((r) => r.started_at));
}

export interface WidgetWeekStats {
  /** Mon..Sun of the current week: true when a finished workout started that day. */
  trainedDays: boolean[];
  /** Index into trainedDays for today (0 = Monday). */
  todayIndex: number;
  /** Working volume (kg) per day this week, Monday first. Sums to volumeThisWeek. */
  dailyVolume: number[];
  /** Working volume in kg this week. */
  volumeThisWeek: number;
  /**
   * Last week up to the same weekday and time — a fair mid-week comparison
   * (Wednesday against last Wednesday), the same rule as the Month widget.
   */
  volumeLastWeek: number;
}

/** One query for the week widgets: day dots, daily bars and week-over-week volume. */
export async function getWidgetWeekStats(now = Date.now()): Promise<WidgetWeekStats> {
  const db = await openDatabase();
  const weekStart = startOfWeek(now);
  const lastWeekStart = addDays(weekStart, -7);
  const lastWeekCutoff = now - 7 * 86_400_000;
  const logs = await db.getAllAsync<{ started_at: number; v: number }>(
    `SELECT w.started_at,
       COALESCE((SELECT SUM(s.weight * s.reps) FROM set_entries s
                 WHERE s.workout_log_id = w.id AND ${ghostWorkingSql('s')}), 0) as v
     FROM workout_logs w
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ?`,
    lastWeekStart,
  );
  const trainedDays = Array.from({ length: 7 }, () => false);
  const dailyVolume = Array.from({ length: 7 }, () => 0);
  let volumeThisWeek = 0;
  let volumeLastWeek = 0;
  for (const l of logs) {
    if (l.started_at >= weekStart) {
      const idx = (new Date(l.started_at).getDay() + 6) % 7;
      trainedDays[idx] = true;
      dailyVolume[idx] += l.v;
      volumeThisWeek += l.v;
    } else if (l.started_at < lastWeekCutoff) {
      volumeLastWeek += l.v;
    }
  }
  return {
    trainedDays,
    todayIndex: (new Date(now).getDay() + 6) % 7,
    dailyVolume,
    volumeThisWeek,
    volumeLastWeek,
  };
}

export interface WidgetMonthStats {
  /** Local midnight of the 1st of this month. */
  monthStart: number;
  /** Days of the month (1-based) with a finished workout. */
  trainedDates: number[];
  workouts: number;
  durationSec: number;
  volume: number;
}

export interface WidgetExtraStats {
  month: WidgetMonthStats;
  /** Up to 6 routines, most recently trained first, then newest. */
  routines: { id: number; name: string; lastAt: number | null }[];
}

/** Two queries feeding the calendar and routines widgets. */
export async function getWidgetExtraStats(now = Date.now()): Promise<WidgetExtraStats> {
  const db = await openDatabase();
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();

  const logs = await db.getAllAsync<{ started_at: number; ended_at: number; duration_seconds: number; v: number }>(
    `SELECT w.started_at, w.ended_at, w.duration_seconds,
       COALESCE((SELECT SUM(s.weight * s.reps) FROM set_entries s
                 WHERE s.workout_log_id = w.id AND ${ghostWorkingSql('s')}), 0) as v
     FROM workout_logs w
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ?`,
    monthStart,
  );

  const month: WidgetMonthStats = {
    monthStart,
    trainedDates: [],
    workouts: 0,
    durationSec: 0,
    volume: 0,
  };
  const dates = new Set<number>();
  for (const l of logs) {
    // Stored duration excludes pauses; fall back to wall time for old rows.
    const dur = l.duration_seconds > 0 ? l.duration_seconds : Math.max(0, (l.ended_at - l.started_at) / 1000);
    dates.add(new Date(l.started_at).getDate());
    month.workouts += 1;
    month.durationSec += dur;
    month.volume += l.v;
  }
  month.trainedDates = [...dates].sort((a, b) => a - b);

  const routines = await db.getAllAsync<{ id: number; name: string; lastAt: number | null }>(
    `SELECT t.id, t.name, u.last AS lastAt FROM workout_templates t
     LEFT JOIN (SELECT template_id, MAX(started_at) as last FROM workout_logs
                WHERE deleted_at IS NULL GROUP BY template_id) u ON u.template_id = t.id
     WHERE t.deleted_at IS NULL
     ORDER BY u.last IS NULL, u.last DESC, t.is_custom DESC, t.name
     LIMIT 6`,
  );

  return { month, routines };
}
