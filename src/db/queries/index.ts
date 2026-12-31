export type { SessionSet, SessionWorkout } from './helpers';

export {
  listExercises,
  getExercise,
  getExerciseByExternalId,
  searchExercises,
  createCustomExercise,
  deleteCustomExercise,
  listCustomExercises,
  getCustomExerciseUsage,
  updateExerciseDefaultRest,
  getExerciseDefaultRest,
  ensureExerciseExists,
  getLastSetsForExercise,
  getLastSetsForExercises,
  getRecentExercises,
  getExerciseHistory,
  getExercisePRSummary,
  getExercisePRSummaries,
  getExerciseRepRecords,
  getExerciseProgression,
  getExerciseSeries,
  getExerciseLiftSets,
  getRecentTopSetsForExercises,
  type ExerciseFilters,
  type CreateCustomExerciseInput,
  type ExercisePRSummary,
  type RepRecord,
  type ProgressionPoint,
  type ExerciseSeriesPoint,
} from './exercises';

export {
  listTemplates,
  getTemplate,
  listTemplateSummaries,
  getTypicalDurations,
  getSuggestedTemplate,
  createTemplate,
  createTemplateWithExercises,
  updateTemplate,
  deleteTemplate,
  addExerciseToTemplate,
  updateTemplateExercise,
  removeTemplateExercise,
  reorderTemplateExercises,
  linkTemplateExerciseWithNext,
  unlinkTemplateExercise,
  duplicateTemplate,
  createTemplateFromWorkoutLog,
  createDeloadTemplate,
  type TemplateSummary,
} from './templates';

export { lookAtSharedRoutine, saveSharedRoutine, type SharedRoutineLook, type FoundRow } from './shared-routines';

export {
  listPrograms,
  getProgram,
  createProgram,
  updateProgram,
  deleteProgram,
  setProgramDay,
  clearProgramDay,
  applyWeek1ToAllWeeks,
  getActiveProgramState,
  setActiveProgram,
  restoreActiveProgram,
  updatePlanAdjustments,
  clearActiveProgram,
  getTodayProgramSlot,
  getActivePlanProgress,
  getActivePlanOverview,
  getActivePlanReport,
  weekdayMon1,
  type ActiveProgramState,
  type TodayProgramSlot,
  type ActivePlanProgress,
  type ActivePlanOverview,
} from './programs';

export {
  getWorkoutMuscleSplit,
  getActiveWorkout,
  getOpenWorkout,
  getWorkoutLog,
  getRestDefaultsForSession,
  startWorkout,
  addExerciseToWorkout,
  addWarmUpSet,
  addSet,
  addDropSet,
  updateSet,
  removeSet,
  restoreSet,
  removeExerciseFromWorkout,
  replaceExerciseInWorkout,
  reorderWorkoutExercises,
  updateWorkoutNotes,
  findWorkoutByUuid,
  setWorkoutAudience,
  setWorkoutGym,
  retimeWorkoutLog,
  finishWorkout,
  discardWorkout,
  listWorkoutLogs,
  listExercisesUsedInHistory,
  listWorkoutFeedLogs,
  getWorkoutFeedForDay,
  getPreviousTemplateVolume,
  isLatestOfRoutine,
  getHistoryStamp,
  getSessionGhost,
  deleteWorkout,
  clearWorkoutHistory,
  type MuscleSplit,
  type SessionGhost,
  type SetPatch,
  type WorkoutLogFilters,
} from './sessions';

export { getSessionExerciseNote, getSessionExerciseNotes, saveSessionExerciseNote } from './session-notes';

export {
  getAllTimePrLeaderboard,
  getWorkoutPrCount,
  getWorkoutPrs,
  type WorkoutPr,
} from './coaching/prs';

export {
  getStreak,
  getProgressStats,
  getPeriodStats,
  getWorkoutDays,
  getDailyVolumeByDate,
  getDailyCalendarMetrics,
  getWorkoutsByDateRange,
  getWorkoutsForDay,
  getWorkoutCountInRange,
  getWeeklyConsistency,
  getBestWeeklyStreak,
  getSessionsInWeek,
  type DailyCalendarMetrics,
  type WeeklyConsistency,
} from './progress';

export {
  getTemplateSuggestions,
  getSessionSuggestions,
  getMuscleExposureDays,
  getExerciseSubstitutes,
  getStalledLifts,
} from './coaching/suggestions';

export { getActiveProgramPlanDiff } from './coaching/program-plan';

export {
  getWeeklyRecap,
  getMonthlyRecap,
  getMonthSessionCounts,
  weekBounds,
  formatWeekRangeLabel,
  monthBounds,
  formatMonthLabel,
  previousMonthStart,
  monthKey,
  weeklyDigestNotificationBody,
  monthlyRecapNotificationBody,
} from './recap';

export {
  getProfile,
  saveProfile,
  completeOnboarding,
  seedSampleData,
} from './profile';

// The one local reset path (#146): every caller gets the full wipe.
export { resetUserData } from '../reset';

export {
  addBodyweightEntry,
  getBodyweightEntries,
  getLatestBodyweight,
  deleteBodyweightEntry,
  restoreBodyweightEntry,
} from './bodyweight';

export {
  listGyms,
  getGymsState,
  getGymByUuid,
  getWorkoutGym,
  createGym,
  updateGym,
  deleteGym,
  restoreGym,
  setCurrentGym,
  getExerciseGymUuids,
  defaultGymEquipment,
  plateUnitOf,
  CURRENT_GYM_KEY,
  type GymInput,
  type GymsState,
} from './gyms';

export {
  addBodyMeasurement,
  getBodyMeasurements,
  deleteBodyMeasurement,
  restoreBodyMeasurement,
} from './measurements';

export {
  shareSelectedExport,
} from './export';

export {
  listWorkoutPhotos,
  listPhotosForWorkouts,
  addWorkoutPhotos,
  deleteWorkoutPhoto,
  listProgressPhotos,
  countProgressPhotos,
  getProgressPhotoById,
  MAX_SESSION_PHOTOS,
} from './photos';
export { getSameLiftCandidate, mergeExerciseHistory, undoExerciseMerge, type MergeResult, type SameLiftCandidate } from './exercise-merge';
