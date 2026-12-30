import { useCallback, useMemo } from 'react';
import type { PlanReport } from '@/contracts/plans/plan-report';
import { useIsFocused } from 'expo-router';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';

import {
  getExercise,
  getExerciseByExternalId,
  getExerciseHistory,
  getExercisePRSummary,
  getExerciseRepRecords,
  getExerciseSeries,
  getExerciseLiftSets,
  getExerciseGymUuids,
  getGymsState,
  getRecentTopSetsForExercises,
  getStalledLifts,
  getProgram,
  getProfile,
  getAllTimePrLeaderboard,
  getPeriodStats,
  getProgressStats,
  getSuggestedTemplate,
  getTemplate,
  getTodayProgramSlot,
  getActivePlanProgress,
  getActivePlanOverview,
  getActivePlanReport,
  getWeeklyRecap,
  getMonthlyRecap,
  listPrograms,
  listTemplateSummaries,
  listWorkoutLogs,
  listWorkoutFeedLogs,
  searchExercises,
  type ExerciseFilters,
  type GymsState,
  type TodayProgramSlot,
  type ActivePlanProgress,
  type ActivePlanOverview,
  type WorkoutLogFilters,
} from '@/db/queries';
import { getProfilePage, type ProfilePage } from '@/db/queries/profile-page';
import { getLighterLifts } from '@/db/queries/coaching/suggestions';
import { stepPrefs } from '@/contracts/coaching/load-step';
import { getSameLiftCandidate } from '@/db/queries/exercise-merge';
import type { FeedWorkoutLog, Exercise, MonthlyRecap, PeriodStats, PR, ProgressRange, Program, ProgressStats, SearchHit, UserProfile, WeeklyRecap, WorkoutTemplate } from '@/db/types';
import { plateauSignal, REASON_HISTORY_SESSIONS } from '@/coaching/reason';
import type { StalledLift } from '@/coaching/stalled';
import { getProgressionReview, routinesWithExercise, type ProgressionReview, type RoutineUse } from '@/db/queries/progression';
import type { DbTable } from '@/db/write';
import { dbKey } from '@/lib/query-client';
import { TABLES } from '@/lib/query-keys';
import { useSettings } from '@/store/settings-store';
import { parseCatalogRouteId } from '@/lib/route-params';

/**
 * A SQLite read as a query: keyed by the tables it reads (so writes to them
 * invalidate it — no focus refetches), previous data kept across key changes
 * and refetches (skeletons gate on `loading && data == null`, §8).
 *
 * Only a focused screen subscribes: tabs stay mounted under the session
 * stack, and an unfocused observer would refetch on every set edit. Stale
 * queries refetch when their screen regains focus.
 *
 * `loading` means "no data yet" — a background revalidate never flips it, so
 * reopening a screen paints cached rows instead of flashing a skeleton.
 * `fetching` is the revalidate flag for anything that wants it.
 */
export function useDbQuery<T>(tables: readonly DbTable[], key: unknown[], fn: () => Promise<T>) {
  const focused = useIsFocused();
  const q = useQuery({
    queryKey: dbKey(tables, ...key),
    queryFn: fn,
    placeholderData: keepPreviousData,
    subscribed: focused,
  });
  const { refetch } = q;
  return {
    data: q.data ?? null,
    loading: q.isPending,
    fetching: q.isFetching,
    error: q.error,
    /** Resolves when the refetch settles (pull-to-refresh awaits it). */
    refetch: useCallback(async () => {
      await refetch();
    }, [refetch]),
  };
}

/* ---- catalog ---- */
export function useExercise(id: number) {
  return useDbQuery<Exercise | null>(TABLES.catalog, ['exercise', id], () => getExercise(id));
}
/**
 * Exercise by route param: a local id, or `supabase:<external id>` for a
 * catalog link. One query either way, so Retry refetches on both paths (#174).
 */
export function useExerciseByRouteId(routeId: string) {
  const externalId = parseCatalogRouteId(routeId);
  return useDbQuery<Exercise | null>(TABLES.catalog, ['exerciseByRoute', routeId], () =>
    externalId != null ? getExerciseByExternalId(externalId) : getExercise(Number(routeId)),
  );
}
export function useSearchExercises(query: string, filters?: ExerciseFilters) {
  return useDbQuery<SearchHit[]>(
    TABLES.catalog,
    ['search', query, filters?.muscle ?? null, filters?.equipment ?? null, filters?.pattern ?? null],
    () => searchExercises(query, filters),
  );
}
/** The other record of this lift (built-in ↔ catalog twin) when it has sets or sits in a routine. */
export function useSameLiftCandidate(exerciseId: number) {
  return useDbQuery([...TABLES.logs, 'template_exercises'], ['sameLift', exerciseId], () => (exerciseId ? getSameLiftCandidate(exerciseId) : Promise.resolve(null)));
}
export function useExerciseHistory(exerciseId: number) {
  return useDbQuery(TABLES.logs, ['exerciseHistory', exerciseId], () => getExerciseHistory(exerciseId));
}
/** Every working set of one lift (day, kg, reps) for the Progress tab; read only when that tab opens. */
export function useExerciseLiftSets(exerciseId: number) {
  return useDbQuery(TABLES.logs, ['exerciseLiftSets', exerciseId], () => (exerciseId ? getExerciseLiftSets(exerciseId) : Promise.resolve([])));
}
/** PRs, rep records, chart series and plateau signal for exercise detail: one cached read, refreshed by set writes. */
export function useExerciseStats(exerciseId: number) {
  return useDbQuery(TABLES.logs, ['exerciseStats', exerciseId], async () => {
    if (!exerciseId) return { prSummary: null, repRecords: [], series: [], plateau: null };
    const [prSummary, repRecords, series, topSets] = await Promise.all([
      getExercisePRSummary(exerciseId),
      getExerciseRepRecords(exerciseId),
      getExerciseSeries(exerciseId),
      getRecentTopSetsForExercises([exerciseId], REASON_HISTORY_SESSIONS),
    ]);
    return { prSummary, repRecords, series, plateau: plateauSignal(topSets[exerciseId] ?? []) };
  });
}

/* ---- gyms (#243) ---- */

/** Every gym + the current one: shared by Settings, the session chip and the calculator. */
export function useGymsState() {
  return useDbQuery<GymsState>(TABLES.gyms, ['gymsState'], () => getGymsState());
}

/**
 * Whether the exercise screen offers "This gym / All gyms": only when the
 * exercise has sets at 2+ gyms and the current gym is one of them.
 */
export function useExerciseGymSplit(exerciseId: number) {
  return useDbQuery([...TABLES.logs, ...TABLES.gyms], ['exerciseGymSplit', exerciseId], async () => {
    if (!exerciseId) return null;
    const [gymUuids, state] = await Promise.all([getExerciseGymUuids(exerciseId), getGymsState()]);
    const current = state.current;
    return gymUuids.length >= 2 && current && gymUuids.includes(current.uuid) ? current : null;
  });
}

/** PR summary + rep records at one gym; null (no read) until a gym is picked. */
export function useExerciseGymRecords(exerciseId: number, gymUuid: string | null) {
  return useDbQuery([...TABLES.logs, 'gyms'], ['exerciseGymRecords', exerciseId, gymUuid], async () => {
    if (!exerciseId || !gymUuid) return null;
    const [prSummary, repRecords] = await Promise.all([
      getExercisePRSummary(exerciseId, { gymUuid }),
      getExerciseRepRecords(exerciseId, { gymUuid }),
    ]);
    return { prSummary, repRecords };
  });
}

/* ---- templates & programs ---- */
/** What "Go lighter" does to this routine; null = nothing asked. */
export function useLighterLifts(templateId: number | null) {
  const unit = useSettings((s) => s.unit);
  const exerciseWeightUnits = useSettings((s) => s.exerciseWeightUnits);
  const steps = useSettings(useShallow(stepPrefs));
  return useDbQuery(TABLES.coaching, ['lighterLifts', templateId, unit, exerciseWeightUnits, steps], () =>
    templateId === null ? Promise.resolve([]) : getLighterLifts(templateId, unit, exerciseWeightUnits, { steps }),
  );
}

export function useTemplateSummaries() {
  return useDbQuery(TABLES.templates, ['templateSummaries'], () => listTemplateSummaries());
}
export function useTemplate(id: number) {
  return useDbQuery<WorkoutTemplate | null>(TABLES.templates, ['template', id], () => getTemplate(id));
}
export function useSuggestedTemplate() {
  return useDbQuery<WorkoutTemplate | null>(TABLES.programs, ['suggestedTemplate'], () => getSuggestedTemplate());
}
export function usePrograms() {
  return useDbQuery<Program[]>(TABLES.programs, ['programs'], () => listPrograms());
}
export function useProgram(id: number) {
  return useDbQuery<Program | null>(TABLES.programs, ['program', id], () => getProgram(id));
}
export function useTodayProgramSlot() {
  return useDbQuery<TodayProgramSlot | null>(TABLES.programs, ['todayProgramSlot'], () => getTodayProgramSlot());
}
/** Done/missed days and streak for the active program (null when none is active). */
export function useActivePlanProgress() {
  return useDbQuery<ActivePlanProgress | null>(TABLES.programs, ['activePlanProgress'], () => getActivePlanProgress());
}

/** The active plan: phases, this week, adherence, sets per muscle vs band (PLANS.md). */
export function useActivePlanOverview() {
  return useDbQuery<ActivePlanOverview | null>(TABLES.planOverview, ['activePlanOverview'], () => getActivePlanOverview());
}

/** The active plan's report, "So far" from week 2 (contracts/plans/plan-report). */
export function useActivePlanReport() {
  return useDbQuery<PlanReport | null>(TABLES.planOverview, ['activePlanReport'], () => getActivePlanReport());
}

/* ---- progress & profile ---- */
/** Plateau findings + the suggestion inbox (PROGRESSION.md); same contract as MCP and web. */
export function useProgressionReview() {
  return useDbQuery<ProgressionReview>(TABLES.progression, ['progressionReview'], () => getProgressionReview());
}
/** Routines that program a lift (fix preview). */
export function useRoutinesWithExercise(exerciseId: number | null) {
  return useDbQuery<RoutineUse[]>(TABLES.templates, ['routinesWithExercise', exerciseId], () =>
    exerciseId ? routinesWithExercise(exerciseId) : Promise.resolve([]),
  );
}
/** Progress "Stalled lifts": plateau signals across recently trained exercises (batched). */
export function useStalledLifts() {
  return useDbQuery<StalledLift[]>(TABLES.logs, ['stalledLifts'], () => getStalledLifts());
}
export function useProgressStats(weeks = 8) {
  return useDbQuery<ProgressStats>(TABLES.progress, ['progressStats', weeks], () => getProgressStats(weeks));
}
/** Best lift per exercise, all time (the Records page). */
export function useAllTimeRecords() {
  return useDbQuery<PR[]>(TABLES.progress, ['allTimeRecords'], () => getAllTimePrLeaderboard());
}
export function usePeriodStats(range: ProgressRange) {
  return useDbQuery<PeriodStats>(TABLES.progress, ['periodStats', range], () => getPeriodStats(range));
}
export function useWeeklyRecap(weekStartMs?: number) {
  const unit = useSettings((s) => s.unit);
  return useDbQuery<WeeklyRecap>(TABLES.progress, ['weeklyRecap', weekStartMs ?? null, unit], () =>
    getWeeklyRecap(weekStartMs ?? Date.now(), unit),
  );
}
export function useMonthlyRecap(monthStartMs?: number) {
  const unit = useSettings((s) => s.unit);
  return useDbQuery<MonthlyRecap>(TABLES.progress, ['monthlyRecap', monthStartMs ?? null, unit], () =>
    getMonthlyRecap(monthStartMs ?? Date.now(), unit),
  );
}
export function useProfile() {
  return useDbQuery<UserProfile>(TABLES.profile, ['profile'], () => getProfile());
}

/** Profile body: totals, 12 weeks, pinned lifts, Tilt's mood (PROFILE.md §4). */
export function useProfilePage(pinnedKeys: readonly string[], weekStartsOn: 0 | 1) {
  return useDbQuery<ProfilePage>(TABLES.progress, ['profilePage', pinnedKeys.join('|'), weekStartsOn], () =>
    getProfilePage(pinnedKeys, weekStartsOn),
  );
}

/** The newest few finished workouts for the profile (the full list is the Workouts tab). */
export function useProfileWorkouts(limit = 5) {
  return useDbQuery<FeedWorkoutLog[]>(TABLES.logs, ['profileWorkouts', limit], async () =>
    (await listWorkoutFeedLogs(0, limit)).items,
  );
}

/* ---- paginated history (infinite scroll) ---- */

/** Infinite-scroll page of rows over `useInfiniteQuery`, same shape as before. */
function usePagedDbQuery<T>(
  key: unknown[],
  fetchPage: (offset: number) => Promise<{ items: T[]; nextOffset: number | null }>,
  tables: readonly DbTable[] = TABLES.logs,
) {
  const focused = useIsFocused();
  const q = useInfiniteQuery({
    queryKey: dbKey(tables, ...key),
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    // Keep prior rows until the new first page arrives so FlashList doesn't
    // jump when History date/exercise/template chips change.
    placeholderData: keepPreviousData,
    subscribed: focused,
  });
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const { isFetching, hasNextPage, fetchNextPage, refetch } = q;
  return {
    items,
    loading: isFetching,
    error: q.error,
    hasMore: q.isPending || hasNextPage,
    loadMore: () => {
      if (!isFetching && hasNextPage) void fetchNextPage();
    },
    refresh: () => {
      void refetch();
    },
  };
}

export function useWorkoutLogs(filters: WorkoutLogFilters = {}) {
  return usePagedDbQuery(
    ['workoutLogs', filters.sinceMs ?? null, filters.templateId ?? null, filters.exerciseId ?? null],
    (offset) => listWorkoutLogs(offset, undefined, filters),
  );
}

const FEED_TABLES = [...TABLES.logs, 'workout_photos'] as const;

export function useWorkoutFeedLogs() {
  // Cards show the workout's photo, so a photo added on the summary refreshes them.
  return usePagedDbQuery(['workoutFeed'], (offset) => listWorkoutFeedLogs(offset), FEED_TABLES);
}
