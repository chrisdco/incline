import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import {
  idleBeat,
  isRestingMood,
  MASCOT_MOOD_COPY,
  mascotShapes,
  TAP_HOLD_MS,
  TAP_MOOD,
  type MascotMood,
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
  /** Freeze idle beats (previews in a list). */
  still?: boolean;
};

/**
 * Incline's little character (docs/design/MASCOT.md). Icon-sized, abrupt:
 * mood changes swap the drawing on the next frame, no tween, no spring.
 * Resting moods blink or glance now and then unless motion is reduced.
 */
export function Mascot({ mood, size = 24, styleOverride, fallback = null, tappable = false, still = false }: Props) {
  const pref = useSettings((s) => s.mascot);
  const look: MascotStyle | 'off' = styleOverride ?? pref;
  const hex = useThemeHex();
  const scheme = useAppColorScheme();
  const reduced = useReducedMotion();
  const [beat, setBeat] = useState<MascotMood | null>(null);

  const idle = look !== 'off' && !still && !reduced && isRestingMood(mood);
  useEffect(() => {
    if (!idle) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const b = idleBeat();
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
  }, [idle]);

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
  const shown = beat && (beat === TAP_MOOD || isRestingMood(mood)) ? beat : mood;
  const drawing = (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {mascotShapes(look, shown).map((s, i) => {
        if (s.kind === 'rect') return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={paint[s.fill]} />;
        if (s.kind === 'circle') return <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={paint[s.fill]} />;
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
        accessibilityLabel={`Incline, ${MASCOT_MOOD_COPY[mood]}`}>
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
