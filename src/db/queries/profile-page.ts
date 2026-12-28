import { openDatabase } from '../client';
import { getAllTimePrLeaderboard, getCelebrationPrsInWindow } from './coaching/prs';
import { getStreak } from './progress';
import { getWorkingVolumes } from './helpers';
import { exerciseRefKeyFromRow, type ExerciseRefRow } from '@/sync/exercise-ref';
import {
  PROFILE_WEEKS,
  profileMood,
  weekStart,
  weeklyBuckets,
  type WeekBucket,
} from '@/contracts/social/profile';
import type { MascotMood } from '@/contracts/visual/mascot';
import type { PR } from '../types';

const DAY = 86_400_000;

export interface PinnedLift {
  key: string;
  exerciseId: number;
  name: string;
  /** Null when the lift has no working sets yet. */
  pr: PR | null;
  /** The best was set in the last 7 days. */
  recent: boolean;
}

export interface ProfilePage {
  totalWorkouts: number;
  sessionsThisWeek: number;
  streakWeeks: number;
  weeks: WeekBucket[];
  pinned: PinnedLift[];
  mood: { mood: MascotMood; reason: string };
}

/**
 * Everything the profile body needs in a fixed number of queries (no per-row
 * reads): totals, 12 week buckets, pinned lifts, and Tilt's mood inputs.
 */
export async function getProfilePage(pinnedKeys: readonly string[], weekStartsOn: 0 | 1, now = Date.now()): Promise<ProfilePage> {
  const db = await openDatabase();
  const firstWeek = weekStart(now, weekStartsOn) - (PROFILE_WEEKS - 1) * 7 * DAY - DAY;

  const totals = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL',
  );
  const logs = await db.getAllAsync<{ id: number; started_at: number; ended_at: number }>(
    'SELECT id, started_at, ended_at FROM workout_logs WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? ORDER BY started_at',
    firstWeek,
  );
  const working = await getWorkingVolumes(logs.map((l) => l.id));
  const weeks = weeklyBuckets(
    logs.map((l) => ({ startedAt: l.started_at, volumeKg: working.get(l.id) ?? 0, durationMs: l.ended_at - l.started_at })),
    now,
    weekStartsOn,
  );

  const pinned = await loadPinned(pinnedKeys, now);
  const streakWeeks = await getStreak(now);
  const recentPr = (await getCelebrationPrsInWindow(now - 7 * DAY, now, 1)).length > 0;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const trainedToday = logs.some((l) => l.started_at >= today.getTime());
  const sessionsThisWeek = weeks[weeks.length - 1]?.sessions ?? 0;
  const daysIntoWeek = Math.floor((now - weekStart(now, weekStartsOn)) / DAY);
  const streakAtRisk = streakWeeks > 0 && sessionsThisWeek === 0 && daysIntoWeek >= 4;

  return {
    totalWorkouts: totals?.c ?? 0,
    sessionsThisWeek,
    streakWeeks,
    weeks,
    pinned,
    // Rest-day input waits on program plumbing; the other three cover the common moods.
    mood: profileMood({ trainedToday, recentPr, streakAtRisk, restDay: false }),
  };
}

async function loadPinned(keys: readonly string[], now: number): Promise<PinnedLift[]> {
  if (keys.length === 0) return [];
  const db = await openDatabase();
  const external = keys.filter((k) => k.startsWith('catalog:')).map((k) => k.slice('catalog:'.length));
  const uuids = keys.filter((k) => k.startsWith('custom:')).map((k) => k.slice('custom:'.length));
  const clauses: string[] = [];
  const args: string[] = [];
  if (external.length) {
    clauses.push(`(is_custom = 0 AND external_id IN (${external.map(() => '?').join(',')}))`);
    args.push(...external);
  }
  if (uuids.length) {
    clauses.push(`(is_custom = 1 AND uuid IN (${uuids.map(() => '?').join(',')}))`);
    args.push(...uuids);
  }
  if (!clauses.length) return [];
  const rows = await db.getAllAsync<ExerciseRefRow & { id: number; name: string }>(
    `SELECT id, name, is_custom, uuid, external_id FROM exercises WHERE deleted_at IS NULL AND (${clauses.join(' OR ')})`,
    ...args,
  );
  const byKey = new Map<string, { id: number; name: string }>();
  for (const r of rows) {
    const k = exerciseRefKeyFromRow(r.id, r);
    if (k) byKey.set(k, { id: r.id, name: r.name });
  }
  const board = await getAllTimePrLeaderboard();
  const prById = new Map(board.map((p) => [p.exerciseId, p]));
  return keys.flatMap((key) => {
    const ex = byKey.get(key);
    if (!ex) return [];
    const pr = prById.get(ex.id) ?? null;
    return [{ key, exerciseId: ex.id, name: ex.name, pr, recent: !!pr && pr.achievedAt >= now - 7 * DAY }];
  });
}

/** Ref keys for local exercise ids (for saving pins from a picker). One query. */
export async function exerciseRefKeys(ids: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!ids.length) return out;
  const db = await openDatabase();
  const rows = await db.getAllAsync<ExerciseRefRow & { id: number }>(
    `SELECT id, is_custom, uuid, external_id FROM exercises WHERE id IN (${ids.map(() => '?').join(',')})`,
    ...ids,
  );
  for (const r of rows) {
    const k = exerciseRefKeyFromRow(r.id, r);
    if (k) out.set(r.id, k);
  }
  return out;
}
