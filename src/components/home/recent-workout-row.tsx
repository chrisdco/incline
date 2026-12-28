import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { MoreVertical, Trophy } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';
import { formatWorkoutTime, formatVolume, relativeTime } from '@/db/calc';
import type { FeedWorkoutLog, Unit } from '@/db/types';

/**
 * One finished workout as a short row on Home (UI pass, Home A): name, when,
 * time and volume, records if any. The full card lives in the feed and the
 * summary; Home keeps two or three of these per screen, not one.
 */
export const RecentWorkoutRow = memo(function RecentWorkoutRow({
  log,
  unit,
  onMenuPress,
}: {
  log: FeedWorkoutLog;
  unit: Unit;
  onMenuPress: () => void;
}) {
  const router = useRouter();
  const meta = [relativeTime(log.startedAt), formatWorkoutTime(log.durationSeconds), formatVolume(log.totalVolume, unit)];
  return (
    <Pressable
      onPress={() => router.push(`/summary/${log.id}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={`${log.name}, ${meta.join(', ')}${log.prCount ? `, ${log.prCount} records` : ''}`}
      className="flex-row items-center gap-3 border-b border-border/60 py-3 active:opacity-70">
      <View className="min-w-0 flex-1">
        <Text className="text-base font-semibold text-foreground" numberOfLines={1}>{log.name}</Text>
        <Caption numberOfLines={1}>{meta.join(' · ')}</Caption>
      </View>
      {log.prCount > 0 ? (
        <View className="flex-row items-center gap-1">
          <Icon icon={Trophy} size={14} color="warning" />
          <Text className="text-sm font-semibold tabular-nums text-foreground">{log.prCount}</Text>
        </View>
      ) : null}
      <Pressable
        onPress={onMenuPress}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`${log.name} options`}
        className="p-1">
        <Icon icon={MoreVertical} size={18} color="muted-foreground" />
      </Pressable>
    </Pressable>
  );
});
