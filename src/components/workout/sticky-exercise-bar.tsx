import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import type { SetEntry } from '@/db/types';

/**
 * Keeps the exercise's name in view once its header has scrolled away, and
 * says which set is next (Rilke reference, docs/design/REFERENCES.md; its dot
 * per set only repeated the count, so words won). Laid over the list so
 * nothing moves when it comes and goes. Tap goes back to the exercise's top.
 */
export function StickyExerciseBar({ name, sets, onPress }: { name: string; sets: readonly SetEntry[]; onPress: () => void }) {
  const next = sets.findIndex((s) => !s.completed);
  const state = next < 0 ? 'All sets done' : `Set ${next + 1} of ${sets.length}`;
  return (
    <Tappable
      onPress={onPress}
      pressedOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${state}. Go to the top of this exercise`}
      className="absolute left-0 right-0 top-0 h-11 flex-row items-center gap-3 border-b border-divider bg-background px-6">
      <Text className="min-w-0 flex-1 text-sm font-semibold text-foreground" numberOfLines={1}>{name}</Text>
      <Caption className="tabular-nums">{state}</Caption>
    </Tappable>
  );
}
