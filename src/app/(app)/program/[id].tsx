import { useCallback, useEffect, useState } from 'react';
import { PlanSuggestions } from '@/components/program/plan-suggestions';
import { PlanReportSection } from '@/components/program/plan-report';
import { Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pencil, Play, Check, RotateCcw } from 'lucide-react-native';
import { KeyLiftsSection } from '@/components/program/key-lifts';
import { PlanBodySection } from '@/components/program/plan-body';
import { PLAN_GOAL_COPY } from '@/contracts/plans/plan-goal';
import { Icon } from '@/components/common/icon';

import { Heading, Body, Caption } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { ReportProblem } from '@/components/messages/report-problem';
import { Button } from '@/components/ui/button';
import { ListSkeleton } from '@/components/common/skeleton';
import { ActiveSessionConflictDialog } from '@/components/workout/active-session-conflict-dialog';
import { PlanProgressCard } from '@/components/program/plan-progress-card';
import { PlanOverviewView, phaseLine } from '@/components/program/plan-overview';
import { PlanStartSheet } from '@/components/program/plan-start-sheet';
import { PlanAsk } from '@/components/ai/plan-ask';
import { useActivePlanOverview, useActivePlanProgress } from '@/hooks/use-data';
import { PHASE_COPY, planPhases } from '@/contracts/plans/plan-overview';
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
  discardWorkout,
  weekdayMon1,
} from '@/db/queries';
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

export default function ProgramDetailScreen() {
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
        navigation.setOptions({ title: p.name });
      }
    } catch (e) {
      setError(e);
    }
    setLoading(false);
  }, [programId, navigation]);

  useEffect(() => {
    navigation.setOptions({ headerShown: true, title: 'Plan' });
  }, [navigation]);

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
      await discardWorkout(session.id);
      clear();
    }
    if (pendingStart) await doStart(pendingStart.templateId, pendingStart.name);
    setPendingStart(null);
  };

  // Starting (or restarting) asks which day: weeks run from it (PLANS.md §4a).
  const [startOpen, setStartOpen] = useState(false);

  const stop = async () => {
    const previous = await getActiveProgramState();
    const ok = await clearActiveProgram().then(() => true, () => false);
    if (!ok) {
      toast({ title: 'Could not update the plan', variant: 'destructive' });
      return;
    }
    setIsActive(false);
    impact();
    toast({
      title: 'Plan stopped',
      variant: 'info',
      action: { label: 'Undo', onPress: () => void restoreActiveProgram(previous).then(() => setIsActive(true)) },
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
      action: { label: 'Undo', onPress: () => void restoreActiveProgram(previous).then(() => void load()) },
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
  const grouped: Record<number, ProgramWorkout[]> = {};
  for (const w of workouts) {
    if (!grouped[w.week]) grouped[w.week] = [];
    grouped[w.week].push(w);
  }
  // The overview is the active plan's; this screen may show another one.
  const live = isActive && overview?.programId === programId ? overview : null;
  const phases = live?.phases ?? planPhases(weeks, workouts.map((w) => ({ week: w.week, name: w.templateName ?? null })));
  const todaySlot = live && live.today.status === 'session' ? (grouped[live.week] ?? []).find((w) => w.day === todayDay) : undefined;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['bottom']}>
      <ScrollView contentContainerStyle={{ ...SCREEN_CONTENT, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Heading>{program.name}</Heading>
            {live ? <Body className="mt-1 font-medium text-primary-text">{phaseLine(live)}</Body> : null}
            {program.description ? (
              <Body className="mt-2 text-muted-foreground">{program.description}</Body>
            ) : null}
          </View>
          {program.isCustom ? (
            <Pressable
              onPress={() => router.push(`/program/edit/${programId}` as Href)}
              accessibilityRole="button"
              accessibilityLabel="Edit plan"
              className="h-11 w-11 items-center justify-center rounded-xl bg-muted"
              hitSlop={8}>
              <Icon icon={Pencil} size={18} color="muted-foreground" />
            </Pressable>
          ) : null}
        </View>

        <View className="mt-3 flex-row flex-wrap gap-2">
          {program.goal ? <Badge variant="default">{PLAN_GOAL_COPY[program.goal].label}</Badge> : null}
          <Badge variant="outline">{weeks} weeks</Badge>
          <Badge variant="outline">{workouts.length} sessions</Badge>
          {program.isCustom ? <Badge variant="neutral">Custom</Badge> : null}
          {isActive ? <Badge variant="default">Active</Badge> : null}
        </View>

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

        {program.isCustom && workouts.length > 0 ? (
          <View className="mt-6">
            <PlanAsk program={program} onChanged={() => void load()} initialIntent={suggested} />
          </View>
        ) : null}

        <Section title="Schedule">
          <View className="gap-4">
            {Array.from({ length: weeks }, (_, i) => i + 1).map((week) => {
              const phase = phases[week - 1]?.phase;
              const current = live && !live.finished && live.week === week;
              return (
                <View key={week}>
                  <Caption className={cn('mb-2 px-1 font-medium', current ? 'text-primary-text' : undefined)}>
                    Week {week}
                    {phase ? ` · ${PHASE_COPY[phase].label}` : ''}
                    {current ? ' · this week' : ''}
                  </Caption>
                  {(grouped[week] ?? []).length === 0 ? (
                    <Caption className="px-1">Rest week</Caption>
                  ) : (
                    <FlushGroup>
                      {(grouped[week] ?? []).map((pw) => (
                        <View key={pw.id} className="flex-row items-center justify-between gap-3 py-3">
                          <View className="flex-1">
                            <Body className="text-foreground" numberOfLines={1}>
                              <Body className={cn('text-muted-foreground', current && pw.day === todayDay && 'font-semibold text-primary-text')}>
                                {DAY_LABELS[pw.day - 1] ?? `Day ${pw.day}`}
                                {'  '}
                              </Body>
                              {pw.templateName ?? 'Workout'}
                            </Body>
                            {pw.estimatedMinutes ? <Caption className="mt-0.5">{pw.estimatedMinutes} min</Caption> : null}
                          </View>
                          {pw.templateId ? (
                            <View className="flex-row gap-2">
                              <Pressable
                                onPress={() => router.push(`/workout/${pw.templateId}`)}
                                className="rounded-xl bg-muted px-3 py-2"
                                accessibilityRole="button"
                                accessibilityLabel={`View ${pw.templateName ?? 'routine'}`}>
                                <Body className="text-xs font-medium text-foreground">View</Body>
                              </Pressable>
                              <Pressable
                                onPress={() => handleStart(pw.templateId, pw.templateName ?? program.name)}
                                disabled={starting}
                                className="h-9 w-9 items-center justify-center rounded-xl bg-primary/10"
                                accessibilityRole="button"
                                accessibilityLabel={`Start ${pw.templateName ?? 'workout'}`}>
                                <Icon icon={Play} size={14} color="primary" />
                              </Pressable>
                            </View>
                          ) : null}
                        </View>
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
        onOpenChange={setConflictOpen}
        onResume={resumeActive}
        onStartNew={() => void startNewAndDiscard()}
        onCancel={() => setPendingStart(null)}
      />
    </SafeAreaView>
  );
}
