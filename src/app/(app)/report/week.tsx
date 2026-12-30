import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Share2 } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Body, Caption, Hero } from '@/components/common/text';
import { Mascot } from '@/components/common/mascot';
import { reportMood } from '@/contracts/visual/mascot';
import { FlushGroup, SectionLabel, StatRow } from '@/components/layout';
import { PrimaryActivityIndicator } from
'@/components/common/primary-activity-indicator';
import { ErrorState } from '@/components/common/states';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PRCard } from '@/components/progress/pr-card';
import { MuscleBodyMap } from '@/components/progress/muscle-body-map';
import { formatVolume, startOfWeek, formatWeekRangeLabel } from '@/db/calc';
import { useWeeklyRecap } from '@/hooks/use-data';
import { useSettings } from '@/store/settings-store';
import { SCREEN_CONTENT } from '@/lib/layout';
import type { MuscleGroup } from '@/db/types';
import { ScreenHeader } from '@/components/layout/screen-header';

export default function WeekReportScreen() {
  const { weekStartMs: weekStartParam } = useLocalSearchParams<{ weekStartMs?: string }>();
  const [defaultWeekStart] = useState(() => startOfWeek(Date.now()));
  const weekStartMs = weekStartParam ? Number(weekStartParam) : defaultWeekStart;
  const router = useRouter();
  const unit = useSettings((s) => s.unit);
  const showStreaks = useSettings((s) => s.showStreaks);
  const { data: recap, loading, error, refetch } = useWeeklyRecap(
    Number.isFinite(weekStartMs) ? weekStartMs : defaultWeekStart,
  );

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
          description={error ? 'The recap query failed. Your data is safe.' : 'No recap for this week yet.'}
          onRetry={refetch}
        />
      </SafeAreaView>
    );
  }

  const rangeLabel = formatWeekRangeLabel(recap.weekStartMs);
  const volumeLabel = formatVolume(recap.totalVolume, unit);
  // Helpers count half: one lights up from a full set on.
  const muscles = recap.muscles.filter((m) => m.sets >= 1).map((m) => m.muscle) as MuscleGroup[];
  // A running week against a whole one always looks like a drop. Progress
  // compares the same days instead (so-far.ts); here, wait until it's over.
  const running = recap.weekStartMs === defaultWeekStart;
  const pct = recap.volumeDeltaPct;
  const delta = pct === null || running
    ? null
    : pct === 0 ? 'Same volume as the week before' : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} volume than the week before`;
  const shareHref = `/share/week?weekStartMs=${recap.weekStartMs}` as Href;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader title="Weekly report" right={recap.sessions > 0 ? <IconButton icon={Share2} size={22} accessibilityLabel="Share week" onPress={() => router.push(shareHref)} /> : undefined} />

      <ScrollView contentContainerStyle={SCREEN_CONTENT} showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center gap-3">
          <Hero className="flex-1">{rangeLabel}</Hero>
          <Mascot
            mood={running && recap.sessions === 0 ? 'idle' : reportMood({ sessions: recap.sessions, records: recap.prs.length, volumeDeltaPct: running ? null : recap.volumeDeltaPct })}
            size={28}
          />
        </View>
        {recap.sessions === 0 ? <Body className="mt-1 text-muted-foreground">{recap.insightLine}</Body> : null}
        {delta ? <Caption className="mt-1 text-foreground/80">{delta}</Caption> : null}

        <StatRow
          className="mt-6"
          stats={[
            { label: 'Sessions', value: recap.sessions },
            { label: 'Volume', value: volumeLabel },
            { label: 'Sets', value: recap.totalSets },
            ...(showStreaks ? [{ label: 'In a row', value: `${recap.streak} week${recap.streak === 1 ? '' : 's'}` }] : []),
          ]}
        />

        {recap.prs.length > 0 ? (
          <>
            <SectionLabel className="mt-6">
              Records
            </SectionLabel>
            <FlushGroup>
              {recap.prs.slice(0, 6).map((pr) => (
                <PRCard key={pr.exerciseId} pr={pr} unit={unit} />
              ))}
            </FlushGroup>
          </>
        ) : null}

        {muscles.length > 0 ? (
          <>
            <SectionLabel className="mt-6">Muscles</SectionLabel>
            <Card>
              <View className="items-center py-2">
                <MuscleBodyMap muscles={muscles} compact />
              </View>
            </Card>
          </>
        ) : null}

        {recap.sessions > 0 ? (
          <Button
            className="mt-8"
            leftIcon={<Icon icon={Share2} size={16} color="primary-foreground" />}
            onPress={() => router.push(shareHref)}>
            Share slides
          </Button>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
