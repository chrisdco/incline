import { useCallback, useEffect, useState } from 'react';
import { PlanSuggestions } from '@/components/program/plan-suggestions';
import { PlanReportSection } from '@/components/program/plan-report';
import { ScrollView, View } from 'react-native';
import { useFeature } from '@/lib/access';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronRight, Pencil, RotateCcw } from 'lucide-react-native';
import { KeyLiftsSection } from '@/components/program/key-lifts';
import { PlanBodySection } from '@/components/program/plan-body';
import { PLAN_GOAL_COPY } from '@/contracts/plans/plan-goal';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption, Text } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { IconButton } from '@/components/ui/icon-button';
import { Tappable } from '@/components/ui/tappable';
import { ReportProblem } from '@/components/messages/report-problem';
import { Button } from '@/components/ui/button';
import { ListSkeleton } from '@/components/common/skeleton';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { PlanProgressCard } from '@/components/program/plan-progress-card';
import { PlanOverviewView, phaseLine } from '@/components/program/plan-overview';
import { PlanStartSheet } from '@/components/program/plan-start-sheet';
import { PlanAsk } from '@/components/ai/plan-ask';
import { useActivePlanOverview, useActivePlanProgress } from '@/hooks/use-data';
import { PHASE_COPY, planPhases, scheduleBlocks } from '@/contracts/plans/plan-overview';
import { useToast } from '@/components/ui/toast';
import { useHaptics } from '@/hooks/use-haptics';
import { useActiveSession } from '@/hooks/use-active-session';
import { useActiveWorkout } from '@/store/active-workout-store';
import {
  getProgram,
  getActiveProgramState,
  setActiveProgram,
  restoreActiveProgram,
  clearActiveProgram,
  startWorkout,
  weekdayMon1,
} from '@/db/queries';
import { discardOpenWorkout } from '@/lib/discard-open-workout';
import { writeOrSay } from '@/lib/write-or-say';
import { setCachedSession, TABLES } from '@/lib/query-keys';
import { RecordUnavailable } from '@/components/common/record-unavailable';
import { SCREEN_CONTENT } from '@/lib/layout';
import type { Program, ProgramWorkout } from '@/db/types';
import { cn } from '@/lib/cn';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Module-level so the loader's try block stays free of optional chaining
// (React Compiler can't lower it inside try/catch).
function isActiveProgram(active: Awaited<ReturnType<typeof getActiveProgramState>>, programId: number): boolean {
  return active?.programId === programId;
}

/** Stops the active plan and gives back what it was, for Undo. */
async function stopActivePlan() {
  const previous = await getActiveProgramState();
  await clearActiveProgram();
  return previous;
}

export default function ProgramDetailScreen() {
  const aiPlans = useFeature('ai.plans');
  const { id, ask } = useLocalSearchParams<{ id: string; ask?: string }>();
  const programId = Number(id);
  // A change suggested in Ask: PlanAsk runs it once, still review-then-apply.
  const suggested = typeof ask === 'string' && ask.trim() ? ask.trim().slice(0, 300) : undefined;
  const navigation = useNavigation();
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const { session } = useActiveSession();
  const clear = useActiveWorkout((s) => s.clear);

  const [program, setProgram] = useState<Program | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [isActive, setIsActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [pendingStart, setPendingStart] = useState<{ templateId: number; name: string } | null>(null);
  const [todayDay] = useState(() => weekdayMon1(Date.now()));
  const canEdit = program?.isCustom === true;
  const { data: planProgress } = useActivePlanProgress();
  const { data: overview } = useActivePlanOverview();

  const load = useCallback(async () => {
    try {
      const p = await getProgram(programId);
      setError(null);
      if (!p) {
        setProgram(null);
      } else {
        setProgram(p);
        const active = await getActiveProgramState();
        setIsActive(isActiveProgram(active, programId));
      }
    } catch (e) {
      setError(e);
    }
    setLoading(false);
  }, [programId]);

  useEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: 'Plan',
      headerRight: canEdit
        ? () => (
            <IconButton icon={Pencil} size={20} accessibilityLabel="Edit plan" onPress={() => router.push(`/program/edit/${programId}` as Href)} />
          )
        : undefined,
    });
  }, [navigation, router, programId, canEdit]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const doStart = async (templateId: number, name: string) => {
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

  const handleStart = (templateId: number, name: string) => {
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
      if (!(await writeOrSay(toast, 'Could not discard workout', 'program.discard', () => discardOpenWorkout(id)))) return;
      clear();
    }
    if (pendingStart) await doStart(pendingStart.templateId, pendingStart.name);
    setPendingStart(null);
  };

  // Starting (or restarting) asks which day: weeks run from it (PLANS.md §4a).
  const [startOpen, setStartOpen] = useState(false);

  const undoActive = async (previous: Awaited<ReturnType<typeof stopActivePlan>>) => {
    if (await writeOrSay(toast, 'Could not undo', 'program.undo', () => restoreActiveProgram(previous))) void load();
  };

  const stop = async () => {
    const previous = await stopActivePlan().catch(() => undefined);
    if (previous === undefined) {
      toast({ title: 'Could not update the plan', variant: 'destructive' });
      return;
    }
    setIsActive(false);
    impact();
    toast({
      title: 'Plan stopped',
      variant: 'info',
      action: { label: 'Undo', onPress: () => void undoActive(previous) },
    });
  };

  const startOn = async (startsOn: number) => {
    setStartOpen(false);
    // Copy computed outside the try: the compiler can't lower conditionals inside one.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const title = startsOn <= today.getTime()
      ? 'Plan started from today'
      : `Plan starts ${new Date(startsOn).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`;
    const previous = await setActiveProgram(programId, startsOn).catch(() => undefined);
    if (previous === undefined) {
      toast({ title: 'Could not start the plan', variant: 'destructive' });
      return;
    }
    setIsActive(true);
    impact();
    toast({
      title,
      variant: 'success',
      action: { label: 'Undo', onPress: () => void undoActive(previous) },
    });
  };

  const toggleActive = () => {
    if (isActive) void stop();
    else setStartOpen(true);
  };

  const restart = () => setStartOpen(true);

  if (loading) return <ListSkeleton count={3} />;
  if (error || !program)
    return <RecordUnavailable noun="Plan" error={error} tables={TABLES.programs} onRetry={() => void load()} />;

  const workouts = program.workouts ?? [];
  const weeks = program.weeks ?? 1;
  // The overview is the active plan's; this screen may show another one.
  const live = isActive && overview?.programId === programId ? overview : null;
  const phases = live?.phases ?? planPhases(weeks, workouts.map((w) => ({ week: w.week, name: w.templateName ?? null })));
  const blocks = scheduleBlocks(phases, workouts, (w) => String(w.templateId ?? w.templateName ?? ''));
  const perWeek = weeks > 0 ? Math.round(workouts.length / weeks) : 0;
  const facts = [
    program.goal ? PLAN_GOAL_COPY[program.goal].label : null,
    `${weeks} week${weeks === 1 ? '' : 's'}`,
    perWeek > 0 ? `${perWeek} day${perWeek === 1 ? '' : 's'} a week` : null,
    `${workouts.length} session${workouts.length === 1 ? '' : 's'}`,
    program.isCustom ? 'Custom' : null,
  ].filter(Boolean);
  const todaySlot = live && live.today.status === 'session' ? workouts.find((w) => w.week === live.week && w.day === todayDay) : undefined;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={[]}>
      <ScrollView contentContainerStyle={{ ...SCREEN_CONTENT, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Heading>{program.name}</Heading>
        {live ? <Body className="mt-1 font-medium text-primary-text">{phaseLine(live)}</Body> : null}
        {program.description ? <Body className="mt-1 text-muted-foreground">{program.description}</Body> : null}
        <Caption className="mt-2">{facts.join(' · ')}</Caption>

        <View className="mt-5 gap-2">
          {live?.finished ? (
            <>
              <Button leftIcon={<Icon icon={RotateCcw} size={16} color="primary-foreground" />} onPress={restart}>
                Run it again
              </Button>
              <Caption className="text-center text-muted-foreground">
                Plan complete. Run it again, or pick another plan.
              </Caption>
            </>
          ) : null}
          {live?.finished ? null : <Button
            variant={isActive ? 'tonal' : 'default'}
            leftIcon={isActive ? <Icon icon={Check} size={16} color="primary" /> : undefined}
            onPress={toggleActive}>
            {isActive ? 'Active plan' : 'Start this plan'}
          </Button>}
          {isActive && !live?.finished ? (
            <Caption className="text-center text-muted-foreground">
              Home shows today&apos;s session from this plan. Tap to stop it.
            </Caption>
          ) : null}
        </View>

        {live ? (
          <PlanOverviewView
            overview={live}
            light={live.adjustments.light}
            starting={starting}
            onRestart={restart}
            onStartToday={todaySlot?.templateId ? () => handleStart(todaySlot.templateId, todaySlot.templateName ?? program.name) : undefined}
          />
        ) : null}

        {live ? <PlanSuggestions overview={live} /> : null}

        {live ? <KeyLiftsSection lifts={live.keyLifts} endsOn={live.endsOn} /> : null}

        {live ? <PlanBodySection bodyGoal={live.bodyGoal} trend={live.bodyTrend} stepsGoal={live.stepsGoal} /> : null}

        {live ? <PlanReportSection onRunAgain={restart} /> : null}

        {isActive && planProgress?.programId === programId ? (
          <Section title="Check-ins">
            <PlanProgressCard progress={planProgress} />
          </Section>
        ) : null}

        {aiPlans && program.isCustom && workouts.length > 0 ? (
          <View className="mt-6">
            <PlanAsk program={program} onChanged={() => void load()} initialIntent={suggested} />
          </View>
        ) : null}

        <Section title="Schedule">
          <View className="gap-4">
            {blocks.map((block) => {
              const current = !!live && !live.finished && live.week >= block.from && live.week <= block.to;
              return (
                <View key={block.from}>
                  <Caption className={cn('font-medium', current && 'text-primary-text')}>
                    {block.from === block.to ? `Week ${block.from}` : `Weeks ${block.from}–${block.to}`}
                    {` · ${PHASE_COPY[block.phase].label}`}
                    {current ? (block.from === block.to ? ' · this week' : ` · now in week ${live.week}`) : ''}
                  </Caption>
                  {block.slots.length === 0 ? (
                    <Caption className="mt-1">Rest week</Caption>
                  ) : (
                    <FlushGroup>
                      {block.slots.map((pw) => (
                        <ScheduleRow
                          key={pw.id}
                          slot={pw}
                          today={current && pw.day === todayDay}
                          onPress={pw.templateId ? () => router.push(`/workout/${pw.templateId}` as Href) : undefined}
                        />
                      ))}
                    </FlushGroup>
                  )}
                </View>
              );
            })}
          </View>
        </Section>
        <ReportProblem subject={{ type: 'plan', id: String(program.id), label: program.name }} />
      </ScrollView>

      <PlanStartSheet open={startOpen} onOpenChange={setStartOpen} name={program.name} onStart={(d) => void startOn(d)} />

      <ActiveSessionConflictDialog
        open={conflictOpen}
        session={session}
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={() => void startNewAndDiscard()}
        onCancel={() => setPendingStart(null)}
      />
    </SafeAreaView>
  );
}

/** One session of the plan. The row opens the routine, where Start is. */
function ScheduleRow({ slot, today, onPress }: { slot: ProgramWorkout; today: boolean; onPress?: () => void }) {
  const day = DAY_LABELS[slot.day - 1] ?? `Day ${slot.day}`;
  const name = slot.templateName ?? 'Workout';
  return (
    <Tappable
      onPress={onPress}
      disabled={!onPress}
      pressedOpacity={0.7}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${day}, ${name}${slot.estimatedMinutes ? `, ${slot.estimatedMinutes} minutes` : ''}`}
      className="flex-row items-center gap-3 py-3">
      <Text className={cn('w-10 text-sm', today ? 'font-semibold text-primary-text' : 'text-muted-foreground')}>{day}</Text>
      <Body className="min-w-0 flex-1 text-foreground" numberOfLines={1}>{name}</Body>
      {slot.estimatedMinutes ? <Caption className="tabular-nums">{slot.estimatedMinutes} min</Caption> : null}
      {onPress ? <Icon icon={ChevronRight} size={18} color="muted-foreground" /> : null}
    </Tappable>
  );
}
