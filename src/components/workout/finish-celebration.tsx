import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { Body } from '@/components/common/text';
import { ConfettiBurst } from '@/components/workout/confetti-lottie';
import { getWorkoutCountInRange } from '@/db/queries';
import {
  celebrationKind,
  currentWeekBounds,
  finishCelebrationMessage,
} from '@/lib/finish-message';
import { useSettings } from '@/store/settings-store';

function useFinishMoment(active: boolean, prCount: number, short: boolean) {
  const hapticsEnabled = useSettings((s) => s.hapticsEnabled);
  const [message, setMessage] = useState<string | null>(null);
  const [showFx, setShowFx] = useState(false);

  useEffect(() => {
    if (!active) {
      setMessage(null);
      setShowFx(false);
      return;
    }

    let cancelled = false;
    const { startMs, endMs } = currentWeekBounds();
    getWorkoutCountInRange(startMs, endMs)
      .then((weekSessions) => {
        if (cancelled) return;
        const kind = celebrationKind({ prCount, weekSessions, short });
        setMessage(finishCelebrationMessage({ prCount, weekSessions, short }));
        setShowFx(kind === 'meaningful');
        if (hapticsEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
      })
      .catch(() => {
        if (cancelled) return;
        setMessage(finishCelebrationMessage({ prCount, weekSessions: 1, short }));
        setShowFx(false);
      });

    const hide = setTimeout(() => {
      if (!cancelled) setShowFx(false);
    }, 4200);

    return () => {
      cancelled = true;
      clearTimeout(hide);
    };
  }, [active, prCount, short, hapticsEnabled]);

  return { message, showFx };
}

/** Full-screen confetti (Modal) — Lottie first, Reanimated backup. */
export function FinishCelebrationOverlay({ active }: { active: boolean }) {
  if (!active) return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <ConfettiBurst />
      </View>
    </Modal>
  );
}

/**
 * Finish moment on summary: one plain line (the record card speaks for
 * itself), confetti only when meaningful.
 */
export function FinishCelebration({
  active,
  prCount,
  short,
}: {
  active: boolean;
  prCount: number;
  short: boolean;
}) {
  const { message, showFx } = useFinishMoment(active, prCount, short);

  if (!active) return null;

  return (
    <>
      <FinishCelebrationOverlay active={showFx} />
      {message ? (
        <Animated.View entering={FadeIn.duration(280)} exiting={FadeOut.duration(200)} className="mb-3">
          <Body className="text-base font-semibold text-foreground">{message}</Body>
        </Animated.View>
      ) : null}
    </>
  );
}
