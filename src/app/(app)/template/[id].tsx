import { formatRest } from '@/lib/format-rest';
import { useEffect, useRef, useState } from 'react';
import { MAX_ROUTINE_WARMUPS } from '@/contracts/templates/warmups';
import { Pressable, View } from 'react-native';
import { useFeature } from '@/lib/access';
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { History, Plus, Trash2 } from 'lucide-react-native';
import { SortableList } from '@/components/common/sortable-list';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Dialog } from '@/components/ui/dialog';
import { Chip } from '@/components/common/chip';
import { TemplateAsk } from '@/components/ai/template-ask';
import type { TemplateProposal } from '@/ai/template-edit-client';
import { ExercisePickerSheet } from '@/components/workout/exercise-picker-sheet';
import { RoutineHistorySheet } from '@/components/workout/routine-history-sheet';
import { ListRow } from '@/components/layout';
import { NumberStepper } from '@/components/workout/number-stepper';
import { commitOpenNumber } from '@/lib/open-number';
import { useToast } from '@/components/ui/toast';
import {
  getTemplate,
  createTemplateWithExercises,
  updateTemplate,
  deleteTemplate,
  addExerciseToTemplate,
  updateTemplateExercise,
  removeTemplateExercise,
  reorderTemplateExercises,
  linkTemplateExerciseWithNext,
  unlinkTemplateExercise,
} from '@/db/queries';
import { useProfile } from '@/hooks/use-data';
import { captureError } from '@/lib/error-sink';
import { writeOrSay } from '@/lib/write-or-say';
import { DIFFICULTY_LABELS } from '@/lib/labels';
import { SCREEN_CONTENT_CTA } from '@/lib/layout';
import { TABLES } from '@/lib/query-keys';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import type { Difficulty, TemplateExercise, WorkoutTemplate } from '@/db/types';

type Exercise = TemplateExercise & { exercise?: { id: number; name: string; primaryMuscle: string; equipment: string } };
type ExercisePatch = Partial<Pick<TemplateExercise, 'targetSets' | 'targetRepsMin' | 'targetRepsMax' | 'restSeconds' | 'notes' | 'supersetGroup' | 'warmupSets'>>;

const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced'];

// Module-level so the editor's try blocks stay free of conditionals (React Compiler).
function templateExercises(t: NonNullable<Awaited<ReturnType<typeof getTemplate>>>): Exercise[] {
  return (t.exercises ?? []) as Exercise[];
}

const DRAFT_NAME = 'New routine';

/** An unsaved row for a routine that has no DB id yet (save() writes it). */
function localExercise(exerciseId: number, exerciseName: string, id: number): Exercise {
  return {
    id,
    templateId: 0,
    exerciseId,
    sortOrder: 0,
    targetSets: 3,
    targetRepsMin: 8,
    targetRepsMax: 12,
    restSeconds: 90,
    notes: '',
    supersetGroup: null,
    warmupSets: 0,
    exercise: { id: exerciseId, name: exerciseName, primaryMuscle: '', equipment: '', aliases: [], secondaryMuscles: [], movementPattern: '', category: '', instructions: '', tips: '', createdAt: '' },
  } as unknown as Exercise;
}

function draftTemplate(name: string, exercises: Exercise[]): WorkoutTemplate {
  return {
    id: 0,
    name: name.trim() || DRAFT_NAME,
    description: '',
    category: 'strength',
    difficulty: 'intermediate',
    estimatedMinutes: 45,
    isCustom: true,
    createdAt: 0,
    updatedAt: 0,
    exercises,
  };
}

export default function TemplateEditorScreen() {
  const aiPlans = useFeature('ai.plans');
  const { id, ask } = useLocalSearchParams<{ id: string; ask?: string }>();
  // A change suggested in Ask chat; the routine's own Ask runs it (review, apply, undo).
  const suggested = typeof ask === 'string' && ask.trim() ? ask.trim().slice(0, 300) : undefined;
  const isNew = !id || id === 'new';
  const templateId = isNew ? null : Number(id);
  const router = useRouter();
  const navigation = useNavigation();
  const { toast } = useToast();

  const keyboardOpen = useKeyboardVisible();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Null until picked or loaded: a new routine starts at the person's own level.
  const [pickedDifficulty, setDifficulty] = useState<Difficulty | null>(null);
  const { data: profile } = useProfile();
  const difficulty = pickedDifficulty ?? profile?.experienceLevel ?? 'beginner';
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const goOn = useRef<(() => void) | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [template, setTemplate] = useState<WorkoutTemplate | null>(null);

  useEffect(() => {
    navigation.setOptions({ headerShown: true, title: isNew ? 'New routine' : 'Edit routine' });
  }, [navigation, isNew]);

  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!templateId) return;
    getTemplate(templateId).then((t) => {
      setLoadError(null);
      if (t) {
        setTemplate(t);
        setName(t.name);
        setDescription(t.description);
        setDifficulty(t.difficulty);
        setEstimatedMinutes(t.estimatedMinutes);
        setExercises((t.exercises ?? []) as Exercise[]);
      }
      setLoading(false);
    }).catch((e: unknown) => {
      setLoadError(e);
      setLoading(false);
    });
  }, [templateId, attempt]);

  // After an AI apply or undo: the DB moved, so re-read name + rows.
  const reloadFromDb = async () => {
    if (!templateId) return;
    const t = await getTemplate(templateId);
    if (!t) return;
    setTemplate(t);
    setName(t.name);
    setExercises(templateExercises(t));
  };

  // New routine: the AI draft fills the editor; Create routine saves it.
  const applyDraft = (proposal: TemplateProposal) => {
    const byRef = new Map(exercises.map((e, i) => [`e${i + 1}`, e]));
    setExercises(
      proposal.rows.flatMap((row, i) => {
        if (row.exerciseId === null) return [];
        const base = row.ref ? byRef.get(row.ref) : undefined;
        const local = base ?? localExercise(row.exerciseId, row.name, Date.now() + i);
        return [{
          ...local,
          exerciseId: row.exerciseId,
          sortOrder: i,
          targetSets: row.sets,
          targetRepsMin: row.repsMin ?? local.targetRepsMin,
          targetRepsMax: Math.max(row.repsMin ?? 0, row.repsMax ?? local.targetRepsMax),
          exercise: base && base.exerciseId === row.exerciseId ? base.exercise : localExercise(row.exerciseId, row.name, 0).exercise,
        }];
      }),
    );
    if (proposal.name !== DRAFT_NAME && proposal.name !== name.trim()) setName(proposal.name);
    setEstimatedMinutes(Math.min(180, Math.max(15, Math.round(proposal.minutesAfter / 5) * 5)));
  };

  const addExercise = async (ex: { id: number; name: string }) => {
    if (!templateId) {
      setExercises((prev) => [...prev, { ...localExercise(ex.id, ex.name, Date.now()), sortOrder: prev.length }]);
      return;
    }
    try {
      await addExerciseToTemplate(templateId, ex.id, 3, 8, 12, 90);
      const full = await getTemplate(templateId);
      if (full) setExercises(templateExercises(full));
    } catch {
      toast({ title: 'Failed to add exercise', variant: 'destructive' });
    }
  };

  const updateExercise = async (te: Exercise, patch: ExercisePatch) => {
    setExercises((prev) => prev.map((e) => (e.id === te.id ? { ...e, ...patch } : e)));
    if (templateId && te.id > 0) {
      await updateTemplateExercise(te.id, patch).catch((err: unknown) => {
        captureError(err, { where: 'template.update-exercise' });
        toast({ title: 'Could not save that change', variant: 'destructive' });
      });
    }
  };

  const removeExercise = async (te: Exercise) => {
    setExercises((prev) => prev.filter((e) => e.id !== te.id));
    if (templateId && te.id > 0) {
      await removeTemplateExercise(te.id).catch((err: unknown) => {
        captureError(err, { where: 'template.remove-exercise' });
        toast({ title: 'Could not save that change', variant: 'destructive' });
      });
    }
  };

  // Exercises of a saved routine are written at once; the rest waits for Save.
  const dirty = template
    ? name !== template.name || description !== template.description || difficulty !== template.difficulty || estimatedMinutes !== template.estimatedMinutes
    : isNew && (name.trim() !== '' || description.trim() !== '' || exercises.length > 0);
  usePreventRemove(dirty && !saving && !leaving, ({ repeat }) => {
    goOn.current = repeat;
    setLeaveOpen(true);
  });

  const save = async () => {
    if (!name.trim()) {
      toast({ title: 'Add a name', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const newId = await createTemplateWithExercises(name.trim(), description.trim(), pickedDifficulty, estimatedMinutes, exercises);
        toast({ title: 'Routine created', variant: 'success' });
        setLeaving(true);
        router.replace(`/workout/${newId}`);
      } else if (templateId) {
        await updateTemplate(templateId, { name: name.trim(), description: description.trim(), difficulty, estimatedMinutes });
        toast({ title: 'Routine saved', variant: 'success' });
        setLeaving(true);
        router.back();
      }
    } catch {
      toast({ title: 'Could not save routine', variant: 'destructive' });
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!templateId) return;
    setLeaving(true);
    if (!(await writeOrSay(toast, 'Could not delete routine', 'template.delete', () => deleteTemplate(templateId)))) {
      // Still here: unsaved changes ask before leaving again.
      setLeaving(false);
      return;
    }
    setDeleteOpen(false);
    toast({ title: 'Routine deleted', variant: 'success' });
    router.replace('/(app)/(tabs)/workouts');
  };

  const openEdit = (te: Exercise) => {
    setEditingExercise(te);
    setEditOpen(true);
  };

  const applyEdit = (patch: ExercisePatch) => {
    if (!editingExercise) return;
    const next = { ...editingExercise, ...patch };
    setEditingExercise(next);
    void updateExercise(editingExercise, patch);
  };

  const onReorder = async (data: Exercise[]) => {
    const before = exercises;
    setExercises(data);
    if (!templateId) return;
    const ok = await writeOrSay(toast, 'Could not save the new order', 'template.reorder', () => reorderTemplateExercises(templateId, data.map((e) => e.id)));
    if (!ok) setExercises(before);
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <Caption>Loading...</Caption>
      </SafeAreaView>
    );
  }

  // No row: an empty form with live Save and Delete buttons would be a lie.
  if (!isNew && !template) {
    return <RecordUnavailable noun="Routine" error={loadError} tables={TABLES.templates} onRetry={() => setAttempt((n) => n + 1)} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <Animated.ScrollView
        ref={scrollRef}
        contentContainerStyle={SCREEN_CONTENT_CTA}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        {template && suggested && aiPlans ? (
          <View className="mb-5">
            <TemplateAsk
              template={{ ...template, name: name.trim() || template.name, exercises }}
              initialIntent={suggested}
              onChanged={() => void reloadFromDb()}
              onOpenRoutine={(newId) => router.push(`/template/${newId}`)}
            />
          </View>
        ) : null}
        <View className="gap-3">
          <View className="gap-1">
            <Label>Name</Label>
            <Input value={name} onChangeText={setName} placeholder="e.g. Push Day" />
          </View>
          <View className="gap-1">
            <Label>Description</Label>
            <Input value={description} onChangeText={setDescription} placeholder="Optional description" />
          </View>
          <View className="gap-1">
            <Label>Difficulty</Label>
            <View className="flex-row gap-2">
              {DIFFICULTIES.map((d) => (
                <Chip key={d} label={DIFFICULTY_LABELS[d]} selected={difficulty === d} onPress={() => setDifficulty(d)} />
              ))}
            </View>
          </View>
          <View className="gap-1">
            <Label>Duration target (minutes)</Label>
            <NumberStepper value={estimatedMinutes} min={15} max={180} step={5} onChange={setEstimatedMinutes} />
          </View>
        </View>

        <Separator className="my-5" />

        <View className="flex-row items-center justify-between">
          <Heading className="text-base">Exercises ({exercises.length})</Heading>
          <Button size="sm" variant="outline" leftIcon={<Icon icon={Plus} size={14} color="primary" />} onPress={() => setPickerOpen(true)}>
            Add
          </Button>
        </View>

        <View className="mt-3">
          {exercises.length ? (
            <SortableList
              data={exercises}
              keyOf={(te) => `${te.id}`}
              scrollableRef={scrollRef}
              onReorder={(next) => { void onReorder(next); }}
              renderRow={(te, grip) => (
                <Pressable onPress={() => openEdit(te)}>
                  <Card className="flex-row items-center gap-3 p-3">
                    {grip}
                    <View className="flex-1">
                      <Body className="font-medium text-foreground">{te.exercise?.name ?? 'Exercise'}</Body>
                      <Caption>
                        {te.warmupSets > 0 ? `${te.warmupSets}W + ` : ''}
                        {te.targetSets} × {te.targetRepsMin === te.targetRepsMax ? te.targetRepsMin : `${te.targetRepsMin}–${te.targetRepsMax}`} reps
                        {te.restSeconds > 0 ? ` · ${formatRest(te.restSeconds)} rest` : ''}
                        {te.supersetGroup != null ? ' · Superset' : ''}
                      </Caption>
                      {te.notes?.trim() ? (
                        <Caption className="mt-0.5" numberOfLines={1}>{te.notes.trim()}</Caption>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={() => removeExercise(te)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${te.exercise?.name ?? 'exercise'}`}
                      className="p-1">
                      <Icon icon={Trash2} size={16} color="muted-foreground" />
                    </Pressable>
                  </Card>
                </Pressable>
              )}
            />
          ) : (
            <View className="items-center py-10">
              <Caption className="text-center">No exercises yet. Tap Add to build your routine.</Caption>
            </View>
          )}
        </View>

        {template && templateId ? (
          <ListRow
            icon={<Icon icon={History} size={18} color="foreground" />}
            title="Version history"
            subtitle="Earlier versions of this routine · restore any"
            onPress={() => setHistoryOpen(true)}
          />
        ) : null}
        {template ? (
          <ListRow
            icon={<Icon icon={Trash2} size={18} color="destructive" />}
            title="Delete routine"
            subtitle="Past workouts keep their history"
            tone="destructive"
            onPress={() => setDeleteOpen(true)}
          />
        ) : null}

        {!aiPlans ? null : template && !suggested ? (
          <>
            <Separator className="my-5" />
            <TemplateAsk template={{ ...template, name: name.trim() || template.name, exercises }} onChanged={() => void reloadFromDb()}
              onOpenRoutine={(newId) => router.push(`/template/${newId}`)}
            />
          </>
        ) : isNew ? (
          <>
            <Separator className="my-5" />
            <TemplateAsk template={draftTemplate(name, exercises)} onDraft={applyDraft} />
          </>
        ) : null}
      </Animated.ScrollView>

      {/* Hidden while typing so it never sits on the field being edited (#186). */}
      {keyboardOpen ? null : (
      <View className="absolute inset-x-0 bottom-0 border-t border-divider bg-background px-4 pb-4 pt-3">
        <Button size="lg" onPress={save} disabled={saving}>
          {saving ? 'Saving...' : isNew ? 'Create routine' : 'Save changes'}
        </Button>
      </View>
      )}

      <Dialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={isNew ? 'Discard this routine?' : 'Discard changes?'}
        description={isNew ? 'It is not saved yet.' : 'Your changes to this routine are not saved.'}
        footer={
          <>
            <Button variant="outline" onPress={() => setLeaveOpen(false)}>Keep editing</Button>
            <Button variant="destructive" onPress={() => { setLeaveOpen(false); setLeaving(true); goOn.current?.(); }}>Discard</Button>
          </>
        }
      />

      <ExercisePickerSheet open={pickerOpen} onOpenChange={setPickerOpen} onPick={addExercise} />
      {templateId ? (
        <RoutineHistorySheet
          templateId={templateId}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          onRestored={() => void reloadFromDb()}
        />
      ) : null}

      <Dialog open={editOpen} onOpenChange={(open) => { commitOpenNumber(); setEditOpen(open); }} title={editingExercise?.exercise?.name ?? 'Edit exercise'}
        footer={<Button onPress={() => { commitOpenNumber(); setEditOpen(false); }}>Done</Button>}>
        {editingExercise && (
          <View className="gap-4 py-2">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Body>Warm-up sets</Body>
                <Caption>Added before the working sets each time</Caption>
              </View>
              <NumberStepper
                value={editingExercise.warmupSets ?? 0}
                onChange={(v) => applyEdit({ warmupSets: v })}
                step={1}
                min={0}
                max={MAX_ROUTINE_WARMUPS}
              />
            </View>
            <View className="flex-row items-center justify-between">
              <Body>Sets</Body>
              <NumberStepper value={editingExercise.targetSets} onChange={(v) => applyEdit({ targetSets: v })} step={1} min={1} max={20} />
            </View>
            <View className="flex-row items-center justify-between">
              <Body>Min reps</Body>
              <NumberStepper value={editingExercise.targetRepsMin} onChange={(v) => applyEdit({ targetRepsMin: v })} step={1} min={1} max={50} />
            </View>
            <View className="flex-row items-center justify-between">
              <Body>Max reps</Body>
              <NumberStepper value={editingExercise.targetRepsMax} onChange={(v) => applyEdit({ targetRepsMax: v })} step={1} min={1} max={50} />
            </View>
            <View className="flex-row items-center justify-between">
              <Body>Rest (sec)</Body>
              <NumberStepper value={editingExercise.restSeconds} onChange={(v) => applyEdit({ restSeconds: v })} step={15} min={0} max={600} />
            </View>
            <View className="gap-1">
              <Body>Notes</Body>
              <Input
                value={editingExercise.notes ?? ''}
                onChangeText={(notes) => applyEdit({ notes })}
                placeholder="Cues, tempo, substitutions…"
                multiline
              />
            </View>
            {!isNew && templateId ? (
              <View className="mt-2 flex-row gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onPress={async () => {
                    const ok = await writeOrSay(toast, 'Could not link exercises', 'template.link', async () => {
                      await linkTemplateExerciseWithNext(editingExercise.id);
                      const t = await getTemplate(templateId);
                      if (t) setExercises(templateExercises(t));
                    });
                    if (!ok) return;
                    toast({ title: 'Linked with next exercise', variant: 'success' });
                  }}>
                  Link with next
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onPress={async () => {
                    if (!(await writeOrSay(toast, 'Could not remove from superset', 'template.unlink', () => unlinkTemplateExercise(editingExercise.id)))) return;
                    applyEdit({ supersetGroup: null });
                    toast({ title: 'Removed from superset', variant: 'success' });
                  }}>
                  Unlink
                </Button>
              </View>
            ) : (
              <View className="mt-2 flex-row gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={
                    exercises.findIndex((e) => e.id === editingExercise.id) < 0 ||
                    exercises.findIndex((e) => e.id === editingExercise.id) + 1 >= exercises.length
                  }
                  onPress={() => {
                    // Local-only link: no DB rows exist yet. Share one group
                    // id with the next exercise; save() persists it.
                    setExercises((prev) => {
                      const i = prev.findIndex((e) => e.id === editingExercise.id);
                      if (i < 0 || i + 1 >= prev.length) return prev;
                      const groupId = Date.now();
                      return prev.map((e, j) =>
                        j === i || j === i + 1 ? { ...e, supersetGroup: groupId } : e,
                      );
                    });
                    toast({ title: 'Linked with next exercise', variant: 'success' });
                  }}>
                  Link with next
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onPress={() => {
                    applyEdit({ supersetGroup: null });
                    toast({ title: 'Removed from superset', variant: 'success' });
                  }}>
                  Unlink
                </Button>
              </View>
            )}
          </View>
        )}
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen} title="Delete routine?"
        description="This cannot be undone. Past workouts keep their history."
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="destructive" onPress={handleDelete}>Delete</Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
