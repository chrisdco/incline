import { useEffect, useState } from 'react';
import { Appearance, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { isSplashReleased, onSplashRelease } from '@/lib/splash';
import { useThemeHex } from '@/lib/theme';
import { useSettings } from '@/store/settings-store';

/**
 * The splash hand-off (CHARACTER.md "Splash"): the native splash shows the
 * Incline mark; this overlay draws the same mark in the same place, and when
 * the splash is released the i's dot and stem become Tilt's eyes, blink once,
 * and the app fades in. No native build: the native splash stays the logo.
 *
 * Steps are abrupt (Tilt's rule); only the dot and stem moving into place is
 * a short ease-out. Reduced motion or Tilt off: the logo just fades.
 * Storyboard: docs/design/tilt-v2.html.
 */

// Mark geometry (assets/brand/incline-mark.svg, 1024 box).
const TRI = 'M490 418 L582 489 Q585 492 581 494 L476 528 Q472 529 472 525 L487 421 Q488 416 490 418 Z';
const STEM = 'M594 541 L595 900 Q596 924 652 952 L652 955 L465 955 L465 952 Q522 924 523 900 L524 622 Q523 603 466 588 L465 584 Z';
// The native splash (app.json expo-splash-screen): 160 dp image; light draws
// the mark at 0.68 of the box (splash-mark-dark.png), dark at ~1.05 (icon-preview.png).
const BOX = 160;
const SPLASH = {
  light: { bg: '#f5f5f7', ink: '#09090b', scale: 0.68 },
  dark: { bg: '#111113', ink: '#f5f5f7', scale: 1.05 },
} as const;
// Eyes (mark coordinates): the dot lands left, the stem right; Tilt's 3:7 pills.
const EYE = { w: 72, h: 200, y: 750, left: 475, right: 643 };
const PILL_H = 330;

const MOVE_MS = 200;
const EYES_HOLD_MS = 220;
const BLINK_MS = 90;
const OPEN_HOLD_MS = 160;
const FADE_MS = 150;

type Step = 'logo' | 'move' | 'eyes' | 'blink' | 'open' | 'done';

export function SplashMorph() {
  // Mounted after the splash was already released (a remount): nothing to hand off.
  const [step, setStep] = useState<Step>(() => (isSplashReleased() ? 'done' : 'logo'));
  const reduced = useReducedMotion();
  const tiltOff = useSettings((s) => s.mascot) === 'off';
  const accent = useThemeHex().primary;
  const [scheme] = useState<'light' | 'dark'>(() => (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light'));
  const look = SPLASH[scheme];
  const k = BOX / 1024;
  const s = look.scale;
  const X = (x: number) => (512 + (x - 558) * s) * k;
  const Y = (y: number) => (512 + (y - 686) * s) * k;
  const L = (n: number) => n * s * k;

  const move = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    if (step !== 'logo') return;
    return onSplashRelease(() => {
      if (reduced || tiltOff) {
        fade.value = withTiming(0, { duration: FADE_MS });
        setTimeout(() => setStep('done'), FADE_MS);
        return;
      }
      setStep('move');
      move.value = withTiming(1, { duration: MOVE_MS, easing: Easing.out(Easing.cubic) });
    });
  }, [step, reduced, tiltOff, move, fade]);

  // Abrupt steps after the move: eyes, one blink, open, then the app fades in.
  useEffect(() => {
    const next: Partial<Record<Step, [Step, number]>> = {
      move: ['eyes', MOVE_MS],
      eyes: ['blink', EYES_HOLD_MS],
      blink: ['open', BLINK_MS],
      open: ['done', OPEN_HOLD_MS + FADE_MS],
    };
    const n = next[step];
    if (!n) return;
    if (step === 'open') setTimeout(() => (fade.value = withTiming(0, { duration: FADE_MS })), OPEN_HOLD_MS);
    const t = setTimeout(() => setStep(n[0]), n[1]);
    return () => clearTimeout(t);
  }, [step, fade]);

  // Plain numbers for the worklets (they can't call the helpers above).
  const dotDx = L(EYE.left - 528.5);
  const dotDy = L(EYE.y - 472.5);
  const stemDx = L(EYE.right - 559);
  const stemDy = L(EYE.y - 760);
  const stemShrink = 1 - EYE.h / PILL_H;
  const dot = useAnimatedStyle(() => ({
    transform: [
      { translateX: move.value * dotDx },
      { translateY: move.value * dotDy },
      { rotate: `${move.value * 60}deg` },
      { scale: 1 - move.value * 0.15 },
    ],
  }));
  const stem = useAnimatedStyle(() => ({
    transform: [{ translateX: move.value * stemDx }, { translateY: move.value * stemDy }, { scaleY: 1 - move.value * stemShrink }],
  }));
  const overlay = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (step === 'done') return null;
  const eyes = step === 'eyes' || step === 'blink' || step === 'open';
  const eyeH = step === 'blink' ? L(16) : L(EYE.h);
  const eye = (cx: number) => ({
    position: 'absolute' as const,
    left: X(cx) - L(EYE.w) / 2,
    top: Y(EYE.y) - eyeH / 2,
    width: L(EYE.w),
    height: eyeH,
    borderRadius: L(EYE.w) / 2,
    backgroundColor: accent,
  });

  return (
    <Animated.View
      testID="splash"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center' }, overlay]}>
      <View style={{ width: BOX, height: BOX }}>
        {eyes ? (
          <>
            <View style={eye(EYE.left)} />
            <View style={eye(EYE.right)} />
          </>
        ) : (
          <>
            <Animated.View style={[{ position: 'absolute', left: X(472), top: Y(416), width: L(113), height: L(113) }, dot]}>
              <Svg width="100%" height="100%" viewBox="472 416 113 113">
                <Path d={TRI} fill={look.ink} />
              </Svg>
            </Animated.View>
            {step === 'logo' ? (
              <View style={{ position: 'absolute', left: X(465), top: Y(541), width: L(187), height: L(414) }}>
                <Svg width="100%" height="100%" viewBox="465 541 187 414">
                  <Path d={STEM} fill={look.ink} />
                </Svg>
              </View>
            ) : (
              // The serifs drop (abrupt), the stem slides right and shortens.
              <Animated.View
                style={[
                  { position: 'absolute', left: X(559) - L(EYE.w) / 2, top: Y(760) - L(PILL_H) / 2, width: L(EYE.w), height: L(PILL_H), borderRadius: L(EYE.w) / 2, backgroundColor: look.ink },
                  stem,
                ]}
              />
            )}
          </>
        )}
      </View>
    </Animated.View>
  );
}
