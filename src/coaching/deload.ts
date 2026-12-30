import { DELOAD_COOLDOWN_DAYS, DELOAD_SCALE, FATIGUE_STREAK_WEEKS } from '@/contracts/coaching/progression';
import { TRAINING } from '@/contracts/coaching/training-rules';
import { isoDate, startOfWeek } from '@/db/calc';
import { COACHING_RULE_VERSION, type CoachingInsight } from './types';
import type { WeeklyVolume } from '@/db/types';

export const DELOAD_SNOOZE_KEY = 'coaching.deload.snoozeUntil';
export const DELOAD_APPLIED_KEY = 'coaching.deload.lastAppliedAt';

export const MIN_STREAK_WEEKS = FATIGUE_STREAK_WEEKS;
export const VOLUME_SCALE = DELOAD_SCALE;
export const ALREADY_DELOADED_RATIO = 0.7;
const SNOOZE_MS = 14 * 86_400_000;
export const COOLDOWN_DAYS = DELOAD_COOLDOWN_DAYS;
const COOLDOWN_MS = COOLDOWN_DAYS * 86_400_000;

export interface DeloadSuggestion {
  weeksTrained: number;
  volumeScale: number;
  reasonText: string;
}

export function scaleDeloadSets(targetSets: number): number {
  return Math.max(1, Math.ceil(targetSets * VOLUME_SCALE));
}

export function deloadSnoozeUntil(now = Date.now()): number {
  return now + SNOOZE_MS;
}

/** Weeks that are over: the running one can't be compared with a full one. */
export function finishedWeeks(weeks: readonly WeeklyVolume[], now: number): WeeklyVolume[] {
  const thisWeek = isoDate(startOfWeek(now));
  return weeks.filter((w) => w.weekStart < thisWeek);
}

/**
 * Suggest a deload after 4+ consecutive training weeks.
 * Skips if one of the last three weeks was easy anyway, last week already looks like a cut, or the user snoozed / just applied one.
 */
export function detectDeload(input: {
  weeklyStreak: number;
  weeklyVolumes: WeeklyVolume[];
  lastAppliedAt?: number | null;
  snoozeUntil?: number | null;
  now?: number;
}): DeloadSuggestion | null {
  const now = input.now ?? Date.now();
  if (input.weeklyStreak < MIN_STREAK_WEEKS) return null;
  if (input.snoozeUntil != null && input.snoozeUntil > now) return null;
  if (input.lastAppliedAt != null && now - input.lastAppliedAt < COOLDOWN_MS) return null;

  const finished = finishedWeeks(input.weeklyVolumes, now);
  // A week with one workout (or none) was already a rest.
  if (finished.slice(-3).some((w) => w.sessions <= TRAINING.easyWeekSessions)) return null;

  const weeks = finished.filter((w) => w.sessions > 0);
  if (weeks.length >= 2) {
    const last = weeks[weeks.length - 1];
    const prior = weeks.slice(Math.max(0, weeks.length - 4), -1);
    const priorAvg =
      prior.length > 0 ? prior.reduce((sum, w) => sum + w.volume, 0) / prior.length : 0;
    if (priorAvg > 0 && last.volume <= priorAvg * ALREADY_DELOADED_RATIO) return null;
  }

  return {
    weeksTrained: input.weeklyStreak,
    volumeScale: VOLUME_SCALE,
    reasonText: `${input.weeklyStreak} training weeks in a row. Cut sets to about ${Math.round(VOLUME_SCALE * 100)}% for a week. Your routine stays the same until you confirm.`,
  };
}

/** Deterministic deload sentence; only uses numbers from the suggestion. */
export function deloadSentence(d: Pick<DeloadSuggestion, 'weeksTrained' | 'volumeScale'>): string {
  return `You've trained ${d.weeksTrained} weeks in a row, so cut sets to about ${Math.round(d.volumeScale * 100)}% for one week.`;
}

export function deloadInsight(suggestion: DeloadSuggestion, href = '/(app)/deload'): CoachingInsight {
  return {
    id: 'deload-week',
    kind: 'deload',
    severity: 'warning',
    title: 'Deload week?',
    // Same deterministic sentence the deload screen explains (`buildDeloadReason`).
    body: deloadSentence(suggestion),
    href,
    ruleVersion: COACHING_RULE_VERSION,
  };
}
