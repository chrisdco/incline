import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Share2 } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Hero } from '@/components/common/text';
import { Mascot } from '@/components/common/mascot';
import { reportMood } from '@/contracts/visual/mascot';
import { FlushGroup, ListRow, Section, StatRow } from '@/components/layout';
import { PrimaryActivityIndicator } from
'@/components/common/primary-activity-indicator';
import { ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/common/segmented-control';
import { MuscleRadar } from '@/components/progress/muscle-radar';
import { MonthDayGrid } from '@/components/report/month-day-grid';
import { MonthSparkBars } from '@/components/report/month-spark-bars';
import { MuscleSetBars } from '@/components/report/muscle-set-bars';
import {
  formatWorkoutTime,
  formatMonthLabel,
  formatVolume,
  formatWeight,
  previousMonthStart,
} from '@/db/calc';
import { useMonthlyRecap, useProfile } from '@/hooks/use-data';
import { useSettings } from '@/store/settings-store';
import { useShallow } from 'zustand/react/shallow';
import { SCREEN_CONTENT_CTA } from '@/lib/layout';
import { shareHandleFromName } from '@/lib/share-chrome';
import type { MonthSeriesPoint, Unit } from '@/db/types';
import { ScreenHeader } from '@/components/layout/screen-header';

type SparkMetric = 'sessions' | 'duration' | 'volume' | 'sets';

const SPARK_TABS: { value: SparkMetric; label: string }[] = [
  { value: 'sessions', label: 'Workouts' },
  { value: 'duration', label: 'Duration' },
  { value: 'volume', label: 'Volume' },
  { value: 'sets', label: 'Sets' },
];

function sparkValue(p: MonthSeriesPoint, metric: SparkMetric): number {
  if (metric === 'sessions') return p.sessions;
  if (metric === 'duration') return p.durationSeconds;
  if (metric === 'volume') return p.volume;
  return p.sets;
}

function formatSparkValue(metric: SparkMetric, n: number, unit: Unit): string {
  if (metric === 'sessions' || metric === 'sets') return String(n);
  if (metric === 'duration') return formatWorkoutTime(n);
  return formatVolume(n, unit);
}

/** "9 more than Oct"; the month it's against is always named. */
function deltaText(current: number, previous: number, format: (n: number) => string, prev: string): string {
  const d = current - previous;
  return d === 0 ? `same as ${prev}` : `${format(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than ${prev}`;
}

export default function MonthReportScreen() {
  const { monthStartMs: monthStartParam } = useLocalSearchParams<{ monthStartMs?: string }>();
  const defaultStart = previousMonthStart();
  const monthStartMs = monthStartParam ? Number(monthStartParam) : defaultStart;
  const router = useRouter();
  const { unit, weekStartsOn, showStreaks } = useSettings(useShallow((s) => ({ unit: s.unit, weekStartsOn: s.weekStartsOn, showStreaks: s.showStreaks })));
  const { data: profile } = useProfile();
  const { data: recap, loading, error, refetch } = useMonthlyRecap(
    Number.isFinite(monthStartMs) ? monthStartMs : defaultStart,
  );
  const [sparkMetric, setSparkMetric] = useState<SparkMetric>('sessions');

  if (loading && !recap) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-background">
        <PrimaryActivityIndicator />
      </SafeAreaView>
    );
  }

  if (!recap) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ErrorState
          title="Could not load this report"
          description={error ? 'The recap query failed. Your data is safe.' : 'No recap for this month yet.'}
          onRetry={refetch}
        />
      </SafeAreaView>
    );
  }

  const label = formatMonthLabel(recap.monthStartMs);
  const prevLabel = formatMonthLabel(previousMonthStart(recap.monthStartMs));
  const prevShort = new Date(previousMonthStart(recap.monthStartMs)).toLocaleDateString(undefined, { month: 'short' });
  const shareHref = `/share/month?monthStartMs=${recap.monthStartMs}` as Href;
  const handle = shareHandleFromName(profile?.name?.trim() || '');
  const displayName = profile?.name?.trim() || handle.replace('@', '');
  const currentPoint = recap.yearSeries.find((p) => p.monthKey === recap.monthKey) ?? recap.yearSeries.at(-1);
  const sparkPoints = recap.yearSeries.map((p) => ({
    key: p.monthKey,
    label: p.label,
    value: sparkValue(p, sparkMetric),
    active: p.monthKey === recap.monthKey,
  }));

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Monthly report" />

      <ScrollView contentContainerStyle={SCREEN_CONTENT_CTA} showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center gap-3">
          <Hero className="flex-1 text-display">{label}</Hero>
          <Mascot
            mood={reportMood({ sessions: recap.sessions, records: recap.prs.length, volumeDeltaPct: recap.volumeDeltaPct })}
            size={28}
          />
        </View>
        {currentPoint ? (
          <View className="mt-2 flex-row items-end gap-2">
            <Hero className="text-display">{formatSparkValue(sparkMetric, sparkValue(currentPoint, sparkMetric), unit)}</Hero>
            <Caption className="mb-1.5 flex-1">
              {deltaText(
                sparkValue(currentPoint, sparkMetric),
                sparkMetric === 'sessions'
                  ? recap.previousSessions
                  : sparkMetric === 'duration'
                    ? recap.previousDurationSeconds
                    : sparkMetric === 'volume'
                      ? recap.previousVolume
                      : recap.previousSets,
                (n) => formatSparkValue(sparkMetric, n, unit),
                prevShort,
              )}
            </Caption>
          </View>
        ) : null}

        <View className="mt-5">
          <MonthSparkBars points={sparkPoints} />
        </View>
        <View className="mt-4">
          <SegmentedControl values={SPARK_TABS} value={sparkMetric} onChange={setSparkMetric} />
        </View>

        <Section title="Summary">
          <View className="gap-4">
            <StatRow
              stats={[
                { label: 'Workouts', value: recap.sessions, sub: deltaText(recap.sessions, recap.previousSessions, String, prevShort) },
                { label: 'Duration', value: formatWorkoutTime(recap.durationSeconds), sub: deltaText(recap.durationSeconds, recap.previousDurationSeconds, formatWorkoutTime, prevShort) },
              ]}
            />
            <StatRow
              stats={[
                { label: 'Volume', value: formatVolume(recap.totalVolume, unit), sub: deltaText(recap.totalVolume, recap.previousVolume, (n) => formatVolume(n, unit), prevShort) },
                { label: 'Sets', value: recap.totalSets, sub: deltaText(recap.totalSets, recap.previousSets, String, prevShort) },
              ]}
            />
          </View>
        </Section>

        <Section
          title="Records"
          action={recap.prs.length > 0 ? <Caption className="tabular-nums">{recap.prs.length} new</Caption> : null}>
          {recap.prs.length > 0 ? (
            <FlushGroup>
              {recap.prs.slice(0, 6).map((pr) => (
                <ListRow
                  key={pr.exerciseId}
                  title={pr.exerciseName}
                  subtitle={`e1RM ${formatWeight(pr.estimated1RM, unit)} · best set volume ${formatVolume(pr.bestSetVolume, unit)}`}
                  onPress={() => router.push(`/exercise/${pr.exerciseId}` as Href)}
                />
              ))}
            </FlushGroup>
          ) : (
            <Caption>No new records this month.</Caption>
          )}
        </Section>

        <Section title="Days trained" action={showStreaks ? <Caption className="tabular-nums">{recap.streak} week{recap.streak === 1 ? '' : 's'} in a row</Caption> : undefined}>
          <MonthDayGrid
            monthStartMs={recap.monthStartMs}
            trainedDayMs={recap.trainedDayMs}
            weekStartsOn={weekStartsOn}
          />
        </Section>

        {recap.muscles.some((m) => m.sets > 0) ? (
          <>
            <Section title="Muscle balance">
              <MuscleRadar
                current={recap.muscles}
                previous={recap.previousMuscles}
                currentLabel={label}
                previousLabel={prevLabel}
              />
            </Section>
            <Section title="Sets per muscle">
              <MuscleSetBars muscles={recap.muscles} />
            </Section>
          </>
        ) : null}

        {recap.topExercises.length > 0 ? (
          <Section title="Most done">
            <FlushGroup>
              {recap.topExercises.map((ex) => (
                <ListRow
                  key={ex.exerciseId}
                  title={ex.exerciseName}
                  subtitle={`${ex.sets} set${ex.sets === 1 ? '' : 's'}`}
                  onPress={() => router.push(`/exercise/${ex.exerciseId}` as Href)}
                />
              ))}
            </FlushGroup>
          </Section>
        ) : null}
      </ScrollView>

      {recap.sessions > 0 ? (
        <View className="border-t border-divider bg-background px-4 pb-4 pt-3">
          <Button
            size="lg"
            leftIcon={<Icon icon={Share2} size={18} color="primary-foreground" />}
            onPress={() => router.push(shareHref)}>
            Share
          </Button>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
