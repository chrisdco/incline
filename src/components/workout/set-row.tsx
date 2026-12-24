import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Tappable } from '@/components/ui/tappable';

import { cn } from '@/lib/cn';
import { Text } from '@/components/common/text';
import { Icon } from '@/components/common/icon';
import { Check, Trash2 } from 'lucide-react-native';
import { useHaptics } from '@/hooks/use-haptics';
import * as Haptics from 'expo-haptics';
import { NumberStepper, type NumberStepperHandle } from './number-stepper';
import { SET_CELL, SET_ROW_HEIGHT } from './set-layout';
import { formatWeight } from '@/db/calc';
import { commitOpenNumber } from '@/lib/open-number';
import { createWeightEdit, kgToInput } from '@/lib/units';
import type { SetType, Unit } from '@/db/types';

export interface SetRowHandle {
  focusWeight: () => void;
}

const SET_TYPE_LETTER: Record<Exclude<SetType, 'working'>, string> = {
  warmup: 'W',
  drop: 'D',
  failure: 'F',
};

const SET_TYPE_LETTER_COLOR: Record<Exclude<SetType, 'working'>, string> = {
  warmup: 'text-warning',
  drop: 'text-info',
  failure: 'text-destructive',
};

const SET_TYPE_LABEL: Record<SetType, string> = {
  working: 'Working set',
  warmup: 'Warm-up',
  drop: 'Drop set',
  failure: 'To failure',
};

/** A single set row: index, previous, weight, reps, and a complete toggle.
 *
 * Reference anatomy (Hevy Sep 30 shot — do not regress): fixed number +
 * tick at the edges; PREV dim text flexes widest (full "36.29kg×10"
 * centered, never a box); KG/REPS share the rest equally. Uniform gaps,
 * tick snug. Locked to set-layout.ts proportions — device screenshot
 * required before any geometry change. Row edges stay square: a rounded
 * row lets the red swipe-delete action show at its corners. The row has an
 * opaque base under the translucent completed tint for the same reason.
 * RPE: one inline prompt for the set just finished, then "@8" under the set
 * number; edit from the set menu (tap the number).
 * Dirty reps (WORKOUT-SETS.md): "dirty" under the number in warning colour,
 * replacing "@RPE". Long-press the tick to complete and mark it in one go.
 * Drop sets: "D" in place of the number plus a thin info-coloured bar on the
 * left edge, so a drop reads as part of the set above it. Columns never
 * move (no indent): the bar is absolute.
 */
export function SetRow({
  ref,
  index,
  weight,
  reps,
  previousWeight,
  previousReps,
  completed,
  isNext = false,
  unit,
  setType = 'working',
  rpe = null,
  repQuality = null,
  number,
  onChangeWeight,
  onChangeReps,
  onApplyPrevious,
  onToggleComplete,
  onLongPressComplete,
  onRemove,
  onSubmitReps,
  onOpenSetType,
}: {
  ref?: Ref<SetRowHandle>;
  index: number;
  weight: number;
  reps: number;
  previousWeight?: number;
  previousReps?: number;
  completed: boolean;
  /** True for the next incomplete set — gets the primary CTA treatment. */
  isNext?: boolean;
  unit: Unit;
  setType?: SetType;
  /** Shown as "@8" under the set number; edited from the set menu. */
  rpe?: number | null;
  /** 'dirty' shows "dirty" under the number. */
  repQuality?: 'dirty' | null;
  /** Shown set number; drops don't take one. Defaults to index + 1. */
  number?: number;
  onChangeWeight: (v: number) => void;
  onChangeReps: (v: number) => void;
  onApplyPrevious?: () => void;
  onToggleComplete?: () => void;
  /** Long-press on the tick: complete (if needed) and mark dirty reps. */
  onLongPressComplete?: () => void;
  onRemove?: () => void;
  onSubmitReps?: () => void;
  /** When provided, the set number becomes a button opening the set-type menu. */
  onOpenSetType?: () => void;
}) {
  const weightRef = useRef<NumberStepperHandle>(null);
  const repsRef = useRef<NumberStepperHandle>(null);
  const swipeRef = useRef<SwipeableMethods>(null);
  const [weightEdit] = useState(createWeightEdit);

  useImperativeHandle(ref, () => ({ focusWeight: () => weightRef.current?.focus() }), []);

  const { impact, selection, notify } = useHaptics();

  const hasPrevious = previousWeight !== undefined && previousWeight > 0;
  const isDrop = setType === 'drop';
  const dirty = repQuality === 'dirty';
  const shownNumber = number ?? index + 1;
  /** Said out loud by screen readers, so five ticks don't sound the same. */
  const spokenSet = isDrop ? `drop set after set ${shownNumber}` : `set ${shownNumber}`;

  const toggleClass = cn(
    'h-11 w-11 items-center justify-center rounded-full border-2',
    completed
      ? 'border-success bg-success'
      : isNext
        ? 'border-primary' // ring only: a tinted fill read as already done
        : 'border-muted-foreground/40',
  );
  const toggleIconColor = completed ? 'success-foreground' : isNext ? 'primary' : 'muted-foreground';

  // Opaque outer layer: the completed tint is translucent, and the red
  // swipe-delete action sits underneath the row.
  const row = (
    <View className="w-full bg-background">
    <View
      style={{ height: SET_ROW_HEIGHT }}
      className={cn('w-full flex-row items-center gap-2 px-1', completed && 'bg-success/8')}>
      {isDrop ? <View pointerEvents="none" className="absolute bottom-1.5 left-0 top-1.5 w-0.5 rounded-full bg-info/70" /> : null}
      {/* Layout lives on plain Views: NativeWind drops a Pressable's style
          *function* when className is also set, so widths given there never
          applied and SET/PREV collapsed to their text (Oct 29 screenshots). */}
      <View style={SET_CELL.index} className="self-stretch">
      <Tappable
        pressedOpacity={0.55}
        className="flex-1 items-center justify-center"
        disabled={!onOpenSetType}
        onPress={onOpenSetType}
        android_ripple={{ color: 'rgba(0,0,0,0.08)', borderless: false }}
        accessibilityRole={onOpenSetType ? 'button' : undefined}
        accessibilityLabel={onOpenSetType ? `${isDrop ? 'Drop set' : `Set ${shownNumber}: ${SET_TYPE_LABEL[setType]}`}${dirty ? ', dirty reps' : rpe != null ? `, RPE ${rpe}` : ''}. Activate to change type, RPE or form.` : undefined}
        hitSlop={6}>
        <Text className={cn('text-sm font-bold', isDrop ? SET_TYPE_LETTER_COLOR.drop : 'text-foreground')}>{isDrop ? 'D' : shownNumber}</Text>
        {dirty ? (
          // eslint-disable-next-line no-restricted-syntax -- form tag sits under the 14pt set number inside a fixed-width cell
          <Text className="text-[9px] font-semibold leading-none text-warning">dirty</Text>
        ) : rpe != null && setType !== 'warmup' ? (
          // eslint-disable-next-line no-restricted-syntax -- RPE tag sits under the 14pt set number inside a fixed-width cell
          <Text className="text-[9px] font-semibold leading-none text-muted-foreground">@{rpe}</Text>
        ) : setType !== 'working' && !isDrop ? (
          // eslint-disable-next-line no-restricted-syntax -- set-type letter sits under the 14pt set number inside a fixed-width cell
          <Text className={cn('text-[9px] font-bold leading-none', SET_TYPE_LETTER_COLOR[setType])}>
            {SET_TYPE_LETTER[setType]}
          </Text>
        ) : null}
      </Tappable>
      </View>

      <View style={SET_CELL.prev} className="self-stretch">
      <Tappable
        pressedOpacity={0.55}
        className="flex-1 items-center justify-center"
        disabled={!hasPrevious || !onApplyPrevious}
        onPress={() => {
          commitOpenNumber();
          selection();
          onApplyPrevious?.();
        }}
        android_ripple={{ color: 'rgba(0,0,0,0.08)', borderless: true }}
        accessibilityRole={hasPrevious ? 'button' : undefined}
        accessibilityLabel={
          hasPrevious
            ? `Use previous ${formatWeight(previousWeight!, unit)} times ${previousReps ?? 0}`
            : undefined
        }
        hitSlop={6}>
        {hasPrevious ? (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={{ textAlign: 'center', fontSize: 12 }}
            className="text-muted-foreground">
            {formatWeight(previousWeight!, unit)} × {previousReps}
          </Text>
        ) : (
          <Text className="text-xs text-muted-foreground">—</Text>
        )}
      </Tappable>
      </View>

      <NumberStepper
        ref={weightRef}
        value={kgToInput(weight, unit)}
        onFocus={() => weightEdit.begin(unit)}
        onChange={(v) => {
          // `weight` is canonical kg; the field edits in the unit it was
          // focused in, even if the display unit flipped mid-edit.
          const kg = weightEdit.commit(v, weight, unit);
          if (kg != null) onChangeWeight(kg);
        }}
        decimals={2}
        label={`Weight, ${spokenSet}`}
        style={SET_CELL.input}
        onSubmitNext={() => repsRef.current?.focus()}
      />
      <NumberStepper
        ref={repsRef}
        value={reps}
        onChange={onChangeReps}
        label={`Reps, ${spokenSet}`}
        style={SET_CELL.input}
        onSubmitNext={onSubmitReps}
      />

      <View style={SET_CELL.done} className="items-center">
        {onToggleComplete ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`Complete ${spokenSet}`}
            accessibilityHint={onLongPressComplete ? 'Long-press to mark dirty reps' : undefined}
            accessibilityState={{ checked: completed }}
            onLongPress={
              onLongPressComplete
                ? () => {
                    commitOpenNumber();
                    notify(Haptics.NotificationFeedbackType.Warning);
                    onLongPressComplete();
                  }
                : undefined
            }
            delayLongPress={350}
            onPress={() => {
              commitOpenNumber();
              if (completed) {
                impact(Haptics.ImpactFeedbackStyle.Light);
              } else {
                impact(Haptics.ImpactFeedbackStyle.Medium);
              }
              if (!completed) notify(Haptics.NotificationFeedbackType.Success);
              onToggleComplete();
            }}
            hitSlop={8}
            className={toggleClass}>
            <Icon icon={Check} size={18} color={toggleIconColor} />
          </Pressable>
        ) : (
          <View className={toggleClass}>
            {completed ? <Icon icon={Check} size={18} color="success-foreground" /> : null}
          </View>
        )}
      </View>
    </View>
    </View>
  );

  if (!onRemove) return row;

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      // Full width, or the swipe wrapper sizes the row to its content and
      // PREV collapses: KG/REPS/DONE then sit left of their headers.
      containerStyle={{ width: '100%' }}
      childrenContainerStyle={{ width: '100%' }}
      friction={1}
      rightThreshold={48}
      overshootRight={false}
      renderRightActions={() => (
        <Pressable
          onPress={() => {
            notify(Haptics.NotificationFeedbackType.Warning);
            swipeRef.current?.close();
            onRemove();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${spokenSet}`}
          className="w-[72px] items-center justify-center bg-destructive">
          <Icon icon={Trash2} size={18} color="destructive-foreground" />
        </Pressable>
      )}>
      {row}
    </ReanimatedSwipeable>
  );
}
