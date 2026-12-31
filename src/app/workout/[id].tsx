import { useLayoutEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, useNavigation, type Href } from 'expo-router';
import { MoreVertical, Play } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Tappable } from '@/components/ui/tappable';
import { FlushGroup, Section } from '@/components/layout';
import { ExerciseThumb } from '@/components/exercise/exercise-media';
import { RoutineMenu } from '@/components/workout/routine-menu';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import { ListSkeleton } from '@/components/common/skeleton';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useDbQuery, useTemplate } from '@/hooks/use-data';
import { TABLES } from '@/lib/query-keys';
import { useActiveSession } from '@/hooks/use-active-session';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { useSettings } from '@/store/settings-store';
import { startWorkout, getTemplateSuggestions, getSessionGhost, getTypicalDurations } from '@/db/queries';
import { useShallow } from 'zustand/react/shallow';
import { stepPrefs } from '@/contracts/coaching/load-step';
import { discardOpenWorkout } from '@/lib/discard-open-workout';
import { writeOrSay } from '@/lib/write-or-say';
import { formatVolume } from '@/db/calc';
import { useCredits } from '@/lib/routine-credit';
import { routineLine } from '@/lib/routine-text';
import { describeTargets } from '@/coaching/targets-text';
import { DIFFICULTY_LABELS, EQUIPMENT_LABELS, MUSCLE_LABELS } from '@/lib/labels';
import type { MuscleGroup } from '@/db/types';

export default function WorkoutPreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const templateId = Number(id);
  const router = useRouter();
  const navigation = useNavigation();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const { data: template, loading, error, refetch } = useTemplate(templateId);
  const unit = useSettings((s) => s.unit);
  const showSessionGhost = useSettings((s) => s.showSessionGhost);
  const exerciseWeightUnits = useSettings((s) => s.exerciseWeightUnits);
  const steps = useSettings(useShallow(stepPrefs));
  // Runs alongside the template read (not after it) and stays cached per
  // template, so reopening a routine paints its suggestions immediately.
  const { data: assist } = useDbQuery(
    TABLES.coaching,
    ['templateAssist', templateId, unit, exerciseWeightUnits, showSessionGhost, steps],
    async () => {
      const [suggestions, ghost, typical] = await Promise.all([
        getTemplateSuggestions(templateId, unit, exerciseWeightUnits, { steps }),
        showSessionGhost ? getSessionGhost({ templateId }) : Promise.resolve(null),
        getTypicalDurations([templateId]),
      ]);
      return { suggestions, ghost, typical: typical.get(templateId) ?? null };
    },
  );
  const credits = useCredits([template?.sourceWorkout]);
  const by = template?.sourceWorkout ? credits[template.sourceWorkout] : undefined;
  const suggestions = assist?.suggestions ?? [];
  const ghost = assist?.ghost ?? null;
  const typical = assist?.typical ?? null;
  const { session } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);
  const [starting, setStarting] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: 'Routine',
      headerRight: () => (
        <IconButton icon={MoreVertical} size={20} accessibilityLabel="Edit, duplicate or delete this routine" onPress={() => setMenuOpen(true)} />
      ),
    });
  }, [navigation]);

  const doStart = async () => {
    if (!template) return;
    setStarting(true);
    impact();
    try {
      const logId = await startWorkout(template.id, template.name);
      useActiveWorkout.getState().setActive(logId);
      router.replace(`/session/${logId}`);
    } catch {
      toast({ title: 'Could not start workout', variant: 'destructive' });
    }
    setStarting(false);
  };

  const start = async () => {
    if (session) {
      setConflictOpen(true);
      return;
    }
    await doStart();
  };

  const resumeActive = () => {
    setConflictOpen(false);
    if (session) router.push(`/session/${session.id}`);
  };

  const startNewAndDiscard = async () => {
    setConflictOpen(false);
    if (session) {
      const { id } = session;
      if (!(await writeOrSay(toast, 'Could not discard workout', 'workout.discard', () => discardOpenWorkout(id)))) return;
      clear();
    }
    await doStart();
  };

  if (loading) return <ListSkeleton count={2} />;
  if (error || !template)
    return <RecordUnavailable noun="Routine" error={error} tables={TABLES.templates} onRetry={refetch} />;

  const muscles = (template.exercises ?? [])
    .map((e) => e.exercise?.primaryMuscle)
    .filter((m, i, arr): m is MuscleGroup => !!m && arr.indexOf(m) === i);

  const suggestionByExercise = new Map(suggestions.map((s) => [s.exerciseId, s]));
  const exercises = template.exercises ?? [];
  const facts = [
    `${exercises.length} exercise${exercises.length === 1 ? '' : 's'}`,
    typical
      ? `usually ${typical.minutes} min${typical.sessions > 1 ? ` (last ${typical.sessions})` : ''}`
      : `about ${template.estimatedMinutes} min`,
    DIFFICULTY_LABELS[template.difficulty],
  ];

  return (
    <View className="flex-1 bg-background">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>{template.name}</Heading>
        {template.description ? <Body className="mt-1 text-muted-foreground">{template.description}</Body> : null}
        <Caption className="mt-2">{facts.join(' · ')}</Caption>
        {by ? (
          <Tappable
            onPress={() => router.push(`/(app)/people/${by.handle}` as Href)}
            pressedOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={`From ${by.name}. Open profile`}
            className="min-h-11 justify-center self-start">
            <Caption>
              From <Caption className="font-medium text-primary-text">{`@${by.handle}`}</Caption>
            </Caption>
          </Tappable>
        ) : null}

        {muscles.length > 0 ? (
          <Card className="mt-4">
            <MuscleBodyMap muscles={muscles} pair scale={0.6} />
            <Caption className="mt-3 text-center">{muscles.map((m) => MUSCLE_LABELS[m]).join(', ')}</Caption>
          </Card>
        ) : null}

        <Section
          title="Exercises"
          action={ghost ? (
            <Caption className="tabular-nums">
              Last time {formatVolume(ghost.workingVolume, unit)}, {ghost.workingSetCount} set{ghost.workingSetCount === 1 ? '' : 's'}
            </Caption>
          ) : null}>
          <FlushGroup>
            {exercises.map((te) => {
              const sug = suggestionByExercise.get(te.exerciseId);
              const aim = sug && sug.weight > 0 ? describeTargets(sug.sets, unit) : null;
              // The reason ends with the same target ("…: 65 kg × 10."), said once here.
              const why = aim ? sug?.reasonText.replace(`: ${aim}.`, '.') : null;
              const plan = routineLine(te, te.exercise?.equipment ? EQUIPMENT_LABELS[te.exercise.equipment] : null);
              return (
                <Tappable
                  key={te.id}
                  onPress={() => router.push(`/exercise/${te.exerciseId}` as Href)}
                  pressedOpacity={0.7}
                  accessibilityRole="button"
                  className="flex-row gap-3 py-3">
                  <ExerciseThumb name={te.exercise?.name ?? ''} aliases={te.exercise?.aliases} imageUrl={te.exercise?.imageUrl} />
                  <View className="min-w-0 flex-1">
                    <Body className="font-medium text-foreground" numberOfLines={2}>{te.exercise?.name ?? 'Exercise'}</Body>
                    <Caption className="mt-0.5 tabular-nums">{plan}</Caption>
                    {aim ? (
                      // The target and its reason stay together: the reason alone in a box above said it twice.
                      <Caption className="mt-0.5">
                        <Caption className="font-medium text-primary-text">Aim for {aim}</Caption>
                        {why ? `. ${why}` : ''}
                      </Caption>
                    ) : null}
                  </View>
                </Tappable>
              );
            })}
          </FlushGroup>
        </Section>
      </ScrollView>

      {/* Footer sits outside the scroll so Start stays put on long routines (#159). */}
      <View className="flex-row gap-3 border-t border-divider bg-background px-4 pb-4 pt-3">
        <Button size="lg" variant="secondary" onPress={() => router.push({ pathname: '/(app)/template/[id]', params: { id: String(templateId) } } as Href)}>
          Edit
        </Button>
        <Button size="lg" className="flex-1" leftIcon={<Icon icon={Play} size={18} color="primary-foreground" />} onPress={start} disabled={starting}>
          {starting ? 'Starting…' : 'Start workout'}
        </Button>
      </View>

      <RoutineMenu
        target={menuOpen ? { id: template.id, name: template.name } : null}
        onClose={() => setMenuOpen(false)}
        onDeleted={() => router.back()}
      />
      <ActiveSessionConflictDialog
        open={conflictOpen}
        session={session}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
      />
    </View>
  );
}
