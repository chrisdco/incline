import { View } from 'react-native';

import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { cn } from '@/lib/cn';
import type { SetEntry } from '@/db/types';

/** More sets than this and the dots stop being countable; the number stays. */
const MAX_DOTS = 10;

/**
 * Keeps the exercise's name in view once its header has scrolled away
 * (Rilke reference, docs/design/REFERENCES.md): name, one dot per set, count.
 * Laid over the list so nothing moves when it comes and goes. Tap goes back
 * to the top of the exercise.
 */
export function StickyExerciseBar({ name, sets, onPress }: { name: string; sets: readonly SetEntry[]; onPress: () => void }) {
  const done = sets.filter((s) => s.completed).length;
  const nextId = sets.find((s) => !s.completed)?.id;
  return (
    <Tappable
      onPress={onPress}
      pressedOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${done} of ${sets.length} sets done. Go to the top of this exercise`}
      className="absolute left-0 right-0 top-0 h-11 flex-row items-center gap-3 border-b border-divider bg-background px-6">
      <Text className="min-w-0 flex-1 text-sm font-semibold text-foreground" numberOfLines={1}>{name}</Text>
      {sets.length <= MAX_DOTS ? (
        <View className="flex-row items-center gap-1.5">
          {sets.map((s) => (
            <View
              key={s.id}
              className={cn(
                'h-2 w-2 rounded-full',
                s.completed ? 'bg-primary' : s.id === nextId ? 'border border-primary' : 'bg-surface2',
              )}
            />
          ))}
        </View>
      ) : null}
      <Caption className="tabular-nums">{done}/{sets.length}</Caption>
    </Tappable>
  );
}
