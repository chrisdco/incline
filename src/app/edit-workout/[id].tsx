import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, Clock, Calendar, Plus, Flame, Undo2, Play, Flag, Timer } from 'lucide-react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Icon } from '@/components/common/icon';
import { PrimaryActivityIndicator } from '@/components/common/primary-activity-indicator';
import { ExerciseThumb } from '@/components/exercise/exercise-media';
import { Tappable } from '@/components/ui/tappable';

import { Body, Caption } from '@/components/common/text';
import { ListGroup, ListRow, SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { NumberStepper } from '@/components/workout/number-stepper';
import { useCommitNumberOnLeave } from '@/hooks/use-commit-number-on-leave';
import { SetRow } from '@/components/workout/set-row';
import { SET_CELL, SET_COL } from '@/components/workout/set-layout';
import { RpeChips } from '@/components/workout/rpe-chips';
import { SummaryStat } from '@/components/workout/summary-stat';
import { ExercisePickerSheet } from '@/components/workout/exercise-picker-sheet';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { PLACEHOLDER_COLOR } from '@/constants/config';
import {
  addExerciseToWorkout,
  addSet,
  addWarmUpSet,
  getWorkoutLog,
  removeSet,
  restoreSet,
  updateSet,
  updateWorkoutNotes,
  retimeWorkoutLog,
  type SessionWorkout,
  type SessionSet,
} from '@/db/queries';
import { openDatabase } from '@/db/client';
import { formatWorkoutTime, formatVolume, formatFullDate } from '@/db/calc';
import {
  pausedMinutes,
  RETIME_ERROR_MESSAGE,
  withClockTime,
  type RetimeChange,
} from '@/contracts/workout-time';
import { repsEdit, weightEdit } from '@/features/session/edit-set';
import { workingSetVolume } from '@/lib/session-ghost';
import { setNumbers } from '@/lib/set-marker';
import type { Exercise, SetEntry } from '@/db/types';
import { METRIC_ICONS } from '@/lib/metric-icons';
import { usePrimaryHex } from '@/lib/theme';
import { resolveWeightUnit } from '@/lib/units';

interface ExerciseGroup {
  exerciseId: number;
  exerciseName: string;
  imageUrl: string | null;
  sets: SessionSet[];
}

export default function EditWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const logId = Number(id);
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const { unit, showRpe, exerciseWeightUnits } = useSettings(useShallow((s) => ({ unit: s.unit, showRpe: s.showRpe, exerciseWeightUnits: s.exerciseWeightUnits })));
  const accentColor = usePrimaryHex();
  const [log, setLog] = useState<SessionWorkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState('');
  /** Which time field a picker is open for (Android shows a dialog). */
  const [timeField, setTimeField] = useState<'date' | 'start' | 'end' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removedSet, setRemovedSet] = useState<{ setEntry: SetEntry; exerciseId: number; logId: number } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** The notes as stored; null until the first read. */
  const savedNotes = useRef<string | null>(null);
  /** Sets unticked by hand here: typing in them does not tick them again. */
  const unticked = useRef(new Set<number>());

  const load = useCallback(async () => {
    const s = await getWorkoutLog(logId);
    setLog(s);
    // Once: a later read must not replace what is being typed.
    if (s && savedNotes.current == null) {
      savedNotes.current = (s.notes ?? '').trim();
      setNotes(s.notes ?? '');
    }
    setLoading(false);
  }, [logId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  useCommitNumberOnLeave();

  // Build groups with image URLs
  const [groups, setGroups] = useState<ExerciseGroup[]>([]);

  useEffect(() => {
    if (!log) return;
    const map = new Map<number, ExerciseGroup>();
    for (const s of log.sets) {
      let g = map.get(s.exerciseId);
      if (!g) {
        g = { exerciseId: s.exerciseId, exerciseName: s.exerciseName, imageUrl: null, sets: [] };
        map.set(s.exerciseId, g);
      }
      g.sets.push(s);
    }
    setGroups([...map.values()]);
  }, [log]);

  // Load image URLs for exercises. Keyed on the exercise ids (not `groups`)
  // so the image merge below doesn't re-trigger this effect.
  const exerciseIdsKey = groups.map((g) => g.exerciseId).join(',');
  useEffect(() => {
    if (exerciseIdsKey === '') return;
    const ids = exerciseIdsKey.split(',').map(Number);
    (async () => {
      const db = await openDatabase();
      const placeholders = ids.map(() => '?').join(',');
      const rows = await db.getAllAsync<{ exercise_id: number; url: string }>(
        `SELECT exercise_id, url FROM exercise_images WHERE exercise_id IN (${placeholders}) AND is_primary = 1`,
        ...ids,
      );
      const imgMap = new Map<number, string>();
      for (const r of rows) imgMap.set(r.exercise_id, r.url);
      setGroups((prev) =>
        prev.map((g) => ({ ...g, imageUrl: imgMap.get(g.exerciseId) ?? g.imageUrl })),
      );
    })();
  }, [exerciseIdsKey]);

  // Every mutation below goes through here: like the live session, a failed
  // write toasts and reloads instead of rejecting unhandled. (Enqueues are
  // awaited since Batch B, so the failure window is real.)
  const mutate = async (label: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      load();
    } catch {
      toast({ title: label, description: 'Please try again.', variant: 'destructive' });
      load();
    }
  };

  const onChangeWeight = async (setId: number, value: number) => {
    impact();
    const target = log?.sets.find((x) => x.id === setId);
    const patch = target ? weightEdit(target, value, unticked.current.has(setId)) : { weight: value };
    await mutate('Could not save weight', () => updateSet(setId, patch));
  };

  const onChangeReps = async (setId: number, value: number) => {
    impact();
    const target = log?.sets.find((x) => x.id === setId);
    const patch = target ? repsEdit(target, value, unticked.current.has(setId)) : { reps: value };
    await mutate('Could not save reps', () => updateSet(setId, patch));
  };

  const onToggleComplete = async (setId: number) => {
    const target = log?.sets.find((x) => x.id === setId);
    const next = !target?.completed;
    if (next) unticked.current.delete(setId);
    else unticked.current.add(setId);
    await mutate('Could not save set', () => updateSet(setId, { completed: next }));
    impact();
  };

  const onChangeRpe = async (setId: number, rpe: number | null) => {
    await mutate('Could not save RPE', () => updateSet(setId, { rpe }));
  };

  const onAddSet = async (exerciseId: number) => {
    impact();
    // It copies the last set's numbers: a set added to a finished workout was done.
    const filled = log?.sets.some((s) => s.exerciseId === exerciseId && s.reps > 0);
    await mutate('Could not add set', async () => {
      const id = await addSet(logId, exerciseId);
      if (filled) await updateSet(id, { completed: true });
    });
  };

  const onAddWarmUp = async (exerciseId: number) => {
    impact();
    await mutate('Could not add warm-up', () => addWarmUpSet(logId, exerciseId));
  };

  const onRemoveSet = async (setId: number) => {
    const target = log?.sets.find((s) => s.id === setId);
    if (!target) return;
    setRemovedSet({ setEntry: target, exerciseId: target.exerciseId, logId });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setRemovedSet(null), 5000);
    try {
      await removeSet(setId);
      load();
    } catch {
      // A failed delete must not leave an undo slot that resurrects nothing.
      setRemovedSet(null);
      toast({ title: 'Could not delete set', description: 'Please try again.', variant: 'destructive' });
      load();
    }
  };

  const onUndoRemove = async () => {
    if (!removedSet) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    // Soft-delete restore (uuid + rpe + set_type preserved, synced, volume
    // recomputed) — never a fabricated re-INSERT.
    await mutate('Could not undo', async () => {
      await restoreSet(removedSet.setEntry.id);
      setRemovedSet(null);
    });
  };

  const onPickExercise = async (ex: Exercise) => {
    impact();
    await mutate('Could not add exercise', async () => {
      await addExerciseToWorkout(logId, ex.id);
      setPickerOpen(false);
    });
  };

  // Times behave like a calendar event: the field you didn't touch stays put
  // (contracts/workout-time). Invalid edits explain themselves, never write.
  const retime = async (change: RetimeChange) => {
    const r = await retimeWorkoutLog(logId, change).catch(() => null);
    if (!r) {
      toast({ title: 'Time not changed', description: 'Please try again.', variant: 'destructive' });
      return;
    }
    if (!r.ok) {
      toast({ title: 'Time not changed', description: RETIME_ERROR_MESSAGE[r.error], variant: 'warning' });
      return;
    }
    impact();
    await load();
  };

  const onChangeDuration = (minutes: number) => void retime({ kind: 'duration', seconds: minutes * 60 });

  // Emptied notes are a change too: skipping them brought the old text back.
  // False when they could not be saved; the person is told here.
  const saveNotes = async (): Promise<boolean> => {
    const next = notes.trim();
    const before = savedNotes.current;
    if (before == null || next === before) return true;
    savedNotes.current = next;
    try {
      await updateWorkoutNotes(logId, next);
      return true;
    } catch {
      if (savedNotes.current === next) savedNotes.current = before;
      toast({ title: 'Could not save notes', description: 'Please try again.', variant: 'destructive' });
      return false;
    }
  };

  // Android's Back hides the keyboard but keeps the cursor in the field, so
  // leaving gives no blur: save on the way out and when the app goes away.
  const saveNotesOnLeave = useEffectEvent(() => void saveNotes());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') saveNotesOnLeave();
    });
    return () => {
      sub.remove();
      saveNotesOnLeave();
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    impact();
    const ok = await saveNotes();
    setSaving(false);
    // Stay: the text is still in the field.
    if (!ok) return;
    toast({ title: 'Changes saved', variant: 'success' });
    router.back();
  };

  const onPickTime = (field: 'date' | 'start' | 'end', picked: Date) => {
    // iOS pickers are inline and report every scroll; they stay open until
    // the row is tapped again. Android's dialog closes itself.
    if (Platform.OS !== 'ios') setTimeField(null);
    if (!log) return;
    if (field === 'date') {
      // Same clock time on the picked day; the whole workout moves.
      const d = new Date(log.startedAt);
      d.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      void retime({ kind: 'date', startedAt: d.getTime() });
    } else if (field === 'start') {
      void retime({ kind: 'start', startedAt: withClockTime(log.startedAt, picked) });
    } else {
      void retime({ kind: 'end', endedAt: withClockTime(log.startedAt, picked, { after: log.startedAt }) });
    }
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <PrimaryActivityIndicator />
      </SafeAreaView>
    );
  }

  if (!log) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background px-6">
        <Body className="text-center font-semibold text-foreground">Workout not found</Body>
        <Caption className="mt-2 text-center">This session may have been deleted.</Caption>
        <Button className="mt-4" onPress={() => router.replace('/(app)/(tabs)')}>Go home</Button>
      </SafeAreaView>
    );
  }

  const completedSets = log.sets.filter((s) => s.completed).length;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {/* Header */}
      <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
        {/* Set edits apply live, so there is nothing to cancel: Close keeps
            notes too, the same as Done (#161). */}
        <Button variant="ghost" size="sm" onPress={handleSave} disabled={saving}>
          Close
        </Button>
        <Body className="text-base font-semibold text-foreground">Edit Workout</Body>
        <Button variant="ghost" size="sm" onPress={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Done'}
        </Button>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {/* Workout name with close button */}
        <View className="mb-4 flex-row items-center justify-between">
          <Body className="flex-1 text-xl font-bold text-foreground">{log.name}</Body>
          <Pressable onPress={() => { void handleSave(); }} disabled={saving} className="p-1" accessibilityRole="button" accessibilityLabel="Close">
            <View className="h-6 w-6 items-center justify-center rounded-full bg-muted">
              <Icon icon={X} size={14} color="muted-foreground" />
            </View>
          </Pressable>
        </View>

        {/* Stats row */}
        <View className="mb-5 flex-row gap-3">
          <SummaryStat
            label="Duration"
            value={formatWorkoutTime(log.durationSeconds)}
            icon={<Icon icon={Clock} size={18} color="primary" />}
          />
          <SummaryStat label="Volume" value={formatVolume(workingSetVolume(log?.sets ?? []), unit)} icon={<Icon icon={METRIC_ICONS.volume} size={18} color="info" />} />
          <SummaryStat label="Sets" value={`${completedSets}`} icon={<Icon icon={METRIC_ICONS.sets} size={18} color="warning" />} />
        </View>

        {/* Notes */}
        <View className="mb-5">
          <Caption className="mb-1">Description</Caption>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            onBlur={() => { void saveNotes(); }}
            placeholder="How did your workout go? Leave some notes here..."
            placeholderTextColor={PLACEHOLDER_COLOR}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            className="rounded-xl border border-border bg-card p-3 text-sm text-foreground"
            style={{ minHeight: 80, fontSize: 14, lineHeight: 20 }}
          />
        </View>

        {/* When: date, start, finish, duration (contracts/workout-time) */}
        <SectionLabel>When</SectionLabel>
        <ListGroup>
          <ListRow
            icon={<Icon icon={Calendar} size={18} color="muted-foreground" />}
            title="Date"
            onPress={() => setTimeField((cur) => (cur === 'date' ? null : 'date'))}
            accessibilityLabel={`Date, ${formatFullDate(log.startedAt)}. Moves the whole workout.`}>
            <Caption>{formatFullDate(log.startedAt)}</Caption>
          </ListRow>
          <ListRow
            icon={<Icon icon={Play} size={18} color="muted-foreground" />}
            title="Started"
            onPress={() => setTimeField((cur) => (cur === 'start' ? null : 'start'))}
            accessibilityLabel={`Started at ${clock(log.startedAt)}`}>
            <Caption>{clock(log.startedAt)}</Caption>
          </ListRow>
          {log.endedAt != null ? (
            <ListRow
              icon={<Icon icon={Flag} size={18} color="muted-foreground" />}
              title="Finished"
              onPress={() => setTimeField((cur) => (cur === 'end' ? null : 'end'))}
              accessibilityLabel={`Finished at ${clock(log.endedAt)}`}>
              <Caption>{clock(log.endedAt)}</Caption>
            </ListRow>
          ) : null}
          {log.endedAt != null ? (
            <ListRow
              icon={<Icon icon={Timer} size={18} color="muted-foreground" />}
              title="Duration"
              subtitle={pausedNote(log)}
              stacked>
              <NumberStepper
                value={Math.max(1, Math.round(log.durationSeconds / 60))}
                onChange={onChangeDuration}
                step={1}
                min={1}
                max={1440}
                suffix="min"
              />
            </ListRow>
          ) : null}
        </ListGroup>
        <Caption className="mb-4 mt-2">
          Changing the start or finish updates the duration; changing the duration moves the finish. A new date
          moves the whole workout.
        </Caption>

        {timeField ? (
          <View className={Platform.OS === 'ios' ? 'mb-4 rounded-xl bg-surface1 p-3' : undefined}>
            <DateTimePicker
              key={timeField}
              value={new Date(timeField === 'end' ? (log.endedAt ?? log.startedAt) : log.startedAt)}
              mode={timeField === 'date' ? 'date' : 'time'}
              display={Platform.OS === 'ios' ? (timeField === 'date' ? 'inline' : 'spinner') : undefined}
              accentColor={accentColor}
              positiveButton={{ label: 'Done' }}
              onValueChange={(_, d) => onPickTime(timeField, d)}
              onDismiss={() => setTimeField(null)}
            />
          </View>
        ) : null}

        {/* Divider */}
        <View className="my-4 h-px bg-border/40" />

        {/* Add exercise */}
        <Button
          variant="outline"
          className="mb-4"
          leftIcon={<Icon icon={Plus} size={16} color="primary" />}
          onPress={() => setPickerOpen(true)}>
          Add exercise
        </Button>

        {/* Exercise list */}
        <View className="gap-5">
          {groups.map((g) => {
            // The exercise's own unit: the header names what the fields hold.
            const groupUnit = resolveWeightUnit(exerciseWeightUnits, g.sets[0]?.exerciseRefKey, unit);
            const numbers = setNumbers(g.sets);
            return (
            <View key={g.exerciseId}>
              {/* Exercise header */}
              <Tappable
                onPress={() => router.push(`/exercise/${g.exerciseId}`)}
                pressedOpacity={0.6}
                className="mb-1 flex-row items-center gap-3"
                accessibilityRole="button"
                accessibilityLabel={`Open ${g.exerciseName} details`}>
                <ExerciseThumb name={g.exerciseName} imageUrl={g.imageUrl} />
                <Body className="flex-1 text-base font-semibold text-primary-text">{g.exerciseName}</Body>
              </Tappable>

              {/* Add notes placeholder */}
              <Caption className="mb-2">Add notes here...</Caption>

              {/* Set table header */}
              <View className="mb-1 flex-row items-center gap-2 px-1">
                <View style={{ width: SET_COL.index }} className="items-center"><Caption>SET</Caption></View>
                {/* No "last time" here; the room stays so the columns line up with the rows. */}
                <View style={SET_CELL.prev} />
                <View style={SET_CELL.input} className="items-center"><Caption>{groupUnit === 'metric' ? 'KG' : 'LB'}</Caption></View>
                <View style={SET_CELL.input} className="items-center"><Caption>REPS</Caption></View>
                <View style={{ width: SET_COL.done }} />
              </View>

              {/* Sets */}
              {g.sets.map((s, i) => (
                <View key={s.id}>
                  <SetRow
                    index={i}
                    number={numbers[i]}
                    setType={s.setType}
                    weight={s.weight}
                    reps={s.reps}
                    completed={s.completed}
                    unit={groupUnit}
                    onChangeWeight={(v) => onChangeWeight(s.id, v)}
                    onChangeReps={(v) => onChangeReps(s.id, v)}
                    onToggleComplete={() => onToggleComplete(s.id)}
                    onRemove={g.sets.length > 1 ? () => onRemoveSet(s.id) : undefined}
                  />
                  {showRpe && s.completed && (s.setType ?? 'working') !== 'warmup' ? (
                    <RpeChips value={s.rpe ?? null} onChange={(v) => onChangeRpe(s.id, v)} />
                  ) : null}
                </View>
              ))}

              {/* Add set */}
              <Tappable
                onPress={() => onAddSet(g.exerciseId)}
                pressedOpacity={0.6}
                className="mt-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-surface2 py-2.5"
                accessibilityRole="button"
                accessibilityLabel={`Add set to ${g.exerciseName}`}>
                <Icon icon={Plus} size={15} color="foreground" />
                <Body className="text-sm font-medium text-foreground">Add set</Body>
              </Tappable>

              {/* Warm-up set */}
              <Tappable
                onPress={() => onAddWarmUp(g.exerciseId)}
                pressedOpacity={0.6}
                className="flex-row items-center justify-center gap-1.5 py-2"
                accessibilityRole="button"
                accessibilityLabel={`Add warm-up set to ${g.exerciseName}`}>
                <Icon icon={Flame} size={15} color="warning" />
                <Body className="text-sm font-medium text-muted-foreground">Warm-up (~50%)</Body>
              </Tappable>
            </View>
            );
          })}
        </View>
      </ScrollView>

      {removedSet ? (
        <View className="absolute inset-x-0 bottom-16 z-30 px-4">
          <View className="flex-row items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-lg">
            <Body className="text-sm text-foreground">Set removed</Body>
            <Pressable
              onPress={onUndoRemove}
              accessibilityRole="button"
              accessibilityLabel="Undo remove set"
              className="flex-row items-center gap-1.5 rounded-xl bg-primary px-3 py-2">
              <Icon icon={Undo2} size={14} color="primary-foreground" />
              <Body className="text-sm font-semibold text-primary-foreground">Undo</Body>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ExercisePickerSheet open={pickerOpen} onOpenChange={setPickerOpen} onPick={onPickExercise} />
    </SafeAreaView>
  );
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function pausedNote(log: { startedAt: number; endedAt: number | null; durationSeconds: number }): string | undefined {
  const paused = pausedMinutes(log);
  return paused > 0 ? `Active time · ${paused} min paused not counted` : undefined;
}
