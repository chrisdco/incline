import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { askActivityOf, useChatRuns, type AskActivity } from '@/ai/chat-runs';
import { AiMark } from '@/components/ai/ai-mark';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { useSettings } from '@/store/settings-store';
import { motionCurve, motionDuration } from '@/styles/motion';

const SIZE = 26;
const FADE = { duration: motionDuration.state, easing: Easing.bezier(...motionCurve.out) };

/**
 * The Ask button's face (ASK-UI.md, "Where Ask sits"): the AI mark at rest,
 * crossfading to Tilt while an answer comes in (thinking) and while one is
 * waiting unseen (pleased). Opacity and a slight scale only, no bounce; no
 * motion with reduced motion. With the character off, a dot marks "ready".
 *
 * Cost at rest: one icon. The store selector returns a string, so streamed
 * parts (every 50 ms) don't re-render the button; only state changes do.
 */
export function AskButtonFace() {
  const activity = useChatRuns(askActivityOf);
  const characterOff = useSettings((s) => s.mascot) === 'off';
  const reduced = useReducedMotion();
  const showTilt = activity !== 'idle' && !characterOff;
  // Tilt's drawing is only created the first time it's needed, then kept
  // (frozen while hidden) so the fade back out has something to fade.
  const [tiltMounted, setTiltMounted] = useState(showTilt);
  if (showTilt && !tiltMounted) setTiltMounted(true);

  const t = useSharedValue(showTilt ? 1 : 0);
  useEffect(() => {
    t.value = reduced ? (showTilt ? 1 : 0) : withTiming(showTilt ? 1 : 0, FADE);
  }, [showTilt, reduced, t]);

  const markStyle = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ scale: 1 - 0.15 * t.value }] }));
  const tiltStyle = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: 0.85 + 0.15 * t.value }] }));

  return (
    <View style={{ width: SIZE, height: SIZE }}>
      <Animated.View style={[{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }, markStyle]}>
        <Icon icon={AiMark} size={SIZE} color="primary" />
      </Animated.View>
      {characterOff || !tiltMounted ? null : (
        <Animated.View style={[{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }, tiltStyle]}>
          <Mascot mood={activity === 'ready' ? 'happy' : 'think'} size={SIZE} still={activity === 'idle'} />
        </Animated.View>
      )}
      {characterOff && activity === 'ready' ? (
        <View className="absolute -right-1 -top-1 size-2.5 rounded-full bg-primary" />
      ) : null}
    </View>
  );
}

/** The button's spoken name follows what the face shows. */
export function askButtonLabel(activity: AskActivity): string {
  if (activity === 'thinking') return 'Ask Incline, answering';
  if (activity === 'ready') return 'Ask Incline, your answer is ready';
  return 'Ask Incline';
}
