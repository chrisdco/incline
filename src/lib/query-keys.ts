import { queryOptions } from '@tanstack/react-query';

import { buildAskBrief } from '@/ai/ask-brief';
import { readRecentSets } from '@/ai/capabilities/read-tools';
import { getChatMessages, getChatThread, listChatThreads, searchChatThreadUuids } from '@/db/queries/chat';
import { listExercises } from '@/db/queries/exercises';
import { listRecentMeals } from '@/db/queries/meals';
import { listMemoryFacts } from '@/db/queries/memory';
import { getSessionExerciseNotes } from '@/db/queries/session-notes';
import { getWorkoutGym } from '@/db/queries/gyms';
import { listTemplateVersions } from '@/db/queries/routine-versions';
import type { SessionWorkout } from '@/db/queries/helpers';
import type { DbTable } from '@/db/write';

import { dbKey, queryClient } from './query-client';

/**
 * Table groups that lead query keys. Over-including a table only costs an
 * extra refetch; missing one leaves a screen stale, so err wide.
 */
export const TABLES = {
  catalog: [
    'exercises',
    'exercise_images',
    'exercise_aliases',
    'exercise_secondary_muscles',
    'exercise_instructions',
  ],
  logs: ['workout_logs', 'set_entries', 'exercises', 'exercise_images'],
  templates: ['workout_templates', 'template_exercises', 'exercises', 'workout_logs'],
  programs: ['programs', 'program_workouts', 'workout_templates', 'template_exercises', 'workout_logs', 'kv'],
  /** The active plan's overview: programs + this week's sets and muscles + experience (PLANS.md). */
  planOverview: [
    'programs',
    'program_workouts',
    'workout_templates',
    'template_exercises',
    'workout_logs',
    'set_entries',
    'exercises',
    'exercise_secondary_muscles',
    'user_profile',
    'kv',
    'bodyweight_entries',
  ],
  progress: ['workout_logs', 'set_entries', 'exercises', 'bodyweight_entries', 'body_measurements'],
  profile: ['user_profile'],
  /** Load suggestions + ghosts: template shape, last sets, readiness (kv), gym plates. */
  coaching: ['workout_templates', 'template_exercises', 'exercises', 'workout_logs', 'set_entries', 'kv', 'gyms', 'progression_decisions'],
  /** Gym profiles + the current gym (kv). */
  gyms: ['gyms', 'kv'],
  /** Ask memory facts (synced). */
  memory: ['coach_memory'],
  /** Meals logged from Claude (synced). */
  meals: ['meal_logs'],
  /** Ask chat threads (device-local). */
  chat: ['chat_threads', 'chat_messages'],
  /** Ask's idle brief: the read tools' recent sets + unit. */
  askBrief: ['workout_logs', 'set_entries', 'exercises', 'exercise_secondary_muscles', 'user_profile'],
  /** Plateau review: sets by ref key, decisions (synced), profile, last deload (kv), routines. */
  progression: [
    'workout_logs',
    'set_entries',
    'exercises',
    'exercise_secondary_muscles',
    'user_profile',
    'progression_decisions',
    'kv',
    'workout_templates',
    'template_exercises',
  ],
} as const satisfies Record<string, readonly DbTable[]>;

/* ---- exercise catalog (was exercise-cache.ts) ---- */

/**
 * The full catalog backing the picker: kept for the app's lifetime so every
 * open renders cached-first; any catalog-table write invalidates it.
 */
export const catalogQuery = queryOptions({
  queryKey: dbKey(TABLES.catalog, 'catalog'),
  queryFn: () => listExercises(),
  gcTime: Infinity,
});

/* ---- live session (was session-cache.ts) ---- */

export function workoutLogKey(logId: number) {
  return dbKey(TABLES.logs, 'workoutLog', logId);
}

// Long enough to survive browsing away mid-workout and coming back via the
// tray (which also re-warms it); short enough that history views don't pile up.
queryClient.setQueryDefaults(dbKey(TABLES.logs, 'workoutLog'), { gcTime: 30 * 60_000 });

/**
 * Session reopen renders these rows synchronously and revalidates behind
 * (TECH-DECISIONS §7). Entries are marked stale by every set edit but have no
 * observer while the session screen owns them, so nothing refetches per edit.
 */
export function getCachedSession(logId: number): SessionWorkout | null {
  return queryClient.getQueryData<SessionWorkout | null>(workoutLogKey(logId)) ?? null;
}

export function setCachedSession(session: SessionWorkout): void {
  queryClient.setQueryData(workoutLogKey(session.id), session);
}

export function dropCachedSession(logId: number): void {
  queryClient.removeQueries({ queryKey: workoutLogKey(logId), exact: true });
}

/* ---- per-exercise session notes ---- */

/**
 * All of a session's exercise notes in one query: every exercise block
 * selects its own note from this shared entry instead of loading per row.
 */
export function sessionNotesQuery(logId: number) {
  return queryOptions({
    queryKey: dbKey(['session_exercise_notes'], 'sessionNotes', logId),
    queryFn: () => getSessionExerciseNotes(logId),
  });
}

/* ---- gym profiles (#243) ---- */

/**
 * The gym a workout is tagged with: one shared entry per session, read by
 * every plates hint (never per row). Keyed on the tag + gym tables only.
 */
export function workoutGymQuery(logId: number) {
  return queryOptions({
    queryKey: dbKey(['workout_logs', 'gyms'], 'workoutGym', logId),
    queryFn: () => getWorkoutGym(logId),
  });
}

/* ---- routine version history (ROUTINE-CHANGES.md) ---- */

export function templateVersionsQuery(templateId: number) {
  return queryOptions({
    queryKey: dbKey(['template_versions', 'exercises'], 'templateVersions', templateId),
    queryFn: () => listTemplateVersions(templateId),
  });
}

/* ---- meals ---- */

export const recentMealsQuery = queryOptions({
  queryKey: dbKey(TABLES.meals, 'recentMeals'),
  queryFn: () => listRecentMeals(),
});

/* ---- Ask memory ---- */

export const memoryFactsQuery = queryOptions({
  queryKey: dbKey(TABLES.memory, 'memoryFacts'),
  queryFn: () => listMemoryFacts(),
});

/* ---- Ask chat ---- */

export const chatThreadsQuery = queryOptions({
  queryKey: dbKey(TABLES.chat, 'threads'),
  queryFn: () => listChatThreads(),
});

/** Threads whose messages mention `q` (drawer search). */
export function chatSearchQuery(q: string) {
  return queryOptions({
    queryKey: dbKey(TABLES.chat, 'search', q),
    queryFn: () => searchChatThreadUuids(q),
    enabled: q.trim().length >= 2,
  });
}

export function chatThreadQuery(threadUuid: string) {
  return queryOptions({
    queryKey: dbKey(TABLES.chat, 'thread', threadUuid),
    queryFn: () => getChatThread(threadUuid),
  });
}

export function chatMessagesQuery(threadUuid: string) {
  return queryOptions({
    queryKey: dbKey(TABLES.chat, 'messages', threadUuid),
    queryFn: () => getChatMessages(threadUuid),
  });
}

/** Ask's idle brief: rules over recent sets, no model call (ASK-UI.md). */
export const askBriefQuery = queryOptions({
  queryKey: dbKey(TABLES.askBrief, 'askBrief'),
  queryFn: async () => {
    const { sets, unit } = await readRecentSets();
    return buildAskBrief(sets, unit);
  },
});
