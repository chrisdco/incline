import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import {
  idleBeat,
  isRestingMood,
  mascotLabel,
  mascotPicture,
  mascotShapes,
  TAP_HOLD_MS,
  TAP_MOOD,
  type MascotActName,
  type MascotGaze,
  type MascotMood,
  type MascotProp,
  type MascotPaint,
  type MascotStyle,
} from '@/contracts/visual/mascot';
import { useThemeHex } from '@/lib/theme';
import { useAppColorScheme } from '@/lib/use-color-scheme';
import { useSettings } from '@/store/settings-store';
import { CHART_SUPPORT_HEX } from '@/styles/tokens';

type Props = {
  mood: MascotMood;
  /** Rendered size in px; drawn on a 24 box. Keep it icon-sized (20–28). */
  size?: number;
  /** Force a look (Appearance previews); otherwise the person's choice. */
  styleOverride?: MascotStyle;
  /** Shown instead when the person turned the character off. */
  fallback?: ReactNode;
  /** A tap winks back. Only where it isn't inside another pressable. */
  tappable?: boolean;
  /** Freeze idle beats and acts (previews in a list). */
  still?: boolean;
  /** Look toward what it's about: the number beside it, the button below. */
  gaze?: MascotGaze;
  /** One thing held at the face's edge (MASCOT.md → Props). Widens the drawing to 32/24 of `size`. */
  prop?: MascotProp;
  /** A short arm toward the gaze side: "look here". Only where gaze alone isn't enough. */
  point?: boolean;
  /** Which side the hand goes on; defaults to where the eyes look. */
  side?: 'left' | 'right';
  /** A moving pose (2–3 frames swapped abruptly); reduced motion shows its rest pose. */
  act?: MascotActName;
};

/**
 * Incline's little character (docs/design/MASCOT.md). Icon-sized, abrupt:
 * mood changes swap the drawing on the next frame, no tween, no spring.
 * Resting moods blink or glance now and then unless motion is reduced.
 */
export function Mascot({ mood, size = 24, styleOverride, fallback = null, tappable = false, still = false, gaze, prop, point, side, act }: Props) {
  const pref = useSettings((s) => s.mascot);
  const look: MascotStyle | 'off' = styleOverride ?? pref;
  const hex = useThemeHex();
  const scheme = useAppColorScheme();
  const reduced = useReducedMotion();
  const [beat, setBeat] = useState<MascotMood | null>(null);
  // Act progress, tagged with its act so a new act starts from frame 0 without an effect.
  const [run, setRun] = useState<{ act: MascotActName | undefined; step: number }>({ act, step: 0 });
  const step = still || reduced ? Infinity : run.act === act ? run.step : 0;
  const pose = { gaze, prop, point, side };
  const picture = mascotPicture({ mood, pose, act, step, beat });
  const posed = Boolean(gaze || prop || point || act);

  useEffect(() => {
    if (look === 'off' || picture.holdMs === null) return;
    const t = setTimeout(() => setRun({ act, step: step + 1 }), picture.holdMs);
    return () => clearTimeout(t);
  }, [look, act, step, picture.holdMs]);

  const idle = look !== 'off' && !still && !reduced && isRestingMood(mood) && picture.holdMs === null;
  useEffect(() => {
    if (!idle) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const b = idleBeat(Math.random, { posed });
      timer = setTimeout(() => {
        setBeat(b.mood);
        timer = setTimeout(() => {
          setBeat(null);
          next();
        }, b.holdMs);
      }, b.waitMs);
    };
    next();
    return () => {
      clearTimeout(timer);
      setBeat(null);
    };
  }, [idle, posed]);

  // A tap wink clears itself; no chain to cancel beyond the one timer.
  useEffect(() => {
    if (beat !== TAP_MOOD) return;
    const t = setTimeout(() => setBeat(null), TAP_HOLD_MS);
    return () => clearTimeout(t);
  }, [beat]);

  if (look === 'off') return <>{fallback}</>;

  const paint: Record<MascotPaint, string> = {
    ink: hex.foreground,
    body: hex.primary,
    onBody: hex.background,
    spark: CHART_SUPPORT_HEX[scheme === 'dark' ? 'dark' : 'light'][0],
    muted: hex.mutedForeground,
  };
  const drawing = (
    <Svg width={(size * picture.width) / 24} height={size} viewBox={`0 0 ${picture.width} 24`}>
      {mascotShapes(look, picture.mood, picture.pose, picture.width).map((s, i) => {
        if (s.kind === 'rect') return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={paint[s.fill]} />;
        if (s.kind === 'circle')
          return <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ? paint[s.fill] : 'none'} stroke={s.stroke ? paint[s.stroke] : undefined} strokeWidth={s.width} />;
        return (
          <Path
            key={i}
            d={s.d}
            fill={s.fill ? paint[s.fill] : 'none'}
            stroke={s.stroke ? paint[s.stroke] : undefined}
            strokeWidth={s.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </Svg>
  );

  if (tappable) {
    return (
      <Pressable
        onPress={() => setBeat(TAP_MOOD)}
        hitSlop={8}
        accessibilityRole="image"
        accessibilityLabel={mascotLabel(mood, picture.pose.prop)}>
        {drawing}
      </Pressable>
    );
  }
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {drawing}
    </View>
  );
}
