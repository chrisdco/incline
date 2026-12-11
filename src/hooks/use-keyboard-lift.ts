import { Platform, type LayoutChangeEvent } from 'react-native';
import { useAnimatedKeyboard, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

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

  const style = useAnimatedStyle(() => {
    if (!android) return { transform: [{ translateY: 0 }] };
    const resized = Math.max(0, full.value - now.value);
    const lift = Math.max(0, keyboard.height.value - resting - resized);
    return { transform: [{ translateY: -lift }] };
  });

  return { onLayout, style };
}
