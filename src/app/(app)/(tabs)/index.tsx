import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Dumbbell } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { workoutSentence } from '@/contracts/templates/last-done';
import { greetingMood } from '@/contracts/visual/mascot';
import { MUSCLE_LABELS } from '@/lib/labels';

import { Hero, Caption } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { WorkoutLogActionsSheet } from '@/components/workout/workout-log-actions-sheet';
import { TemplatePickerSheet } from '@/components/workout/template-picker-sheet';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { CardSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { SectionLabel } from '@/components/layout';
import { TodayCard } from '@/components/home/today-card';
import { HomeContextCard } from '@/components/home/home-context-card';
import { MonthlyReportPromo } from '@/components/home/monthly-report-promo';
import { restDayCopy } from '@/contracts/plans/next-workout';
import { useMyPhotos } from '@/lib/profile-media';
import { useProfile, useSuggestedTemplate, useProgressStats, useWorkoutFeedLogs, useTodayProgramSlot, useActivePlanProgress, useLighterLifts, useTemplateSummaries } from '@/hooks/use-data';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useActiveSession } from '@/hooks/use-active-session';
import { AskNoteSource } from '@/components/ai/ask-note-source';
import { useHomeCoachingContext } from '@/hooks/use-home-coaching-context';
import { useSettings } from '@/store/settings-store';
import { WeekLine } from '@/components/home/week-strip';
import { WorkoutFeedCard } from '@/components/workout/workout-feed-card';
import { useShallow } from 'zustand/react/shallow';
import { useActiveWorkout } from '@/store/active-workout-store';
import { useToast } from '@/components/ui/toast';
import { useSessionBarInset } from '@/hooks/use-tab-content-inset';
import { useNowMs } from '@/hooks/use-day-clock';
import { useHaptics } from '@/hooks/use-haptics';
import { useOpenSuggestions, useSuggestionsFresh } from '@/lib/coach-suggestions';
import { startWorkout, deleteWorkout, createTemplateFromWorkoutLog } from '@/db/queries';
import { discardOpenWorkout } from '@/lib/discard-open-workout';
import { writeOrSay } from '@/lib/write-or-say';
import { setCachedSession } from '@/lib/query-keys';
import { formatFullDate } from '@/db/calc';
import { FeedHeader, FeedStatus, homeRowKey, useHomeFeed, type HomeRow } from '@/components/home/friends-feed';
import { SharedWorkoutCard } from '@/components/social/shared-workout-card';
import { CoachRow, CoachRows } from '@/components/home/coach-rows';
import { CardLink, LighterNudge, LighterToday } from '@/components/home/go-lighter';
import { usePlanShiftActions } from '@/components/program/plan-shift-actions';
import { track } from '@/lib/telemetry/track';
import { healthSnapshotQuery } from '@/health/query';
import { releaseSplash } from '@/lib/splash';
import { WhatsNewSheet } from '@/components/whats-new/whats-new-sheet';
import { BuildUpdateCard } from '@/components/home/build-update-card';
import { AskAboutLink } from '@/components/ai/ask-about-button';
import type { FeedWorkoutLog, MuscleGroup } from '@/db/types';

function greeting(now: number) {
  const h = new Date(now).getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function FeedSeparator() {
  return <View className="h-3" />;
}

/** "Week 2 of 8 · 3 in a row" once the plan has progress; module-level for the React Compiler. */
const SHORT_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function planMeta(week: number, progress: { totalWeeks: number; streak: number; finished: boolean } | null | undefined, movedFrom: number | null, showStreaks: boolean): string {
  const moved = movedFrom !== null ? `Moved from ${SHORT_DAY[new Date(movedFrom).getDay()]} · ` : '';
  if (!progress) return `${moved}Week ${week}`;
  const head = progress.finished ? 'Plan complete' : `Week ${week} of ${progress.totalWeeks}`;
  return `${moved}${showStreaks && progress.streak > 1 ? `${head} · ${progress.streak} in a row` : head}`;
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
  const { unit, weeklyWorkoutGoal, weekStartsOn, dismissedAnnouncementIds, dismissAnnouncement } = useSettings(useShallow((s) => ({ unit: s.unit, weeklyWorkoutGoal: s.weeklyWorkoutGoal, weekStartsOn: s.weekStartsOn, dismissedAnnouncementIds: s.dismissedAnnouncementIds, dismissAnnouncement: s.dismissAnnouncement })));
  const { data: profile, refetch: refetchProfile } = useProfile();
  const myPhotos = useMyPhotos(profile);
  const { data: suggested, loading: sugLoading } = useSuggestedTemplate();
  const { data: routines } = useTemplateSummaries();
  const { data: todaySlot, loading: todayLoading, refetch: refetchToday } = useTodayProgramSlot();
  const { data: planProgress } = useActivePlanProgress();
  const { data: stats, loading: statsLoading, refetch: refetchStats } = useProgressStats();
  const { session } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);
  const feed = useWorkoutFeedLogs();
  const planActions = usePlanShiftActions();
  const refreshFeed = feed.refresh;
  const homeFeed = useHomeFeed(feed);
  useSuggestionsFresh();
  const { data: coachSuggestions } = useOpenSuggestions();
  const refreshFriends = homeFeed.refresh;
  const showStreaks = useSettings((s) => s.showStreaks);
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
  // Same one-shot clock as the date line (the tab remounts on resume).
  const nowMs = useNowMs();
  const today = formatFullDate(nowMs);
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
    // A slow connection doesn't hold the spinner: my own list is on the phone.
    await Promise.all([refreshFeed(), Promise.race([refreshFriends(), new Promise((r) => setTimeout(r, 8000))])]);
  }, [refetchProfile, refetchStats, refetchToday, refreshFeed, refreshFriends]);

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
        await discardOpenWorkout(session.id);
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
  const showEmpty = !hasData && !statsLoading;
  const streak = showStreaks ? stats?.streak ?? 0 : 0;
  const thisWeek = stats?.weeklyVolume?.[stats.weeklyVolume.length - 1];
  const weekSessions = consistency?.sessionsThisWeek ?? thisWeek?.sessions ?? 0;
  const suggestedMuscles = (suggested?.exercises ?? [])
    .map((e) => e.exercise?.primaryMuscle)
    .filter((m, i, arr): m is MuscleGroup => !!m && arr.indexOf(m) === i);

  const programWorkout = todaySlot && !todaySlot.isRestDay ? todaySlot.workout : null;
  // Going lighter is about today's workout: no workout on the card, nothing to offer.
  const cardTemplateId = todaySlot?.finished || todaySlot?.isRestDay ? null : programWorkout?.templateId ?? suggested?.id ?? null;
  const tired = readiness === 'tired';
  const halfSets = programWorkout && todaySlot?.sessionKey ? todaySlot.light : null;
  const lighterLifts = useLighterLifts(tired ? cardTemplateId : null);
  const goLighter = (from: 'link' | 'health') => {
    track('go_lighter', { action: 'on', from });
    void onReadiness('tired');
  };
  const undoLighter = () => {
    track('go_lighter', { action: 'off', from: 'card' });
    if (tired) void onReadiness(null);
    if (halfSets && todaySlot?.sessionKey) planActions.light([todaySlot.sessionKey], false, null);
  };
  const lighter = tired || halfSets ? (
    <LighterToday
      lifts={tired ? lighterLifts.data : null}
      halfSets={session ? null : halfSets}
      onHalfSets={(on) => planActions.light([todaySlot!.sessionKey!], on, null)}
      onUndo={session ? null : undoLighter}
    />
  ) : null;
  const badNight = hasData && !session && !lighter && health?.suggestion?.level === 'tired' ? (
    <LighterNudge signals={health.suggestion.signals.map((s) => s.text)} onPress={() => goLighter('health')} />
  ) : null;
  // What a coach suggests for today's workout sits on its card; anything else under it.
  const forToday = cardTemplateId === null ? undefined : coachSuggestions?.find((s) => s.templateId === cardTemplateId);
  const coachRow = forToday ? <CoachRow suggestion={forToday} today className="mt-3 border-t border-divider pt-2" /> : null;
  const upNext = todaySlot?.upcoming[0];
  const restCopy = restDayCopy(
    !!todaySlot?.doneToday,
    upNext
      ? {
          name: upNext.name,
          inDays: Math.max(1, Math.round((upNext.at - new Date(nowMs).setHours(0, 0, 0, 0)) / 86_400_000)),
          weekday: new Date(upNext.at).toLocaleDateString(undefined, { weekday: 'long' }),
        }
      : null,
  );
  const todayMuscles = programWorkout ? todaySlot?.muscles ?? [] : suggestedMuscles;
  // The same facts as the Workouts row: your usual time once you've done it.
  // With half the sets the usual time is wrong, so it is left out.
  const sentenceFor = (templateId: number, estimate: number | null | undefined, half = false) => {
    const known = routines?.find((r) => r.template.id === templateId);
    return workoutSentence({
      muscles: todayMuscles.map((m) => MUSCLE_LABELS[m]),
      minutes: half ? null : known?.typical?.minutes ?? estimate ?? null,
      lastDoneAt: known?.lastDoneAt ?? null,
      now: nowMs,
    });
  };
  // Skeleton only when there is nothing to show yet — refetches (e.g. back
  // from session) keep the rendered card instead of flashing a skeleton.
  const heroDataReady = todaySlot != null || suggested != null;
  const heroLoading = !heroDataReady && (sugLoading || todayLoading);

  // The week line already says the weekly goal; its card would repeat it.
  const homeCards = contextCards.filter((c) => c.kind !== 'weekly_goal');

  const renderHeader = () => (
    <View className="px-4">
      <Caption>{greeting(nowMs)} · {today}</Caption>
      {/* Tilt sits beside the greeting at the top size so it reads at a glance.
          One face per screen: on a rest day it sleeps on the Today card instead,
          and before the first workout it sits on the empty state below. */}
      <View className="mt-1 flex-row items-center gap-3">
        <Hero className="flex-1 text-2xl">Let&apos;s train, {name.split(' ')[0]}</Hero>
        {todaySlot?.isRestDay || todaySlot?.finished || showEmpty ? null : (
          <Mascot mood={greetingMood({ streakWeeks: streak, weekSessions, weeklyGoal: weeklyWorkoutGoal })} size={28} tappable />
        )}
      </View>
      {hasData ? (
        <View className="mt-1">
          <WeekLine
            trainedAt={feed.items.filter((w) => w.isComplete).map((w) => w.startedAt)}
            weekStartsOn={weekStartsOn}
            goal={weeklyWorkoutGoal}
            streakWeeks={streak}
            now={nowMs}
            action={<AskAboutLink about={{ kind: 'insight', label: `This week: ${weekSessions} sessions${showStreaks ? `, ${streak}w streak` : ''}` }} question="How is my week going?" />}
          />
        </View>
      ) : null}

      <View className="mt-4 gap-3">
        <BuildUpdateCard />
        {heroLoading ? (
          <CardSkeleton />
        ) : todaySlot?.finished ? (
          <TodayCard
            eyebrow={`Plan complete · ${todaySlot.program.name}`}
            title={planProgress ? `${planProgress.done} of ${planProgress.scheduled} sessions done` : 'You finished the plan'}
            titleAccessory={<Mascot mood="excited" act="cheer" size={24} />}
            meta="Run it again, or pick your next plan."
            actionLabel="Open plan"
            actionVariant="outline"
            onAction={() => router.push(`/program/${todaySlot.program.id}` as Href)}
            disabled={starting}
          />
        ) : programWorkout ? (
          <TodayCard
            eyebrow={`Today · ${todaySlot!.program.name}`}
            title={programWorkout.templateName ?? 'Workout'}
            sentence={sentenceFor(programWorkout.templateId, programWorkout.estimatedMinutes, halfSets === true)}
            meta={planMeta(todaySlot!.week, planProgress, todaySlot!.movedFrom, showStreaks)}
            footnote={planFootnote(todaySlot)}
            muscles={todayMuscles}
            onPreview={() => router.push(`/workout/${programWorkout.templateId}`)}
            onAction={() =>
              beginTemplate(programWorkout.templateId, programWorkout.templateName ?? todaySlot!.program.name)
            }
            disabled={starting}
            below={badNight}>
            {coachRow}
            {lighter}
          </TodayCard>
        ) : todaySlot?.isRestDay ? (
          <TodayCard
            eyebrow={`Today · ${todaySlot.program.name}`}
            title={restCopy.title}
            titleAccessory={<Mascot mood="sleep" size={24} />}
            meta={restCopy.line}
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
            title={suggested.name}
            sentence={sentenceFor(suggested.id, suggested.estimatedMinutes)}
            meta={suggested.description}
            muscles={suggestedMuscles}
            onPreview={() => router.push(`/workout/${suggested.id}`)}
            onAction={() => beginTemplate(suggested.id, suggested.name)}
            disabled={starting}
            footnote={planFootnote(todaySlot) ?? 'Suggested from your recent training'}
            below={badNight}>
            {coachRow}
            {lighter}
          </TodayCard>
        ) : null}

        {hasData && !todaySlot?.isRestDay ? (
          <View className="-my-2 flex-row justify-between">
            <CardLink label="Something else" onPress={quickStart} disabled={starting} />
            {cardTemplateId !== null && !session && !lighter && !badNight ? <CardLink label="Tired? Go lighter" onPress={() => goLighter('link')} /> : null}
          </View>
        ) : null}
        <CoachRows suggestions={coachSuggestions ?? []} onCard={forToday} />
      </View>

      {/* Announcements sit under today's plan: the screen leads with the task (SYSTEM.md §3.1). */}
      {homeCards.length > 0 ? (
        <View className="mt-6 gap-3">
          {homeCards.map((card, i) =>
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


      {hasData ? null : statsLoading ? (
        <View className="mt-6"><CardSkeleton /></View>
      ) : (
        <View className="mt-6">
          <EmptyState
            mood="idle"
            className="px-0 py-8"
            icon={<Icon icon={Dumbbell} size={28} color="muted-foreground" />}
            title="No workouts yet"
            description="Finish your first session and your history and progress show up here."
            steps={[
              { label: 'Start an empty workout', hint: 'Add exercises as you go', onPress: () => { if (!starting) handleTemplateStart(null, 'Quick Workout'); } },
              { label: 'Choose a routine', hint: 'Start from one you have', onPress: () => setPickerOpen(true) },
              { label: 'Import from Strong or Hevy', hint: 'Bring your workout history', onPress: () => router.push('/import' as Href) },
            ]}
          />
        </View>
      )}

      {(hasData && feed.items.length > 0) || homeFeed.mixed ? (
        <>
          <SectionLabel className="mt-6">Recent workouts</SectionLabel>
          <FeedHeader feed={homeFeed} />
        </>
      ) : null}
    </View>
  );

  const renderItem = ({ item: { from, item } }: { item: HomeRow }) => from === 'theirs' ? (
    <SharedWorkoutCard workout={item} unit={unit} showPerson />
  ) : (
    <WorkoutFeedCard
      log={item}
      you={homeFeed.mixed}
      counts={item.uuid ? homeFeed.counts[item.uuid] : undefined}
      unit={unit}
      profileName={profile?.name?.trim() || 'Athlete'}
      avatarUrl={myPhotos.avatar.uri}
      onMenuPress={() => setMenuLog(item)}
    />
  );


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
        data={homeFeed.rows}
        renderItem={renderItem}
        keyExtractor={homeRowKey}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={
          homeFeed.view === 'following' ? undefined : feed.error && feed.items.length === 0 ? (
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
        ListFooterComponent={
          <>
            <FeedStatus feed={homeFeed} />
            {homeFeed.view !== 'following' && feed.loading && feed.items.length > 0 ? <View className="px-4 py-4"><CardSkeleton /></View> : null}
          </>
        }
        onEndReached={homeFeed.loadMore}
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
        session={session}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={startNewAndDiscard}
        onCancel={() => setPendingStart(null)}
      />

      <WorkoutLogActionsSheet
        open={menuLog !== null}
        onOpenChange={(open) => { if (!open) setMenuLog(null); }}
        title={menuLog?.name ?? ''}
        log={menuLog}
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
              if (deleteId === null) return;
              if (!(await writeOrSay(toast, 'Could not delete workout', 'home.delete-workout', () => deleteWorkout(deleteId)))) return;
              feed.refresh();
              setDeleteId(null);
              toast({ title: 'Workout deleted', variant: 'info' });
            }}>Delete</Button>
          </>
        }
      />
      <WhatsNewSheet />
    </SafeAreaView>
  );
}
