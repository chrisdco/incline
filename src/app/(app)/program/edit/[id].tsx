import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Trash2, Copy } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Body, Caption } from '@/components/common/text';
import { SectionLabel } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PlanGoalEditor, type PlanGoalValue } from '@/components/program/plan-goal-editor';
import { ARC_PRESETS, arcPreset, seasonName, type ArcId } from '@/contracts/plans/arcs';
import { useSettings } from '@/store/settings-store';
import { Label } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { Chip } from '@/components/common/chip';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import {
  getProgram,
  createProgram,
  updateProgram,
  deleteProgram,
  setProgramDay,
  clearProgramDay,
  applyWeek1ToAllWeeks,
  listTemplateSummaries,
} from '@/db/queries';
import { SCREEN_CONTENT_CTA } from '@/lib/layout';
import { TABLES } from '@/lib/query-keys';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import type { ProgramWorkout } from '@/db/types';
import type { TemplateSummary } from '@/db/queries';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEK_OPTIONS = [1, 2, 3, 4, 6, 8, 10, 12, 16];

export default function ProgramEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const programIdParam = isNew ? null : Number(id);
  const navigation = useNavigation();
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();

  const [programId, setProgramId] = useState<number | null>(programIdParam);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [weeks, setWeeks] = useState(4);
  const [goalValue, setGoalValue] = useState<PlanGoalValue>({ goal: null, bodyGoal: null, keyLifts: [], stepsGoal: null });
  const [arc, setArc] = useState<ArcId | null>(null);
  // Winter or Summer, fixed when the screen opens.
  const [season] = useState(() => seasonName(Date.now()));
  const unit = useSettings((s) => s.unit);
  // What was last saved; leaving with anything else asks first (no silent loss).
  const snapshot = JSON.stringify({ name, description, weeks, goalValue });
  const [savedSnap, setSavedSnap] = useState<string | null>(isNew ? snapshot : null);
  const [leaving, setLeaving] = useState(false);
  const [workouts, setWorkouts] = useState<ProgramWorkout[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [slotPicker, setSlotPicker] = useState<{ week: number; day: number } | null>(null);
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [editWeek, setEditWeek] = useState(1);

  useEffect(() => {
    navigation.setOptions({ headerShown: true, title: isNew ? 'New plan' : 'Edit plan' });
  }, [navigation, isNew]);

  const reload = useCallback(async (idToLoad: number) => {
    const p = await getProgram(idToLoad);
    if (!p || !p.isCustom) {
      toast({ title: 'That plan can’t be edited', variant: 'warning' });
      if (router.canGoBack()) router.back();
      else router.replace(`/program/${idToLoad}` as Href);
      return;
    }
    setName(p.name);
    setDescription(p.description);
    setWeeks(p.weeks);
    setGoalValue({ goal: p.goal, bodyGoal: p.bodyGoal, keyLifts: p.keyLifts, stepsGoal: p.stepsGoal });
    setSavedSnap(JSON.stringify({ name: p.name, description: p.description, weeks: p.weeks, goalValue: { goal: p.goal, bodyGoal: p.bodyGoal, keyLifts: p.keyLifts, stepsGoal: p.stepsGoal } }));
    setWorkouts(p.workouts ?? []);
    setLoading(false);
  }, [router, toast]);

  useEffect(() => {
    void listTemplateSummaries().then(setTemplates);
  }, []);

  useEffect(() => {
    if (!programIdParam) return;
    reload(programIdParam)
      .then(() => setLoadError(null))
      .catch((e: unknown) => {
        setLoadError(e);
        setLoading(false);
      });
  }, [programIdParam, reload, attempt]);

  const ensureProgram = async (): Promise<number | null> => {
    if (programId) {
      await updateProgram(programId, { name, description, weeks, ...goalValue });
      return programId;
    }
    const idCreated = await createProgram(name, description, weeks);
    await updateProgram(idCreated, goalValue);
    setProgramId(idCreated);
    return idCreated;
  };

  usePreventRemove(savedSnap !== null && snapshot !== savedSnap && !saving && !leaving, ({ data }) => {
    Alert.alert('Discard changes?', 'Your plan edits are not saved.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          navigation.dispatch(data.action);
        },
      },
    ]);
  });

  const saveMeta = async () => {
    setSaving(true);
    try {
      const idSaved = await ensureProgram();
      if (idSaved) {
        impact();
        toast({ title: 'Plan saved', variant: 'success' });
        if (isNew) {
          setLeaving(true);
          router.replace(`/program/edit/${idSaved}`);
        } else {
          await reload(idSaved);
        }
      }
    } catch {
      toast({ title: 'Could not save', variant: 'destructive' });
    }
    setSaving(false);
  };

  const assignSlot = async (templateId: number) => {
    if (!slotPicker) return;
    setSaving(true);
    try {
      const idSaved = await ensureProgram();
      if (idSaved) {
        await setProgramDay(idSaved, slotPicker.week, slotPicker.day, templateId);
        await reload(idSaved);
        setSlotPicker(null);
        impact();
      }
    } catch {
      toast({ title: 'Could not assign routine', variant: 'destructive' });
    }
    setSaving(false);
  };

  const clearSlot = async (week: number, day: number) => {
    if (!programId) return;
    try {
      await clearProgramDay(programId, week, day);
      // Only the schedule: a full reload would put back the saved name, weeks and goal over unsaved edits.
      const p = await getProgram(programId);
      setWorkouts((prev) => p?.workouts ?? prev);
      impact();
    } catch {
      toast({ title: 'Could not clear day', variant: 'destructive' });
    }
  };

  const copyWeek1 = async () => {
    if (!programId) {
      toast({ title: 'Save the plan first', variant: 'info' });
      return;
    }
    setSaving(true);
    try {
      // Saved first, like assigning a routine: week 1 is copied to the number of weeks on screen.
      await ensureProgram();
      await applyWeek1ToAllWeeks(programId);
      await reload(programId);
      toast({ title: 'Week 1 applied to all weeks', variant: 'success' });
      impact();
    } catch {
      toast({ title: 'Could not apply week 1', variant: 'destructive' });
    }
    setSaving(false);
  };

  const confirmDelete = async () => {
    if (!programId) return;
    try {
      setLeaving(true);
      await deleteProgram(programId);
      toast({ title: 'Plan deleted', variant: 'info' });
      router.replace('/(app)/(tabs)/workouts');
    } catch {
      // Still here: unsaved edits ask before leaving again.
      setLeaving(false);
      toast({ title: 'Could not delete', variant: 'destructive' });
    }
    setDeleteOpen(false);
  };

  const slotFor = (week: number, day: number) =>
    workouts.find((w) => w.week === week && w.day === day) ?? null;

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={[]}>
        <View className="flex-1 items-center justify-center">
          <Caption>Loading…</Caption>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return <RecordUnavailable noun="Plan" error={loadError} tables={TABLES.programs} onRetry={() => setAttempt((n) => n + 1)} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView
        contentContainerStyle={SCREEN_CONTENT_CTA}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <View className="gap-4">
          {isNew && !programId ? (
            <View>
              <Label>Start from an arc</Label>
              <View className="mt-2 flex-row flex-wrap gap-2">
                {ARC_PRESETS.map((a) => (
                  <Chip
                    key={a.id}
                    label={a.id === 'season' ? season : a.label}
                    selected={arc === a.id}
                    onPress={() => {
                      setArc(a.id);
                      const arcName = a.id === 'season' ? season : a.label;
                      // Only fill the name if it's empty or still another arc's name.
                      const arcNames = ARC_PRESETS.map((p) => (p.id === 'season' ? season : p.label));
                      if (!name.trim() || arcNames.includes(name.trim())) setName(arcName);
                      setWeeks(a.weeks);
                      setGoalValue((v) => ({ ...v, goal: a.goal, bodyGoal: a.bodyGoal, stepsGoal: a.stepsGoal }));
                    }}
                  />
                ))}
              </View>
              <Caption className="mt-1.5">
                {arc ? arcPreset(arc)!.blurb : 'Optional. Sets the goal, length and habits; change anything after.'}
              </Caption>
            </View>
          ) : null}
          <View>
            <Label>Name</Label>
            <Input value={name} onChangeText={setName} placeholder="e.g. Strength block" className="mt-1.5" />
          </View>
          <View>
            <Label>Description</Label>
            <Input
              value={description}
              onChangeText={setDescription}
              placeholder="Optional notes"
              className="mt-1.5"
            />
          </View>
          <View>
            <Label>Weeks</Label>
            <View className="mt-2 flex-row flex-wrap gap-2">
              {WEEK_OPTIONS.map((w) => (
                <Chip key={w} label={`${w}`} selected={weeks === w} onPress={() => setWeeks(w)} />
              ))}
            </View>
          </View>

          <PlanGoalEditor value={goalValue} onChange={setGoalValue} unit={unit} />

          <View className="mt-2">
            <View className="mb-2 flex-row items-center justify-between">
              <SectionLabel>Schedule</SectionLabel>
              {programId && weeks > 1 ? (
                <Pressable onPress={() => void copyWeek1()} className="flex-row items-center gap-1.5 py-1" hitSlop={8}>
                  <Icon icon={Copy} size={14} color="muted-foreground" />
                  <Caption>Apply week 1 to all</Caption>
                </Pressable>
              ) : null}
            </View>
            <View className="mb-3 flex-row flex-wrap gap-2">
              {Array.from({ length: weeks }, (_, i) => i + 1).map((w) => (
                <Chip key={w} label={`W${w}`} selected={editWeek === w} onPress={() => setEditWeek(w)} size="sm" />
              ))}
            </View>

            <View className="gap-2">
              {DAY_LABELS.map((label, idx) => {
                const day = idx + 1;
                const slot = slotFor(editWeek, day);
                return (
                  <Card key={day}>
                    <View className="flex-row items-center gap-3">
                      <View className="w-10">
                        <Body className="font-medium text-foreground">{label}</Body>
                      </View>
                      <Pressable
                        className="min-h-[44px] flex-1 justify-center"
                        onPress={() => setSlotPicker({ week: editWeek, day })}
                        accessibilityRole="button"
                        accessibilityLabel={`Assign routine for ${label}`}>
                        {slot ? (
                          <Body className="font-medium text-foreground">{slot.templateName}</Body>
                        ) : (
                          <Caption>Rest / tap to assign</Caption>
                        )}
                      </Pressable>
                      {slot ? (
                        <Pressable
                          onPress={() => void clearSlot(editWeek, day)}
                          accessibilityLabel="Clear day"
                          className="h-10 w-10 items-center justify-center"
                          hitSlop={8}>
                          <Icon icon={Trash2} size={16} color="muted-foreground" />
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => setSlotPicker({ week: editWeek, day })}
                          className="h-10 w-10 items-center justify-center"
                          hitSlop={8}>
                          <Icon icon={Plus} size={16} color="muted-foreground" />
                        </Pressable>
                      )}
                    </View>
                  </Card>
                );
              })}
            </View>
          </View>

          <Button onPress={() => void saveMeta()} disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : 'Save plan'}
          </Button>

          {programId ? (
            <Button variant="destructiveTonal" onPress={() => setDeleteOpen(true)}>
              Delete program
            </Button>
          ) : null}
        </View>
      </ScrollView>

      <Sheet open={!!slotPicker} onOpenChange={(open) => !open && setSlotPicker(null)} mode="expandable">
        <SectionLabel className="mb-3">Choose routine</SectionLabel>
        <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
          <View className="gap-2 pb-4">
            {templates.length === 0 ? (
              <Caption>No routines yet. Create one under Workouts → Routines.</Caption>
            ) : (
              templates.map((t) => (
                <Pressable
                  key={t.template.id}
                  onPress={() => void assignSlot(t.template.id)}
                  className="rounded-2xl bg-muted px-4 py-3"
                  accessibilityRole="button">
                  <Body className="font-medium text-foreground">{t.template.name}</Body>
                  <Caption className="mt-0.5">{t.exerciseCount} exercises</Caption>
                </Pressable>
              ))
            )}
          </View>
        </ScrollView>
      </Sheet>

      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete plan?"
        description="This cannot be undone. Your routines stay intact."
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="destructive" onPress={() => void confirmDelete()}>Delete</Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
