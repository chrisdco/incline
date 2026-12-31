import { Platform, type LayoutChangeEvent } from 'react-native';
import { useAnimatedKeyboard, useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';

/**
 * Lifts a bottom-pinned view (Ask's floating composer) above the Android
 * keyboard, frame by frame with the keyboard. iOS keeps KeyboardAvoidingView.
 *
 * Edge-to-edge Android doesn't always resize the window for the keyboard, so
 * we can't rely on `softwareKeyboardLayoutMode: resize`. Where it does resize,
 * the container's height already shrank: only the part the resize didn't
 * cover is added, so the view is never lifted twice.
 *
 * `resting` is how far the view already sits above the screen bottom's inset
 * area (the safe-area inset under it), which the keyboard covers too.
 * Spread `onLayout` on the full-height container the view is pinned to.
 */
export function useKeyboardLift(resting: number) {
  const keyboard = useAnimatedKeyboard();
  const full = useSharedValue(0);
  const now = useSharedValue(0);
  const android = Platform.OS === 'android';

  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    now.value = h;
    if (h > full.value) full.value = h;
  };

  const lift = useDerivedValue(() => (android ? Math.max(0, keyboard.height.value - resting - Math.max(0, full.value - now.value)) : 0));
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  /** Makes room instead of moving up: for a list read from the top, whose first rows must stay in view. */
  const room = useAnimatedStyle(() => ({ paddingBottom: lift.value }));

  return { onLayout, style, room };
}
