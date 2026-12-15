import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Dumbbell, Plus, Search, ClipboardList, Play, Pencil, Trash2, Copy, ArrowUpDown } from 'lucide-react-native';
import { AiMark } from '@/components/ai/ai-mark';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { SearchBar } from '@/components/common/search-bar';
import { ListRow, Section } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/common/segmented-control';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ListSkeleton } from '@/components/common/skeleton';
import { WorkoutCard } from '@/components/workout/workout-card';
import { ProgramCard } from '@/components/workout/program-card';
import { HeroGlow } from '@/components/common/hero-glow';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { useActivePlanOverview, useTemplateSummaries, usePrograms } from '@/hooks/use-data';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useActiveSession } from '@/hooks/use-active-session';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { startWorkout, discardWorkout, deleteTemplate, duplicateTemplate } from '@/db/queries';
import { useFeature } from '@/lib/access';
import { setCachedSession } from '@/lib/query-keys';
import { useSettings } from '@/store/settings-store';
import { usePrimaryHex } from '@/lib/theme';
import { isAuroraAccent } from '@/lib/accent-themes';
import type { TemplateSummary } from '@/db/queries';
import { SCREEN_HEADER } from '@/lib/layout';
import { useTabScreenContent } from '@/hooks/use-tab-content-inset';
import { filterRoutineSummaries, sortRoutineSummaries, type RoutineSort } from '@/lib/exercise-filters';

type Tab = 'routines' | 'programs';

const ROUTINE_SEARCH_MIN = 5;

export default function WorkoutsScreen() {
  const [tab, setTab] = useState<Tab>('routines');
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
  const [deleteTarget, setDeleteTarget] = useState<TemplateSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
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
      await discardWorkout(session.id);
      clear();
    }
    if (pendingStart) {
      await doStart(pendingStart.templateId, pendingStart.name);
    }
    setPendingStart(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTemplate(deleteTarget.template.id);
      impact();
      toast({ title: 'Routine deleted', variant: 'info' });
      templates.refetch();
    } catch {
      toast({ title: 'Could not delete routine', variant: 'destructive' });
    }
    setDeleting(false);
    setDeleteTarget(null);
    setMenuTarget(null);
  };

  const handleDuplicate = async () => {
    if (!menuTarget) return;
    const source = menuTarget;
    setMenuTarget(null);
    try {
      const newId = await duplicateTemplate(source.template.id);
      impact();
      toast({ title: 'Routine duplicated', variant: 'success' });
      templates.refetch();
      router.push({ pathname: '/(app)/template/[id]', params: { id: String(newId) } } as Href);
    } catch {
      toast({ title: 'Could not duplicate routine', variant: 'destructive' });
    }
  };

  const openNewRoutine = () => router.push({ pathname: '/(app)/template/[id]', params: { id: 'new' } } as Href);

  // In-memory search + sort: routine lists are tiny (dozens). If that ever
  // reaches the hundreds, move this into SQL LIKE + ORDER BY (see
  // exercise-filters.ts) instead of growing the JS path.
  const visibleRoutines = sortRoutineSummaries(
    filterRoutineSummaries(templates.data ?? [], routineQuery),
    routineSort,
  );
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
          ]}
        />
      </View>

      {tab === 'routines' ? (
        <FlashList
          {...tabBarScrollProps()}
          data={visibleRoutines}
          renderItem={({ item }) => (
            <WorkoutCard
              id={item.template.id}
              name={item.template.name}
              description={item.template.description}
              difficulty={item.template.difficulty}
              estimatedMinutes={item.template.estimatedMinutes}
              exerciseCount={item.exerciseCount}
              muscleFocus={item.muscleFocus}
              exerciseNames={item.exerciseNames}
              onStart={() => handleStart(item.template.id, item.template.name)}
              onMenuPress={() => setMenuTarget(item)}
            />
          )}
          keyExtractor={(item) => String(item.template.id)}
          contentContainerStyle={screenContent}
          ItemSeparatorComponent={() => <View className="h-3" />}
          refreshing={refreshing}
          onRefresh={onRefresh}
          ListHeaderComponent={
            <View className="mb-3">
              {/* Start first: the tab's job is "pick something and go".
                  Building and browsing are the secondary pair under it. */}
              <Button
                size="lg"
                leftIcon={<Icon icon={Play} size={18} color="primary-foreground" />}
                onPress={() => handleStart(null, 'Empty Workout')}
                disabled={starting}>
                Start empty workout
              </Button>
              <View className="mt-3 flex-row gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  leftIcon={<Icon icon={ClipboardList} size={16} color="primary" />}
                  onPress={openNewRoutine}>
                  New routine
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  leftIcon={<Icon icon={Search} size={16} color="primary" />}
                  onPress={() => router.push('/(app)/exercises')}>
                  Exercises
                </Button>
              </View>

              <Section
                title={templates.data?.length ? `My routines · ${templates.data.length}` : 'My routines'}
                action={
                  (templates.data?.length ?? 0) > 1 ? (
                    <Pressable
                      onPress={() => setRoutineSort(routineSort === 'recent' ? 'name' : 'recent')}
                      accessibilityRole="button"
                      accessibilityLabel={`Sort routines, currently ${routineSort === 'recent' ? 'most recent' : 'A to Z'}`}
                      hitSlop={8}
                      className="flex-row items-center gap-1">
                      <Icon icon={ArrowUpDown} size={14} color="primary" />
                      <Caption className="font-medium text-primary-text">{routineSort === 'recent' ? 'Recent' : 'A–Z'}</Caption>
                    </Pressable>
                  ) : null
                }>
                {/* Search earns its space once the list is long enough to need it. */}
                {(templates.data?.length ?? 0) > ROUTINE_SEARCH_MIN || routineFiltering ? (
                  <View className="mb-3">
                    <SearchBar value={routineQuery} onChangeText={setRoutineQuery} placeholder="Search routines" />
                    {routineFiltering ? (
                      <Caption className="mt-2 px-1">{visibleRoutines.length} match{visibleRoutines.length === 1 ? '' : 'es'}</Caption>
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
              <Caption className="mb-2 px-1">Weeks of your routines with a phase for each. The active plan drives Home.</Caption>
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

      <Sheet
        open={menuTarget !== null}
        onOpenChange={(open) => { if (!open) setMenuTarget(null); }}
        title={menuTarget?.template.name ?? ''}
        mode="fit">
        <View className="gap-1">
          <Pressable
            onPress={() => {
              if (menuTarget) handleStart(menuTarget.template.id, menuTarget.template.name);
              setMenuTarget(null);
            }}
            className="flex-row items-center gap-3 rounded-xl p-3"
            accessibilityRole="button"
            android_ripple={{ color: 'rgba(0,0,0,0.04)' }}>
            <Icon icon={Play} size={18} color="primary" />
            <Body className="text-foreground">Start routine</Body>
          </Pressable>
          <Pressable
            onPress={() => {
              if (menuTarget) router.push({ pathname: '/(app)/template/[id]', params: { id: String(menuTarget.template.id) } } as Href);
              setMenuTarget(null);
            }}
            className="flex-row items-center gap-3 rounded-xl p-3"
            accessibilityRole="button"
            android_ripple={{ color: 'rgba(0,0,0,0.04)' }}>
            <Icon icon={Pencil} size={18} color="muted-foreground" />
            <Body className="text-foreground">Edit routine</Body>
          </Pressable>
          <Pressable
            onPress={handleDuplicate}
            className="flex-row items-center gap-3 rounded-xl p-3"
            accessibilityRole="button"
            android_ripple={{ color: 'rgba(0,0,0,0.04)' }}>
            <Icon icon={Copy} size={18} color="muted-foreground" />
            <Body className="text-foreground">Duplicate routine</Body>
          </Pressable>
          <Pressable
            onPress={() => {
              setDeleteTarget(menuTarget);
              setMenuTarget(null);
            }}
            className="flex-row items-center gap-3 rounded-xl p-3"
            accessibilityRole="button"
            android_ripple={{ color: 'rgba(0,0,0,0.04)' }}>
            <Icon icon={Trash2} size={18} color="destructive" />
            <Body className="text-destructive">Delete routine</Body>
          </Pressable>
        </View>
      </Sheet>

      <ActiveSessionConflictDialog
        open={conflictOpen}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
        onCancel={() => setPendingStart(null)}
      />

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete routine?"
        description={`"${deleteTarget?.template.name ?? ''}" will be permanently deleted. Past workouts keep their history.`}
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" onPress={confirmDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
