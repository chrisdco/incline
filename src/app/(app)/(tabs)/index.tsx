import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Play, Plus, ArrowRight, Dumbbell } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { greetingMood } from '@/contracts/visual/mascot';

import { Hero, Body, Caption } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { StatCard } from '@/components/common/stat-card';
import { WorkoutFeedCard } from '@/components/workout/workout-feed-card';
import { WorkoutLogActionsSheet } from '@/components/workout/workout-log-actions-sheet';
import { TemplatePickerSheet } from '@/components/workout/template-picker-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { CardSkeleton } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/states';
import { Section, SectionLabel } from '@/components/layout';
import { TodayCard } from '@/components/home/today-card';
import { HomeContextCard } from '@/components/home/home-context-card';
import { MonthlyReportPromo } from '@/components/home/monthly-report-promo';
import { useProfile, useSuggestedTemplate, useProgressStats, useWorkoutFeedLogs, useTodayProgramSlot, useActivePlanProgress } from '@/hooks/use-data';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useActiveSession } from '@/hooks/use-active-session';
import { AskNoteSource } from '@/components/ai/ask-note-source';
import { useHomeCoachingContext } from '@/hooks/use-home-coaching-context';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useSessionBarInset } from '@/hooks/use-tab-content-inset';
import { useHaptics } from '@/hooks/use-haptics';
import { startWorkout, discardWorkout, deleteWorkout, createTemplateFromWorkoutLog } from '@/db/queries';
import { setCachedSession } from '@/lib/query-keys';
import { formatVolume, formatFullDate } from '@/db/calc';
import { METRIC_ICONS } from '@/lib/metric-icons';
import { homeWeekCaption } from '@/lib/home-context';
import { ReadinessCheckIn } from '@/components/home/readiness-checkin';
import { healthSnapshotQuery } from '@/health/query';
import { healthStatusLine } from '@/health/readiness';
import { releaseSplash } from '@/lib/splash';
import { WhatsNewSheet } from '@/components/whats-new/whats-new-sheet';
import { BuildUpdateCard } from '@/components/home/build-update-card';
import { AskAboutLink } from '@/components/ai/ask-about-button';
import type { FeedWorkoutLog, MuscleGroup } from '@/db/types';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function FeedSeparator() {
  return <View className="h-3" />;
}

/** "Week 2 of 8 · 3 in a row" once the plan has progress; module-level for the React Compiler. */
const SHORT_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function planMeta(week: number, progress: { totalWeeks: number; streak: number; finished: boolean } | null | undefined, movedFrom: number | null): string {
  const moved = movedFrom !== null ? `Moved from ${SHORT_DAY[new Date(movedFrom).getDay()]} · ` : '';
  if (!progress) return `${moved}Week ${week}`;
  const head = progress.finished ? 'Plan complete' : `Week ${week} of ${progress.totalWeeks}`;
  return `${moved}${progress.streak > 1 ? `${head} · ${progress.streak} in a row` : head}`;
}

/** Footnote for the plan's state that Home can't act on itself (PLANS.md §4a). */
function planFootnote(slot: { startsOn: number | null; away: number; program: { name: string } } | null | undefined): string | undefined {
  if (!slot) return undefined;
  if (slot.startsOn !== null) {
    return `${slot.program.name} starts ${new Date(slot.startsOn).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  }
  if (slot.away >= 2) return `${slot.away} weeks away: open the plan to pick up or restart`;
  return undefined;
}

export default function HomeScreen() {
  const router = useRouter();
  const barInset = useSessionBarInset();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const { unit, weeklyWorkoutGoal, dismissedAnnouncementIds, dismissAnnouncement } = useSettings(useShallow((s) => ({ unit: s.unit, weeklyWorkoutGoal: s.weeklyWorkoutGoal, dismissedAnnouncementIds: s.dismissedAnnouncementIds, dismissAnnouncement: s.dismissAnnouncement })));
  const { data: profile, refetch: refetchProfile } = useProfile();
  const { data: suggested, loading: sugLoading } = useSuggestedTemplate();
  const { data: todaySlot, loading: todayLoading, refetch: refetchToday } = useTodayProgramSlot();
  const { data: planProgress } = useActivePlanProgress();
  const { data: stats, loading: statsLoading, refetch: refetchStats } = useProgressStats();
  const { session } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);
  const feed = useWorkoutFeedLogs();
  const refreshFeed = feed.refresh;
  const healthOn = useSettings((s) => s.healthConnectEnabled);
  const { data: health } = useQuery({ ...healthSnapshotQuery, enabled: healthOn });
  const { consistency, contextCards, narrationHeadline, readiness, onReadiness } = useHomeCoachingContext({
    stats,
    unit,
    weeklyWorkoutGoal,
    dismissedAnnouncementIds,
    onReadinessImpact: impact,
  });
  const [starting, setStarting] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingStart, setPendingStart] = useState<{ templateId: number | null; name: string } | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [menuLog, setMenuLog] = useState<FeedWorkoutLog | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [today] = useState(() => formatFullDate(Date.now()));
  const [refreshing, setRefreshing] = useState(false);

  // First paint with data, not skeletons: Home is where the splash hands off (src/lib/splash.ts).
  const firstDataReady = !sugLoading && !todayLoading && !statsLoading;
  useEffect(() => {
    if (firstDataReady) releaseSplash();
  }, [firstDataReady]);

  // Pull-to-refresh only: queries are invalidated by the tables they read,
  // so returning to the tab needs no manual refetch.
  const reloadHome = useCallback(async () => {
    refetchProfile();
    refetchStats();
    refetchToday();
    await refreshFeed();
  }, [refetchProfile, refetchStats, refetchToday, refreshFeed]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reloadHome();
    } catch (error) {
      setRefreshing(false);
      throw error;
    }
    setRefreshing(false);
  }, [reloadHome]);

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

  const beginTemplate = async (id: number, name: string) => {
    if (session) {
      setPendingStart({ templateId: id, name });
      setConflictOpen(true);
      return;
    }
    await doStart(id, name);
  };

  const quickStart = () => {
    setPickerOpen(true);
  };

  const handleTemplateStart = (templateId: number | null, name: string) => {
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
      try {
        await discardWorkout(session.id);
      } catch {
        toast({ title: 'Could not discard workout', variant: 'destructive' });
        return;
      }
      clear();
    }
    if (pendingStart) {
      await doStart(pendingStart.templateId, pendingStart.name);
    }
    setPendingStart(null);
  };

  const name = profile?.name?.trim() || 'Athlete';
  const hasData = (stats?.totalSessions ?? 0) > 0;
  const streak = stats?.streak ?? 0;
  const thisWeek = stats?.weeklyVolume?.[stats.weeklyVolume.length - 1];
  const weekSessions = consistency?.sessionsThisWeek ?? thisWeek?.sessions ?? 0;
  const weekVolume = thisWeek?.volume ?? 0;
  const weekInsightLine = homeWeekCaption(stats, unit);
  const goalLabel =
    weeklyWorkoutGoal > 0 && consistency
      ? `${consistency.sessionsThisWeek}/${weeklyWorkoutGoal}`
      : null;
  const suggestedMuscles = (suggested?.exercises ?? [])
    .map((e) => e.exercise?.primaryMuscle)
    .filter((m, i, arr): m is MuscleGroup => !!m && arr.indexOf(m) === i);

  const programWorkout = todaySlot && !todaySlot.isRestDay ? todaySlot.workout : null;
  const todayMuscles = programWorkout ? todaySlot?.muscles ?? [] : suggestedMuscles;
  // Skeleton only when there is nothing to show yet — refetches (e.g. back
  // from session) keep the rendered card instead of flashing a skeleton.
  const heroDataReady = todaySlot != null || suggested != null;
  const heroLoading = !heroDataReady && (sugLoading || todayLoading);

  const renderHeader = () => (
    <View className="px-4">
      <Caption>{greeting()} · {today}</Caption>
      {/* Tilt sits beside the greeting at the top size so it reads at a glance.
          One face per screen: on a rest day it sleeps on the Today card instead. */}
      <View className="mt-1 flex-row items-center gap-3">
        <Hero className="flex-1">Let&apos;s train, {name.split(' ')[0]}</Hero>
        {todaySlot?.isRestDay || todaySlot?.finished ? null : (
          <Mascot mood={greetingMood({ streakWeeks: streak, weekSessions, weeklyGoal: weeklyWorkoutGoal })} size={28} tappable />
        )}
      </View>
      {hasData && weekInsightLine ? (
        <Caption className="mt-2">{weekInsightLine}</Caption>
      ) : null}

      <View className="mt-4 gap-3">
        <BuildUpdateCard />
        {heroLoading ? (
          <CardSkeleton />
        ) : todaySlot?.finished ? (
          <TodayCard
            eyebrow={`Plan complete · ${todaySlot.program.name}`}
            title={planProgress ? `${planProgress.done} of ${planProgress.scheduled} sessions done` : 'You finished the plan'}
            titleAccessory={<Mascot mood="excited" size={24} />}
            meta="Run it again, or pick your next plan."
            actionLabel="Open plan"
            actionVariant="outline"
            onAction={() => router.push(`/program/${todaySlot.program.id}` as Href)}
            disabled={starting}
          />
        ) : programWorkout ? (
          <TodayCard
            eyebrow={`Today · ${todaySlot!.program.name}`}
            trailing={programWorkout.estimatedMinutes ? `${programWorkout.estimatedMinutes} min` : null}
            title={programWorkout.templateName ?? 'Workout'}
            meta={planMeta(todaySlot!.week, planProgress, todaySlot!.movedFrom)}
            footnote={planFootnote(todaySlot)}
            muscles={todayMuscles}
            onPreview={() => router.push(`/workout/${programWorkout.templateId}`)}
            onAction={() =>
              beginTemplate(programWorkout.templateId, programWorkout.templateName ?? todaySlot!.program.name)
            }
            disabled={starting}
          />
        ) : todaySlot?.isRestDay ? (
          <TodayCard
            eyebrow={`Today · ${todaySlot.program.name}`}
            title="Rest day"
            titleAccessory={<Mascot mood="sleep" size={24} />}
            meta="No session scheduled. Start something else when you're ready."
            footnote={planFootnote(todaySlot)}
            actionLabel="Quick start"
            actionVariant="outline"
            actionIcon={<Icon icon={Plus} size={16} color="primary" />}
            onAction={quickStart}
            disabled={starting}
          />
        ) : suggested ? (
          <TodayCard
            eyebrow="Today's workout"
            trailing={`${suggested.estimatedMinutes} min`}
            title={suggested.name}
            meta={suggested.description}
            muscles={suggestedMuscles}
            onPreview={() => router.push(`/workout/${suggested.id}`)}
            onAction={() => beginTemplate(suggested.id, suggested.name)}
            disabled={starting}
            footnote={planFootnote(todaySlot) ?? 'Suggested from your recent training'}
          />
        ) : null}

        {hasData && !todaySlot?.isRestDay ? (
          <Button
            variant="outline"
            leftIcon={<Icon icon={Plus} size={16} color="foreground" />}
            onPress={quickStart}
            disabled={starting}>
            Quick start
          </Button>
        ) : null}
      </View>

      <View className="mt-4">
        <ReadinessCheckIn value={readiness} suggestion={health?.suggestion} status={health ? healthStatusLine(health) : null} onChange={(level) => { void onReadiness(level); }} />
      </View>

      {/* Announcements sit under today's plan: the screen leads with the task (SYSTEM.md §3.1). */}
      {contextCards.length > 0 ? (
        <View className="mt-6 gap-3">
          {contextCards.map((card, i) =>
            card.kind === 'report_month' ? (
              <MonthlyReportPromo
                key={card.id}
                card={card}
                index={i}
                onDismiss={card.dismissKey ? dismissAnnouncement : undefined}
              />
            ) : (
              <HomeContextCard
                key={card.id}
                card={card}
                index={i}
                onDismiss={card.dismissKey ? dismissAnnouncement : undefined}
              />
            ),
          )}
          {narrationHeadline ? (
            <Caption className="text-muted-foreground">{narrationHeadline}</Caption>
          ) : null}
        </View>
      ) : null}


      {hasData ? (
        <Section
          title="This week"
          action={<AskAboutLink about={{ kind: 'insight', label: `This week: ${weekSessions} sessions, ${streak}w streak` }} question="How is my week going?" />}>
        <View className="flex-row gap-3">
          <StatCard label="Sessions" value={goalLabel ?? weekSessions} icon={<Icon icon={METRIC_ICONS.sessions} size={16} color="muted-foreground" />} />
          <StatCard
            label="Volume"
            value={formatVolume(weekVolume, unit)}
            icon={<Icon icon={METRIC_ICONS.volume} size={16} color="info" />}
          />
          <StatCard label="Streak" value={`${streak}w`} icon={<Icon icon={METRIC_ICONS.streak} size={16} color="warning" />} />
        </View>
        </Section>
      ) : statsLoading ? (
        <View className="mt-6"><CardSkeleton /></View>
      ) : (
        <View className="mt-6">
          <Card className="items-center p-6">
            <View className="h-14 w-14 items-center justify-center rounded-3xl bg-muted">
              <Icon icon={Dumbbell} size={26} color="muted-foreground" />
            </View>
            <Body className="mt-4 text-center font-semibold text-foreground">No workouts yet</Body>
            <Caption className="mt-1 text-center">
              Finish your first session and your history, streaks, and progress will all show up here.
            </Caption>
            <View className="mt-5 w-full gap-2">
              <Button
                leftIcon={<Icon icon={Plus} size={16} color="primary-foreground" />}
                onPress={() => setPickerOpen(true)}
                disabled={starting}>
                Choose a routine
              </Button>
              <Button
                variant="outline"
                leftIcon={<Icon icon={Play} size={16} color="primary" />}
                onPress={() => handleTemplateStart(null, 'Quick Workout')}
                disabled={starting}>
                Start empty workout
              </Button>
            </View>
            <View className="mt-6 w-full border-t border-border pt-4">
              <Caption className="text-center font-medium text-foreground">How it works</Caption>
              <View className="mt-3 flex-row items-center justify-center gap-4">
                <View className="items-center gap-1">
                  <Icon icon={METRIC_ICONS.sets} size={18} color="muted-foreground" />
                  <Caption>Log your sets</Caption>
                </View>
                <Icon icon={ArrowRight} size={14} color="muted-foreground" />
                <View className="items-center gap-1">
                  <Icon icon={METRIC_ICONS.volume} size={18} color="muted-foreground" />
                  <Caption>Track progress</Caption>
                </View>
                <Icon icon={ArrowRight} size={14} color="muted-foreground" />
                <View className="items-center gap-1">
                  <Icon icon={METRIC_ICONS.streak} size={18} color="muted-foreground" />
                  <Caption>Build streaks</Caption>
                </View>
              </View>
            </View>
          </Card>
        </View>
      )}

      {hasData && feed.items.length > 0 ? (
        <SectionLabel className="mt-6">Recent workouts</SectionLabel>
      ) : null}
    </View>
  );

  const renderItem = ({ item }: { item: FeedWorkoutLog }) => (
    <WorkoutFeedCard
      log={item}
      unit={unit}
      profileName={name}
      avatarUrl={profile?.avatarUrl}
      onMenuPress={() => setMenuLog(item)}
    />
  );

  const keyExtractor = useCallback((item: FeedWorkoutLog) => String(item.id), []);

  const onEndReached = useCallback(() => {
    if (feed.hasMore && !feed.loading) feed.loadMore();
  }, [feed]);

  const onSaveAsRoutine = async () => {
    if (!menuLog || savingTemplate) return;
    const logId = menuLog.id;
    setSavingTemplate(true);
    setMenuLog(null);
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

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <AskNoteSource enabled={!session} />
      <FlatList
        {...tabBarScrollProps()}
        data={feed.items}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={
          feed.error && feed.items.length === 0 ? (
            <View className="mt-8 px-4">
              <ErrorState
                title="Couldn’t load your workouts"
                description={feed.error.message || undefined}
                onRetry={() => void feed.refresh()}
              />
            </View>
          ) : feed.loading ? (
            <View className="mt-8 px-4"><CardSkeleton /></View>
          ) : undefined
        }
        ListFooterComponent={feed.loading && feed.items.length > 0 ? <View className="px-4 py-4"><CardSkeleton /></View> : undefined}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentContainerStyle={{ paddingTop: 24, paddingBottom: 32 + barInset }}
        ItemSeparatorComponent={FeedSeparator}
        showsVerticalScrollIndicator={false}
      />

      <TemplatePickerSheet open={pickerOpen} onOpenChange={setPickerOpen} onStart={handleTemplateStart} />

      <ActiveSessionConflictDialog
        open={conflictOpen}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
        onCancel={() => setPendingStart(null)}
      />

      <WorkoutLogActionsSheet
        open={menuLog !== null}
        onOpenChange={(open) => { if (!open) setMenuLog(null); }}
        title={menuLog?.name ?? ''}
        canSaveAsRoutine={!savingTemplate}
        onEdit={() => {
          if (!menuLog) return;
          router.push({ pathname: '/edit-workout/[id]', params: { id: String(menuLog.id) } } as Href);
        }}
        onSaveAsRoutine={onSaveAsRoutine}
        onDelete={() => {
          if (!menuLog) return;
          setDeleteId(menuLog.id);
          setMenuLog(null);
        }}
      />

      <Dialog
        open={deleteId !== null}
        onOpenChange={(open) => { if (!open) setDeleteId(null); }}
        title="Delete workout?"
        description="This workout will be permanently removed from your history."
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onPress={async () => {
              if (deleteId !== null) {
                await deleteWorkout(deleteId);
                feed.refresh();
                setDeleteId(null);
                toast({ title: 'Workout deleted', variant: 'info' });
              }
            }}>Delete</Button>
          </>
        }
      />
      <WhatsNewSheet />
    </SafeAreaView>
  );
}
