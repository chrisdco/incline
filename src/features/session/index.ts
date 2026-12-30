import { stepPrefs } from '@/contracts/coaching/load-step';
import { useStore } from 'zustand';

import { kvStorage } from '@/db/kv';
import {
  addDropSet,
  addSet,
  addWarmUpSet,
  discardWorkout,
  finishWorkout,
  getExercisePRSummaries,
  getHistoryStamp,
  getLastSetsForExercises,
  getRestDefaultsForSession,
  getSessionGhost,
  getSessionSuggestions,
  getWorkoutLog,
  removeExerciseFromWorkout,
  removeSet,
  restoreSet,
  updateSet,
  updateWorkoutNotes,
} from '@/db/queries';
import {
  getRoutineForSession,
  restoreTemplateVersion,
  saveWorkoutAsRoutineCopy,
  updateRoutineFromWorkout,
} from '@/db/queries/routine-versions';
import { isLightWorkout } from '@/db/queries/sessions';
import { useSettings } from '@/store/settings-store';

import { createSessionEngine, type SessionEngineState } from './engine';

export {
  finishBlock,
  pausedMsAt,
  volatileKey,
  type RoutineChoice,
  type RoutinePlan,
  type SessionEngine,
  type UndoEntry,
} from './engine';

/** The app's one live-session engine (one open workout at a time). */
export const sessionEngine = createSessionEngine({
  getWorkoutLog,
  getRestDefaultsForSession,
  getLastSetsForExercises,
  getExercisePRSummaries,
  getSessionSuggestions,
  getSessionGhost,
  getHistoryStamp,
  isLightWorkout,
  updateSet,
  addSet,
  addWarmUpSet,
  addDropSet,
  removeSet,
  restoreSet,
  removeExerciseFromWorkout,
  updateWorkoutNotes,
  finishWorkout,
  discardWorkout,
  kvGet: kvStorage.getItem,
  kvSet: kvStorage.setItem,
  routines: {
    get: getRoutineForSession,
    update: updateRoutineFromWorkout,
    saveCopy: saveWorkoutAsRoutineCopy,
    restore: restoreTemplateVersion,
  },
  settings: () => {
    const s = useSettings.getState();
    return {
      unit: s.unit,
      exerciseWeightUnits: s.exerciseWeightUnits,
      steps: stepPrefs(s),
      showSessionGhost: s.showSessionGhost,
      autoStartRest: s.autoStartRest,
      defaultRestSeconds: s.defaultRestSeconds,
    };
  },
});

/** Subscribe to one slice of the live session. */
export function useSessionEngine<T>(selector: (s: SessionEngineState) => T): T {
  return useStore(sessionEngine.store, selector);
}
