import type { ReactNode } from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Subtitle, Body, Caption } from './text';
import { AlertTriangle } from 'lucide-react-native';
import { Icon } from './icon';
import { Mascot } from './mascot';
import { FlushGroup, ListRow } from '@/components/layout';
import { useThemeHex } from '@/lib/theme';
import { useSettings } from '@/store/settings-store';
import Svg, { Circle } from 'react-native-svg';
import type { MascotActName, MascotMood, MascotProp } from '@/contracts/visual/mascot';

/**
 * Empty / error / loading states. Composed everywhere lists appear so the
 * product voice stays consistent.
 */
export function EmptyState({
  icon,
  mood,
  prop,
  act,
  title,
  description,
  actionLabel,
  onAction,
  steps,
  className,
}: {
  icon?: ReactNode;
  /** Show the character in this mood instead (icon stays the Off fallback). Not in pickers or the session. */
  mood?: MascotMood;
  /** A still prop (camera on photos, ruler on measurements…), looking up at the title's reader. */
  prop?: MascotProp;
  /** Or a moving pose: `search` for a search or filter with no match. */
  act?: MascotActName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** First-run screens: 2–3 real ways to start, as rows under the title (instead of one button). */
  steps?: EmptyStep[];
  className?: string;
}) {
  return (
    <View className={cn('items-center justify-center px-6 py-12', steps?.length && 'items-stretch', className)}>
      {mood ? (
        <View className="mb-4 items-center justify-center self-center">
          <AmbientDots />
          <Mascot mood={mood} prop={prop} act={act} size={32} fallback={icon ?? null} />
        </View>
      ) : icon ? (
        <View className="mb-4">{icon}</View>
      ) : null}
      <Subtitle className="text-center">{title}</Subtitle>
      {description ? <Body className="mt-1.5 text-center text-muted-foreground">{description}</Body> : null}
      {steps?.length ? (
        <FlushGroup className="mt-5 self-stretch">
          {steps.map((st) => (
            <ListRow key={st.label} title={st.label} subtitle={st.hint} onPress={st.onPress} />
          ))}
        </FlushGroup>
      ) : actionLabel && onAction ? (
        <Button variant="outline" size="sm" className="mt-5" onPress={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

export interface EmptyStep {
  label: string;
  hint?: string;
  onPress: () => void;
}

// The brand dot field (as behind Ask), small and fading out from Tilt.
const DOT_COLS = 11;
const DOT_ROWS = 7;
const DOT_GAP = 16;
const DOTS = Array.from({ length: DOT_COLS * DOT_ROWS }, (_, i) => {
  const x = i % DOT_COLS;
  const y = Math.floor(i / DOT_COLS);
  const o = Math.max(0, 0.5 - Math.hypot(x - (DOT_COLS - 1) / 2, (y - (DOT_ROWS - 1) / 2) * 1.3) / 8);
  return { cx: 8 + x * DOT_GAP, cy: 8 + y * DOT_GAP, o: Math.round(o * 100) / 100 };
}).filter((d) => d.o > 0.04);
const DOTS_W = 16 + (DOT_COLS - 1) * DOT_GAP;
const DOTS_H = 16 + (DOT_ROWS - 1) * DOT_GAP;

/** Faint dots behind Tilt on empty states; gone when the character is Off. Static, no motion. */
function AmbientDots() {
  const off = useSettings((s) => s.mascot) === 'off';
  const primary = useThemeHex().primary;
  if (off) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: DOTS_W, height: DOTS_H }}>
      <Svg width={DOTS_W} height={DOTS_H}>
        {DOTS.map((d) => (
          <Circle key={`${d.cx}-${d.cy}`} cx={d.cx} cy={d.cy} r={1.6} fill={primary} opacity={d.o} />
        ))}
      </Svg>
    </View>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'We couldn’t load this. Please try again.',
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <View className={cn('items-center justify-center px-6 py-12', className)}>
      <View className="mb-4">
        <Mascot mood="concerned" size={28} />
      </View>
      <Subtitle className="text-center">{title}</Subtitle>
      <Body className="mt-1.5 text-center text-muted-foreground">{description}</Body>
      {onRetry ? <Button variant="outline" size="sm" className="mt-5" onPress={onRetry}>Try again</Button> : null}
    </View>
  );
}

/**
 * Inline warning for a failed secondary read: the screen stays usable, the
 * failure is visible and retryable (never silently shown as "no data").
 */
export function InlineError({
  message,
  onRetry,
  retrying = false,
  className,
}: {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <View
      accessibilityRole="alert"
      className={cn('flex-row items-center gap-3 rounded-xl bg-warning/15 py-1 pl-4 pr-1', className)}>
      <Icon icon={AlertTriangle} size={16} color="warning" />
      <Caption className="flex-1 text-foreground">{message}</Caption>
      <Button variant="ghost" size="sm" onPress={onRetry} loading={retrying} accessibilityLabel="Retry loading">
        Retry
      </Button>
    </View>
  );
}

export function LoadingState({ className }: { className?: string }) {
  return <View className={cn('items-center justify-center py-12', className)} />;
}
