import { useState, useMemo, useLayoutEffect, type ReactNode } from 'react';
import { track } from '@/lib/telemetry/track';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';
import { ChevronRight, Lightbulb, Minus, Plus, Play } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Body, Caption, Text, Title } from '@/components/common/text';
import { BLEED_MARGIN, Bleed, ListGroup, ListRow, Section, splitUnit, StatBlock } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { SummarySetTable } from '@/components/workout/summary-set-table';
import { Tappable } from '@/components/ui/tappable';
import { displayE1rm } from '@/contracts/coaching/best-set';
import { cn } from '@/lib/cn';
import { SCREEN_PAD } from '@/lib/layout';
import { AskAboutButton } from '@/components/ai/ask-about-button';
import { ReportProblem } from '@/components/messages/report-problem';
import { ExerciseMedia, ExerciseThumb } from '@/components/exercise/exercise-media';
import { progressionHref } from '@/components/progression/stalled-section';
import { normalizeRefKey } from '@/contracts/mcp/shape';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SegmentedControl } from '@/components/common/segmented-control';
import { EmptyState } from '@/components/common/states';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import { TABLES } from '@/lib/query-keys';
import { ListSkeleton } from '@/components/common/skeleton';
import { ExerciseProgress } from '@/components/exercise/exercise-progress';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { useActivePlanOverview, useExerciseByRouteId, useExerciseGymRecords, useExerciseGymSplit, useExerciseHistory, useExerciseStats, useSameLiftCandidate } from '@/hooks/use-data';
import { mergeExerciseHistory, undoExerciseMerge } from '@/db/queries/exercise-merge';
import { KEY_LIFT_STATUS_COPY } from '@/contracts/plans/plan-goal';
import { GymPrScopeToggle, type PrScope } from '@/components/gyms/gym-pr-scope';
import {
  addExerciseToWorkout,
  startWorkout,
  type ExercisePRSummary,
  type RepRecord,
} from '@/db/queries';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useActiveSession } from '@/hooks/use-active-session';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { useSettings } from '@/store/settings-store';
import { MOVEMENT_LABELS, MUSCLE_LABELS, EQUIPMENT_LABELS } from '@/lib/labels';
import { estimated1RM, formatWeight, relativeTime } from '@/db/calc';
import { weightLabel } from '@/lib/units';
import { RULE_LABEL, type CoachingSignal } from '@/coaching/reason';
import type { Exercise, ExerciseHistoryRow, Unit } from '@/db/types';
import { resolveWeightUnit } from '@/lib/units';

const TABS = ['Summary', 'Progress', 'History', 'How to'] as const;
type Tab = typeof TABS[number];
const NO_RECORDS: RepRecord[] = [];
const TAB_VALUES = TABS.map((t) => ({ value: t, label: t }));
/** Media runs edge to edge, 8pt under the tabs (half the scroll padding). */
const MEDIA_BLEED = { ...BLEED_MARGIN, marginTop: -SCREEN_PAD / 2 } as const;
const TABLE_HEAD = 'text-2xs font-semibold uppercase tracking-wide text-muted-foreground';

interface SessionGroup {
  workoutLogId: number;
  workoutName: string;
  startedAt: number;
  sets: ExerciseHistoryRow[];
}

const UNIT_VALUES: { value: Unit; label: string }[] = [
  { value: 'metric', label: 'kg' },
  { value: 'imperial', label: 'lb' },
];

export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const globalUnit = useSettings((s) => s.unit);
  const exerciseWeightUnits = useSettings((s) => s.exerciseWeightUnits);
  const setExerciseWeightUnit = useSettings((s) => s.setExerciseWeightUnit);
  const navigation = useNavigation();
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const activeLogId = useActiveWorkout((s) => s.activeLogId);
  const setActiveLogId = useActiveWorkout((s) => s.setActive);
  const { session: activeSession } = useActiveSession();
  const [tab, setTab] = useState<Tab>('Summary');
  const [adding, setAdding] = useState(false);

  // One query for local and catalog (`supabase:`) ids, so Retry refetches on both (#174).
  const { data: exercise, loading, error, refetch } = useExerciseByRouteId(typeof id === 'string' ? id : '');
  const exerciseId = exercise?.id ?? 0;
  // A key lift of the active plan shows its target here too (PLANS.md §2).
  const { data: activePlan } = useActivePlanOverview();
  const keyLift = activePlan?.keyLifts.find((l) => l.exerciseId === exerciseId && exerciseId > 0) ?? null;
  // This exercise's own display unit (override or global, §15).
  const refKey = exercise && 'refKey' in exercise ? exercise.refKey : null;
  const unit = resolveWeightUnit(exerciseWeightUnits, refKey, globalUnit);

  const { data: history } = useExerciseHistory(exerciseId);
  // One lift, two records (built-in and catalog twin): offer to merge history.
  const { data: sameLift } = useSameLiftCandidate(exerciseId);
  const [merging, setMerging] = useState(false);
  const mergeSameLift = async () => {
    if (!sameLift || merging || !exercise) return;
    setMerging(true);
    const done = await mergeExerciseHistory(sameLift.exerciseId, exerciseId).catch(() => null);
    setMerging(false);
    if (!done) {
      toast({ title: 'Could not merge', variant: 'destructive' });
      return;
    }
    impact();
    track('exercise_merged', { from: sameLift.name, into: exercise.name });
    toast({
      title: `Merged ${sameLift.name} into ${exercise.name}`,
      variant: 'success',
      action: { label: 'Undo', onPress: () => void undoExerciseMerge(done) },
    });
  };
  const { data: stats } = useExerciseStats(exerciseId);
  const prSummary = stats?.prSummary ?? null;
  const repRecords = stats?.repRecords ?? NO_RECORDS;
  const plateau = stats?.plateau ?? null;
  // Opt-in per-gym records (#243): offered only when this lift has sets at 2+ gyms.
  const { data: splitGym } = useExerciseGymSplit(exerciseId);
  const [prScope, setPrScope] = useState<PrScope>('all');
  const scopedGymUuid = splitGym && prScope === 'gym' ? splitGym.uuid : null;
  const { data: gymRecords } = useExerciseGymRecords(exerciseId, scopedGymUuid);
  const shownRecords = scopedGymUuid ? gymRecords : null;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, title: '' });
  }, [navigation]);

  const sessions = useMemo<SessionGroup[]>(() => {
    const groups: SessionGroup[] = [];
    for (const row of history ?? []) {
      let g = groups.find((x) => x.workoutLogId === row.workoutLogId);
      if (!g) {
        g = { workoutLogId: row.workoutLogId, workoutName: row.workoutName, startedAt: row.startedAt, sets: [] };
        groups.push(g);
      }
      g.sets.push(row);
    }
    return groups;
  }, [history]);

  // Determine PRs for individual sets
  const maxWeight = prSummary?.heaviestWeight ?? 0;
  const max1RM = prSummary?.best1RM ?? 0;

  // Discovery → training: adding an exercise that is already in the live
  // session would duplicate it — offer the session instead.
  const inActiveSession =
    exercise != null &&
    activeLogId != null &&
    (activeSession?.sets.some((s) => s.exerciseId === exercise.id) ?? false);

  // Discovery → training: add to the live session, or start one with this.
  // Going to the live session pops back to it when it's already under this
  // page (opened from its picker); pushing stacked a second copy, and the
  // picker/search pages lingered behind the summary after finishing.
  const addToActiveWorkout = async () => {
    if (!exercise || adding || !activeLogId) return;
    setAdding(true);
    impact();
    try {
      await addExerciseToWorkout(activeLogId, exercise.id);
      toast({ title: `${exercise.name} added`, variant: 'success' });
      router.dismissTo(`/session/${activeLogId}` as Href);
    } catch {
      toast({ title: 'Could not add exercise', variant: 'destructive' });
      setAdding(false);
    }
  };

  const startWithExercise = async () => {
    if (!exercise || adding) return;
    setAdding(true);
    impact();
    try {
      const logId = await startWorkout(null, exercise.name);
      setActiveLogId(logId);
      await addExerciseToWorkout(logId, exercise.id);
      router.push(`/session/${logId}` as Href);
    } catch {
      toast({ title: 'Could not start workout', variant: 'destructive' });
      setAdding(false);
    }
  };

  if (loading && exercise == null) return <ListSkeleton count={2} />;
  if (error || !exercise)
    return <RecordUnavailable noun="Exercise" error={error} tables={TABLES.catalog} onRetry={refetch} />;

  return (
    <View className="flex-1 bg-background">
      {/* Exercise header */}
      <View className="flex-row items-center gap-3 px-4 pt-2">
        <ExerciseThumb name={exercise.name} aliases={exercise.aliases} imageUrl={exercise.imageUrl} size={40} />
        <View className="flex-1">
          <Title numberOfLines={2}>{exercise.name}</Title>
          <Caption>
            {MUSCLE_LABELS[exercise.primaryMuscle]}
            {exercise.equipment ? ` · ${EQUIPMENT_LABELS[exercise.equipment] ?? exercise.equipment}` : ''}
            {exercise.difficulty ? ` · ${exercise.difficulty}` : ''}
            {exercise.secondaryMuscles.length > 0 ? ` · +${exercise.secondaryMuscles.length} secondary` : ''}
          </Caption>
          {keyLift && activePlan ? (
            <Caption className="mt-0.5 text-primary-text" numberOfLines={1}>
              {`Key lift · ${activePlan.programName} · ${KEY_LIFT_STATUS_COPY[keyLift.status]}`}
            </Caption>
          ) : null}
        </View>
        {/* Per-exercise unit: applies to every tab; picking the global unit clears the override. */}
        {refKey ? (
          <View className="w-28">
            <SegmentedControl<Unit>
              values={UNIT_VALUES}
              value={unit}
              onChange={(next) => setExerciseWeightUnit(refKey, next === globalUnit ? null : next)}
            />
          </View>
        ) : null}
      </View>

      {/* Discovery → training */}
      <View className="px-4 pt-4">
        {inActiveSession && activeLogId ? (
          <Button
            leftIcon={<Icon icon={Play} size={16} color="primary-foreground" />}
            onPress={() => router.dismissTo(`/session/${activeLogId}` as Href)}>
            Open workout
          </Button>
        ) : activeLogId ? (
          <Button
            leftIcon={<Icon icon={Plus} size={16} color="primary-foreground" />}
            onPress={() => { void addToActiveWorkout(); }}
            disabled={adding}>
            {adding ? 'Adding…' : 'Add to workout'}
          </Button>
        ) : (
          <Button
            leftIcon={<Icon icon={Play} size={16} color="primary-foreground" />}
            onPress={() => { void startWithExercise(); }}
            disabled={adding}>
            {adding ? 'Starting…' : 'Start workout with this'}
          </Button>
        )}
        {sameLift ? (
          <View className="mt-3 flex-row items-center gap-3">
            <Caption className="flex-1">
              {`Also logged as ${sameLift.name}${sameLift.sets ? ` · ${sameLift.sets} sets` : ''}${sameLift.routines ? ` · in ${sameLift.routines} routine${sameLift.routines === 1 ? '' : 's'}` : ''}. Same lift: merging puts the history and the next weight in one place.`}
            </Caption>
            <Button variant="tonal" size="sm" disabled={merging} onPress={() => { void mergeSameLift(); }}>
              {merging ? 'Merging…' : 'Merge'}
            </Button>
          </View>
        ) : null}
        {history?.length ? <AskAboutButton className="mt-2" label="Ask about this exercise" about={{ kind: 'exercise', label: exercise.name, ref: String(exercise.id) }} /> : null}
      </View>

      {/* Tab selector */}
      <View className="mt-4 px-4">
        <SegmentedControl values={TAB_VALUES} value={tab} onChange={(v) => setTab(v)} />
      </View>

      {/* Tab content */}
      <ScrollView className="flex-1" contentContainerStyle={{ padding: SCREEN_PAD, paddingBottom: 40 }}>
        {tab === 'Summary' && (
          <SummaryTab
            exercise={exercise}
            prSummary={shownRecords?.prSummary ?? prSummary}
            repRecords={shownRecords?.repRecords ?? repRecords}
            plateau={plateau}
            unit={unit}
            prScopeControl={
              splitGym ? <GymPrScopeToggle gymName={splitGym.name} value={prScope} onChange={setPrScope} /> : null
            }
          />
        )}
        {tab === 'Progress' && (
          <ExerciseProgress exerciseId={exerciseId} unit={unit} />
        )}
        {tab === 'History' && (
          <HistoryTab sessions={sessions} unit={unit} maxWeight={maxWeight} max1RM={max1RM} />
        )}
        {tab === 'How to' && (
          <HowToTab exercise={exercise} />
        )}
        <ReportProblem subject={{ type: 'exercise', id: refKey ?? String(exercise.id), label: exercise.name }} />
      </ScrollView>
    </View>
  );
}

/* ───────────── Summary Tab ───────────── */

function SummaryTab({
  exercise, prSummary, repRecords, plateau, unit, prScopeControl,
}: {
  exercise: Exercise;
  prSummary: ExercisePRSummary | null;
  repRecords: RepRecord[];
  plateau: CoachingSignal | null;
  unit: Unit;
  /** "All gyms / This gym" (#243); null when the lift isn't split across gyms. */
  prScopeControl?: ReactNode;
}) {
  const router = useRouter();
  return (
    <View>
      {/* Exercise GIF / illustration */}
      <View style={MEDIA_BLEED}>
        <ExerciseMedia name={exercise.name} aliases={exercise.aliases} imageUrl={exercise.imageUrl} height={200} className="mb-0 rounded-none border-0" />
      </View>

      {/* Records lead: opening an exercise mid-workout is usually "what's my best?". */}
      {prScopeControl ? <View className="mt-4">{prScopeControl}</View> : null}
      {prSummary && prSummary.heaviestWeight > 0 ? (
        <Section title="Personal records">
          <Card>
            <View className="flex-row">
              <StatBlock align="start" label="Heaviest" value={formatWeight(prSummary.heaviestWeight, unit)} tone="primary" />
              <StatBlock align="start" label="Best e1RM" value={formatWeight(prSummary.best1RM, unit)} />
            </View>
            <View className="mt-4 flex-row">
              <StatBlock align="start" label="Best set" value={formatWeight(prSummary.bestSetVolume, unit)} />
              <StatBlock align="start" label="Best session" value={formatWeight(prSummary.bestSessionVolume, unit)} />
            </View>
          </Card>
        </Section>
      ) : null}

      {/* Plateau is advisory (same rule as "Why this weight?"): quiet row, no alarm colour. */}
      {plateau ? (
        <Section title="Coaching">
          <ListGroup>
            <ListRow
              icon={<Icon icon={Minus} size={18} color="muted-foreground" />}
              title={RULE_LABEL.plateau}
              subtitle={exercise.refKey ? `${plateau.sentence} See fixes.` : plateau.sentence}
              onPress={exercise.refKey ? () => router.push(progressionHref(normalizeRefKey(exercise.refKey!))) : undefined}
            />
          </ListGroup>
        </Section>
      ) : null}

      {/* Rep records: the same column language as a logged workout's sets. */}
      {repRecords.length > 0 ? (
        <Section title="Rep records">
          <View>
            <View className="flex-row items-center gap-2 pb-1">
              <Text className={cn(TABLE_HEAD, 'w-12')}>Reps</Text>
              <Text className={cn(TABLE_HEAD, 'flex-1 text-right')}>{weightLabel(unit)}</Text>
              <Text className={cn(TABLE_HEAD, 'flex-1 text-right')}>e1RM</Text>
            </View>
            {repRecords.map((r, i) => {
              const e1rm = displayE1rm(r.weight, r.reps);
              return (
                <View key={r.reps}>
                  {i > 0 ? <View className="h-px bg-hairline" /> : null}
                  <View className="min-h-11 flex-row items-center gap-2">
                    <Text className="w-12 text-base font-semibold tabular-nums text-muted-foreground">{r.reps}</Text>
                    <Text className="flex-1 text-right text-base font-medium tabular-nums text-foreground">
                      {splitUnit(formatWeight(r.weight, unit))[0]}
                    </Text>
                    <Text className="flex-1 text-right text-sm tabular-nums text-muted-foreground">
                      {e1rm != null ? splitUnit(formatWeight(e1rm, unit))[0] : ''}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Section title="Muscles">
        <Card>
          <View className="flex-row flex-wrap gap-2">
            <Badge variant="default">{MUSCLE_LABELS[exercise.primaryMuscle]}</Badge>
            {exercise.secondaryMuscles.map((m) => (
              <Badge key={m} variant="outline">
                {MUSCLE_LABELS[m]}
              </Badge>
            ))}
            {exercise.movementPattern ? <Badge variant="outline">{MOVEMENT_LABELS[exercise.movementPattern]}</Badge> : null}
            <Badge variant="secondary">{exercise.isCompound ? 'Compound' : 'Isolation'}</Badge>
          </View>
          <MuscleBodyMap
            muscles={[exercise.primaryMuscle, ...exercise.secondaryMuscles]}
            scale={0.9}
            className="mt-3"
          />
        </Card>
      </Section>

      {/* Tips */}
      {exercise.tips ? (
        <Card className="mt-6 flex-row gap-3">
          <Icon icon={Lightbulb} size={20} color="warning" />
          <Body className="flex-1 text-sm text-foreground">{exercise.tips}</Body>
        </Card>
      ) : null}
    </View>
  );
}

/* ───────────── History Tab ───────────── */

function HistoryTab({
  sessions, unit, maxWeight, max1RM,
}: {
  sessions: SessionGroup[];
  unit: Unit;
  maxWeight: number;
  max1RM: number;
}) {
  const router = useRouter();
  if (sessions.length === 0) {
    return <EmptyState title="No history yet" description="Log this exercise in a workout to track your progress." />;
  }

  // Full-width session blocks (SYSTEM.md "Content is full-bleed"), sets in
  // the same table as a logged workout. The all-time best set carries the
  // incline mark ↗, never a coloured badge (SYSTEM.md §4).
  return (
    <View className="gap-2">
      {sessions.map((s) => {
        const rows = s.sets.map((set) => ({ id: set.setId, weight: set.weight, reps: set.reps, rpe: set.rpe, setType: 'working' as const }));
        const best = s.sets.find((set) => {
          if (set.weight <= 0) return false;
          if (max1RM > 0) return Math.abs(estimated1RM(set.weight, set.reps) - max1RM) < 0.1;
          return set.weight === maxWeight;
        });
        return (
          <Bleed key={s.workoutLogId} className="pb-1 pt-3">
            <Tappable
              onPress={() => router.push(`/summary/${s.workoutLogId}` as Href)}
              pressedOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={`${s.workoutName}, ${relativeTime(s.startedAt)}. Open workout`}
              className="mb-2 flex-row items-center gap-2">
              <View className="flex-1">
                <Body className="font-semibold text-foreground" numberOfLines={1}>{s.workoutName}</Body>
                <Caption>{relativeTime(s.startedAt)}</Caption>
              </View>
              <Icon icon={ChevronRight} size={16} color="muted-foreground" />
            </Tappable>
            <SummarySetTable
              sets={rows}
              numbers={s.sets.map((set) => set.setIndex + 1)}
              unit={unit}
              showRpe
              prSetId={best?.setId ?? null}
            />
          </Bleed>
        );
      })}
    </View>
  );
}

/* ───────────── How to Tab ───────────── */

function HowToTab({ exercise }: { exercise: Exercise }) {
  return (
    <View>
      {/* Exercise GIF / illustration */}
      <View style={MEDIA_BLEED}>
        <ExerciseMedia name={exercise.name} aliases={exercise.aliases} imageUrl={exercise.imageUrl} height={220} className="mb-0 rounded-none border-0" />
      </View>

      <Title className="mb-3">{exercise.name}</Title>

      {exercise.instructions.length > 0 ? (
        <View className="gap-4">
          {exercise.instructions.map((step, i) => (
            <View key={i} className="flex-row gap-3">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-primary/15">
                <Caption className="text-primary-text font-semibold">{i + 1}</Caption>
              </View>
              <Body className="flex-1 text-sm text-foreground">{step}</Body>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState title="No instructions" description="Instructions for this exercise are not available yet." />
      )}

      {exercise.tips ? (
        <Card className="mt-6 flex-row gap-3">
          <Icon icon={Lightbulb} size={20} color="warning" />
          <Body className="flex-1 text-sm text-foreground">{exercise.tips}</Body>
        </Card>
      ) : null}
    </View>
  );
}
