import { memo, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ArrowUpRight, Calculator, Calendar, Images, Medal, Ruler, Trophy, type LucideIcon } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { SegmentedControl } from '@/components/common/segmented-control';
import { Caption, Text } from '@/components/common/text';
import { Card } from '@/components/ui/card';
import { VolumeChart, type VolumeBar } from '@/components/progress/volume-chart';
import { cn } from '@/lib/cn';
import { formatWeight } from '@/db/calc';
import { bucketValue, weekGoalStates, type WeekBucket, type WeeklyMetric } from '@/contracts/social/profile';
import type { PinnedLift } from '@/db/queries/profile-page';
import type { Unit } from '@/db/types';

const METRICS: { value: WeeklyMetric; label: string }[] = [
  { value: 'volume', label: 'Volume' },
  { value: 'duration', label: 'Duration' },
  { value: 'sessions', label: 'Sessions' },
];

function weekLabel(start: number): string {
  const d = new Date(start);
  // Same M/D as the Progress volume chart, so both charts read one way.
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatMinutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Last 12 weeks, Volume / Duration / Sessions (PROFILE.md §4.2). */
export const WeeklyChartCard = memo(function WeeklyChartCard({ weeks, unit }: { weeks: WeekBucket[]; unit: Unit }) {
  const [metric, setMetric] = useState<WeeklyMetric>('volume');
  const data = useMemo<VolumeBar[]>(
    () =>
      weeks.map((w) => ({
        label: weekLabel(w.start),
        detail: `Week of ${new Date(w.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
        value: bucketValue(w, metric),
        sessions: w.sessions,
      })),
    [weeks, metric],
  );
  const formatValue =
    metric === 'volume' ? undefined : metric === 'duration' ? formatMinutes : (v: number) => `${v} ${v === 1 ? 'session' : 'sessions'}`;
  return (
    <Card>
      <SegmentedControl values={METRICS} value={metric} onChange={setMetric} className="mb-4" />
      <VolumeChart data={data} unit={unit} height={110} formatValue={formatValue} chartLabel={`${metric} per week`} />
    </Card>
  );
});

/** Up to three lifts the person chose (PROFILE.md §4.3). Never auto-picked. */
export function PinnedLiftsCard({
  pinned,
  unit,
  onEdit,
  own,
}: {
  pinned: PinnedLift[];
  unit: Unit;
  onEdit?: () => void;
  own: boolean;
}) {
  const router = useRouter();
  if (pinned.length === 0) {
    if (!own) return null;
    return (
      <Pressable onPress={onEdit} accessibilityRole="button" className="active:opacity-70">
        <Card>
          <Text className="text-base font-medium text-foreground">Pin your top lifts</Text>
          <Caption className="mt-0.5">Show up to three lifts and their best on your profile.</Caption>
        </Card>
      </Pressable>
    );
  }
  return (
    <Card className="py-1">
      {pinned.map((p, i) => (
        <Pressable
          key={p.key}
          onPress={() => router.push(`/exercise/${p.exerciseId}` as Href)}
          accessibilityRole="button"
          className={cn('flex-row items-center justify-between py-3 active:opacity-70', i > 0 && 'border-t border-divider')}>
          <View className="min-w-0 flex-1 pr-3">
            <Text className="text-base font-medium text-foreground" numberOfLines={1}>
              {p.name}
            </Text>
            <Caption className="mt-0.5">
              {p.pr ? `Heaviest ${formatWeight(p.pr.maxWeight, unit)}` : 'No working sets yet'}
            </Caption>
          </View>
          {p.pr ? (
            <View className="items-end">
              <Text className="text-base font-semibold tabular-nums text-foreground">{formatWeight(p.pr.estimated1RM, unit)}</Text>
              {p.recent ? (
                <View className="flex-row items-center gap-0.5">
                  <Icon icon={ArrowUpRight} size={12} color="primary" />
                  <Text className="text-xs font-semibold text-primary-text">PR this week</Text>
                </View>
              ) : (
                <Caption className="text-xs">e1RM</Caption>
              )}
            </View>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}

const GOAL_TONE = { met: 'bg-primary', partial: 'bg-primary/40', none: 'bg-surface3' } as const;

/** Weekly goal over the same 12 weeks; tap opens Calendar (PROFILE.md §4.4). */
export function GoalStrip({ weeks, weeklyGoal, onPress }: { weeks: WeekBucket[]; weeklyGoal: number; onPress?: () => void }) {
  const states = weekGoalStates(weeks, weeklyGoal);
  const met = states.filter((s) => s === 'met').length;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`Weekly goal met ${met} of the last ${weeks.length} weeks`}
      className="flex-row gap-1 active:opacity-70">
      {states.map((s, i) => (
        <View
          key={weeks[i]!.start}
          className={cn('aspect-square flex-1 rounded-sm', GOAL_TONE[s], i === states.length - 1 && 'border border-foreground-secondary')}
        />
      ))}
    </Pressable>
  );
}

const TOOLS: { label: string; icon: LucideIcon; href: string }[] = [
  { label: 'Records', icon: Medal, href: '/(app)/records' },
  { label: 'Milestones', icon: Trophy, href: '/(app)/milestones' },
  { label: 'Measures', icon: Ruler, href: '/(app)/measurements' },
  { label: 'Photos', icon: Images, href: '/(app)/progress-photos' },
  { label: 'Calendar', icon: Calendar, href: '/(app)/calendar' },
  { label: 'Calculators', icon: Calculator, href: '/(app)/calculators' },
];

/** Shortcuts on your own profile only (PROFILE.md §5, option C). */
export function ToolsRow() {
  const router = useRouter();
  return (
    <View className="flex-row justify-between">
      {TOOLS.map((t) => (
        <Pressable
          key={t.href}
          onPress={() => router.push(t.href as Href)}
          accessibilityRole="button"
          accessibilityLabel={t.label}
          className="flex-1 items-center gap-1.5 active:opacity-70">
          <View className="h-11 w-11 items-center justify-center rounded-xl bg-surface1">
            <Icon icon={t.icon} size={20} color="foreground" />
          </View>
          <Text className="text-2xs text-foreground-secondary" numberOfLines={1}>
            {t.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
