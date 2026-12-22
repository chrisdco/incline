import { memo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Play } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { formatLastDone } from '@/lib/last-done';
import type { TemplateSummary } from '@/db/queries';
import { MuscleThumb } from './muscle-thumb';

const PLAY_SIZE = 40;

/**
 * One routine in the Workouts list: muscle picture, name, when it was last
 * done and what is in it, and a round play button. Tap opens the routine,
 * play starts it, long press opens the menu (edit, duplicate, delete).
 * Play stays neutral: the accent belongs to the one "next" card above.
 */
export const RoutineRow = memo(function RoutineRow({
  item,
  now,
  onStart,
  onMenu,
}: {
  item: TemplateSummary;
  /** The screen's clock, so every row counts days from the same moment. */
  now: number;
  onStart: (item: TemplateSummary) => void;
  onMenu: (item: TemplateSummary) => void;
}) {
  const router = useRouter();
  const { name, id } = item.template;
  const more = item.exerciseCount - Math.min(2, item.exerciseNames.length);
  const exercises = item.exerciseNames.slice(0, 2).join(', ');
  const contents = item.exerciseCount === 0 ? 'No exercises yet' : more > 0 ? `${exercises}, ${more} more` : exercises;
  const last = formatLastDone(item.lastDoneAt, now);
  return (
    <View className="flex-row items-center gap-3">
      <Tappable
        onPress={() => router.push(`/workout/${id}`)}
        onLongPress={() => onMenu(item)}
        pressedOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${last}. ${contents}`}
        accessibilityActions={[{ name: 'longpress', label: 'Edit, duplicate or delete' }]}
        onAccessibilityAction={() => onMenu(item)}
        className="min-w-0 flex-1 flex-row items-center gap-3 py-3">
        <MuscleThumb muscles={item.muscleFocus} />
        <View className="min-w-0 flex-1">
          <Text className="text-base font-medium text-foreground" numberOfLines={1}>{name}</Text>
          <Caption className="mt-0.5" numberOfLines={1}>{contents}</Caption>
          <Caption className="mt-0.5 text-xs" numberOfLines={1}>{last}</Caption>
        </View>
      </Tappable>
      <Tappable
        onPress={() => onStart(item)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Start ${name}`}
        className="items-center justify-center rounded-full bg-surface2"
        style={{ width: PLAY_SIZE, height: PLAY_SIZE }}>
        <Icon icon={Play} size={16} color="foreground" />
      </Tappable>
    </View>
  );
});
