import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppAuth } from '@/auth/use-app-auth';
import { useFocusEffect } from 'expo-router';

import { pickHomeCoachingInsight, recentRecords, topMuscleGap } from '@/coaching/insights';
import { buildFeaturePackV1 } from '@/coaching/feature-pack';
import { requestCoachNarration, SAFE_HOME_NARRATE_KINDS } from '@/coaching/narrate-client';
import { DELOAD_APPLIED_KEY, DELOAD_SNOOZE_KEY, finishedWeeks } from '@/coaching/deload';
import { programPlanInsight } from '@/coaching/program-plan';
import { plateauInsight } from '@/coaching/plateau-insight';
import { getProgressionReview } from '@/db/queries/progression';
import { getMonthSessionCounts } from '@/db/queries/recap';
import { useSettings } from '@/store/settings-store';
import { clearTodayReadiness, getTodayReadiness, setTodayReadiness } from '@/coaching/readiness-store';
import type { ReadinessLevel } from '@/coaching/types';
import { kvStorage } from '@/db/kv';
import {
  getActiveProgramPlanDiff,
  getMuscleExposureDays,
  getWeeklyConsistency,
  type WeeklyConsistency,
} from '@/db/queries';
import type { ProgressStats, Unit } from '@/db/types';
import { ANNOUNCEMENT_PACK } from '@/lib/announcements';
import {
  buildHomeContextCards,
  sameHomeContextCards,
  type HomeContextCard,
} from '@/lib/home-context';

export interface UseHomeCoachingContextOptions {
  stats: ProgressStats | null | undefined;
  unit: Unit;
  weeklyWorkoutGoal: number;
  dismissedAnnouncementIds: string[];
  onReadinessImpact?: () => void;
}

/** Loads Home coaching context: consistency, readiness, and ranked context cards. */
export function useHomeCoachingContext({
  stats,
  unit,
  weeklyWorkoutGoal,
  dismissedAnnouncementIds,
  onReadinessImpact,
}: UseHomeCoachingContextOptions) {
  const { userId, getToken } = useAppAuth();
  const getTokenRef = useRef(getToken);
  const [consistency, setConsistency] = useState<WeeklyConsistency | null>(null);
  const [contextCards, setContextCards] = useState<HomeContextCard[]>([]);
  const [readiness, setReadiness] = useState<ReadinessLevel | null>(null);
  const [narrationHeadline, setNarrationHeadline] = useState<string | null>(null);
  const didFocus = useRef(false);
  const contextGen = useRef(0);

  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  const refreshContext = useCallback(async () => {
    const gen = ++contextGen.current;
    const [cons, muscleDays, appliedRaw, snoozeRaw, planDiff, todayReady, review, monthSessions] = await Promise.all([
      getWeeklyConsistency(weeklyWorkoutGoal),
      getMuscleExposureDays(),
      kvStorage.getItem(DELOAD_APPLIED_KEY),
      kvStorage.getItem(DELOAD_SNOOZE_KEY),
      getActiveProgramPlanDiff(),
      getTodayReadiness(),
      getProgressionReview().catch(() => null),
      getMonthSessionCounts().catch(() => null),
    ]);
    if (gen !== contextGen.current) return;
    setConsistency(cons);
    setReadiness(todayReady);
    const coaching = pickHomeCoachingInsight(stats, unit, muscleDays, {
      weeklyStreak: cons.currentWeeklyStreak,
      lastDeloadAppliedAt: appliedRaw ? Number(appliedRaw) : null,
      deloadSnoozeUntil: snoozeRaw ? Number(snoozeRaw) : null,
      programPlanInsight: planDiff ? programPlanInsight(planDiff) : null,
      plateauInsight: plateauInsight(review, useSettings.getState().progressionAutonomy),
    });
    const recentPrs = recentRecords(stats?.prs);
    const recentPr = recentPrs[0];
    const cards = buildHomeContextCards({
      stats,
      unit,
      weeklyGoal: weeklyWorkoutGoal,
      sessionsThisWeek: cons.sessionsThisWeek,
      goalMet: cons.goalMet,
      sessionsToGoal: cons.sessionsToGoal,
      monthSessions,
      dismissedAnnouncementIds,
      announcements: ANNOUNCEMENT_PACK,
      coachingTitle: coaching?.title ?? null,
      coachingSubtitle: coaching?.body ?? null,
      coachingHref: coaching?.href ?? null,
      prNudge: recentPr
        ? { exerciseName: recentPr.exerciseName, weight: recentPr.maxWeight, reps: recentPr.maxReps }
        : null,
    });
    setContextCards((prev) => (sameHomeContextCards(prev, cards) ? prev : cards));
    setNarrationHeadline(null);
    if (coaching && SAFE_HOME_NARRATE_KINDS.has(coaching.kind)) {
      // Finished weeks, like the card it sits on.
      const [before, last] = finishedWeeks(stats?.weeklyVolume ?? [], Date.now()).slice(-2);
      const volumeDeltaPct =
        before && last && before.volume > 0
          ? Math.round(((last.volume - before.volume) / before.volume) * 100)
          : null;
      const gap = stats ? topMuscleGap(stats.muscleDistribution) : null;
      const pack = buildFeaturePackV1({
        unit,
        surface: 'home',
        insights: [coaching],
        aggregates: {
          sessionsThisWeek: cons.sessionsThisWeek,
          weeklyStreak: cons.currentWeeklyStreak,
          volumeDeltaPct,
          prCount: recentPrs.length,
          readiness: todayReady,
          muscleGap: gap ? { highMuscle: gap.high, lowMuscle: gap.low } : null,
        },
      });
      void requestCoachNarration({
        surface: 'home',
        pack,
        getToken: (opts) => getTokenRef.current(opts),
        userId,
      }).then((result) => {
        if (gen !== contextGen.current) return;
        if (result?.headline) setNarrationHeadline(result.headline);
      });
    }
  }, [stats, unit, weeklyWorkoutGoal, dismissedAnnouncementIds, userId]);

  const onReadiness = useCallback(
    async (level: ReadinessLevel | null) => {
      setReadiness(level);
      await (level ? setTodayReadiness(level) : clearTodayReadiness());
      onReadinessImpact?.();
    },
    [onReadinessImpact],
  );

  useFocusEffect(
    useCallback(() => {
      if (didFocus.current) {
        void refreshContext();
      } else {
        didFocus.current = true;
      }
    }, [refreshContext]),
  );

  useEffect(() => {
    if (stats) void refreshContext();
  }, [stats, refreshContext]);

  return { consistency, contextCards, narrationHeadline, readiness, onReadiness, refreshContext };
}
