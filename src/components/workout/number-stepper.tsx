import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AppState, Keyboard, View, type StyleProp, type TextInputInstance, type ViewStyle } from 'react-native';
// Gesture-handler TextInput cooperates with the parent Swipeable: a swipe
// starting on the input still drives the row instead of being eaten by focus.
import { TextInput } from 'react-native-gesture-handler';

import { cn } from '@/lib/cn';
import { Text } from '@/components/common/text';
import { clamp } from '@/db/calc';
import { PLACEHOLDER_COLOR } from '@/constants/config';
import { SET_INPUT_HEIGHT } from './set-layout';
import { cleanDecimalInput } from '@/lib/decimal-input';
import { holdOpenNumber } from '@/lib/open-number';

export interface NumberStepperHandle {
  /** Focus the input. */
  focus: () => void;
}

/**
 * Fixed-size numeric field. Always mounts a TextInput (never swaps with a
 * Pressable) so tapping to edit cannot reflow the row / scroll the session.
 */
export function NumberStepper({
  ref,
  value,
  onChange,
  min = 0,
  max = 1000,
  decimals = 0,
  onSubmitNext,
  label,
  className,
  style,
  step: _step,
  suffix,
  onFocus,
}: {
  ref?: Ref<NumberStepperHandle>;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  decimals?: number;
  onSubmitNext?: () => void;
  /** Screen-reader name — "Weight, set 2" / "Reps, set 2". */
  label?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
  step?: number;
  suffix?: string;
  /** Fires when an edit starts (before any draft is typed). */
  onFocus?: () => void;
}) {
  void _step;
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value > 0 ? String(value) : '');
  const inputRef = useRef<TextInputInstance>(null);
  const committedRef = useRef(false);

  useImperativeHandle(ref, () => ({
    focus: () => {
      inputRef.current?.focus();
    },
  }), []);

  useEffect(() => {
    if (!focused) setDraft(value > 0 ? String(value) : '');
  }, [value, focused]);

  const commit = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    const parsed = parseFloat(draft.replace(',', '.'));
    const next = Number.isFinite(parsed) ? clamp(parsed, min, max) : min;
    const scale = 10 ** decimals;
    onChange(Math.round(next * scale) / scale);
    setFocused(false);
  };

  // No deps on purpose: the held save must see the latest draft.
  useEffect(() => {
    if (!focused) return;
    const save = () => {
      commit();
      inputRef.current?.blur();
    };
    const release = holdOpenNumber(save);
    // Android's Back hides the keyboard but keeps the cursor in the field.
    const hidden = Keyboard.addListener('keyboardDidHide', save);
    // A call or a locked phone: the app may be killed before the cursor leaves.
    // An emptied field is mid-edit, not a zero.
    const away = AppState.addEventListener('change', (state) => {
      if (state === 'background' && draft.trim() !== '') save();
    });
    return () => {
      release();
      hidden.remove();
      away.remove();
    };
  });

  return (
    <View
      className={cn('flex-row items-center justify-center', className)}
      style={[{ height: SET_INPUT_HEIGHT }, style]}>
      <TextInput
        ref={inputRef}
        value={focused ? draft : value > 0 ? String(value) : ''}
        placeholder="—"
        placeholderTextColor={PLACEHOLDER_COLOR}
        onFocus={() => {
          committedRef.current = false;
          setFocused(true);
          setDraft(value > 0 ? String(value) : '');
          onFocus?.();
        }}
        onChangeText={(t) => {
          committedRef.current = false;
          setDraft(cleanDecimalInput(t));
        }}
        onBlur={commit}
        onSubmitEditing={() => {
          commit();
          onSubmitNext?.();
        }}
        keyboardType="decimal-pad"
        returnKeyType={onSubmitNext ? 'next' : 'done'}
        accessibilityLabel={label ?? (suffix ? `Value in ${suffix}` : 'Numeric value')}
        accessibilityValue={{ text: focused ? draft : value > 0 ? String(value) : 'Empty' }}
        style={{
          height: SET_INPUT_HEIGHT,
          flex: 1,
          paddingVertical: 0,
          includeFontPadding: false,
          textAlignVertical: 'center',
          textAlign: 'center',
          fontSize: 16,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
        }}
        className="rounded-xl bg-muted/60 px-1 text-foreground"
      />
      {suffix && !focused ? (
        <Text className="absolute right-2 text-xs text-muted-foreground">{suffix}</Text>
      ) : null}
    </View>
  );
}
