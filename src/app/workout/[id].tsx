import { useLayoutEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, useNavigation, type Href } from 'expo-router';
import { Clock, Play, ArrowUpRight } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import { ListSkeleton } from '@/components/common/skeleton';
import { MuscleBadge } from '@/components/exercise/muscle-badge';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useDbQuery, useTemplate } from '@/hooks/use-data';
import { TABLES } from '@/lib/query-keys';
import { useActiveSession } from '@/hooks/use-active-session';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { useSettings } from '@/store/settings-store';
import { startWorkout, discardWorkout, getTemplateSuggestions, getSessionGhost, getTypicalDurations } from '@/db/queries';
import { formatVolume } from '@/db/calc';
import { describeTargets } from '@/coaching/targets-text';
import { DIFFICULTY_LABELS, EQUIPMENT_LABELS } from '@/lib/labels';
import { METRIC_ICONS } from '@/lib/metric-icons';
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
  // Runs alongside the template read (not after it) and stays cached per
  // template, so reopening a routine paints its suggestions immediately.
  const { data: assist } = useDbQuery(
    TABLES.coaching,
    ['templateAssist', templateId, unit, exerciseWeightUnits, showSessionGhost],
    async () => {
      const [suggestions, ghost, typical] = await Promise.all([
        getTemplateSuggestions(templateId, unit, exerciseWeightUnits),
        showSessionGhost ? getSessionGhost({ templateId }) : Promise.resolve(null),
        getTypicalDurations([templateId]),
      ]);
      return { suggestions, ghost, typical: typical.get(templateId) ?? null };
    },
  );
  const suggestions = assist?.suggestions ?? [];
  const ghost = assist?.ghost ?? null;
  const typical = assist?.typical ?? null;
  const { session } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);
  const [starting, setStarting] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, title: 'Workout' });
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
      await discardWorkout(session.id);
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
  const actionableSuggestions = suggestions.filter((s) => s.weight > 0);

  return (
    <View className="flex-1 bg-background">
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Caption>Workout routine</Caption>
      <Heading className="mt-1">{template.name}</Heading>
      <Body className="mt-2 text-muted-foreground">{template.description}</Body>

      <View className="mt-4 flex-row flex-wrap gap-2">
        <Badge variant="outline">{DIFFICULTY_LABELS[template.difficulty]}</Badge>
        <Badge variant="outline">
          {typical
            ? `Usually ${typical.minutes} min${typical.sessions > 1 ? ` · last ${typical.sessions}` : ''}`
            : `About ${template.estimatedMinutes} min`}
        </Badge>
        <Badge variant="outline">{template.exercises?.length ?? 0} exercises</Badge>
      </View>

      {muscles.length > 0 ? (
        <Card className="mt-4">
          <Caption className="mb-2">Targets</Caption>
          <MuscleBodyMap muscles={muscles} pair scale={0.6} />
          <View className="mt-3 flex-row flex-wrap gap-2">
            {muscles.map((m) => (
              <MuscleBadge key={m} muscle={m} />
            ))}
          </View>
        </Card>
      ) : null}

      {actionableSuggestions.length > 0 ? (
        <Card className="mt-4 border-primary/20 bg-primary/5">
          <View className="flex-row items-center gap-2">
            <Icon icon={ArrowUpRight} size={16} color="primary" />
            <Body className="font-semibold text-foreground">Suggested targets</Body>
          </View>
          <Caption className="mt-2">From your last session of each lift.</Caption>
          <View className="mt-3 gap-2">
            {actionableSuggestions.slice(0, 4).map((s) => (
              <View key={s.exerciseId}>
                <Body className="text-sm font-medium text-foreground">{s.exerciseName}</Body>
                <Caption>{s.reasonText}</Caption>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {ghost ? (
        <Card className="mt-4">
          <Caption>Last time</Caption>
          <Body className="mt-1 text-foreground">
            {formatVolume(ghost.workingVolume, unit)} · {ghost.workingSetCount} working sets ·{' '}
            {Math.max(1, Math.round(ghost.durationSeconds / 60))} min
          </Body>
        </Card>
      ) : null}

      <View className="mt-6 gap-3">
        {(template.exercises ?? []).map((te) => {
          const sug = suggestionByExercise.get(te.exerciseId);
          return (
          <Card key={te.id}>
            <View className="flex-row items-center justify-between">
              <Body className="flex-1 font-semibold text-foreground">{te.exercise?.name ?? 'Exercise'}</Body>
              <Badge variant="secondary">
                {te.warmupSets > 0 ? `${te.warmupSets}W + ` : ''}
                {te.targetSets} × {te.targetRepsMin}
                {te.targetRepsMax !== te.targetRepsMin ? `–${te.targetRepsMax}` : ''}
              </Badge>
            </View>
            {sug && sug.weight > 0 ? (
              <Caption className="mt-1 text-primary-text">
                Aim for {describeTargets(sug.sets, unit)}
              </Caption>
            ) : null}
            <View className="mt-2 flex-row items-center gap-4">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={METRIC_ICONS.equipment} size={13} color="muted-foreground" />
                <Caption>{te.exercise?.equipment ? EQUIPMENT_LABELS[te.exercise.equipment] : ''}</Caption>
              </View>
              <View className="flex-row items-center gap-1.5">
                <Icon icon={Clock} size={13} color="muted-foreground" />
                <Caption>{te.restSeconds}s rest</Caption>
              </View>
            </View>
          </Card>
          );
        })}
      </View>
    </ScrollView>

      {/* Footer sits outside the scroll so Start stays put on long routines (#159). */}
      <View className="border-t border-border bg-background p-5 pb-8">
        <Button size="lg" leftIcon={<Icon icon={Play} size={18} color="primary-foreground" />} onPress={start} disabled={starting}>
          {starting ? 'Starting…' : 'Start workout'}
        </Button>
        <Button variant="outline" className="mt-2" onPress={() => router.push({ pathname: '/(app)/template/[id]', params: { id: String(templateId) } } as Href)}>
          Edit routine
        </Button>
      </View>

      <ActiveSessionConflictDialog
        open={conflictOpen}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
      />
    </View>
  );
}
