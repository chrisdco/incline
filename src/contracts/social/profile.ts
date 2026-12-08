/**
 * Profile page logic shared by app and web (docs/decisions/PROFILE.md §1, §4):
 * Tilt's mood on the header, the 12-week chart buckets and the weekly-goal
 * strip. Pure; callers fetch workouts however they like.
 */

import type { MascotMood } from '../visual/mascot';

export const PROFILE_WEEKS = 12;
export const BIO_MAX = 150;
export const NAME_MAX = 40;
export const PINNED_LIFTS_MAX = 3;

export interface ProfileMoodInput {
  trainedToday: boolean;
  /** A new record in the last 7 days. */
  recentPr: boolean;
  /** Streak > 0, nothing logged this week yet, and the week is mostly gone. */
  streakAtRisk: boolean;
  /** Today is a planned rest day in the active program. */
  restDay: boolean;
}

/**
 * Tilt's mood on your own profile, by meaning (CHARACTER.md): a PR beats
 * training today, which beats a streak at risk, which beats a rest day.
 * `reason` is what a tap shows.
 */
export function profileMood(i: ProfileMoodInput): { mood: MascotMood; reason: string } {
  if (i.recentPr) return { mood: 'excited', reason: 'New record this week' };
  if (i.trainedToday) return { mood: 'happy', reason: 'Trained today' };
  if (i.streakAtRisk) return { mood: 'concerned', reason: 'Streak at risk this week' };
  if (i.restDay) return { mood: 'sleep', reason: 'Rest day' };
  return { mood: 'idle', reason: 'Watching' };
}

export interface WorkoutPoint {
  startedAt: number;
  volumeKg: number;
  durationMs: number;
}

export interface WeekBucket {
  /** Week start, local midnight, ms. */
  start: number;
  sessions: number;
  volumeKg: number;
  durationMs: number;
}

export type WeeklyMetric = 'volume' | 'duration' | 'sessions';

/** Local midnight of the week containing `t`; weekStartsOn 0 = Sunday, 1 = Monday. */
export function weekStart(t: number, weekStartsOn: 0 | 1): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/** Last `weeks` weeks, oldest first, the current week last (empty weeks included). */
export function weeklyBuckets(
  workouts: readonly WorkoutPoint[],
  now: number,
  weekStartsOn: 0 | 1,
  weeks: number = PROFILE_WEEKS,
): WeekBucket[] {
  const starts: number[] = [];
  let s = weekStart(now, weekStartsOn);
  for (let i = 0; i < weeks; i++) {
    starts.unshift(s);
    const d = new Date(s);
    d.setDate(d.getDate() - 7);
    s = d.getTime();
  }
  const out = starts.map((start) => ({ start, sessions: 0, volumeKg: 0, durationMs: 0 }));
  const first = starts[0];
  for (const w of workouts) {
    if (w.startedAt < first || w.startedAt > now) continue;
    const ws = weekStart(w.startedAt, weekStartsOn);
    const b = out.find((x) => x.start === ws);
    if (!b) continue;
    b.sessions += 1;
    b.volumeKg += w.volumeKg;
    b.durationMs += Math.max(0, w.durationMs);
  }
  return out;
}

export function bucketValue(b: WeekBucket, metric: WeeklyMetric): number {
  if (metric === 'sessions') return b.sessions;
  if (metric === 'duration') return b.durationMs;
  return b.volumeKg;
}

export type WeekGoalState = 'met' | 'partial' | 'none';

/** Per week: goal met, some training, or none. A goal of 0 counts any session as met. */
export function weekGoalStates(buckets: readonly WeekBucket[], weeklyGoal: number): WeekGoalState[] {
  return buckets.map((b) => {
    if (b.sessions === 0) return 'none';
    return b.sessions >= Math.max(1, weeklyGoal) ? 'met' : 'partial';
  });
}

/** Weeks in a row with any training, ending this week (or last week if this one is empty so far). */
export function weekStreak(buckets: readonly WeekBucket[]): number {
  let i = buckets.length - 1;
  if (i >= 0 && buckets[i].sessions === 0) i--;
  let n = 0;
  while (i >= 0 && buckets[i].sessions > 0) {
    n++;
    i--;
  }
  return n;
}
