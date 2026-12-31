import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, Dumbbell, Plus, Search, Play, ArrowUpDown } from 'lucide-react-native';
import { AiMark } from '@/components/ai/ai-mark';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption, Title } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { SearchBar } from '@/components/common/search-bar';
import { ListRow, Section } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/common/segmented-control';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ListSkeleton } from '@/components/common/skeleton';
import { ExerciseLibrary } from '@/components/exercise/exercise-library';
import { RoutineMenu } from '@/components/workout/routine-menu';
import { RoutineRow } from '@/components/workout/routine-row';
import { ProgramCard } from '@/components/workout/program-card';
import { HeroGlow } from '@/components/common/hero-glow';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useActivePlanOverview, useTemplateSummaries, usePrograms, useTodayProgramSlot } from '@/hooks/use-data';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useNowMs } from '@/hooks/use-day-clock';
import { useActiveSession } from '@/hooks/use-active-session';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { startWorkout } from '@/db/queries';
import { discardOpenWorkout } from '@/lib/discard-open-workout';
import { writeOrSay } from '@/lib/write-or-say';
import { useFeature } from '@/lib/access';
import { setCachedSession } from '@/lib/query-keys';
import { useCredits } from '@/lib/routine-credit';
import { useSettings } from '@/store/settings-store';
import { usePrimaryHex } from '@/lib/theme';
import { isAuroraAccent } from '@/lib/accent-themes';
import type { TemplateSummary } from '@/db/queries';
import { SCREEN_HEADER } from '@/lib/layout';
import { formatPlannedDay } from '@/contracts/templates/last-done';
import { useTabScreenContent } from '@/hooks/use-tab-content-inset';
import { filterRoutineSummaries, sortRoutineSummaries, type RoutineSort } from '@/lib/exercise-filters';

type Tab = 'routines' | 'programs' | 'exercises';

const ROUTINE_SEARCH_MIN = 5;

export default function WorkoutsScreen() {
  const [tab, setTab] = useState<Tab>('routines');
  // "Pick a plan" on the widget opens the Plans list. Read once per link: the tabs below still switch freely.
  const { tab: linked } = useLocalSearchParams<{ tab?: string }>();
  const [seenLink, setSeenLink] = useState<string | undefined>(undefined);
  if (linked !== seenLink) {
    setSeenLink(linked);
    if (linked === 'programs') setTab('programs');
  }
  const aiPlans = useFeature('ai.plans');
  const router = useRouter();
  const screenContent = useTabScreenContent();
  const templates = useTemplateSummaries();
  const programs = usePrograms();
  const { data: activePlan } = useActivePlanOverview();
  const refetchTemplates = templates.refetch;
  const refetchPrograms = programs.refetch;
  const { session } = useActiveSession();
  const accentTheme = useSettings((s) => s.accentTheme);
  const primaryHex = usePrimaryHex();
  const aurora = isAuroraAccent(accentTheme);
  const clear = useActiveWorkout((s) => s.clear);
  const { toast } = useToast();
  const { impact } = useHaptics();
  const [starting, setStarting] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [pendingStart, setPendingStart] = useState<{ templateId: number | null; name: string } | null>(null);
  const [menuTarget, setMenuTarget] = useState<TemplateSummary | null>(null);
  const { data: planSlot } = useTodayProgramSlot();
  const nowMs = useNowMs();
  const [refreshing, setRefreshing] = useState(false);
  const [routineQuery, setRoutineQuery] = useState('');
  const [routineSort, setRoutineSort] = useState<RoutineSort>('recent');
  // Routines/programs are edited on pushed screens; those writes invalidate
  // the template/program queries, which refetch when this tab regains focus.

  // Await the refetch itself: `loading` only means "no data yet", so it never
  // flips on a pull with cached rows and the spinner used to spin forever.
  // (.finally, not try/finally: the React Compiler can't lower a try
  // without a catch.)
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void (tab === 'routines' ? refetchTemplates() : refetchPrograms()).finally(() => setRefreshing(false));
  }, [tab, refetchTemplates, refetchPrograms]);

  const doStart = async (templateId: number | null, name: string) => {
    setStarting(true);
    impact();
    try {
      const logId = await startWorkout(templateId, name);
      useActiveWorkout.getState().setActive(logId);
      router.push(`/session/${logId}`);
    } catch {
      toast({ title: 'Could not start workout', variant: 'destructive' });
    }
    setStarting(false);
  };

  const handleStart = (templateId: number | null, name: string) => {
    if (starting) return; // a second tap must not log a second workout
    if (session) {
      setPendingStart({ templateId, name });
      setConflictOpen(true);
      return;
    }
    void doStart(templateId, name);
  };

  const resumeActive = () => {
    setConflictOpen(false);
    if (session) {
      // Warm the reopen cache so the push lands on content, not a spinner.
      setCachedSession(session);
      router.push(`/session/${session.id}`);
    }
    setPendingStart(null);
  };

  const startNewAndDiscard = async () => {
    setConflictOpen(false);
    if (session) {
      const { id } = session;
      if (!(await writeOrSay(toast, 'Could not discard workout', 'workouts.discard', () => discardOpenWorkout(id)))) return;
      clear();
    }
    if (pendingStart) {
      await doStart(pendingStart.templateId, pendingStart.name);
    }
    setPendingStart(null);
  };

  const startEmpty = () => handleStart(null, 'Empty Workout');
  const startRoutine = (item: TemplateSummary) => handleStart(item.template.id, item.template.name);

  // The plan's next session, today or later. A session without a routine has
  // nothing to start, so the card stays away instead of offering a dead button.
  const upcoming = planSlot && !planSlot.finished ? planSlot.upcoming[0] : undefined;
  const next = upcoming?.templateId != null ? { ...upcoming, templateId: upcoming.templateId } : null;
  const nextRunning = next != null && session?.templateId === next.templateId;
  const nextDay = next ? formatPlannedDay(next.at, nowMs) : '';

  const openNewRoutine = () => router.push({ pathname: '/(app)/template/[id]', params: { id: 'new' } } as Href);

  // In-memory search + sort: routine lists are tiny (dozens). If that ever
  // reaches the hundreds, move this into SQL LIKE + ORDER BY (see
  // exercise-filters.ts) instead of growing the JS path.
  const visibleRoutines = sortRoutineSummaries(
    filterRoutineSummaries(templates.data ?? [], routineQuery),
    routineSort,
  );
  const credits = useCredits((templates.data ?? []).map((t) => t.template.sourceWorkout));
  const routineFiltering = routineQuery.trim().length > 0;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className={SCREEN_HEADER}>
        {aurora ? <HeroGlow hex={primaryHex} /> : null}
        <Heading>Workouts</Heading>
        <SegmentedControl<Tab>
          className="mt-3"
          value={tab}
          onChange={setTab}
          values={[
            { value: 'routines', label: 'Routines' },
            { value: 'programs', label: 'Plans' },
            { value: 'exercises', label: 'Exercises' },
          ]}
        />
      </View>

      {tab === 'routines' ? (
        <FlashList
          {...tabBarScrollProps()}
          data={visibleRoutines}
          extraData={credits}
          renderItem={({ item }) => (
            <RoutineRow item={item} now={nowMs} from={item.template.sourceWorkout ? credits[item.template.sourceWorkout]?.handle : undefined} onStart={startRoutine} onMenu={setMenuTarget} />
          )}
          keyExtractor={(item) => String(item.template.id)}
          contentContainerStyle={screenContent}
          ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
          refreshing={refreshing}
          onRefresh={onRefresh}
          ListHeaderComponent={
            <View>
              {/* Starting: the plan's next workout, and always an empty one. */}
              <Card elevation="raised">
                {next ? (
                  <View className="mb-1 flex-row items-center gap-3 border-b border-divider pb-3">
                    <Pressable
                      className="min-w-0 flex-1 active:opacity-70"
                      onPress={() => router.push(`/workout/${next.templateId}` as Href)}
                      accessibilityRole="button"
                      accessibilityLabel={nextRunning ? `${next.name}, in progress. Open the routine` : `Next in your plan: ${next.name}, ${nextDay}. Open it`}>
                      <Caption numberOfLines={1}>{nextRunning ? 'In progress' : `Next in your plan · ${nextDay}`}</Caption>
                      <Title className="mt-0.5" numberOfLines={1}>{next.name}</Title>
                    </Pressable>
                    <Button
                      size="sm"
                      leftIcon={<Icon icon={Play} size={14} color="primary-foreground" />}
                      onPress={nextRunning ? resumeActive : () => handleStart(next.templateId, next.name)}
                      disabled={starting}
                      accessibilityLabel={`${nextRunning ? 'Resume' : 'Start'} ${next.name}`}>
                      {nextRunning ? 'Resume' : 'Start'}
                    </Button>
                  </View>
                ) : null}
                <Pressable
                  onPress={startEmpty}
                  accessibilityRole="button"
                  accessibilityLabel="Start an empty workout"
                  className="min-h-11 flex-row items-center gap-3 active:opacity-70">
                  <Icon icon={Plus} size={18} color="foreground" />
                  <Body className="flex-1 font-medium text-foreground">Start an empty workout</Body>
                  <Icon icon={ChevronRight} size={16} color="muted-foreground" />
                </Pressable>
              </Card>

              <Section
                title={templates.data?.length ? `My routines · ${templates.data.length}` : 'My routines'}
                action={
                  <View className="flex-row items-center gap-5">
                    {(templates.data?.length ?? 0) > 1 ? (
                      <Pressable
                        onPress={() => setRoutineSort(routineSort === 'recent' ? 'name' : 'recent')}
                        accessibilityRole="button"
                        accessibilityLabel={`Sort routines, currently ${routineSort === 'recent' ? 'most recent' : 'A to Z'}`}
                        hitSlop={8}
                        className="flex-row items-center gap-1 active:opacity-70">
                        <Icon icon={ArrowUpDown} size={14} color="muted-foreground" />
                        <Caption className="font-medium">{routineSort === 'recent' ? 'Recent' : 'A–Z'}</Caption>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={openNewRoutine}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="New routine"
                      className="flex-row items-center gap-1 active:opacity-70">
                      <Icon icon={Plus} size={14} color="primary" />
                      <Caption className="font-medium text-primary-text">New</Caption>
                    </Pressable>
                  </View>
                }>
                {/* Search earns its space once the list is long enough to need it. */}
                {(templates.data?.length ?? 0) > ROUTINE_SEARCH_MIN || routineFiltering ? (
                  <View className="mb-3">
                    <SearchBar value={routineQuery} onChangeText={setRoutineQuery} placeholder="Search routines" />
                    {routineFiltering ? (
                      <Caption className="mt-2">{visibleRoutines.length} match{visibleRoutines.length === 1 ? '' : 'es'}</Caption>
                    ) : null}
                  </View>
                ) : null}
              </Section>
            </View>
          }
          ListEmptyComponent={
            templates.loading ? (
              <ListSkeleton count={3} />
            ) : templates.error ? (
              <ErrorState onRetry={templates.refetch} />
            ) : routineFiltering ? (
              <EmptyState mood="idle" act="search" icon={<Icon icon={Search} size={28} color="muted-foreground" />} title="No routines match" description="Try a different search." actionLabel="Clear" onAction={() => setRoutineQuery('')} />
            ) : (
              <EmptyState
                mood="idle"
                icon={<Icon icon={Dumbbell} size={28} color="muted-foreground" />}
                title="No routines yet"
                description="Pick a way to start:"
                steps={[
                  { label: 'Create a routine', hint: 'Pick exercises, sets and reps', onPress: openNewRoutine },
                  ...(aiPlans ? [{ label: 'Build a plan with AI', hint: 'It makes the routines for you', onPress: () => router.push('/plan-builder' as Href) }] : []),
                  { label: 'Import from Strong or Hevy', hint: 'Bring your workout history', onPress: () => router.push('/import' as Href) },
                ]}
              />
            )
          }
        />
      ) : null}

      {tab === 'exercises' ? (
        <ExerciseLibrary {...tabBarScrollProps()} contentContainerStyle={screenContent} />
      ) : null}

      {tab === 'programs' ? (
        <FlashList
          {...tabBarScrollProps()}
          data={programs.data ?? []}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: '/(app)/program/[id]', params: { id: String(item.id) } } as Href)}
              accessibilityRole="button"
              accessibilityLabel={`Open plan ${item.name}`}>
              <ProgramCard program={item} active={activePlan?.programId === item.id} />
            </Pressable>
          )}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={screenContent}
          ItemSeparatorComponent={() => <View className="h-3" />}
          refreshing={refreshing}
          onRefresh={onRefresh}
          ListHeaderComponent={
            <Section
              first
              className="mb-1"
              title="My plans"
              action={
                <Pressable
                  onPress={() => router.push('/program/edit/new' as Href)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="New plan"
                  className="flex-row items-center gap-1">
                  <Icon icon={Plus} size={14} color="primary" />
                  <Caption className="font-medium text-primary-text">New</Caption>
                </Pressable>
              }>
              <Caption className="mb-2">Weeks of your routines with a phase for each. The active plan drives Home.</Caption>
              {aiPlans ? (
                <Card className="mb-2">
                  <ListRow
                    icon={<Icon icon={AiMark} size={18} color="primary" />}
                    title="Build a plan with AI"
                    subtitle="Pick a length and goal; get weeks, routines and deloads"
                    onPress={() => router.push('/plan-builder' as Href)}
                  />
                </Card>
              ) : null}
            </Section>
          }
          ListEmptyComponent={
            programs.loading ? (
              <ListSkeleton count={2} />
            ) : programs.error ? (
              <ErrorState onRetry={programs.refetch} />
            ) : (
              <EmptyState
                mood="idle"
                title="No plans yet"
                description="A plan sets your weeks: which routine on which day, with lighter weeks built in."
                steps={[
                  ...(aiPlans ? [{ label: 'Build one with AI', hint: 'Pick a preset, review it, then save', onPress: () => router.push('/plan-builder' as Href) }] : []),
                  { label: 'Make one from your routines', hint: 'Choose a routine for each day', onPress: () => router.push('/program/edit/new' as Href) },
                ]}
              />
            )
          }
        />
      ) : null}

      <RoutineMenu
        target={menuTarget ? { id: menuTarget.template.id, name: menuTarget.template.name } : null}
        onClose={() => setMenuTarget(null)}
        onStart={(t) => handleStart(t.id, t.name)}
      />

      <ActiveSessionConflictDialog
        open={conflictOpen}
        session={session}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
        onCancel={() => setPendingStart(null)}
      />
    </SafeAreaView>
  );
}
