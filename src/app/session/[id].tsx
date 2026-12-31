import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
// Gesture-handler ScrollView: set rows are Swipeables with gesture-handler
// inputs. Under a plain RN ScrollView their handlers could claim a touch that
// started as a vertical drag, so scrolling stalled mid-gesture on Android.
import { ScrollView } from 'react-native-gesture-handler';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronDown, MessageSquarePlus, Pause, Play, Plus } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';
import type { TargetSet } from '@/coaching/types';

import { Body, Caption, Text } from '@/components/common/text';
import { ListSkeleton } from '@/components/common/skeleton';
import { Num, splitUnit } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { ExerciseBlock } from '@/components/workout/exercise-block';
import { SessionGymChip, SessionGymSheet } from '@/components/gyms/gym-session';
import { DiscardSessionDialog } from '@/components/workout/discard-session-dialog';
import { RestTimerBar } from '@/components/workout/rest-timer';
import { RpeChips } from '@/components/workout/rpe-chips';
import { setNumbers } from '@/lib/set-marker';
import { RestPresetBar } from '@/components/workout/rest-preset-bar';
import { StickyExerciseBar } from '@/components/workout/sticky-exercise-bar';
import { SessionDock } from '@/components/workout/session-dock';
import { useRestTimer } from '@/hooks/use-rest-timer';
import { useRestTimerSound } from '@/hooks/use-rest-timer-sound';
import { useHaptics } from '@/hooks/use-haptics';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { useToast } from '@/components/ui/toast';
import { dropCoachLoad } from '@/db/queries/coach-suggestions';
import { writeOrSay } from '@/lib/write-or-say';
import { formatClock, formatWorkoutTime, formatVolume } from '@/db/calc';
import { workingSetVolume } from '@/lib/session-ghost';
import { catalogQuery, dropCachedSession, getCachedSession, setCachedSession } from '@/lib/query-keys';
import { useQuery } from '@tanstack/react-query';
import { finishBlock, pausedMsAt, sessionEngine, useSessionEngine, type RoutineChoice, type RoutinePlan } from '@/features/session';
import { describeRoutineChange } from '@/contracts/templates/session-changes';
import { SCREEN_CONTENT_CTA } from '@/lib/layout';
import { finishedExercises, stickyExerciseAt, type BlockSpan } from '@/lib/session-focus';
import { motionDuration } from '@/styles/motion';
import { PLACEHOLDER_COLOR } from '@/constants/config';
import { METRIC_ICONS } from '@/lib/metric-icons';
import { commitOpenNumber } from '@/lib/open-number';
import { useCommitNumberOnLeave } from '@/hooks/use-commit-number-on-leave';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';

import type { MuscleGroup, SetEntry, Unit } from '@/db/types';
import { resolveDumbbellLoad, type DumbbellLoad } from '@/contracts/coaching/dumbbell-load';
import { LOADED_EQUIPMENT as LOADED } from '@/contracts/coaching/load-step';
import { resolveWeightUnit } from '@/lib/units';
import { pickRestTarget } from '@/lib/rest-ongoing/build';

interface Group {
  exerciseId: number;
  exerciseName: string;
  /** Cross-device key; resolves this exercise's display unit. */
  refKey: string | null;
  sets: SetEntry[];
  supersetGroup: number | null;
}

/**
 * Elapsed workout clock. Isolated so the 1s tick re-renders only this text,
 * not the whole session (every set row + input) underneath it. Pause state
 * comes from the session engine (persisted, so a relaunch keeps it).
 */
function SessionClock({ startedAt, className }: { startedAt: number; className?: string }) {
  const pausedAt = useSessionEngine((s) => s.pausedAt);
  const totalPausedMs = useSessionEngine((s) => s.totalPausedMs);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      setElapsed(Math.floor((now - startedAt - pausedMsAt({ pausedAt, totalPausedMs }, now)) / 1000));
    };
    tick();
    if (pausedAt != null) return;
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [startedAt, pausedAt, totalPausedMs]);
  return <Body className={className}>{formatClock(elapsed)}</Body>;
}

/** Body map of completed sets; memoized on the `muscle:count|…` key. */
const SessionMuscleMap = memo(function SessionMuscleMap({ muscleKey }: { muscleKey: string }) {
  const distribution = muscleKey.split('|').map((part) => {
    const [muscle, sets] = part.split(':');
    return { muscle: muscle as MuscleGroup, sets: Number(sets), volume: 0 };
  });
  return (
    <Card className="mb-3 items-center py-3">
      <MuscleBodyMap distribution={distribution} pair />
    </Card>
  );
});

const engine = sessionEngine;
const EMPTY: Record<number, never> = {};
const NO_IDS: number[] = [];
/** Change lines shown in the finish dialog before "and N more". */
const MAX_CHANGE_LINES = 4;


export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const logId = Number(id);
  const navigation = useNavigation();
  const router = useRouter();
  const { toast } = useToast();
  const { impact, notify } = useHaptics();
  useCommitNumberOnLeave();
  const clear = useActiveWorkout((s) => s.clear);
  const { unit, restSoundEnabled, keepScreenAwake, showWarmUpSets, showRpe, showSessionGhost, exerciseWeightUnits, setExerciseWeightUnit } = useSettings(useShallow((s) => ({ unit: s.unit, restSoundEnabled: s.restSoundEnabled, keepScreenAwake: s.keepScreenAwake, showWarmUpSets: s.showWarmUpSets, showRpe: s.showRpe, showSessionGhost: s.showSessionGhost, exerciseWeightUnits: s.exerciseWeightUnits, setExerciseWeightUnit: s.setExerciseWeightUnit })));
  const { dumbbellLoadDefault, exerciseDumbbellLoads, setExerciseDumbbellLoad } = useSettings(useShallow((s) => ({ dumbbellLoadDefault: s.dumbbellLoadDefault, exerciseDumbbellLoads: s.exerciseDumbbellLoads, setExerciseDumbbellLoad: s.setExerciseDumbbellLoad })));
  const { exerciseWeightSteps, setExerciseWeightStep } = useSettings(useShallow((s) => ({ exerciseWeightSteps: s.exerciseWeightSteps, setExerciseWeightStep: s.setExerciseWeightStep })));

  // Until open() claims this id (first effect), paint the reopen cache (§7)
  // and none of a previous session's assist state.
  const [initialCached] = useState(() => getCachedSession(logId));
  const owns = useSessionEngine((s) => s.logId === logId);
  const engineSession = useSessionEngine((s) => s.session);
  const engineLoading = useSessionEngine((s) => s.loading && s.session == null);
  const session = owns ? engineSession : initialCached;
  const loading = owns ? engineLoading : initialCached == null;
  const lastSetsMap = useSessionEngine((s) => (s.logId === logId ? s.lastSets : EMPTY));
  const prMap = useSessionEngine((s) => (s.logId === logId ? s.prs : EMPTY));
  const suggestionMap = useSessionEngine((s) => (s.logId === logId ? s.suggestions : EMPTY));
  const ghost = useSessionEngine((s) => (s.logId === logId ? s.ghost : null));
  const restSecondsMap = useSessionEngine((s) => (s.logId === logId ? s.restSeconds : EMPTY));
  const skipped = useSessionEngine((s) => (s.logId === logId ? s.skipped : NO_IDS));
  const restKind = useSessionEngine((s) => s.restKind);
  const pausedAt = useSessionEngine((s) => s.pausedAt);
  const notes = useSessionEngine((s) => s.notesDraft);
  const finishing = useSessionEngine((s) => s.finishing);
  const discarding = useSessionEngine((s) => s.discarding);
  const justDoneSetId = useSessionEngine((s) => s.justDoneSetId);
  // What the lock-screen rest notification shows as "Next" (Android).
  // Skipped exercises are out of the way: never "next", never counted open.
  const allSets = session?.sets;
  const sessionSets = useMemo(
    () => (skipped.length === 0 ? allSets : allSets?.filter((x) => !skipped.includes(x.exerciseId))),
    [allSets, skipped],
  );
  const restTarget = useMemo(
    () =>
      pickRestTarget(sessionSets ?? [], (exerciseId) => {
        const refKey = sessionSets?.find((x) => x.exerciseId === exerciseId)?.exerciseRefKey;
        return resolveWeightUnit(exerciseWeightUnits, refKey, unit);
      }),
    [sessionSets, exerciseWeightUnits, unit],
  );
  // Equipment per exercise from the cached catalog: one read for every block (#173).
  const { data: catalog } = useQuery(catalogQuery);
  const equipmentById = useMemo(() => new Map((catalog ?? []).map((e) => [e.id, e.equipment ?? null])), [catalog]);
  // Effort for the set just done, asked in the rest bar (never under the row).
  const rpeSet = useMemo(() => {
    if (!showRpe || justDoneSetId == null) return null;
    const s = allSets?.find((x) => x.id === justDoneSetId);
    if (!s?.completed || (s.setType ?? 'working') === 'warmup' || s.repQuality === 'dirty') return null;
    return s;
  }, [showRpe, justDoneSetId, allSets]);
  const rpeSetNumber = useMemo(() => {
    if (!rpeSet) return 0;
    const own = (allSets ?? []).filter((x) => x.exerciseId === rpeSet.exerciseId);
    return setNumbers(own)[own.findIndex((x) => x.id === rpeSet.id)] ?? 0;
  }, [rpeSet, allSets]);
  const rest = useRestTimer({ notify: restSoundEnabled, sessionId: logId, ongoing: restTarget });
  const restSound = useRestTimerSound();

  const scrollRef = useRef<ScrollViewInstance>(null);
  const groupRefs = useRef<(ViewInstance | null)[]>([]);
  const prevActiveGroupRef = useRef<number | null>(null);
  // Not cleared when sets change: a save landing mid-wait must not drop the scroll.
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Where each exercise sits, for the bar that keeps its name in view. State
  // changes only when a different exercise takes the top, not on every scroll.
  const spansRef = useRef(new Map<number, BlockSpan>());
  // Finished exercises shown as one row. Set only when the next exercise comes
  // up, together with the scroll, so rows never move under a tap.
  const [foldedIds, setFoldedIds] = useState<number[]>(NO_IDS);
  const [stickyId, setStickyId] = useState<number | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ exerciseId: number; name: string } | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  // How the workout differs from its routine; read when the dialog opens.
  const [routinePlan, setRoutinePlan] = useState<RoutinePlan | null>(null);
  // Finish waits for the comparison so a fast tap can't skip the question.
  const [planReady, setPlanReady] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [gymSheetOpen, setGymSheetOpen] = useState(false);
  const notesRef = useRef<TextInputInstance>(null);
  const [timerSheetOpen, setTimerSheetOpen] = useState(false);

  // Keep-awake follows pause: no point holding the screen on while paused.
  useEffect(() => {
    if (!keepScreenAwake || pausedAt !== null) return;
    void activateKeepAwakeAsync('incline-session');
    return () => {
      void deactivateKeepAwake('incline-session');
    };
  }, [keepScreenAwake, pausedAt]);

  // Play sound when rest timer finishes
  useEffect(() => {
    if (rest.justFinished && restSoundEnabled) restSound.play();
  }, [rest.justFinished, restSound, restSoundEnabled]);

  // UI side effects the engine fires (toast, rest, PR haptic).
  const startRest = rest.start;
  const stopRest = rest.stop;
  useEffect(
    () =>
      engine.bindUi({
        toast,
        startRest: (seconds) => {
          startRest(seconds);
        },
        stopRest,
        celebrate: notify,
        // 0 kg on these means nobody typed a weight (a bare bar is still 20).
        isLoaded: (id) => LOADED.has(equipmentById.get(id) ?? ''),
      }),
    [toast, startRest, stopRest, notify, equipmentById],
  );

  // Stale-while-revalidate: cached rows paint synchronously (§7) while the
  // engine refreshes from SQLite. A different id fully resets inside open().
  useEffect(() => {
    void engine.open(logId, initialCached);
  }, [logId, initialCached]);

  // Pick/reorder screens write directly then go back: refresh rows, plus
  // assist and rest defaults for exercises the engine hasn't seen (#157).
  // The first focus is the mount itself, which open() already loads: skip it
  // so a session doesn't load twice on every open (#204).
  const seenFocus = useRef(false);
  useFocusEffect(
    useCallback(() => {
      const returning = seenFocus.current;
      seenFocus.current = true;
      if (returning && engine.store.getState().logId === logId) void engine.refresh();
      // Leaving the screen commits the notes draft (#170).
      return () => {
        void engine.commitNotes();
      };
    }, [logId]),
  );

  // Locked, or away for a call: the app may never come back, so keep the notes now.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') void engine.commitNotes();
    });
    return () => sub.remove();
  }, []);

  // Keep the reopen cache fresh on every state change.
  useEffect(() => {
    if (session) setCachedSession(session);
  }, [session]);

  useEffect(() => {
    if (session?.isComplete && !finishing) router.replace(`/summary/${session.id}`);
  }, [session?.isComplete, session?.id, router, finishing]);

  const groups: Group[] = [];
  for (const s of session?.sets ?? []) {
    let g = groups.find((x) => x.exerciseId === s.exerciseId);
    if (!g) {
      g = {
        exerciseId: s.exerciseId,
        exerciseName: s.exerciseName,
        refKey: s.exerciseRefKey,
        sets: [],
        supersetGroup: s.supersetGroup ?? null,
      };
      groups.push(g);
    }
    g.sets.push(s);
  }

  // Per-exercise display unit. Picking the global unit clears the override,
  // so the exercise follows future global changes again. Display only —
  // stored weights are kg, so nothing is rewritten (§15).
  const changeExerciseUnit = (exerciseId: number, next: Unit) => {
    const refKey = groups.find((x) => x.exerciseId === exerciseId)?.refKey;
    if (!refKey) {
      toast({ title: 'This exercise can’t have its own unit yet', variant: 'warning' });
      return;
    }
    setExerciseWeightUnit(refKey, next === unit ? null : next);
    // A step picked in kg says nothing about pounds.
    setExerciseWeightStep(refKey, null);
  };

  // Per-exercise dumbbell meaning ("each" / "total"). Picking the account
  // default clears the override so the exercise follows it again. A label
  // only: stored weights never change (contracts/coaching/dumbbell-load).
  const changeDumbbellLoad = (exerciseId: number, next: DumbbellLoad) => {
    const refKey = groups.find((x) => x.exerciseId === exerciseId)?.refKey;
    if (!refKey) {
      toast({ title: 'This exercise can’t have its own setting yet', variant: 'warning' });
      return;
    }
    setExerciseDumbbellLoad(refKey, next === dumbbellLoadDefault ? null : next);
  };

  // Per-exercise weight step; null = automatic. The targets below follow at once.
  const changeWeightStep = (exerciseId: number, step: number | null) => {
    const refKey = groups.find((x) => x.exerciseId === exerciseId)?.refKey;
    if (!refKey) {
      toast({ title: 'This exercise can’t have its own setting yet', variant: 'warning' });
      return;
    }
    setExerciseWeightStep(refKey, step);
    void engine.refreshAssist();
  };

  // The exercise the user should be working on: first group that still has an
  // unfinished set, else the last group.
  const activeGroupIndex = (() => {
    if (groups.length === 0) return -1;
    const idx = groups.findIndex((g) => !skipped.includes(g.exerciseId) && g.sets.some((s) => !s.completed));
    return idx === -1 ? groups.length - 1 : idx;
  })();

  const activeExerciseId = groups[activeGroupIndex]?.exerciseId ?? null;

  // When the next exercise comes up: fold the finished ones, then scroll to it.
  useEffect(() => {
    if (loading || !session || activeGroupIndex < 0) return;
    if (prevActiveGroupRef.current === activeGroupIndex) return;
    prevActiveGroupRef.current = activeGroupIndex;
    const scrollToActive = () => {
      const target = groupRefs.current[activeGroupIndex];
      const scroller = scrollRef.current;
      const node = scroller?.getNativeScrollRef?.();
      if (!target || !scroller || !node) return;
      target.measureLayout(
        node,
        (x, y) => scroller.scrollTo({ y: Math.max(0, y - 140), animated: true }),
        () => {},
      );
    };
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => {
      commitOpenNumber();
      setFoldedIds(finishedExercises(engine.store.getState().session?.sets ?? [], activeExerciseId));
      // Measured after the fold has laid out, so it lands on the new positions.
      advanceTimer.current = setTimeout(scrollToActive, 80);
    }, 120);
  }, [session, activeGroupIndex, activeExerciseId, loading]);
  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
  }, []);
  const unfold = useCallback((exerciseId: number) => {
    setFoldedIds((ids) => ids.filter((x) => x !== exerciseId));
  }, []);
  const fold = useCallback((exerciseId: number) => {
    commitOpenNumber();
    setFoldedIds((ids) => (ids.includes(exerciseId) ? ids : [...ids, exerciseId]));
  }, []);

  const scrollToGroup = (exerciseId: number) => {
    const y = spansRef.current.get(exerciseId)?.y;
    if (y != null) scrollRef.current?.scrollTo({ y, animated: true });
  };
  const stickyGroup = stickyId == null ? null : groups.find((g) => g.exerciseId === stickyId && !skipped.includes(g.exerciseId)) ?? null;

  // Id-keyed handlers: stable references, so an ExerciseBlock only re-renders
  // when its own data changes. Completion haptics live in SetRow.
  const onAddSet = useCallback((exerciseId: number) => {
    commitOpenNumber();
    impact();
    void engine.addSet(exerciseId);
  }, [impact]);
  const onAddWarmUp = useCallback((exerciseId: number) => {
    commitOpenNumber();
    impact();
    void engine.addWarmUp(exerciseId);
  }, [impact]);
  const onApplyLoad = useCallback((exerciseId: number, weight: number, reps?: number) => {
    commitOpenNumber();
    impact();
    void engine.applyLoad(exerciseId, weight, reps);
  }, [impact]);
  const onApplySuggestion = useCallback((exerciseId: number, targets: readonly TargetSet[]) => {
    commitOpenNumber();
    impact();
    void engine.applyTargets(exerciseId, targets);
  }, [impact]);
  const onUseOwnWeight = useCallback((exerciseId: number) => {
    commitOpenNumber();
    impact();
    void writeOrSay(toast, 'Couldn’t change the weight', 'coach.own-weight', async () => {
      const coach = await engine.takeOwnWeight(exerciseId);
      if (coach) await dropCoachLoad(coach);
    });
  }, [impact, toast]);
  const openExercise = useCallback((exerciseId: number) => {
    router.push(`/exercise/${exerciseId}` as Href);
  }, [router]);
  const openAddExercise = () => {
    router.push(`/pick-exercise?logId=${logId}&mode=add` as Href);
  };
  const openReplaceExercise = useCallback((exerciseId: number, name: string) => {
    const logged =
      engine.store.getState().session?.sets.filter((s) => s.exerciseId === exerciseId && s.completed).length ?? 0;
    const params = new URLSearchParams({
      logId: String(logId),
      mode: 'replace',
      exerciseId: String(exerciseId),
      name,
      logged: String(logged),
    });
    router.push(`/pick-exercise?${params.toString()}` as Href);
  }, [logId, router]);
  const openReorder = useCallback(() => {
    router.push(`/session/reorder/${logId}` as Href);
  }, [logId, router]);
  const askRemoveExercise = useCallback((exerciseId: number, name: string) => {
    setRemoveTarget({ exerciseId, name });
  }, [setRemoveTarget]);
  const removeTargetExercise = () => {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoveTarget(null);
    impact();
    void engine.removeExercise(target.exerciseId, target.name);
  };

  const minimise = () => {
    commitOpenNumber();
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/(tabs)');
  };
  const openFinish = () => {
    commitOpenNumber();
    setRoutinePlan(null);
    setPlanReady(false);
    setFinishOpen(true);
    void engine
      .routinePlan()
      .catch(() => null)
      .then((plan) => {
        setRoutinePlan(plan);
        setPlanReady(true);
      });
  };
  // Finish chosen from the "Still training?" question: ask here, where the routine changes are known.
  const finishAsked = useActiveWorkout((s) => s.finishAsked);
  const sessionReady = !loading && session != null && !session.isComplete;
  const askFinishNow = useEffectEvent(() => {
    useActiveWorkout.getState().askFinish(null);
    openFinish();
  });
  useEffect(() => {
    if (sessionReady && finishAsked === logId) askFinishNow();
  }, [sessionReady, finishAsked, logId]);

  const finish = async (choice: RoutineChoice = 'keep') => {
    setFinishOpen(false);
    const ok = await engine.finish(choice);
    if (!ok) return;
    stopRest();
    clear();
    dropCachedSession(logId);
    // Clear everything opened during the workout (picker, search, exercise
    // pages, a second copy of this screen) so back from the summary is home.
    if (router.canDismiss()) router.dismissAll();
    // Started from a widget with the app closed: there is no Home underneath,
    // and Done would land back in the finished workout.
    if (!navigation.getState()?.routes.some((r) => r.name === '(app)')) router.replace('/(app)/(tabs)');
    router.push(`/summary/${logId}?celebrate=1`);
  };
  const discard = async () => {
    setDiscardOpen(false);
    const ok = await engine.discard();
    if (!ok) return;
    stopRest();
    clear();
    dropCachedSession(logId);
    router.replace('/(app)/(tabs)');
  };

  if (loading)
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <View className="px-4 pb-2 pt-3">
          <View className="h-6 w-40 rounded-xl bg-muted" />
        </View>
        <View className="px-4">
          <ListSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  if (!session) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background px-6">
        <Body className="text-center font-semibold text-foreground">Workout not found</Body>
        <Caption className="mt-2 text-center">This session may have been discarded.</Caption>
        <Button className="mt-4" onPress={() => router.replace('/(app)/(tabs)')}>Go home</Button>
      </SafeAreaView>
    );
  }

  const countedSets = sessionSets ?? [];
  const completedSets = countedSets.filter((s) => s.completed).length;
  const totalSets = countedSets.length;
  const routineChanges = routinePlan?.diff.structural ? routinePlan.diff.changes : null;
  const block = finishBlock(session);
  // Working-only live total: matches the ghost + progress definition so a
  // warm-up can never inflate the number mid-session.
  const totalVolume = workingSetVolume(session.sets);
  const [volumeValue, volumeUnit] = splitUnit(formatVolume(totalVolume, unit));

  // Completed sets only: an unstarted exercise must not paint its muscle as
  // trained. A string key keeps the SVG map from redrawing on edits that
  // don't change any muscle's completed-set count (weight/reps typing).
  const muscleCounts: Partial<Record<MuscleGroup, number>> = {};
  for (const s of session.sets) {
    if (s.completed) muscleCounts[s.primaryMuscle] = (muscleCounts[s.primaryMuscle] ?? 0) + 1;
  }
  const muscleKey = (Object.entries(muscleCounts) as [MuscleGroup, number][])
    .map(([m, n]) => `${m}:${n}`)
    .join('|');

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-3">
        {/* Leaves, never deletes: the workout keeps running in the bar above the
            tabs (Hevy's down arrow). Discard is at the end of the page. */}
        <IconButton icon={ChevronDown} accessibilityLabel="Minimise workout, it keeps running" onPress={minimise} className="-ml-2" />
        <View className="items-center">
          <Body className="font-semibold text-foreground">{session.name}</Body>
          {pausedAt ? <Caption className="text-amber-500">Paused</Caption> : null}
          <SessionGymChip logId={logId} onPress={() => setGymSheetOpen(true)} />
        </View>
        <Button size="sm" leftIcon={<Icon icon={Check} size={16} color="primary-foreground" />} onPress={openFinish} disabled={finishing || discarding} loading={finishing}>
          Finish
        </Button>
      </View>

      <View className="flex-row items-center justify-between border-b border-divider px-4 py-3">
        <Pressable
          onPress={() => setTimerSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Workout timer"
          className="flex-1 items-center">
          <Caption>Duration</Caption>
          <SessionClock startedAt={session.startedAt} className="mt-0.5 font-semibold tabular-nums text-foreground" />
          {pausedAt ? (
            <Caption className="mt-0.5 text-amber-500">Paused</Caption>
          ) : null}
          {ghost && showSessionGhost ? (
            <Caption className="mt-0.5 text-xs">Last {formatWorkoutTime(ghost.durationSeconds)}</Caption>
          ) : null}
        </Pressable>
        <View className="flex-1 items-center">
          <Caption>Volume</Caption>
          <Num value={volumeValue} unit={volumeUnit} className="mt-0.5 text-base font-semibold" />
          {ghost && showSessionGhost ? (
            <Caption className="mt-0.5 text-xs">Last {formatVolume(ghost.workingVolume, unit)}</Caption>
          ) : null}
        </View>
        <View className="flex-1 items-center">
          <Caption>Sets</Caption>
          <Body className="mt-0.5 font-semibold text-foreground">{completedSets}/{totalSets}</Body>
          {ghost && showSessionGhost ? (
            <Caption className="mt-0.5 text-xs">Last {ghost.workingSetCount}</Caption>
          ) : null}
        </View>
      </View>

      {/* Android is edge to edge: the window no longer shrinks for the keyboard,
          so the row being typed in ended up under it. iOS insets the list itself. */}
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'android' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={32}
        onScroll={(e) => setStickyId(stickyExerciseAt(e.nativeEvent.contentOffset.y, groups.map((g) => g.exerciseId), spansRef.current))}
        contentContainerStyle={{ ...SCREEN_CONTENT_CTA, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets>
        {groups.length === 0 ? (
          <View className="items-center py-16">
            <Body className="font-semibold text-foreground">No exercises yet</Body>
            <Caption className="mt-1 text-center">Add an exercise to start logging sets.</Caption>
            <Button className="mt-4" leftIcon={<Icon icon={Plus} size={16} color="primary-foreground" />} onPress={openAddExercise}>
              Add exercise
            </Button>
          </View>
        ) : (
          <View className="gap-5">
            {groups.map((g, i) => {
              const prev = i > 0 ? groups[i - 1] : null;
              const inSuperset = g.supersetGroup != null;
              const continueSuperset =
                inSuperset && prev != null && prev.supersetGroup === g.supersetGroup;
              return (
              // Layout-animated: note editors expanding in one block glide the
              // blocks below instead of snapping them.
              <Animated.View
                key={g.exerciseId}
                onLayout={(e) => {
                  const { y, height } = e.nativeEvent.layout;
                  spansRef.current.set(g.exerciseId, { y, height });
                }}
                layout={LinearTransition.duration(motionDuration.enter)}>
              <View
                ref={(el) => { groupRefs.current[i] = el; }}
                className={inSuperset ? 'border-l-2 border-primary/50 pl-3' : undefined}>
                {i > 0 && !continueSuperset ? <View className="mb-5 h-px bg-border/40" /> : null}
                {continueSuperset ? (
                  <Caption className="mb-2 text-primary-text">Superset</Caption>
                ) : inSuperset && (!prev || prev.supersetGroup !== g.supersetGroup) ? (
                  <Caption className="mb-2 text-primary-text">Superset</Caption>
                ) : null}
                <ExerciseBlock
                  logId={logId}
                  name={g.exerciseName}
                  exerciseId={g.exerciseId}
                  sets={g.sets}
                  unit={resolveWeightUnit(exerciseWeightUnits, g.refKey, unit)}
                  onChangeUnit={changeExerciseUnit}
                  lastSets={lastSetsMap[g.exerciseId] ?? []}
                  prSummary={prMap[g.exerciseId] ?? null}
                  restSeconds={restSecondsMap[g.exerciseId] ?? null}
                  onChangeRestSeconds={engine.setRest}
                  onChangeWeight={engine.changeWeight}
                  onChangeReps={engine.changeReps}
                  onToggleComplete={engine.toggleComplete}
                  onRemoveSet={engine.removeSet}
                  onAddSet={onAddSet}
                  onAddWarmUp={onAddWarmUp}
                  onApplyLoad={onApplyLoad}
                  onApplySuggestion={onApplySuggestion}
                  onUseOwnWeight={onUseOwnWeight}
                  onChangeRpe={engine.changeRpe}
                  onChangeRepQuality={engine.changeRepQuality}
                  onAddDrop={(id) => void engine.addDrop(id)}
                  onChangeSetType={engine.changeSetType}
                  onOpenExercise={openExercise}
                  onReplaceExercise={openReplaceExercise}
                  onRemoveExercise={askRemoveExercise}
                  onReorderExercises={openReorder}
                  skipped={skipped.includes(g.exerciseId)}
                  folded={foldedIds.includes(g.exerciseId)}
                  onUnfold={unfold}
                  onFold={fold}
                  onSkipExercise={engine.skipExercise}
                  onRestoreExercise={engine.unskipExercise}
                  showWarmUpSets={showWarmUpSets}
                  showRpe={showRpe}
                  loadSuggestion={suggestionMap[g.exerciseId] ?? null}
                  equipment={equipmentById.get(g.exerciseId)}
                  dumbbellLoad={resolveDumbbellLoad(
                    equipmentById.get(g.exerciseId),
                    exerciseDumbbellLoads,
                    g.refKey,
                    dumbbellLoadDefault,
                  )}
                  onChangeDumbbellLoad={changeDumbbellLoad}
                  weightStep={g.refKey ? exerciseWeightSteps[g.refKey] ?? null : null}
                  onChangeWeightStep={changeWeightStep}
                />
              </View>
              </Animated.View>
            );})}
          </View>
        )}

        {groups.length > 0 ? (
          <Button variant="outline" className="mt-5" leftIcon={<Icon icon={Plus} size={16} color="primary" />} onPress={openAddExercise}>
            Add exercise
          </Button>
        ) : null}

        {session.sets.length > 0 ? (
          <View className="mt-5 mb-3 rounded-2xl bg-card p-3">
            <Caption className="mb-2 text-muted-foreground">Set rest for all exercises</Caption>
            <RestPresetBar onSelect={engine.setRestForAll} />
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            // Collapsing commits the draft, same as blur (#170).
            if (notesOpen) void engine.commitNotes();
            setNotesOpen(!notesOpen);
          }}
          className="mb-3 flex-row items-center gap-2 rounded-xl bg-card px-4 py-3">
          <Icon icon={MessageSquarePlus} size={16} color="primary" />
          <Body className="text-sm text-foreground">{notesOpen ? 'Hide notes' : notes ? 'Show notes' : 'Add notes'}</Body>
        </Pressable>

        {notesOpen && (
          <View className="mb-4 rounded-xl bg-card p-4">
            <Caption className="mb-2">Workout notes</Caption>
            <TextInput
              ref={notesRef}
              value={notes}
              onChangeText={engine.setNotesDraft}
              onBlur={() => { void engine.commitNotes(); }}
              placeholder="How did this session feel?"
              placeholderTextColor={PLACEHOLDER_COLOR}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              className="rounded-xl bg-background p-3 text-foreground"
              style={{ minHeight: 80, fontSize: 14, lineHeight: 20 }}
            />
          </View>
        )}

        <Pressable
          onPress={() => router.push('/(app)/calculator?tab=plates' as Href)}
          className="mb-3 flex-row items-center gap-2 rounded-xl bg-card px-4 py-3">
          <Icon icon={METRIC_ICONS.equipment} size={16} color="primary" />
          <Body className="text-sm text-foreground">Plate calculator</Body>
        </Pressable>

        <Button
          variant="ghost"
          className="mb-3"
          onPress={() => { commitOpenNumber(); setDiscardOpen(true); }}
          disabled={finishing || discarding}>
          <Text className="font-medium text-destructive">Discard workout</Text>
        </Button>

        {/* Last, because it appears with the first completed set: anywhere
            higher it would push the rows down under the next tap. */}
        {muscleKey ? <SessionMuscleMap muscleKey={muscleKey} /> : null}

      </ScrollView>
      {stickyGroup ? (
        <StickyExerciseBar name={stickyGroup.exerciseName} sets={stickyGroup.sets} onPress={() => scrollToGroup(stickyGroup.exerciseId)} />
      ) : null}
      </KeyboardAvoidingView>

      <SessionDock>
        {rest.visible ? (
          <RestTimerBar
            docked
            caption={restKind === 'superset' ? 'Superset rest' : undefined}
            onAdd={rest.add}
            onSkip={rest.stop}
            top={rpeSet ? <RpeChips label={`How hard? Set ${rpeSetNumber}`} value={rpeSet.rpe ?? null} onChange={(v) => engine.changeRpe(rpeSet.id, v)} /> : null}
          />
        ) : null}
      </SessionDock>

      <Dialog
        open={removeTarget != null}
        onOpenChange={(open) => { if (!open) setRemoveTarget(null); }}
        title={removeTarget ? `Remove ${removeTarget.name}?` : 'Remove exercise?'}
        description="Its sets leave this session. Your routine stays as it is; finishing saves what you did."
        footer={
          <>
            <Button variant="outline" onPress={() => setRemoveTarget(null)}>Keep</Button>
            <Button variant="destructive" onPress={removeTargetExercise}>Remove</Button>
          </>
        }
      />

      <Dialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        title="Finish workout?"
        description={
          block
            ? block.message
            : completedSets < totalSets
              ? `You completed ${completedSets} of ${totalSets} sets, ${totalSets - completedSets} still open. Save this session to your history?`
              : `You completed ${completedSets} of ${totalSets} sets. Save this session to your history.`
        }
        footer={
          routineChanges && !block ? undefined : (
            <>
              <Button variant="outline" onPress={() => setFinishOpen(false)} disabled={finishing}>Keep logging</Button>
              <Button variant="success" onPress={() => { void finish(); }} disabled={finishing || block != null || !planReady} loading={finishing}>Finish &amp; save</Button>
            </>
          )
        }>
        {routineChanges && routinePlan && !block ? (
          // The workout changed its routine's shape: one question, three
          // honest answers. Past workouts never change (ROUTINE-CHANGES.md).
          <View className="gap-4">
            <View className="gap-1 rounded-2xl bg-surface2 p-3">
              <Caption className="font-semibold text-foreground">You changed {routinePlan.routine.name}</Caption>
              {routineChanges.slice(0, MAX_CHANGE_LINES).map((c, i) => (
                <Caption key={i}>• {describeRoutineChange(c)}</Caption>
              ))}
              {routineChanges.length > MAX_CHANGE_LINES ? (
                <Caption>and {routineChanges.length - MAX_CHANGE_LINES} more</Caption>
              ) : null}
            </View>
            <View className="gap-2">
              <Button variant="success" onPress={() => { void finish('update'); }} disabled={finishing}>
                Finish &amp; update routine
              </Button>
              <Button variant="tonal" onPress={() => { void finish('copy'); }} disabled={finishing}>
                Finish &amp; save as new routine
              </Button>
              <Button variant="outline" onPress={() => { void finish('keep'); }} disabled={finishing}>
                Finish, keep routine as is
              </Button>
              <Button variant="ghost" onPress={() => setFinishOpen(false)} disabled={finishing}>
                Keep logging
              </Button>
            </View>
          </View>
        ) : null}
      </Dialog>
      <DiscardSessionDialog open={discardOpen} onOpenChange={(open) => { if (!discarding) setDiscardOpen(open); }} onConfirm={() => { void discard(); }} pending={discarding} />

      <SessionGymSheet logId={logId} open={gymSheetOpen} onOpenChange={setGymSheetOpen} />
      <Sheet open={timerSheetOpen} onOpenChange={setTimerSheetOpen} title="Workout Timer" mode="fit">
        <View className="items-center gap-3 py-2">
          <Body className="text-sm text-muted-foreground">Elapsed time</Body>
          <SessionClock startedAt={session.startedAt} className="text-5xl font-bold tracking-tight text-foreground" />
          {pausedAt ? (
            <Caption className="text-amber-500">Paused</Caption>
          ) : null}
          <View className="mt-1 flex-row gap-3">
            {pausedAt ? (
              <Button
                size="lg"
                leftIcon={<Icon icon={Play} size={18} color="success-foreground" />}
                variant="success"
                onPress={() => {
                  engine.resume();
                  impact();
                }}>
                Resume
              </Button>
            ) : (
              <Button
                size="lg"
                leftIcon={<Icon icon={Pause} size={18} color="primary-foreground" />}
                onPress={() => {
                  engine.pause();
                  // Pausing ends any rest too: a rest alarm while paused would
                  // fire at a break the user chose to take (#171).
                  rest.stop();
                  impact();
                }}>
                Pause
              </Button>
            )}
          </View>
        </View>
      </Sheet>
    </SafeAreaView>
  );
}
