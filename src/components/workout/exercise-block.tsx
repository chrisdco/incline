import { memo, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Tappable } from '@/components/ui/tappable';

import {
  DUMBBELL_LOAD_HEADER,
  DUMBBELL_LOAD_SHORT,
  DUMBBELL_LOADS,
  type DumbbellLoad,
} from '@/contracts/coaching/dumbbell-load';
import { LOADED_EQUIPMENT as LOADED, STEP_CHOICES } from '@/contracts/coaching/load-step';
import { restPill } from '@/lib/format-rest';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { Chip } from '@/components/common/chip';
import { SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { SetRow, type SetRowHandle } from './set-row';
import { ExerciseNoteField, PlatesHint } from './exercise-extras';
import { RpeChips } from './rpe-chips';
import { RestTimerPickerSheet } from './rest-timer-picker-sheet';
import { ReasonSheet } from './reason-sheet';
import { estimated1RM, formatWeight, repsToBeat1RM } from '@/db/calc';
import type { SetEntry, SetType, Unit } from '@/db/types';
import type { ExercisePRSummary } from '@/db/queries';
import type { TargetSet, TrainingSuggestion } from '@/coaching/types';
import { detectSetFatigue } from '@/coaching/fatigue';
import { describeTargets } from '@/coaching/targets-text';
import { targetAt } from '@/contracts/coaching/set-targets';
import { Plus, Check, Clock, Flame, CircleHelp, ChevronDown, ChevronRight, ChevronUp, TrendingUp, ArrowLeftRight, ArrowUpDown, Trash2, MoreVertical, Scale, Dumbbell, SkipForward, MessageSquarePlus } from 'lucide-react-native';
import { SegmentedControl } from '@/components/common/segmented-control';
import { SET_CELL, SET_COL } from './set-layout';
import { SET_TYPE_BADGE, previousSets, setNumbers } from '@/lib/set-marker';
import { track } from '@/lib/telemetry/track';

const SET_TYPE_OPTIONS: { id: SetType; label: string; hint: string }[] = [
  { id: 'working', label: 'Working set', hint: 'Counts toward PRs and progression' },
  { id: 'warmup', label: 'Warm-up', hint: 'Excluded from PRs and progression' },
  { id: 'drop', label: 'Drop set', hint: 'Back-off weight · not eligible for PRs' },
  { id: 'failure', label: 'To failure', hint: 'Max effort · not eligible for PRs' },
];

/**
 * One exercise within an active session: header (name + rest timer config) and
 * its set rows, plus an "Add set" action.
 *
 * PR / load assist details live behind a compact info affordance so the set
 * list stays the primary focus during logging.
 */
const UNIT_OPTIONS: { value: Unit; label: string }[] = [
  { value: 'metric', label: 'kg' },
  { value: 'imperial', label: 'lb' },
];

function ExerciseBlockImpl({
  logId,
  name,
  exerciseId,
  sets,
  unit,
  lastSets,
  prSummary,
  restSeconds,
  onChangeRestSeconds,
  onChangeWeight,
  onChangeReps,
  onToggleComplete,
  onRemoveSet,
  onAddSet,
  onAddWarmUp,
  onApplyLoad,
  onApplySuggestion,
  onUseOwnWeight,
  onChangeRpe,
  onChangeRepQuality,
  onAddDrop,
  onChangeSetType,
  onOpenExercise,
  onReplaceExercise,
  onRemoveExercise,
  onReorderExercises,
  skipped = false,
  onSkipExercise,
  onRestoreExercise,
  folded = false,
  onUnfold,
  onFold,
  onChangeUnit,
  showWarmUpSets = true,
  showRpe = true,
  loadSuggestion,
  equipment,
  dumbbellLoad,
  onChangeDumbbellLoad,
  weightStep,
  onChangeWeightStep,
  className,
}: {
  name: string;
  exerciseId: number;
  /** Catalog equipment, looked up once by the session (drives the plates hint). */
  equipment?: string | null;
  /** Dumbbell exercises only: what the weight number means. Null hides it. */
  dumbbellLoad?: DumbbellLoad | null;
  onChangeDumbbellLoad?: (exerciseId: number, mode: DumbbellLoad) => void;
  /** The person's own weight step for this exercise; null = automatic. */
  weightStep?: number | null;
  onChangeWeightStep?: (exerciseId: number, step: number | null) => void;
  sets: SetEntry[];
  unit: Unit;
  lastSets: SetEntry[];
  prSummary?: ExercisePRSummary | null;
  /** null = not read yet. */
  restSeconds: number | null;
  onChangeRestSeconds: (exerciseId: number, seconds: number) => void;
  onChangeWeight: (setId: number, v: number) => void;
  onChangeReps: (setId: number, v: number) => void;
  onToggleComplete: (setId: number) => void;
  onRemoveSet: (setId: number) => void;
  onAddSet: (exerciseId: number) => void;
  onAddWarmUp: (exerciseId: number) => void;
  /** Prefill the next incomplete set with a weight/reps suggestion. */
  onApplyLoad?: (exerciseId: number, weight: number, reps?: number) => void;
  /** Fill every unfinished working set with the suggestion (Undo via snackbar). */
  onApplySuggestion?: (exerciseId: number, targets: readonly TargetSet[]) => void;
  /** Incline's weight instead of the one a coach set. */
  onUseOwnWeight?: (exerciseId: number) => void;
  onChangeRpe?: (setId: number, rpe: number | null) => void;
  /** Mark/unmark "dirty reps" (form broke; WORKOUT-SETS.md). */
  onChangeRepQuality?: (setId: number, quality: 'dirty' | null) => void;
  /** Insert a drop set (~20% lighter) right after this set. */
  onAddDrop?: (setId: number) => void;
  onChangeSetType: (setId: number, setType: SetType) => void;
  /** Open exercise detail (history / charts). */
  onOpenExercise?: (exerciseId: number) => void;
  /** Replace with another exercise (full-screen chooser). */
  onReplaceExercise?: (exerciseId: number, name: string) => void;
  /** Remove this exercise from the session (confirm lives with caller). */
  onRemoveExercise?: (exerciseId: number, name: string) => void;
  /** Open the session reorder screen. */
  onReorderExercises?: () => void;
  /** Set aside for today: the card shrinks to its header (ROUTINE-CHANGES.md). */
  skipped?: boolean;
  onSkipExercise?: (exerciseId: number) => void;
  onRestoreExercise?: (exerciseId: number) => void;
  /** Every set done and the next exercise is up: one row, tap to open again. */
  folded?: boolean;
  onUnfold?: (exerciseId: number) => void;
  /** Close a finished exercise again; offered once every set is done. */
  onFold?: (exerciseId: number) => void;
  /** Switch this exercise's display unit (stored values stay kg). */
  onChangeUnit?: (exerciseId: number, unit: Unit) => void;
  showWarmUpSets?: boolean;
  showRpe?: boolean;
  loadSuggestion?: TrainingSuggestion | null;
  className?: string;
  /** Owning workout log — feeds per-exercise notes. */
  logId: number;
}) {
  const [restPickerOpen, setRestPickerOpen] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Bumped from the menu: remounts the note straight into its editor.
  const [noteKey, setNoteKey] = useState(0);
  const [typeMenuSetId, setTypeMenuSetId] = useState<number | null>(null);
  const typeMenuSet = typeMenuSetId != null ? sets.find((s) => s.id === typeMenuSetId) ?? null : null;
  const rowRefs = useRef<(SetRowHandle | null)[]>([]);
  const completedCount = sets.filter((s) => s.completed).length;
  const weightLabel = `${unit === 'metric' ? 'kg' : 'lb'}${dumbbellLoad ? ` ${DUMBBELL_LOAD_HEADER[dumbbellLoad]}` : ''}`;

  const activeSet = sets.find((s) => !s.completed) ?? sets.at(-1) ?? null;
  const workingWeight = activeSet && activeSet.weight > 0
    ? activeSet.weight
    : lastSets.find((s) => s.weight > 0)?.weight ?? 0;
  const workingReps = activeSet?.reps ?? 0;

  const previous = previousSets(sets, lastSets);
  const lastTop = lastSets.length > 0
    ? lastSets.reduce((best, s) => (s.weight > best.weight ? s : best), lastSets[0])
    : null;

  // Every set has its own target: show the one for the set up next.
  const targets: readonly TargetSet[] = loadSuggestion?.sets ?? [];
  const isWorking = (s: SetEntry) => (s.setType ?? 'working') === 'working';
  const workingRows = sets.filter(isWorking);
  const nextOpen = workingRows.findIndex((s) => !s.completed);
  const aim =
    targetAt(targets, nextOpen < 0 ? Math.max(0, workingRows.length - 1) : nextOpen) ??
      (lastTop && lastTop.weight > 0
        ? { weight: lastTop.weight, reps: lastTop.reps }
        : null);
  const fillTargets = targets.length > 0 ? targets : aim ? [aim] : [];

  const prWeight = prSummary && prSummary.heaviestWeight > 0 ? prSummary.heaviestWeight : null;
  const best1RM = prSummary && prSummary.best1RM > 0 ? prSummary.best1RM : null;

  const prGap =
    prWeight != null && workingWeight > 0
      ? prWeight - workingWeight
      : null;

  const repsToPr =
    best1RM != null && workingWeight > 0
      ? repsToBeat1RM(workingWeight, best1RM)
      : null;

  const alreadyBeating =
    best1RM != null && workingWeight > 0 && workingReps > 0
      && estimated1RM(workingWeight, workingReps) > best1RM;

  const rest = restPill(restSeconds);
  const hasAssist =
    lastSets.length > 0 || prWeight != null || best1RM != null;

  const repsMin = loadSuggestion?.reason?.inputs?.targetRepsMin;
  const repsMax = loadSuggestion?.reason?.inputs?.targetRepsMax;
  const steps = loadSuggestion?.steps;
  const fatigue = useMemo(
    () => detectSetFatigue(sets, unit, repsMin != null && repsMax != null ? { min: repsMin, max: repsMax } : null, steps),
    [sets, unit, repsMin, repsMax, steps],
  );

  // Shown set numbers: drops ride on the set above and don't take one.
  const numbers = useMemo(() => setNumbers(sets), [sets]);

  const applyAndClose = (weight: number, reps?: number) => {
    onApplyLoad?.(exerciseId, weight, reps);
    setAssistOpen(false);
  };


  // Skipped today: header only, muted, one tap back. Its open sets drop at
  // finish like any open set; the routine keeps it (ROUTINE-CHANGES.md).
  if (skipped) {
    return (
      <View className={cn('flex-row items-center gap-3 rounded-2xl px-2 py-1', className)}>
        <View className="min-w-0 flex-1">
          <Text className="text-base font-semibold text-muted-foreground line-through" numberOfLines={1}>{name}</Text>
          <Caption>
            {completedCount > 0
              ? `Skipped today · ${completedCount} done set${completedCount === 1 ? '' : 's'} kept`
              : 'Skipped today · stays in your routine'}
          </Caption>
        </View>
        {onRestoreExercise ? (
          <Button size="sm" variant="tonal" onPress={() => onRestoreExercise(exerciseId)} accessibilityLabel={`Bring back ${name}`}>
            Bring back
          </Button>
        ) : null}
      </View>
    );
  }

  // Finished: one quiet row with what was lifted. Checked against the sets
  // too, so an open set can never hide behind a fold.
  if (folded && sets.length > 0 && completedCount === sets.length) {
    const lifted = (workingRows.length > 0 ? workingRows : sets)
      .map((s) => (s.weight > 0 ? `${formatWeight(s.weight, unit)} × ${s.reps}` : `${s.reps} reps`))
      .join(', ');
    return (
      <Tappable
        onPress={() => onUnfold?.(exerciseId)}
        pressedOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded: false }}
        accessibilityLabel={`${name}, done. ${lifted}. Open to change its sets`}
        className={cn('min-h-11 flex-row items-center gap-3 px-2 py-1', className)}>
        <Icon icon={Check} size={18} color="success" />
        <View className="min-w-0 flex-1">
          <Text className="text-base font-semibold text-foreground" numberOfLines={1}>{name}</Text>
          <Caption className="tabular-nums" numberOfLines={1}>{lifted}</Caption>
        </View>
        <Icon icon={ChevronDown} size={18} color="muted-foreground" />
      </Tappable>
    );
  }

  // Telemetry (TELEMETRY.md): the first working set logged at a different weight
  // than the suggestion. How often, and by how much, tunes the progression rules.
  const noteOverride = (s: SetEntry) => {
    if (s.completed || !loadSuggestion || !(loadSuggestion.weight > 0)) return;
    if (!isWorking(s) || sets.some((x) => x.completed && isWorking(x))) return;
    const suggested = targets[0]?.weight ?? loadSuggestion.weight;
    if (Math.abs(s.weight - suggested) < 0.01) return;
    track('suggestion_override', { lift: name, suggested, used: s.weight });
  };

  return (
    <View className={cn('gap-2 rounded-2xl px-1 py-1', className)}>
      <View className="flex-row items-center justify-between px-1">
        <View className="min-w-0 flex-1 pr-2">
          <Tappable
            onPress={() => onOpenExercise?.(exerciseId)}
            disabled={!onOpenExercise}
            pressedOpacity={0.55}
            android_ripple={{ color: 'rgba(0,0,0,0.08)', borderless: false }}
            accessibilityRole={onOpenExercise ? 'button' : undefined}
            accessibilityLabel={onOpenExercise ? `Open ${name} details` : undefined}
            className="flex-row items-center gap-1 self-start">
            <Text className="text-base font-semibold text-foreground" numberOfLines={1}>{name}</Text>
            {onOpenExercise ? <Icon icon={ChevronRight} size={16} color="muted-foreground" /> : null}
          </Tappable>
          {/* One line: what to lift now. The suggestion when there is one,
              else last time's top set (Prev column has the rest). Tap uses it. */}
          {aim ? (
            <View className="mt-0.5 flex-row items-center gap-2">
              <Pressable
                onPress={() =>
                  onApplySuggestion
                    ? onApplySuggestion(exerciseId, fillTargets)
                    : setAssistOpen(true)
                }
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Aim for ${formatWeight(aim.weight, unit)} times ${aim.reps}. Activate to fill the open sets.`}>
                <Text className="text-sm text-muted-foreground">
                  Aim for <Text className="text-sm font-semibold text-primary-text">{formatWeight(aim.weight, unit)} × {aim.reps}</Text>
                </Text>
              </Pressable>
              {loadSuggestion?.reason && loadSuggestion.weight > 0 ? (
                <Pressable onPress={() => setReasonOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Why this weight?">
                  <Text className="text-sm text-muted-foreground">Why?</Text>
                </Pressable>
              ) : null}
              {hasAssist ? (
                <Pressable onPress={() => setAssistOpen(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={alreadyBeating ? 'On pace for a record. Exercise targets and records' : 'Exercise targets and records'}>
                  {alreadyBeating ? (
                    <Text className="text-sm font-medium text-primary-text">Record pace</Text>
                  ) : (
                    <Icon icon={CircleHelp} size={14} color="muted-foreground" />
                  )}
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => setRestPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={rest.label}
            hitSlop={6}
            className="flex-row items-center gap-1 rounded-full bg-surface2 px-2.5 py-1">
            <Icon icon={Clock} size={12} color="muted-foreground" />
            {/* Fixed room, so the time arriving late moves nothing. */}
            <Text className="min-w-9 text-center text-xs tabular-nums text-muted-foreground">
              {rest.text}
            </Text>
          </Pressable>
          <Text className="text-xs tabular-nums text-muted-foreground">
            {completedCount}/{sets.length}
          </Text>
          <Pressable
            onPress={() => setOptionsOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`${name} options`}
            className="p-1">
            <Icon icon={MoreVertical} size={18} color="muted-foreground" />
          </Pressable>
          {/* The way back from opening a finished exercise: same arrow, same edge. */}
          {onFold && sets.length > 0 && completedCount === sets.length ? (
            <Pressable
              onPress={() => onFold(exerciseId)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityState={{ expanded: true }}
              accessibilityLabel={`Close ${name}`}
              className="p-1">
              <Icon icon={ChevronUp} size={18} color="muted-foreground" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Plain View: the session screen already layout-animates each block,
          and a nested LinearTransition doubled the animation work on every
          set add/remove. */}
      <View className="gap-2">
      <ExerciseNoteField key={noteKey} logId={logId} exerciseId={exerciseId} startEditing={noteKey > 0} hideEmpty />

      {fatigue ? (
        <View className="mx-1 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2">
          <Caption className="font-medium text-warning">{fatigue.title}</Caption>
          <Caption className="mt-0.5">{fatigue.body}</Caption>
          {onApplyLoad && nextOpen >= 0 ? (
            <Pressable
              onPress={() => onApplyLoad(exerciseId, fatigue.suggestedWeight, fatigue.suggestedReps)}
              accessibilityRole="button"
              accessibilityLabel="Drop load on next set"
              className="mt-2 self-start">
              <Text className="text-xs font-semibold text-warning">
                Drop next set to {formatWeight(fatigue.suggestedWeight, unit)} × {fatigue.suggestedReps}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View className="flex-row items-center gap-2 px-1 pb-0.5">
        <View style={{ width: SET_COL.index }} className="items-center">
          <Text className="text-xs text-muted-foreground">Set</Text>
        </View>
        <View style={SET_CELL.prev} className="items-center">
          <Text className="text-xs text-muted-foreground">Prev</Text>
        </View>
        <View style={SET_CELL.input} className="items-center">
          <Text className="text-xs text-muted-foreground">{weightLabel}</Text>
        </View>
        <View style={SET_CELL.input} className="items-center">
          <Text className="text-xs text-muted-foreground">Reps</Text>
        </View>
        <View style={{ width: SET_COL.done }} className="items-center">
          <Text className="text-xs text-muted-foreground">Done</Text>
        </View>
      </View>

      <View className="gap-1">
        {sets.map((s, i) => (
          <View key={s.id}>
            <SetRow
              ref={(el) => { rowRefs.current[i] = el; }}
              index={i}
              weight={s.weight}
              reps={s.reps}
              previousWeight={previous[i]?.weight}
              previousReps={previous[i]?.reps}
              completed={s.completed}
              isNext={!s.completed && activeSet?.id === s.id}
              unit={unit}
              setType={s.setType}
              rpe={showRpe ? (s.rpe ?? null) : null}
              repQuality={s.repQuality ?? null}
              number={numbers[i]}
              onOpenSetType={() => setTypeMenuSetId(s.id)}
              onChangeWeight={(v) => onChangeWeight(s.id, v)}
              onChangeReps={(v) => onChangeReps(s.id, v)}
              onApplyPrevious={
                (previous[i]?.weight ?? 0) > 0
                  ? () => {
                      onChangeWeight(s.id, previous[i]!.weight);
                      onChangeReps(s.id, previous[i]!.reps);
                    }
                  : undefined
              }
              onToggleComplete={() => {
                noteOverride(s);
                onToggleComplete(s.id);
              }}
              onLongPressComplete={
                onChangeRepQuality && (s.setType ?? 'working') !== 'warmup'
                  ? () => {
                      if (!s.completed) onToggleComplete(s.id);
                      onChangeRepQuality(s.id, 'dirty');
                    }
                  : undefined
              }
              onRemove={sets.length > 1 ? () => onRemoveSet(s.id) : undefined}
              onSubmitReps={i + 1 < sets.length ? () => rowRefs.current[i + 1]?.focusWeight() : undefined}
            />
          </View>
        ))}
      </View>

      <Pressable
        onPress={() => onAddSet(exerciseId)}
        className="mt-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-surface2 py-2.5"
        accessibilityRole="button"
        accessibilityLabel="Add set">
        <Icon icon={Plus} size={15} color="foreground" />
        <Text className="text-sm font-medium text-foreground">Add set</Text>
      </Pressable>

      {showWarmUpSets ? (
        <Pressable
          onPress={() => onAddWarmUp(exerciseId)}
          className="flex-row items-center justify-center gap-1.5 py-2"
          accessibilityRole="button"
          accessibilityLabel="Add warm-up set">
          <Icon icon={Flame} size={15} color="warning" />
          <Text className="text-sm font-medium text-muted-foreground">Add warm-up (~50%)</Text>
        </Pressable>
      ) : null}
      </View>

      {loadSuggestion?.reason ? (
        <ReasonSheet reason={loadSuggestion.reason} coach={loadSuggestion.coach} onUseOwn={onUseOwnWeight ? () => onUseOwnWeight(exerciseId) : undefined} open={reasonOpen} onOpenChange={setReasonOpen} />
      ) : null}
      <RestTimerPickerSheet
        open={restPickerOpen}
        onOpenChange={setRestPickerOpen}
        currentValue={restSeconds}
        exerciseId={exerciseId}
        onSelect={(seconds) => onChangeRestSeconds(exerciseId, seconds)}
      />

      <Sheet
        open={optionsOpen}
        onOpenChange={setOptionsOpen}
        title={name}
        mode="fit">
        <View className="gap-1 pb-2">
          {activeSet && activeSet.weight > 0 ? (
            <View className="px-2 pb-1">
              <PlatesHint logId={logId} equipment={equipment} weight={activeSet.weight} unit={unit} />
            </View>
          ) : null}
          <Pressable
            onPress={() => {
              setOptionsOpen(false);
              setNoteKey((k) => k + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Note for ${name}`}
            className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
            <Icon icon={MessageSquarePlus} size={18} color="foreground" />
            <View className="flex-1">
              <Text className="text-sm font-semibold text-foreground">Note</Text>
              <Caption>Cues, feel, setup · kept with this workout</Caption>
            </View>
          </Pressable>
          {onChangeUnit ? (
            <View className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={Scale} size={18} color="foreground" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Weight unit</Text>
                <Caption>For this exercise · logged weights convert</Caption>
              </View>
              <View style={{ width: 112 }}>
                <SegmentedControl<Unit>
                  values={UNIT_OPTIONS}
                  value={unit}
                  onChange={(next) => {
                    if (next !== unit) onChangeUnit(exerciseId, next);
                  }}
                />
              </View>
            </View>
          ) : null}
          {dumbbellLoad && onChangeDumbbellLoad ? (
            <View className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={Dumbbell} size={18} color="foreground" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Dumbbell weight</Text>
                <Caption>One dumbbell, or both together</Caption>
              </View>
              <View style={{ width: 128 }}>
                <SegmentedControl<DumbbellLoad>
                  values={DUMBBELL_LOADS.map((m) => ({ value: m, label: DUMBBELL_LOAD_SHORT[m] }))}
                  value={dumbbellLoad}
                  onChange={(next) => {
                    if (next !== dumbbellLoad) onChangeDumbbellLoad(exerciseId, next);
                  }}
                />
              </View>
            </View>
          ) : null}
          {onChangeWeightStep && LOADED.has(equipment ?? '') ? (
            <View className="gap-2 rounded-xl px-3 py-2.5">
              <View className="flex-row items-center gap-3">
                <Icon icon={TrendingUp} size={18} color="foreground" />
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-foreground">Weight step</Text>
                  <Caption>How much the next weight goes up</Caption>
                </View>
              </View>
              <View className="flex-row flex-wrap gap-2 pl-8">
                <Chip size="sm" label="Auto" selected={weightStep == null} onPress={() => onChangeWeightStep(exerciseId, null)} />
                {STEP_CHOICES[unit].map((s) => (
                  <Chip
                    key={s}
                    size="sm"
                    label={`${s} ${unit === 'metric' ? 'kg' : 'lb'}`}
                    selected={weightStep === s}
                    onPress={() => onChangeWeightStep(exerciseId, s)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {onSkipExercise ? (
            <Pressable
              onPress={() => {
                setOptionsOpen(false);
                onSkipExercise(exerciseId);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Skip ${name} today`}
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={SkipForward} size={18} color="foreground" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Skip today</Text>
                <Caption>Folds it away for this workout · routine unchanged</Caption>
              </View>
            </Pressable>
          ) : null}
          {onReplaceExercise ? (
            <Pressable
              onPress={() => {
                setOptionsOpen(false);
                onReplaceExercise(exerciseId, name);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Replace ${name}`}
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={ArrowLeftRight} size={18} color="foreground" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Replace exercise</Text>
                <Caption>Completed sets stay in your log</Caption>
              </View>
            </Pressable>
          ) : null}
          {onReorderExercises ? (
            <Pressable
              onPress={() => {
                setOptionsOpen(false);
                onReorderExercises();
              }}
              accessibilityRole="button"
              accessibilityLabel="Reorder exercises"
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={ArrowUpDown} size={18} color="foreground" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Reorder exercises</Text>
                <Caption>This workout · routine asked at finish</Caption>
              </View>
            </Pressable>
          ) : null}
          {onRemoveExercise ? (
            <Pressable
              onPress={() => {
                setOptionsOpen(false);
                onRemoveExercise(exerciseId, name);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name} from this workout`}
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <Icon icon={Trash2} size={18} color="destructive" />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-destructive">Remove exercise</Text>
                <Caption>Drops its sets here · routine asked at finish</Caption>
              </View>
            </Pressable>
          ) : null}
          {/* Superset grouping joins this menu later (deferred). */}
        </View>
      </Sheet>

      <Sheet
        open={typeMenuSet != null}
        onOpenChange={(open) => { if (!open) setTypeMenuSetId(null); }}
        title="Set"
        mode="fit">
        <View className="gap-1 pb-2">
          {showRpe && onChangeRpe && typeMenuSet && (typeMenuSet.setType ?? 'working') !== 'warmup' ? (
            <View className="mb-1 rounded-xl bg-muted/40 py-2">
              <RpeChips
                value={typeMenuSet.rpe ?? null}
                onChange={(v) => onChangeRpe(typeMenuSet.id, v)}
              />
            </View>
          ) : null}
          {typeMenuSet && onChangeRepQuality && (typeMenuSet.setType ?? 'working') !== 'warmup' ? (
            <Pressable
              onPress={() => {
                onChangeRepQuality(typeMenuSet.id, typeMenuSet.repQuality === 'dirty' ? null : 'dirty');
                setTypeMenuSetId(null);
              }}
              accessibilityRole="switch"
              accessibilityLabel="Dirty reps"
              accessibilityState={{ checked: typeMenuSet.repQuality === 'dirty' }}
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Dirty reps</Text>
                <Caption>Form broke or you forced it. Counts as max effort, so a lighter next set is expected.</Caption>
              </View>
              {typeMenuSet.repQuality === 'dirty' ? <Icon icon={Check} size={18} color="primary" /> : null}
            </Pressable>
          ) : null}
          {typeMenuSet && onAddDrop ? (
            <Pressable
              onPress={() => {
                onAddDrop(typeMenuSet.id);
                setTypeMenuSetId(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Add drop set after this"
              className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">Add drop set after this</Text>
                <Caption>About 20% lighter, straight after, no rest</Caption>
              </View>
              <Icon icon={Plus} size={18} color="foreground" />
            </Pressable>
          ) : null}
          {SET_TYPE_OPTIONS.map((opt) => {
            const selected = (typeMenuSet?.setType ?? 'working') === opt.id;
            const badge = SET_TYPE_BADGE[opt.id];
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  if (typeMenuSet) onChangeSetType(typeMenuSet.id, opt.id);
                  setTypeMenuSetId(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={opt.label}
                accessibilityState={{ selected }}
                className="flex-row items-center gap-3 rounded-xl px-3 py-2.5">
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted">
                  <Text className={cn('text-base font-bold', badge.className)}>{badge.letter}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-foreground">{opt.label}</Text>
                  <Caption>{opt.hint}</Caption>
                </View>
                {selected ? <Icon icon={Check} size={18} color="primary" /> : null}
              </Pressable>
            );
          })}
          {typeMenuSet && sets.length > 1 ? (
            <Pressable
              onPress={() => {
                onRemoveSet(typeMenuSet.id);
                setTypeMenuSetId(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete set"
              className="mt-1 flex-row items-center gap-3 rounded-xl px-3 py-2.5">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-destructive">Delete set</Text>
                <Caption>Removes set {sets.findIndex((s) => s.id === typeMenuSet.id) + 1} · undo available</Caption>
              </View>
              <Icon icon={Trash2} size={18} color="destructive" />
            </Pressable>
          ) : null}
        </View>
      </Sheet>

      <Sheet
        open={assistOpen}
        onOpenChange={setAssistOpen}
        title="Targets & shortcuts"
        mode="half">
        <View className="gap-4 pb-2">
          <Caption className="text-foreground">{name}</Caption>
          <View className="gap-2">
            {lastTop && lastTop.weight > 0 ? (
              <AssistRow label="Last session best" value={`${formatWeight(lastTop.weight, unit)} × ${lastTop.reps}`} />
            ) : null}
            {best1RM != null ? (
              <AssistRow label="Best estimated 1RM" value={formatWeight(best1RM, unit)} />
            ) : null}
            {prWeight != null ? (
              <AssistRow label="Heaviest weight" value={formatWeight(prWeight, unit)} />
            ) : null}
            {prGap !== null && workingWeight > 0 ? (
              <AssistRow
                label="Gap to heaviest"
                value={
                  prGap > 0
                    ? `${formatWeight(prGap, unit)} to go`
                    : prGap === 0
                      ? 'Matching PR weight'
                      : `${formatWeight(Math.abs(prGap), unit)} over PR`
                }
              />
            ) : null}
            {alreadyBeating ? (
              <AssistRow label="Current set" value="Beating estimated 1RM" accent />
            ) : repsToPr != null && workingWeight > 0 ? (
              <AssistRow
                label="Reps to beat e1RM"
                value={`${repsToPr} @ ${formatWeight(workingWeight, unit)}`}
              />
            ) : null}
          </View>

            {onApplyLoad && (lastTop || prWeight || (loadSuggestion && loadSuggestion.weight > 0)) ? (
            <View className="gap-2">
              <SectionLabel>Fill next incomplete set</SectionLabel>
              {loadSuggestion && loadSuggestion.weight > 0 ? (
                <Button
                  onPress={() => {
                    if (onApplySuggestion) {
                      onApplySuggestion(exerciseId, fillTargets);
                      setAssistOpen(false);
                    } else applyAndClose(loadSuggestion.weight, loadSuggestion.reps);
                  }}>
                  {`Use the targets: ${describeTargets(fillTargets, unit)}`}
                </Button>
              ) : null}
              {lastTop && lastTop.weight > 0 ? (
                <Button
                  variant="outline"
                  onPress={() => applyAndClose(lastTop.weight, lastTop.reps)}>
                  {`Use last session: ${formatWeight(lastTop.weight, unit)} × ${lastTop.reps}`}
                </Button>
              ) : null}
              {prWeight != null ? (
                <Button onPress={() => applyAndClose(prWeight)}>
                  {`Use PR weight: ${formatWeight(prWeight, unit)}`}
                </Button>
              ) : null}
            </View>
          ) : null}

          {onOpenExercise ? (
            <Button
              variant="ghost"
              onPress={() => {
                setAssistOpen(false);
                onOpenExercise(exerciseId);
              }}>
              Open exercise details
            </Button>
          ) : null}
        </View>
      </Sheet>
    </View>
  );
}

function AssistRow({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Caption>{label}</Caption>
      <Body className={cn('font-medium', accent ? 'text-primary-text' : 'text-foreground')}>{value}</Body>
    </View>
  );
}

type ExerciseBlockProps = Parameters<typeof ExerciseBlockImpl>[0];

function sameRows(a: readonly SetEntry[], b: readonly SetEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * The session screen regroups sets on every edit, so each block gets fresh
 * `sets` / `lastSets` arrays even when its rows are the same objects (the
 * engine only replaces the edited set). Comparing rows by identity lets one
 * set edit re-render one exercise, not the whole workout.
 */
export const ExerciseBlock = memo(ExerciseBlockImpl, (prev: ExerciseBlockProps, next: ExerciseBlockProps) => {
  for (const key of Object.keys(next) as (keyof ExerciseBlockProps)[]) {
    if (key === 'sets' || key === 'lastSets') continue;
    if (prev[key] !== next[key]) return false;
  }
  return sameRows(prev.sets, next.sets) && sameRows(prev.lastSets, next.lastSets);
});
