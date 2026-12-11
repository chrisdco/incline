import { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { X } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { AiMark } from '@/components/ai/ai-mark';
import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import type { AskNote, AskNoteKind } from '@/contracts/coaching/ask-notes';
import type { MascotMood } from '@/contracts/visual/mascot';
import { tabBarHidden } from '@/hooks/use-tab-bar-scroll';
import { newUuid } from '@/lib/uuid';
import { useAskNotes } from '@/store/ask-notes-store';
import { motionCurve, motionDuration } from '@/styles/motion';

/** How long a note stays before tucking back into the button. */
const STAY_MS = 8000;
const GROW = { duration: motionDuration.enter, easing: Easing.bezier(...motionCurve.out) };
const TUCK = { duration: motionDuration.exit, easing: Easing.bezier(...motionCurve.out) };
/** Width while it sits above the Ask button; it spans the screen once the bar tucks away. */
const NARROW = 260;
const EDGE = 16;
const MOOD: Record<AskNoteKind, MascotMood> = { missed: 'concerned', phase: 'happy', stall: 'think' };

/**
 * Today's Ask note, growing out of the Ask button (ASK-UI.md "Where Ask
 * sits"): a small solid card above the button that stays STAY_MS, then tucks
 * back in. Tap opens Ask with the note's question; × puts it away. Opacity
 * and scale from the button's corner only, no bounce, none with reduced motion.
 *
 * When the bar hides on scroll, the note takes the bar's slot instead of
 * hanging in the air: it slides down to `floor` and widens to the screen
 * edges, on the same value that moves the bar (tabBarHidden), so the two
 * move as one. Scroll back up and it returns above the button.
 */
export function AskNoteCard({ docked, floor, visible }: { docked: number; floor: number; visible: boolean }) {
  const note = useAskNotes((s) => s.current);
  return note && visible ? <Card key={note.id} note={note} docked={docked} floor={floor} /> : null;
}

function Card({ note, docked, floor }: { note: AskNote; docked: number; floor: number }) {
  const { width: screen } = useWindowDimensions();
  const narrowLeft = Math.max(EDGE, screen - EDGE - NARROW);
  const router = useRouter();
  const markShown = useAskNotes((s) => s.markShown);
  const putAway = useAskNotes((s) => s.putAway);
  const reduced = useReducedMotion();
  const [shownAt] = useState(() => Date.now());
  const t = useSharedValue(reduced ? 1 : 0);

  const tuck = (then?: () => void) => {
    if (reduced) {
      putAway();
      then?.();
      return;
    }
    t.value = withTiming(0, TUCK);
    setTimeout(() => {
      putAway();
      then?.();
    }, TUCK.duration);
  };

  useEffect(() => {
    markShown(note.id, shownAt);
    if (!reduced) t.value = withTiming(1, GROW);
    const stay = setTimeout(() => {
      t.value = reduced ? 0 : withTiming(0, TUCK);
      setTimeout(putAway, reduced ? 0 : TUCK.duration);
    }, STAY_MS);
    return () => clearTimeout(stay);
  }, [note.id, shownAt, markShown, putAway, reduced, t]);

  const style = useAnimatedStyle(() => {
    const h = tabBarHidden.value;
    return {
      opacity: t.value,
      left: narrowLeft + (EDGE - narrowLeft) * h,
      bottom: docked + (floor - docked) * h,
      transform: [{ scale: 0.9 + 0.1 * t.value }],
    };
  });

  return (
    <Animated.View
      style={[{ position: 'absolute', right: EDGE, transformOrigin: 'bottom right' }, style]}
      // One step above the cards and the bar (surface3), so it reads as on top of them.
      className="rounded-2xl border border-divider bg-surface3 shadow-lg">
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={`${note.title}. ${note.body} Opens Ask.`}
        onPress={() =>
          tuck(() => router.push(`/(app)/chat/${newUuid()}?q=${encodeURIComponent(note.ask)}` as Href))
        }
        pressedOpacity={0.7}
        className="flex-row gap-3 p-3 pr-9">
        <Mascot mood={MOOD[note.kind]} size={22} fallback={<Icon icon={AiMark} size={22} color="primary" />} />
        <View className="flex-1 gap-0.5">
          <Text className="text-sm font-semibold">{note.title}</Text>
          <Caption className="text-muted-foreground">{note.body}</Caption>
        </View>
      </Tappable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        hitSlop={10}
        onPress={() => tuck()}
        className="absolute right-2 top-2 p-1">
        <Icon icon={X} size={16} color="muted-foreground" />
      </Pressable>
    </Animated.View>
  );
}
