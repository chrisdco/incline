import { AskAboutButton } from '@/components/ai/ask-about-button';
import { setNumbers } from '@/lib/set-marker';
import { useAppAuth } from '@/auth/use-app-auth';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { PrimaryActivityIndicator } from '@/components/common/primary-activity-indicator';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowUpRight, Medal, MoreHorizontal, PencilLine, Share2 } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { IconButton } from '@/components/ui/icon-button';
import { Tappable } from '@/components/ui/tappable';

import { Body, Caption, Text } from '@/components/common/text';
import { Bleed, FlushGroup, Num, Section, splitUnit, StatBlock } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FinishCelebration } from '@/components/workout/finish-celebration';
import { AfterSessionPlateaus } from '@/components/progression/after-session';
import { PlanAfterSession } from '@/components/program/plan-after-session';
import { AddWorkoutPhotoRow, WorkoutPhotoHero } from '@/components/workout/workout-photos';
import { SummarySetTable } from '@/components/workout/summary-set-table';
import { WorkoutLogActionsSheet } from '@/components/workout/workout-log-actions-sheet';
import { ExerciseThumb } from '@/components/exercise/exercise-media';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { useToast } from '@/components/ui/toast';
import {
  addWorkoutPhotos,
  deleteWorkoutPhoto,
  listWorkoutPhotos,
  createTemplateFromWorkoutLog,
  deleteWorkout,
  getPreviousTemplateVolume,
  getTemplateSuggestions,
  findWorkoutByUuid,
  getWorkoutLog,
  getWorkoutMuscleSplit,
  getWorkoutPrs,
  isLatestOfRoutine,
  type SessionSet,
  type MuscleSplit,
  type WorkoutPr,
} from '@/db/queries';
import { buildPostSessionInsights } from '@/coaching/insights';
import { bestRecord, isShortSession } from '@/coaching/session-result';
import { buildFeaturePackV1 } from '@/coaching/feature-pack';
import { requestCoachNarration, type CoachNarration } from '@/coaching/narrate-client';
import { detectSetFatigue } from '@/coaching/fatigue';
import type { TrainingSuggestion } from '@/coaching/types';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { stepPrefs } from '@/contracts/coaching/load-step';
import { useDbQuery } from '@/hooks/use-data';
import { TABLES } from '@/lib/query-keys';
import { formatWorkoutTime, formatVolume, formatWeight, formatFullDateTime } from '@/db/calc';
import { formatCelebrationKinds } from '@/coaching/pr';
import { MUSCLE_LABELS } from '@/lib/labels';
import { workingSetVolume } from '@/lib/session-ghost';
import { WorkoutReactions } from '@/components/social/likes';
import { WorkoutAudience } from '@/components/social/workout-audience';
import { routeWorkoutId } from '@/contracts/social/people';
import { SCREEN_CONTENT } from '@/lib/layout';
import type { MuscleDistribution, WorkoutPhoto } from '@/db/types';
import { resolveWeightUnit } from '@/lib/units';
import { ScreenHeader } from '@/components/layout/screen-header';

const SUMMARY_TABLES = [...TABLES.coaching, 'exercise_images', 'workout_photos'] as const;
const NO_SPLIT: MuscleSplit[] = [];
const NO_PRS: WorkoutPr[] = [];
const NO_PHOTOS: WorkoutPhoto[] = [];
const NO_SUGGESTIONS: TrainingSuggestion[] = [];

/** By the phone's own id, or by the server's from an inbox note. */
export default function SummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const uuid = routeWorkoutId(id);
  const found = useDbQuery(['workout_logs'], ['workoutByUuid', uuid], async () => (uuid ? ((await findWorkoutByUuid(uuid)) ?? 0) : 0));
  if (uuid && found.loading) return <View className="flex-1 bg-background" />;
  return <WorkoutSummary logId={uuid ? (found.data ?? 0) : Number(id)} />;
}

function WorkoutSummary({ logId }: { logId: number }) {
  const { celebrate } = useLocalSearchParams<{ celebrate?: string }>();
  const showCelebration = celebrate === '1' || celebrate === 'true';
  const router = useRouter();
  const { toast } = useToast();
  const { unit, showRpe, exerciseWeightUnits } = useSettings(useShallow((s) => ({ unit: s.unit, showRpe: s.showRpe, exerciseWeightUnits: s.exerciseWeightUnits })));
  const steps = useSettings(useShallow(stepPrefs));
  const { userId, getToken } = useAppAuth();
  const getTokenRef = useRef(getToken);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [narration, setNarration] = useState<CoachNarration | null>(null);
  const [showBodyMap, setShowBodyMap] = useState(false);

  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  // One cached read keyed by the tables it touches: reopening paints
  // immediately, and the same references survive a revalidate, so the
  // narration effect below doesn't re-request on every focus.
  const { data: summary, loading } = useDbQuery(
    SUMMARY_TABLES,
    ['workoutSummary', logId, unit, exerciseWeightUnits, steps],
    async () => {
      const [log, muscleSplit, prs, volumeDelta, photos] = await Promise.all([
        getWorkoutLog(logId),
        getWorkoutMuscleSplit(logId),
        getWorkoutPrs(logId),
        getPreviousTemplateVolume(logId),
        listWorkoutPhotos(logId),
      ]);
      const doneIds = new Set(log?.sets.filter((x) => x.completed).map((x) => x.exerciseId));
      // Only lifts done here, and only until the routine is done again.
      const nextSuggestions = log?.templateId && (await isLatestOfRoutine(log.templateId, log.startedAt))
        ? (await getTemplateSuggestions(log.templateId, unit, exerciseWeightUnits, { steps }))
            .filter((x) => x.weight > 0 && doneIds.has(x.exerciseId))
            .slice(0, 3)
        : [];
      return { log, muscleSplit, prs, volumeDelta, photos, nextSuggestions };
    },
  );
  const log = summary?.log ?? null;
  const muscleSplit = summary?.muscleSplit ?? NO_SPLIT;
  const prs = summary?.prs ?? NO_PRS;
  const photos = summary?.photos ?? NO_PHOTOS;
  const lastTime = summary?.volumeDelta ?? null;
  const shortSession = useMemo(
    () => (lastTime && isShortSession(lastTime.sets, lastTime.previousSets) ? { sets: lastTime.sets, lastSets: lastTime.previousSets } : null),
    [lastTime],
  );
  // A session cut short isn't compared with a full one, here or in the coach's notes.
  const volumeDelta = shortSession ? null : lastTime;
  const topRecord = useMemo(() => bestRecord(prs), [prs]);
  const nextSuggestions = summary?.nextSuggestions ?? NO_SUGGESTIONS;

  const onAddPhotos = async (uris: string[]) => {
    try {
      await addWorkoutPhotos(logId, uris);
    } catch {
      toast({ title: 'Could not save photo', variant: 'destructive' });
    }
  };

  const onRemovePhoto = async (photoId: number) => {
    try {
      await deleteWorkoutPhoto(photoId);
    } catch {
      toast({ title: 'Could not remove photo', variant: 'destructive' });
    }
  };

  useEffect(() => {
    if (log && !log.isComplete) router.replace(`/session/${log.id}`);
  }, [log, router]);

  const breakdown = useMemo(() => {
    const map = new Map<number, { exerciseId: number; exerciseName: string; imageUrl: string | null; sets: SessionSet[] }>();
    for (const s of log?.sets ?? []) {
      if (!s.completed) continue;
      let b = map.get(s.exerciseId);
      if (!b) {
        b = { exerciseId: s.exerciseId, exerciseName: s.exerciseName, imageUrl: null, sets: [] };
        map.set(s.exerciseId, b);
      }
      b.sets.push(s);
    }
    return [...map.values()].map((b) => ({ ...b, numbers: setNumbers(b.sets) }));
  }, [log]);

  const breakdownIds = useMemo(() => breakdown.map((b) => b.exerciseId), [breakdown]);

  const distribution: MuscleDistribution[] = useMemo(
    () => muscleSplit.map((s) => ({ muscle: s.muscle, sets: s.sets, volume: 0 })),
    [muscleSplit],
  );

  /** First exercise whose reps or load fell off, as one recap line. */
  const fatigueLine = useMemo(() => {
    if (!log) return null;
    const byEx = new Map<number, SessionSet[]>();
    for (const s of log.sets) {
      const list = byEx.get(s.exerciseId) ?? [];
      list.push(s);
      byEx.set(s.exerciseId, list);
    }
    for (const sets of byEx.values()) {
      const cue = detectSetFatigue(sets, unit);
      if (cue) return `${sets[0]?.exerciseName ?? 'An exercise'}: ${cue.title.toLowerCase()}.`;
    }
    return null;
  }, [log, unit]);

  const insights = useMemo(
    () =>
      buildPostSessionInsights({
        prCount: prs.length,
        volumeDeltaPct: volumeDelta?.deltaPct ?? null,
        suggestions: nextSuggestions.map((s) => ({ exerciseName: s.exerciseName, reasonText: s.reasonText })),
        fatigueLine,
        shortSession,
      }),
    [prs.length, volumeDelta, nextSuggestions, fatigueLine, shortSession],
  );
  // Said in words only when no number on the page says it already: records have
  // their card, volume its "vs last", next time its own section.
  const recapLines = insights.filter((l) => l.kind === 'fatigue' || l.kind === 'short');

  useEffect(() => {
    if (insights.length === 0) {
      setNarration(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const pack = buildFeaturePackV1({
        unit,
        surface: 'post_session',
        insights: insights.map((line) => ({
          id: line.id,
          kind: line.kind,
          severity: 'info',
          title: line.text.slice(0, 80),
          body: line.text,
        })),
        suggestions: nextSuggestions,
        aggregates: {
          prCount: prs.length,
          volumeDeltaPct: volumeDelta?.deltaPct ?? null,
        },
      });
      const result = await requestCoachNarration({
        surface: 'post_session',
        pack,
        getToken: (opts) => getTokenRef.current(opts),
        userId,
      });
      if (!cancelled) setNarration(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [insights, unit, prs.length, volumeDelta, nextSuggestions, userId]);

  const [volumeValue, volumeUnit] = splitUnit(log ? formatVolume(workingSetVolume(log.sets), unit) : '');
  const completedSets = log?.sets.filter((s) => s.completed).length ?? 0;
  const totalSets = log?.sets.length ?? 0;
  const prSetByExercise = useMemo(() => new Map(prs.map((p) => [p.exerciseId, p.setId])), [prs]);
  const unitFor = (exerciseId: number) =>
    resolveWeightUnit(exerciseWeightUnits, breakdown.find((b) => b.exerciseId === exerciseId)?.sets[0]?.exerciseRefKey, unit);
  const otherRecords = prs.filter((p) => p !== topRecord);

  const onSaveTemplate = async () => {
    if (savingTemplate) return;
    setSavingTemplate(true);
    try {
      const templateId = await createTemplateFromWorkoutLog(logId);
      toast({ title: 'Routine saved', description: 'Open it from Workouts anytime.', variant: 'success' });
      router.push(`/template/${templateId}` as Href);
    } catch (e) {
      toast({
        title: 'Could not save routine',
        description: e instanceof Error ? e.message : 'Try again.',
        variant: 'destructive',
      });
    }
    setSavingTemplate(false);
  };

  const onDeleteWorkout = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteWorkout(logId);
      setDeleteOpen(false);
      toast({ title: 'Workout deleted', variant: 'info' });
      if (router.canGoBack()) router.back();
      else router.replace('/(app)/(tabs)');
    } catch {
      toast({ title: 'Could not delete workout', variant: 'destructive' });
    }
    setDeleting(false);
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

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader
        title={log.name}
        subtitle={formatFullDateTime(log.startedAt)}
        right={
          <View className="flex-row items-center">
            <IconButton icon={Share2} size={20} accessibilityLabel="Share workout" onPress={() => router.push(`/share/${logId}` as Href)} />
            <IconButton icon={MoreHorizontal} size={22} accessibilityLabel="Workout options" onPress={() => setMenuOpen(true)} />
          </View>
        }
      />

      {/*
        Order (docs/design/ui-pass.html): the best thing that happened, then
        the numbers, then what's next. photos (lead once they exist) → top
        record → stats → recap line → next time (latest workout only) →
        exercises and their sets → other records → muscles → plan → coach notes. Share sits in the header; edit / save / delete in ⋯.
      */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ ...SCREEN_CONTENT, paddingTop: 8 }}>
        <FinishCelebration active={showCelebration} prCount={prs.length} short={shortSession != null} />

        {photos.length > 0 ? (
          <View className="mb-4">
            <WorkoutPhotoHero
              photos={photos}
              onAdd={(uris) => void onAddPhotos(uris)}
              onRemove={(id) => void onRemovePhoto(id)}
              // The shown photo against your earliest one: change over time,
              // not two shots from this same workout.
              onCompare={(photoId) => router.push(`/(app)/progress-photos?rightId=${photoId}` as Href)}
            />
          </View>
        ) : null}

        {topRecord ? (
          <Card className="mb-4 flex-row items-start gap-3">
            <View className="min-w-0 flex-1">
              <Caption className="font-semibold text-primary-text">{topRecord.previous ? 'New record' : 'First record'}</Caption>
              <Text className="mt-1 text-3xl font-bold tabular-nums text-foreground" numberOfLines={1}>
                {formatWeight(topRecord.weight, unitFor(topRecord.exerciseId))} × {topRecord.reps}
              </Text>
              <Caption className="mt-1">
                {topRecord.previous
                  ? `${topRecord.exerciseName}, up from ${formatWeight(topRecord.previous.weight, unitFor(topRecord.exerciseId))} × ${topRecord.previous.reps}`
                  : `${topRecord.exerciseName}, first time logged`}
              </Caption>
            </View>
            <Mascot mood="excited" size={24} fallback={<Icon icon={Medal} size={20} color="warning" />} />
          </Card>
        ) : null}

        <View className="flex-row">
          <StatBlock align="start" label="Duration" value={formatWorkoutTime(log.durationSeconds)} />
          <StatBlock
            align="start"
            label="Volume"
            value={<Num value={volumeValue} unit={volumeUnit} className="text-lg font-semibold" />}
            sub={volumeDelta?.deltaPct != null ? `${volumeDelta.deltaPct > 0 ? '+' : ''}${volumeDelta.deltaPct}% vs last` : undefined}
          />
          <StatBlock align="start" label="Sets" value={`${completedSets}/${totalSets || completedSets}`} />
          {prs.length > 0 ? <StatBlock align="start" label="Records" value={prs.length} tone="primary" /> : null}
        </View>

        <WorkoutReactions log={log} />
        <WorkoutAudience log={log} />

        {recapLines.length > 0 ? (
          <View className="mt-4 flex-row items-start gap-2">
            {/* One face per screen: the record card has it when there is one. */}
            {topRecord ? null : (
              <View className="pt-0.5">
                <Mascot mood={fatigueLine ? 'concerned' : 'idle'} size={20} />
              </View>
            )}
            <View className="flex-1">
              {recapLines.map((line) => (
                <Body key={line.id} className="text-sm text-foreground">{line.text}</Body>
              ))}
            </View>
          </View>
        ) : null}

        {photos.length === 0 ? (
          <View className="mt-4">
            <AddWorkoutPhotoRow onAdd={(uris) => void onAddPhotos(uris)} />
          </View>
        ) : null}

        {nextSuggestions.length > 0 ? (
          <Section title="Next time">
            <FlushGroup>
              {nextSuggestions.map((sug) => (
                <View key={sug.exerciseName} className="py-3">
                  <Body className="font-medium text-foreground" numberOfLines={1}>{sug.exerciseName}</Body>
                  <Caption className="mt-0.5">{sug.reasonText}</Caption>
                </View>
              ))}
            </FlushGroup>
          </Section>
        ) : null}

        <Section
          title="Exercises"
          action={
            <Tappable
              onPress={() => router.push({ pathname: '/edit-workout/[id]', params: { id: String(logId) } } as Href)}
              pressedOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Edit workout"
              className="flex-row items-center gap-1">
              <Icon icon={PencilLine} size={14} color="primary" />
              <Caption className="font-medium text-primary-text">Edit</Caption>
            </Tappable>
          }>
          {breakdown.length === 0 ? (
            <Caption>No completed sets in this session.</Caption>
          ) : (
            <View className="gap-2">
              {breakdown.map((b) => (
                <Bleed key={b.exerciseId} className="pb-1 pt-3">
                  <Tappable
                    onPress={() => router.push(`/exercise/${b.exerciseId}`)}
                    pressedOpacity={0.6}
                    className="mb-2 flex-row items-center gap-3"
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${b.exerciseName} details`}>
                    <ExerciseThumb name={b.exerciseName} imageUrl={b.imageUrl} size={36} />
                    <Body className="flex-1 font-semibold text-foreground" numberOfLines={2}>{b.exerciseName}</Body>
                    <Caption className="tabular-nums">{b.sets.length} set{b.sets.length === 1 ? '' : 's'}</Caption>
                  </Tappable>
                  <SummarySetTable
                    sets={b.sets}
                    numbers={b.numbers}
                    unit={resolveWeightUnit(exerciseWeightUnits, b.sets[0]?.exerciseRefKey, unit)}
                    showRpe={showRpe}
                    prSetId={prSetByExercise.get(b.exerciseId) ?? null}
                  />
                </Bleed>
              ))}
            </View>
          )}
        </Section>

        {otherRecords.length > 0 ? (
          <Section title="Other records">
            <FlushGroup>
              {otherRecords.map((pr) => {
                const prUnit = unitFor(pr.exerciseId);
                return (
                  <View key={pr.exerciseId} className="flex-row items-center gap-3 py-3">
                    <View className="flex-1">
                      <Body className="font-medium text-foreground" numberOfLines={1}>{pr.exerciseName}</Body>
                      {pr.kinds?.length ? <Caption className="mt-0.5">{formatCelebrationKinds(pr.kinds, pr.reps)}</Caption> : null}
                    </View>
                    <View className="flex-row items-center gap-1">
                      <Body className="font-semibold tabular-nums text-primary-text">
                        {formatWeight(pr.weight, prUnit)} × {pr.reps}
                      </Body>
                      <Icon icon={ArrowUpRight} size={14} color="primary" />
                    </View>
                  </View>
                );
              })}
            </FlushGroup>
          </Section>
        ) : null}

        {muscleSplit.length > 0 ? (
          <Section
            title="Muscles"
            action={
              <Tappable
                onPress={() => setShowBodyMap((v) => !v)}
                pressedOpacity={0.6}
                accessibilityRole="button"
                accessibilityState={{ expanded: showBodyMap }}
                accessibilityLabel={showBodyMap ? 'Hide body map' : 'Show body map'}>
                <Caption className="font-medium text-primary-text">{showBodyMap ? 'Hide map' : 'Body map'}</Caption>
              </Tappable>
            }>
            <View className="gap-3">
              {showBodyMap ? <MuscleBodyMap distribution={distribution} scale={0.8} /> : null}
              {muscleSplit.map((s) => (
                <View key={s.muscle} className="flex-row items-center gap-3">
                  <Body className="w-28 text-sm text-foreground" numberOfLines={1}>{MUSCLE_LABELS[s.muscle]}</Body>
                  <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2">
                    <View className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, s.percentage)}%` }} />
                  </View>
                  <Caption className="w-14 text-right tabular-nums">{s.sets} set{s.sets === 1 ? '' : 's'}</Caption>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        <PlanAfterSession startedAt={log.startedAt} exerciseIds={breakdownIds} />

        <AfterSessionPlateaus logId={logId} startedAt={log.startedAt} />

        {narration ? (
          <Section title="Coach notes">
            <Card>
              <Body className="font-medium text-foreground">{narration.headline}</Body>
              {narration.paragraphs.map((paragraph) => (
                <Caption key={paragraph} className="mt-1">{paragraph}</Caption>
              ))}
            </Card>
          </Section>
        ) : null}

        <AskAboutButton className="mt-6" label="Ask about this workout" about={{ kind: 'workout', label: log.name, ref: String(logId) }} />
      </ScrollView>

      {showCelebration ? (
        <SafeAreaView edges={['bottom']} className="border-t border-divider bg-background px-4 pt-3">
          <Button onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)'))}>Done</Button>
        </SafeAreaView>
      ) : null}

      <WorkoutLogActionsSheet
        open={menuOpen}
        onOpenChange={setMenuOpen}
        title={log.name}
        log={log}
        canSaveAsRoutine={completedSets > 0 && !savingTemplate}
        onEdit={() =>
          router.push({ pathname: '/edit-workout/[id]', params: { id: String(logId) } } as Href)
        }
        onSaveAsRoutine={onSaveTemplate}
        onDelete={() => setDeleteOpen(true)}
      />

      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete workout?"
        description="This workout will be permanently removed from your history."
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onPress={onDeleteWorkout} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
