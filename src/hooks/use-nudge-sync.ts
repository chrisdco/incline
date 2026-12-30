import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { getActiveWorkout, getMonthlyRecap, getProgressStats, getWeeklyRecap } from '@/db/queries';
import { evaluateAchievements } from '@/lib/achievements';
import {
  abandonedNudgeDelaySeconds,
  cancelAbandonedNudge,
  milestonePass,
  mondayWeekKey,
  scheduleAbandonedNudge,
  scheduleMilestoneNudge,
  scheduleStreakNudge,
  shouldNudgeAbandoned,
  shouldNudgeStreak,
} from '@/lib/notifications/nudges';
import { isDevAuthBypassEnabled } from '@/lib/env';
import { runExclusive } from '@/lib/run-exclusive';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useSettings } from '@/store/settings-store';
import { getSyncStatus, syncBackendReady } from '@/sync';

type NudgeFamilies = { abandonedEnabled: boolean; streakEnabled: boolean; milestoneEnabled: boolean };

function lastActivityOf(active: NonNullable<Awaited<ReturnType<typeof getActiveWorkout>>>): number {
  // Log updated_at moves on every set write (see recomputeVolume),
  // so it doubles as last-activity for the idle check.
  return Math.max(active.updatedAt, active.startedAt, ...active.sets.map((set) => set.createdAt));
}

/**
 * Leaving the app with a session open: schedule the ping for the end of the
 * idle window, so it reaches the user who walked out of the gym (the
 * foreground check alone only ever fired once they came back).
 */
async function scheduleOnLeave() {
  try {
    const active = await getActiveWorkout();
    if (!active) {
      await cancelAbandonedNudge();
      return;
    }
    const s = useSettings.getState();
    const now = Date.now();
    const delay = abandonedNudgeDelaySeconds(now, lastActivityOf(active), s.lastAbandonedNudgeLogId, active.id);
    if (delay == null) return;
    if (await scheduleAbandonedNudge(active.id, active.name, delay)) s.setPendingAbandonedNudge({ logId: active.id, at: now + delay * 1000 });
    // Already back while this was being set up.
    if (AppState.currentState === 'active') await settleOnReturn();
  } catch {
    // Best effort: the foreground check still covers the next open.
  }
}

/**
 * Back in the app, or just opened: a ping whose time passed already fired, so
 * count it (one per session); one still pending is cancelled, since the user is here.
 */
async function settleOnReturn() {
  const s = useSettings.getState();
  const p = s.pendingAbandonedNudge;
  if (p) {
    s.setPendingAbandonedNudge(null);
    if (Date.now() >= p.at) s.markAbandonedNudged(p.logId);
  }
  await cancelAbandonedNudge();
}

/** The account's history is on this phone (or there is no account to wait for). */
async function historyReady(): Promise<boolean> {
  if (!syncBackendReady() || isDevAuthBypassEnabled()) return true;
  return (await getSyncStatus()).lastPullAt != null;
}

/**
 * One pass over the enabled nudge families. Module-level because React
 * Compiler can't lower conditionals inside try/catch in a hook.
 */
async function evaluateNudges(
  { abandonedEnabled, streakEnabled, milestoneEnabled }: NudgeFamilies,
  unit: Parameters<typeof getWeeklyRecap>[1],
  isCancelled: () => boolean,
) {
  const s = useSettings.getState();
  const now = Date.now();

  if (abandonedEnabled && !isCancelled()) {
    try {
      const active = await getActiveWorkout();
      if (active && !isCancelled()) {
        const lastActivity = lastActivityOf(active);
        if (shouldNudgeAbandoned(now, lastActivity, s.lastAbandonedNudgeLogId, active.id)) {
          const ok = await scheduleAbandonedNudge(active.id, active.name);
          if (ok && !isCancelled()) s.markAbandonedNudged(active.id);
        }
      }
    } catch {
      // DB read or schedule failed — try again next foreground.
    }
  }

  if (streakEnabled && !isCancelled()) {
    try {
      const [recap, monthly] = await Promise.all([
        getWeeklyRecap(now, unit),
        getMonthlyRecap(now, unit),
      ]);
      if (!isCancelled()) {
        const weekKey = mondayWeekKey(now);
        if (
          shouldNudgeStreak(now, monthly.streak, recap.sessions, s.lastStreakNudgeWeekKey)
        ) {
          const ok = await scheduleStreakNudge(monthly.streak, weekKey);
          if (ok && !isCancelled()) s.markStreakNudged(weekKey);
        }
      }
    } catch {
      // try again next foreground
    }
  }

  if (milestoneEnabled && !isCancelled()) {
    try {
      // Asked first: a download that ends in between leaves the stats older, never the answer.
      const ready = await historyReady();
      const stats = await getProgressStats(8);
      if (!isCancelled()) {
        const fresh = useSettings.getState();
        const statuses = evaluateAchievements(stats, unit, fresh.showStreaks);
        const pass = milestonePass({
          primed: fresh.milestonesPrimed,
          historyReady: ready,
          seenIds: fresh.seenAchievementIds,
          statuses,
        });
        for (const id of pass.ping) {
          const def = statuses.find((a) => a.id === id);
          if (!def) continue;
          const ok = await scheduleMilestoneNudge(id, def.title, def.description);
          if (!ok || isCancelled()) break;
        }
        if (pass.seen && !isCancelled()) fresh.markAchievementsSeen(pass.seen);
      }
    } catch {
      // try again next foreground
    }
  }
}

/**
 * Abandoned pings are scheduled on leaving the app, settled on launch and
 * return, and dropped once no workout is open (see scheduleOnLeave). Evaluate capped nudges on foreground: abandoned session, streak at risk,
 * newly unlocked milestones. Each family is opt-in and self-capping (one
 * ping per session / week / achievement — see nudges.ts).
 */
export function useNudgeSync() {
  const abandonedEnabled = useSettings((s) => s.abandonedNudgeEnabled);
  const streakEnabled = useSettings((s) => s.streakNudgeEnabled && s.showStreaks);
  const milestoneEnabled = useSettings((s) => s.milestoneNudgeEnabled);
  const unit = useSettings((s) => s.unit);
  const syncing = useRef(false);
  const activeLogId = useActiveWorkout((s) => s.activeLogId);

  // No workout open (finished, discarded, or none at launch): nothing to ask about.
  useEffect(() => {
    if (activeLogId == null) void cancelAbandonedNudge();
  }, [activeLogId]);

  useEffect(() => {
    if (!abandonedEnabled && !streakEnabled && !milestoneEnabled) return;
    let cancelled = false;

    const run = () =>
      runExclusive(syncing, () =>
        evaluateNudges({ abandonedEnabled, streakEnabled, milestoneEnabled }, unit, () => cancelled),
      );

    void settleOnReturn().then(run);

    const onAppState = (state: AppStateStatus) => {
      if (state === 'active') {
        void settleOnReturn().then(run);
      } else if (state === 'background' && abandonedEnabled) {
        void scheduleOnLeave();
      }
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [abandonedEnabled, streakEnabled, milestoneEnabled, unit]);
}
