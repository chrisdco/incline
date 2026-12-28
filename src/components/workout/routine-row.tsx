import { memo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Play } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { formatLastDone } from '@/contracts/templates/last-done';
import { MUSCLE_LABELS } from '@/lib/labels';
import type { TemplateSummary } from '@/db/queries';
import { MuscleThumb } from './muscle-thumb';

const PLAY_SIZE = 40;

/**
 * One routine in the Workouts list: muscle picture, name, what is in it, then
 * when it was last done, how long it takes and its muscles; round play button. Tap opens the routine,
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
  // As many names as fit; the row ends in dots by itself, so a count never gets cut.
  const contents = item.exerciseCount === 0 ? 'No exercises yet' : item.exerciseNames.join(', ');
  const last = formatLastDone(item.lastDoneAt, now);
  // Usual time once it has been done; until then the routine's own estimate.
  const time = item.typical ? `${item.typical.minutes} min` : `About ${item.template.estimatedMinutes} min`;
  // Muscles last: the picture already shows them if the line runs out of room.
  const muscles = item.muscleFocus.map((m) => MUSCLE_LABELS[m]).join(', ');
  const facts = [last, time, muscles].filter(Boolean).join(' · ');
  return (
    <View className="flex-row items-center gap-3">
      <Tappable
        onPress={() => router.push(`/workout/${id}`)}
        onLongPress={() => onMenu(item)}
        pressedOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${facts}. ${item.exerciseCount} exercises: ${contents}`}
        accessibilityActions={[{ name: 'longpress', label: 'Edit, duplicate or delete' }]}
        onAccessibilityAction={() => onMenu(item)}
        className="min-w-0 flex-1 flex-row items-center gap-3 py-3">
        <MuscleThumb muscles={item.muscleFocus} />
        <View className="min-w-0 flex-1">
          <Text className="text-base font-medium text-foreground" numberOfLines={1}>{name}</Text>
          <Caption className="mt-0.5" numberOfLines={1}>{contents}</Caption>
          <Caption className="mt-0.5 text-xs" numberOfLines={1}>{facts}</Caption>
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
