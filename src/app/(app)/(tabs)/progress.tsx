import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { PrimaryActivityIndicator } from '@/components/common/primary-activity-indicator';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { Camera, CalendarRange, Dumbbell, PersonStanding, Ruler, Trophy } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';

import { Heading, Caption } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { FlushGroup, ListRow, Num, Section, splitUnit, StatBlock } from '@/components/layout';
import { EmptyState, ErrorState } from '@/components/common/states';
import { StatRowSkeleton } from '@/components/common/skeleton';
import { SegmentedControl } from '@/components/common/segmented-control';
import { WeekStrip } from '@/components/home/week-strip';
import { VolumeChart, type VolumeBar } from '@/components/progress/volume-chart';
import { Tappable } from '@/components/ui/tappable';
import { PRCard } from '@/components/progress/pr-card';
import { HistoryRow } from '@/components/progress/history-row';
import { HeroGlow } from '@/components/common/hero-glow';
import { AskAboutLink } from '@/components/ai/ask-about-button';
import {
  HistoryFilters,
  HistoryExerciseFilterSheet,
  HistoryTemplateFilterSheet,
  historyRangeSinceMs,
  type HistoryFilterSelection,
} from '@/components/progress/history-filters';
import { usePeriodStats, useProgressionReview, useWorkoutFeedLogs, useWorkoutLogs } from '@/hooks/use-data';
import { useNowMs } from '@/hooks/use-day-clock';
import { StalledSection } from '@/components/progression/stalled-section';
import { tabBarScrollProps } from '@/hooks/use-tab-bar-scroll';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { usePrimaryHex } from '@/lib/theme';
import { isAuroraAccent } from '@/lib/accent-themes';
import { formatMonthLabel, formatVolume, previousMonthStart } from '@/db/calc';
import { MUSCLE_LABELS } from '@/lib/labels';
import { periodHeadline } from '@/coaching/period-headline';
import { Mascot } from '@/components/common/mascot';
import { SO_FAR_LABEL, sessionsSoFarNote, soFarNote } from '@/contracts/progress/so-far';
import { periodMood } from '@/contracts/visual/mascot';
import { useTabScreenContent } from '@/hooks/use-tab-content-inset';
import type { PeriodStats, ProgressRange } from '@/db/types';
import type { WorkoutLogFilters } from '@/db/queries';

const RANGES: { value: ProgressRange; label: string }[] = [
  { value: '1w', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '3m', label: '3M' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
];

const RANGE_TITLE: Record<ProgressRange, string> = {
  '1w': 'Last 7 days',
  '30d': 'Last 30 days',
  '3m': 'Last 3 months',
  '1y': 'Last 12 months',
  all: 'All time',
};

const localDay = (iso: string) => new Date(iso + 'T00:00:00');

/** Every bucket in the range (empty ones too), so the chart always spans the card. */
function volumeBars(stats: PeriodStats, range: ProgressRange): VolumeBar[] {
  if (range === '1w') {
    return stats.dailyVolume.map((d, i, all) => {
      const date = localDay(d.day);
      return {
        label: date.toLocaleDateString(undefined, { weekday: 'narrow' }),
        detail: i === all.length - 1 ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }),
        value: d.volume,
        sessions: d.sessions,
      };
    });
  }
  if (range === '1y' || range === 'all') {
    return stats.monthlyVolume.map((m, i, all) => {
      const [y, mo] = m.month.split('-').map(Number);
      const date = new Date(y, mo - 1, 1);
      return {
        label: date.toLocaleDateString(undefined, { month: 'narrow' }),
        detail: i === all.length - 1 ? 'This month' : date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        value: m.volume,
        sessions: m.sessions,
      };
    });
  }
  return stats.weeklyVolume.map((w, i, all) => {
    const date = localDay(w.weekStart);
    return {
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      detail: i === all.length - 1 ? 'This week' : `Week of ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
      value: w.volume,
      sessions: w.sessions,
    };
  });
}

export default function ProgressScreen() {
  const router = useRouter();
  const screenContent = useTabScreenContent();
  const showStreaks = useSettings((s) => s.showStreaks);
  const { unit, accentTheme } = useSettings(useShallow((s) => ({ unit: s.unit, accentTheme: s.accentTheme })));
  const primaryHex = usePrimaryHex();
  const aurora = isAuroraAccent(accentTheme);
  const [range, setRange] = useState<ProgressRange>('30d');
  const [historyRange, setHistoryRange] = useState<ProgressRange>('all');
  const [historyExercise, setHistoryExercise] = useState<HistoryFilterSelection | null>(null);
  const [historyTemplate, setHistoryTemplate] = useState<HistoryFilterSelection | null>(null);
  const [exerciseSheetOpen, setExerciseSheetOpen] = useState(false);
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false);
  const { data: stats, loading, error, refetch } = usePeriodStats(range);
  const { data: review } = useProgressionReview();
  // Home's list, already loaded: `history` below may be filtered.
  const recent = useWorkoutFeedLogs();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const nowMs = useNowMs();

  const historyFilters = useMemo<WorkoutLogFilters>(() => {
    const filters: WorkoutLogFilters = {};
    const sinceMs = historyRangeSinceMs(historyRange);
    if (sinceMs != null) filters.sinceMs = sinceMs;
    if (historyExercise) filters.exerciseId = historyExercise.id;
    if (historyTemplate) filters.templateId = historyTemplate.id;
    return filters;
  }, [historyRange, historyExercise, historyTemplate]);

  const history = useWorkoutLogs(historyFilters);

  const [refreshing, setRefreshing] = useState(false);
  const refreshHistory = history.refresh;
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      refetch();
      await refreshHistory();
    } catch (error) {
      setRefreshing(false);
      throw error;
    }
    setRefreshing(false);
  }, [refetch, refreshHistory]);
  const historyFiltered =
    historyRange !== 'all' || historyExercise != null || historyTemplate != null;

  const clearHistoryFilters = () => {
    setHistoryRange('all');
    setHistoryExercise(null);
    setHistoryTemplate(null);
  };

  const volumeData = useMemo(() => (stats ? volumeBars(stats, range) : []), [stats, range]);

  const [totalValue, totalUnit] = splitUnit(formatVolume(stats?.totalVolume ?? 0, unit));

  const topMuscle = useMemo(() => {
    const list = stats?.muscleDistribution ?? [];
    if (list.length === 0) return null;
    return [...list].sort((a, b) => b.sets - a.sets)[0];
  }, [stats]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <FlashList
        {...tabBarScrollProps()}
        data={history.items}
        renderItem={({ item }) => <HistoryRow log={item} unit={unit} />}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={screenContent}
        ItemSeparatorComponent={() => <View className="h-px bg-hairline" />}
        onEndReached={history.loadMore}
        onEndReachedThreshold={0.3}
        refreshing={refreshing}
        onRefresh={onRefresh}
        ListHeaderComponent={
          <View className="mb-4 gap-6">
            {aurora ? <HeroGlow hex={primaryHex} /> : null}
            <View className="mt-2">
              <Heading>Progress</Heading>
              {/* Tilt says the period summary; its mood follows the numbers (one face on this screen). */}
              <View className="mt-1 flex-row items-start gap-2">
                {stats ? (
                  <Mascot mood={periodMood({ sessions: stats.sessions, records: stats.prs.length, volumeDeltaPct: stats.volumeSoFar.deltaPct })} size={20} />
                ) : null}
                <Caption className="flex-1">{stats ? periodHeadline(stats, range) : 'Your training history at a glance.'}</Caption>
              </View>
            </View>

            <WeekStrip trainedAt={recent.items.filter((w) => w.isComplete).map((w) => w.startedAt)} weekStartsOn={weekStartsOn} now={nowMs} />

            <SegmentedControl value={range} onChange={setRange} values={RANGES} />

            {loading && !stats ? (
              <StatRowSkeleton />
            ) : error ? (
              <ErrorState onRetry={refetch} />
            ) : stats ? (
              <>
                <Card>
                  {/* Keyed by range: the picked bar resets when the range changes. */}
                  <VolumeChart
                    key={range}
                    data={volumeData}
                    unit={unit}
                    lead={{
                      label: SO_FAR_LABEL[stats.volumeSoFar.period],
                      value: stats.volumeSoFar.volume,
                      note: soFarNote(stats.volumeSoFar, stats.volumeSoFar.period, stats.volumeSoFar.byDay),
                      sessions: sessionsSoFarNote(stats.volumeSoFar, stats.volumeSoFar.period),
                    }}
                  />
                </Card>

                {/* Totals for the chosen range; the running week is the number above. */}
                <Section title={RANGE_TITLE[range]} first>
                  <View className="flex-row">
                    <StatBlock align="start" label="Sessions" value={stats.sessions} />
                    <StatBlock align="start" label="Volume" value={<Num value={totalValue} unit={totalUnit} className="text-lg font-semibold" />} />
                    <StatBlock align="start" label="Sets" value={stats.totalSets} />
                    {showStreaks ? <StatBlock align="start" label="In a row" value={`${stats.streak} week${stats.streak === 1 ? '' : 's'}`} /> : null}
                  </View>
                </Section>

                <Section
                  title="Records"
                  first
                  action={
                    stats.prs.length > 0 ? (
                      <View className="flex-row items-center gap-4">
                        <AskAboutLink about={{ kind: 'insight', label: 'My records' }} question="Which of my lifts are progressing best?" />
                        <Tappable
                          onPress={() => router.push('/(app)/records' as Href)}
                          pressedOpacity={0.55}
                          hitSlop={8}
                          accessibilityRole="link"
                          accessibilityLabel="See all records">
                          <Caption className="font-medium text-primary-text">See all</Caption>
                        </Tappable>
                      </View>
                    ) : null
                  }>
                  {stats.prs.length > 0 ? (
                    <FlushGroup>
                      {stats.prs.slice(0, 5).map((pr) => (
                        <PRCard key={pr.exerciseId} pr={pr} unit={unit} />
                      ))}
                    </FlushGroup>
                  ) : (
                    <EmptyState
                      title="No records yet"
                      description="Your best lifts show up here after a few workouts."
                      actionLabel="Start a workout"
                      onAction={() => router.navigate('/(app)/(tabs)')}
                    />
                  )}
                </Section>

                {/* Plateau findings + fixes (PROGRESSION.md), same contract as MCP and web. Hidden when none. */}
                <StalledSection review={review} />

                {/* Deeper views as one grouped list instead of three cards. */}
                <Section title="Explore" first>
                  <FlushGroup>
                    <ListRow
                      icon={<Icon icon={PersonStanding} size={18} color="muted-foreground" />}
                      title="Muscle distribution"
                      subtitle={topMuscle ? `Top: ${MUSCLE_LABELS[topMuscle.muscle]} · ${topMuscle.sets} set${topMuscle.sets === 1 ? '' : 's'}` : 'Body map and balance radar'}
                      onPress={() => router.push('/(app)/muscle-distribution' as Href)}
                    />
                    <ListRow
                      icon={<Icon icon={Ruler} size={18} color="muted-foreground" />}
                      title="Body"
                      subtitle="Weight and measurements"
                      onPress={() => router.push('/(app)/measurements' as Href)}
                    />
                    <ListRow
                      icon={<Icon icon={Trophy} size={18} color="muted-foreground" />}
                      title="Milestones"
                      subtitle={showStreaks ? 'Badges for sessions, volume and streaks' : 'Badges for sessions, volume and records'}
                      onPress={() => router.push('/(app)/milestones' as Href)}
                    />
                    <ListRow
                      icon={<Icon icon={Camera} size={18} color="muted-foreground" />}
                      title="Photos"
                      subtitle="Week vs week, on this device"
                      onPress={() => router.push('/(app)/progress-photos' as Href)}
                    />
                    <ListRow
                      icon={<Icon icon={CalendarRange} size={18} color="muted-foreground" />}
                      title="Monthly reports"
                      subtitle={`${formatMonthLabel(previousMonthStart())} recap`}
                      onPress={() => router.push('/(app)/report/month' as Href)}
                    />
                  </FlushGroup>
                </Section>

                <Section title="History" first>

                <HistoryFilters
                  range={historyRange}
                  onRangeChange={setHistoryRange}
                  exercise={historyExercise}
                  onExerciseChange={setHistoryExercise}
                  template={historyTemplate}
                  onTemplateChange={setHistoryTemplate}
                  onOpenExerciseSheet={() => setExerciseSheetOpen(true)}
                  onOpenTemplateSheet={() => setTemplateSheetOpen(true)}
                />
                </Section>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          history.error && history.items.length === 0 ? (
            <ErrorState onRetry={() => void history.refresh()} />
          ) : history.items.length === 0 && !history.loading ? (
            // Plain: the headline above already carries Tilt (one face per screen).
            <EmptyState
              icon={<Icon icon={Dumbbell} size={28} color="muted-foreground" />}
              title={historyFiltered ? 'No matching workouts' : 'No workouts logged'}
              description={
                historyFiltered
                  ? 'Try a wider date range or clear exercise / template filters.'
                  : 'Complete a workout to start building your history.'
              }
              actionLabel={historyFiltered ? 'Clear filters' : 'Start a workout'}
              onAction={historyFiltered ? clearHistoryFilters : () => router.navigate('/(app)/(tabs)')}
            />
          ) : null
        }
        ListFooterComponent={
          history.loading && history.items.length > 0 ? (
            <View className="py-4"><PrimaryActivityIndicator /></View>
          ) : null
        }
      />

      {/* Sheets must sit outside FlashList or they render empty on native. */}
      <HistoryExerciseFilterSheet
        open={exerciseSheetOpen}
        onOpenChange={setExerciseSheetOpen}
        selectedId={historyExercise?.id ?? null}
        onPick={(picked) => {
          setHistoryExercise(picked);
          setExerciseSheetOpen(false);
        }}
        onClear={() => {
          setHistoryExercise(null);
          setExerciseSheetOpen(false);
        }}
      />
      <HistoryTemplateFilterSheet
        open={templateSheetOpen}
        onOpenChange={setTemplateSheetOpen}
        selectedId={historyTemplate?.id ?? null}
        onPick={(picked) => {
          setHistoryTemplate(picked);
          setTemplateSheetOpen(false);
        }}
        onClear={() => {
          setHistoryTemplate(null);
          setTemplateSheetOpen(false);
        }}
      />
    </SafeAreaView>
  );
}
