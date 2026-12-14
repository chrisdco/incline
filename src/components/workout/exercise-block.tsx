import { memo, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Tappable } from '@/components/ui/tappable';

import {
  DUMBBELL_LOAD_HEADER,
  DUMBBELL_LOAD_SHORT,
  DUMBBELL_LOADS,
  type DumbbellLoad,
} from '@/contracts/coaching/dumbbell-load';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { SetRow, type SetRowHandle } from './set-row';
import { ExerciseNoteField, PlatesHint } from './exercise-extras';
import { RpeChips } from './rpe-chips';
import { PreviousBestBadge } from './previous-best-badge';
import { RestTimerPickerSheet } from './rest-timer-picker-sheet';
import { ReasonSheet } from './reason-sheet';
import { estimated1RM, formatWeight, repsToBeat1RM } from '@/db/calc';
import type { SetEntry, SetType, Unit } from '@/db/types';
import type { ExercisePRSummary } from '@/db/queries';
import type { TrainingSuggestion } from '@/coaching/types';
import { detectSetFatigue } from '@/coaching/fatigue';
import { Plus, Check, Clock, Flame, CircleHelp, ChevronRight, ArrowLeftRight, ArrowUpDown, Trash2, MoreVertical, Scale, Dumbbell, SkipForward } from 'lucide-react-native';
import { SegmentedControl } from '@/components/common/segmented-control';
import { SET_CELL, SET_COL } from './set-layout';
import { SET_TYPE_BADGE, setNumbers } from '@/lib/set-marker';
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
  onChangeUnit,
  showWarmUpSets = true,
  showRpe = true,
  loadSuggestion,
  equipment,
  dumbbellLoad,
  onChangeDumbbellLoad,
  className,
}: {
  name: string;
  exerciseId: number;
  /** Catalog equipment, looked up once by the session (drives the plates hint). */
  equipment?: string | null;
  /** Dumbbell exercises only: what the weight number means. Null hides it. */
  dumbbellLoad?: DumbbellLoad | null;
  onChangeDumbbellLoad?: (exerciseId: number, mode: DumbbellLoad) => void;
  sets: SetEntry[];
  unit: Unit;
  lastSets: SetEntry[];
  prSummary?: ExercisePRSummary | null;
  restSeconds: number;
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
  onApplySuggestion?: (exerciseId: number, weight: number, reps?: number) => void;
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

  const lastTop = lastSets.length > 0
    ? lastSets.reduce((best, s) => (s.weight > best.weight ? s : best), lastSets[0])
    : null;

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

  const hasAssist =
    lastSets.length > 0 || prWeight != null || best1RM != null;

  /** Standalone assist icon only when no tappable info text exists to open the sheet. */
  const showAssistIcon =
    hasAssist && lastSets.length === 0 && !(loadSuggestion && loadSuggestion.weight > 0);

  const fatigue = useMemo(() => detectSetFatigue(sets, unit), [sets, unit]);

  // Shown set numbers: drops ride on the set above and don't take one.
  const numbers = useMemo(() => setNumbers(sets), [sets]);
  const lastDoneId = useMemo(() => [...sets].reverse().find((s) => s.completed)?.id ?? null, [sets]);
  const canDropAfter = (i: number) => !(sets[i + 1]?.setType === 'drop' && !sets[i + 1]?.completed);

  // RPE asks once, inline, for the set just finished; every other set shows
  // its value as "@8" under the number and edits it from the set menu.
  // (Inline chips under every completed set crowded the list.)
  const rpePromptSetId = useMemo(() => {
    if (!showRpe || !onChangeRpe) return null;
    const lastDone = [...sets].reverse().find((s) => s.completed);
    if (!lastDone || (lastDone.setType ?? 'working') === 'warmup' || lastDone.rpe != null || lastDone.repQuality === 'dirty') return null;
    return lastDone.id;
  }, [sets, showRpe, onChangeRpe]);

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

  // Telemetry (TELEMETRY.md): the first working set logged at a different weight
  // than the suggestion. How often, and by how much, tunes the progression rules.
  const noteOverride = (s: SetEntry) => {
    if (s.completed || !loadSuggestion || !(loadSuggestion.weight > 0)) return;
    const working = (x: SetEntry) => (x.setType ?? 'working') === 'working';
    if (!working(s) || sets.some((x) => x.completed && working(x))) return;
    if (Math.abs(s.weight - loadSuggestion.weight) < 0.01) return;
    track('suggestion_override', { lift: name, suggested: loadSuggestion.weight, used: s.weight });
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
          <View className="mt-1 flex-row items-center gap-2">
            <PreviousBestBadge
              lastSets={lastSets}
              unit={unit}
              onPress={hasAssist ? () => setAssistOpen(true) : undefined}
            />
            {alreadyBeating ? (
              <Pressable
                onPress={() => setAssistOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Exercise targets and shortcuts">
                <Text className="text-xs font-medium text-primary-text">PR pace</Text>
              </Pressable>
            ) : null}
            {loadSuggestion && loadSuggestion.weight > 0 ? (
              <Pressable
                onPress={() =>
                  onApplySuggestion
                    ? onApplySuggestion(exerciseId, loadSuggestion.weight, loadSuggestion.reps)
                    : setAssistOpen(true)
                }
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Use suggested ${formatWeight(loadSuggestion.weight, unit)} times ${loadSuggestion.reps} on the remaining sets`}>
                <Text className="text-xs font-medium text-primary-text">
                  Suggested {formatWeight(loadSuggestion.weight, unit)} × {loadSuggestion.reps}
                </Text>
              </Pressable>
            ) : null}
            {loadSuggestion?.reason && loadSuggestion.weight > 0 ? (
              <Pressable
                onPress={() => setReasonOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Why this weight?">
                <Text className="text-xs text-muted-foreground">Why?</Text>
              </Pressable>
            ) : null}
            {showAssistIcon ? (
              <Pressable
                onPress={() => setAssistOpen(true)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Exercise progress details">
                <Icon icon={CircleHelp} size={14} color="muted-foreground" />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View className="flex-row items-center gap-2">
          <Text className="text-xs text-muted-foreground">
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
        </View>
      </View>

      {/* Plain View: the session screen already layout-animates each block,
          and a nested LinearTransition doubled the animation work on every
          set add/remove. */}
      <View className="gap-2">
      {/* Note and rest share one line: one row of chrome instead of two. */}
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <ExerciseNoteField logId={logId} exerciseId={exerciseId} />
        </View>
        <Pressable
          onPress={() => setRestPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={restSeconds > 0 ? `Rest timer, ${restSeconds} seconds. Activate to change.` : 'Rest timer off. Activate to set.'}
          hitSlop={6}
          className="flex-row items-center gap-1.5 rounded-full bg-surface2 px-3 py-1.5">
          <Icon icon={Clock} size={13} color="muted-foreground" />
          <Text className={cn('text-xs tabular-nums', restSeconds > 0 ? 'font-medium text-foreground-secondary' : 'text-muted-foreground')}>
            {restSeconds > 0 ? `Rest ${restSeconds}s` : 'Rest off'}
          </Text>
        </Pressable>
      </View>
      {activeSet && activeSet.weight > 0 ? (
        <PlatesHint logId={logId} equipment={equipment} weight={activeSet.weight} unit={unit} />
      ) : null}

      {fatigue ? (
        <View className="mx-1 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2">
          <Caption className="font-medium text-warning">{fatigue.title}</Caption>
          <Caption className="mt-0.5">{fatigue.body}</Caption>
          {onApplyLoad ? (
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
          <Text className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Set</Text>
        </View>
        <View style={SET_CELL.prev} className="items-center">
          <Text className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Prev</Text>
        </View>
        <View style={SET_CELL.input} className="items-center">
          <Text className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{weightLabel}</Text>
        </View>
        <View style={SET_CELL.input} className="items-center">
          <Text className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Reps</Text>
        </View>
        <View style={{ width: SET_COL.done }} className="items-center">
          <Text className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Done</Text>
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
              previousWeight={lastSets[i]?.weight}
              previousReps={lastSets[i]?.reps}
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
                lastSets[i] && lastSets[i].weight > 0
                  ? () => {
                      onChangeWeight(s.id, lastSets[i].weight);
                      onChangeReps(s.id, lastSets[i].reps);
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
            {rpePromptSetId === s.id && onChangeRpe ? (
              <RpeChips value={null} onChange={(v) => onChangeRpe(s.id, v)} />
            ) : null}
            {lastDoneId === s.id && (s.setType ?? 'working') !== 'warmup' && (onChangeRepQuality || onAddDrop) ? (
              <View className="flex-row justify-center gap-2 py-1">
                {onChangeRepQuality ? (
                  <FollowUpChip
                    label="Dirty reps"
                    active={s.repQuality === 'dirty'}
                    tone="warning"
                    onPress={() => onChangeRepQuality(s.id, s.repQuality === 'dirty' ? null : 'dirty')}
                  />
                ) : null}
                {onAddDrop && canDropAfter(i) ? (
                  <FollowUpChip label="+ Drop" tone="info" onPress={() => onAddDrop(s.id)} />
                ) : null}
              </View>
            ) : null}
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
        <ReasonSheet reason={loadSuggestion.reason} open={reasonOpen} onOpenChange={setReasonOpen} />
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
                      onApplySuggestion(exerciseId, loadSuggestion.weight, loadSuggestion.reps);
                      setAssistOpen(false);
                    } else applyAndClose(loadSuggestion.weight, loadSuggestion.reps);
                  }}>
                  {`Use suggestion on remaining sets — ${formatWeight(loadSuggestion.weight, unit)} × ${loadSuggestion.reps}`}
                </Button>
              ) : null}
              {lastTop && lastTop.weight > 0 ? (
                <Button
                  variant="outline"
                  onPress={() => applyAndClose(lastTop.weight, lastTop.reps)}>
                  {`Use last session — ${formatWeight(lastTop.weight, unit)} × ${lastTop.reps}`}
                </Button>
              ) : null}
              {prWeight != null ? (
                <Button onPress={() => applyAndClose(prWeight)}>
                  {`Use PR weight — ${formatWeight(prWeight, unit)}`}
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

function FollowUpChip({ label, active = false, tone, onPress }: { label: string; active?: boolean; tone: 'warning' | 'info'; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      className={cn(
        'rounded-full px-3 py-1.5 active:opacity-70',
        active ? (tone === 'warning' ? 'bg-warning/20' : 'bg-info/20') : 'bg-surface2',
      )}>
      <Text className={cn('text-xs font-semibold', active ? (tone === 'warning' ? 'text-warning' : 'text-info') : 'text-muted-foreground')}>{label}</Text>
    </Pressable>
  );
}
