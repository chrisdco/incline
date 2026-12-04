import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CircleAlert, CircleCheck, Eye, type LucideIcon } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ListGroup, ListRow } from '@/components/layout';
import { Body, Caption } from '@/components/common/text';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { SegmentedControl } from '@/components/common/segmented-control';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ListSkeleton } from '@/components/common/skeleton';
import { MuscleRadar } from '@/components/progress/muscle-radar';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { StatCard } from '@/components/common/stat-card';
import { usePeriodStats } from '@/hooks/use-data';
import { useSettings } from '@/store/settings-store';
import { formatVolume } from '@/db/calc';
import { getMuscleExposureDays } from '@/db/queries';
import { reviewMuscles, type ReviewTone } from '@/coaching/muscle-review';
import { AskAboutLink } from '@/components/ai/ask-about-button';
import type { IconColor } from '@/lib/icon-color';
import { MUSCLE_LABELS } from '@/lib/labels';
import { SCREEN_CONTENT } from '@/lib/layout';
import { METRIC_ICONS } from '@/lib/metric-icons';
import type { ProgressRange } from '@/db/types';

const RANGES: { value: ProgressRange; label: string }[] = [
  { value: '1w', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '3m', label: '3M' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
];

const TONE: Record<ReviewTone, { icon: LucideIcon; color: IconColor }> = {
  act: { icon: CircleAlert, color: 'warning' },
  watch: { icon: Eye, color: 'muted-foreground' },
  good: { icon: CircleCheck, color: 'success' },
};

export default function MuscleDistributionScreen() {
  const router = useRouter();
  const unit = useSettings((s) => s.unit);
  const [range, setRange] = useState<ProgressRange>('30d');
  const { data: stats, loading, error, refetch } = usePeriodStats(range);
  const [exposure, setExposure] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    void getMuscleExposureDays().then(setExposure);
  }, []);

  const topMuscles = useMemo(() => {
    const list = [...(stats?.muscleDistribution ?? [])].sort((a, b) => b.sets - a.sets);
    return list.slice(0, 3);
  }, [stats]);

  const leastMuscles = useMemo(() => {
    const list = [...(stats?.muscleDistribution ?? [])].sort((a, b) => a.sets - b.sets);
    return list.slice(0, 3);
  }, [stats]);

  const review = useMemo(
    () =>
      stats
        ? reviewMuscles({ range, current: stats.muscleDistribution, previous: stats.previousMuscleDistribution, exposureDays: exposure })
        : null,
    [stats, range, exposure],
  );

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-3">
        <IconButton icon={ArrowLeft} accessibilityLabel="Go back" onPress={() => router.back()} className="-my-1.5 -ml-2" />
        <Body className="text-base font-semibold text-foreground">Muscle distribution</Body>
        <View className="w-8" />
      </View>

      <ScrollView contentContainerStyle={SCREEN_CONTENT} showsVerticalScrollIndicator={false}>
        <Caption className="mb-4">Where your sets landed this period.</Caption>
        <SegmentedControl value={range} onChange={setRange} values={RANGES} className="mb-5" />

        {loading && !stats ? (
          <ListSkeleton count={2} />
        ) : error ? (
          <ErrorState onRetry={refetch} />
        ) : !stats || stats.muscleDistribution.length === 0 ? (
          <EmptyState mood="idle" title="No muscle data" description="Complete a few workouts to see distribution." />
        ) : (
          <View className="gap-5">
            <View className="flex-row gap-3">
              <StatCard label="Sessions" value={stats.sessions} icon={<Icon icon={METRIC_ICONS.sessions} size={16} color="muted-foreground" />} />
              <StatCard label="Volume" value={formatVolume(stats.totalVolume, unit)} icon={<Icon icon={METRIC_ICONS.volume} size={16} color="info" />} />
              <StatCard label="Sets" value={stats.totalSets} icon={<Icon icon={METRIC_ICONS.sets} size={16} color="muted-foreground" />} />
            </View>

            <Card>
              <CardHeader>
                <View>
                  <CardTitle>Body map</CardTitle>
                  <CardDescription>Intensity by sets trained</CardDescription>
                </View>
              </CardHeader>
              <MuscleBodyMap distribution={stats.muscleDistribution} scale={1.05} className="mt-2" />
            </Card>

            <Card>
              <CardHeader>
                <View>
                  <CardTitle>Balance</CardTitle>
                  <CardDescription>
                    {range === 'all'
                      ? 'Fixed hexagon — zeros where you have not trained'
                      : 'This period vs the equal window before it'}
                  </CardDescription>
                </View>
              </CardHeader>
              <MuscleRadar
                current={stats.muscleDistribution}
                previous={stats.previousMuscleDistribution}
                comparePrevious={range !== 'all'}
                className="mt-2"
              />
            </Card>

            {review ? (
              <View>
                <View className="mb-1 flex-row items-center justify-between">
                  <Body className="text-lg font-semibold text-foreground">Review</Body>
                  <AskAboutLink
                    about={{ kind: 'insight', label: 'My muscle balance' }}
                    question="Look at my muscle balance and tell me what to change in my training."
                  />
                </View>
                <Caption className="mb-3">{review.summary}</Caption>
                <ListGroup>
                  {review.points.map((p) => (
                    <View key={p.id} className="flex-row items-start gap-3 py-3">
                      <Icon icon={TONE[p.tone].icon} size={18} color={TONE[p.tone].color} />
                      <View className="min-w-0 flex-1">
                        <Body className="font-medium text-foreground">{p.title}</Body>
                        <Caption className="mt-0.5">{p.body}</Caption>
                      </View>
                    </View>
                  ))}
                </ListGroup>
                <Caption className="mt-2">Based on common guidance (about 10–20 sets per muscle a week), not a prescription.</Caption>
              </View>
            ) : null}

            {topMuscles.length > 0 ? (
              <View>
                <Body className="mb-3 text-lg font-semibold text-foreground">Most trained</Body>
                <ListGroup>
                  {topMuscles.map((m, i) => (
                    <ListRow key={m.muscle} title={`${i + 1}. ${MUSCLE_LABELS[m.muscle]}`}>
                      <Caption className="tabular-nums">{m.sets} sets</Caption>
                    </ListRow>
                  ))}
                </ListGroup>
              </View>
            ) : null}

            {leastMuscles.length > 0 && leastMuscles[0].muscle !== topMuscles[0]?.muscle ? (
              <View>
                <Body className="mb-3 text-lg font-semibold text-foreground">Least trained</Body>
                <ListGroup>
                  {leastMuscles.map((m) => (
                    <ListRow key={`least-${m.muscle}`} title={MUSCLE_LABELS[m.muscle]}>
                      <Caption className="tabular-nums">{m.sets} sets</Caption>
                    </ListRow>
                  ))}
                </ListGroup>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
