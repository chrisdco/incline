import { View } from 'react-native';
import { Moon } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body, Caption, Text } from '@/components/common/text';
import { Switch } from '@/components/ui/switch';
import { Tappable } from '@/components/ui/tappable';
import { formatWeight } from '@/db/calc';
import type { LighterLift } from '@/db/queries/coaching/suggestions';

const MAX_LIFTS = 3;

/** A quiet text action with a full-size target. */
export function CardLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Tappable onPress={onPress} disabled={disabled} pressedOpacity={0.6} accessibilityRole="button" className="min-h-11 justify-center">
      <Text className="text-sm font-medium text-primary-text">{label}</Text>
    </Tappable>
  );
}

/** Speaks up only when Health says the night was bad; the person still decides. */
export function LighterNudge({ signals, onPress }: { signals: readonly string[]; onPress: () => void }) {
  return (
    <View className="mt-2 flex-row items-center gap-3">
      <Icon icon={Moon} size={18} color="muted-foreground" />
      <Body className="min-w-0 flex-1 text-sm text-foreground">{signals.join(', ')}</Body>
      <CardLink label="Go lighter" onPress={onPress} />
    </View>
  );
}

/**
 * Today's card once the person chose to go lighter: which weights change, from
 * what to what, and the way back. In a plan the sets can be halved as well
 * (plan-adapt); without one there is no session to mark, so no switch.
 */
export function LighterToday({
  lifts,
  halfSets,
  onHalfSets,
  onUndo,
}: {
  /** Null while they are being worked out, or when only the sets are lighter. */
  lifts: readonly LighterLift[] | null;
  halfSets: boolean | null;
  onHalfSets: (on: boolean) => void;
  /** Null once a workout is open: its sets are already filled in. */
  onUndo: (() => void) | null;
}) {
  const more = (lifts?.length ?? 0) - MAX_LIFTS;
  return (
    <View className="mt-3 border-t border-divider pt-1">
      <View className="min-h-11 flex-row items-center justify-between">
        <Body className="font-medium text-foreground">Lighter today</Body>
        {onUndo ? <CardLink label="Undo" onPress={onUndo} /> : null}
      </View>
      {lifts?.slice(0, MAX_LIFTS).map((l) => (
        <View
          key={l.exerciseId}
          accessible
          accessibilityLabel={`${l.name}: ${formatWeight(l.to, l.unit)} instead of ${formatWeight(l.from, l.unit)}`}
          className="flex-row items-center gap-2 py-1">
          <Text className="min-w-0 flex-1 text-sm text-muted-foreground" numberOfLines={1}>{l.name}</Text>
          <Text className="text-sm tabular-nums text-muted-foreground line-through">{formatWeight(l.from, l.unit)}</Text>
          <Text className="text-sm font-medium tabular-nums text-foreground">{formatWeight(l.to, l.unit)}</Text>
        </View>
      ))}
      {more > 0 ? <Caption className="py-1">{`And ${more} more`}</Caption> : null}
      {lifts?.length === 0 ? <Caption className="py-1">No weights to lower yet.</Caption> : null}
      {halfSets !== null ? (
        <View className="min-h-11 flex-row items-center justify-between">
          <Body className="text-sm text-foreground">Half the sets</Body>
          <Switch value={halfSets} onValueChange={onHalfSets} accessibilityLabel="Half the sets today" />
        </View>
      ) : null}
    </View>
  );
}
