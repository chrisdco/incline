import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import { create } from 'zustand';

import { Text } from '@/components/common/text';
import { Icon } from '@/components/common/icon';
import { useSettings } from '@/store/settings-store';

type ToastVariant = 'default' | 'success' | 'warning' | 'destructive' | 'info';

interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** Optional right-side action (e.g. Undo). Extends visibility while shown. */
  action?: ToastAction;
  /** Override auto-dismiss ms. `null` = sticky until tapped. */
  durationMs?: number | null;
  /** Haptic on show. Defaults: success plays, destructive never. */
  haptic?: boolean;
}

interface ToastItem extends Required<Pick<ToastOptions, 'title' | 'variant'>> {
  id: number;
  description?: string;
  action?: ToastAction;
  durationMs: number | null;
}

interface ToastContextValue {
  toast: (t: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * Bottom offset override for the snackbar. A screen that owns a bottom dock
 * (session: rest timer + keyboard) publishes its height here so the toast
 * stacks above it instead of colliding; null = default tab-bar clearance.
 */
export const useToastInset = create<{ bottom: number | null }>(() => ({ bottom: null }));

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

const DEFAULT_DURATION: Record<ToastVariant, number | null> = {
  default: 2500,
  info: 2500,
  success: 3000,
  warning: 4000,
  // Destructive carries the fix; it stays until tapped.
  destructive: null,
};

/** A sticky toast is read by now; the next screen change clears it. */
const STICKY_MIN_MS = 2500;

/** An action (Undo) needs time to reach with a thumb: never under 6s. */
const ACTION_MIN_MS = 6000;

function defaultDuration(variant: ToastVariant, hasAction: boolean): number | null {
  const base = DEFAULT_DURATION[variant];
  return hasAction && base != null ? Math.max(base, ACTION_MIN_MS) : base;
}

const variantIcon = {
  default: null,
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: XCircle,
  info: Info,
} as const;

const variantIconColor = {
  default: 'muted-foreground',
  success: 'success',
  warning: 'warning',
  destructive: 'destructive',
  info: 'info',
} as const;

/**
 * Bottom snackbar (Hevy-style placement: thumb zone, never covering the
 * header). One visible at a time, short queue behind it; tap dismisses.
 * Success/info confirm briefly, warnings linger, destructive sticks around
 * with the fix until tapped. Announced to screen readers on show.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const insetOverride = useToastInset((s) => s.bottom);
  const current = queue[0] ?? null;

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setQueue((prev) => prev.slice(1));
  }, []);

  const toast = useCallback<ToastContextValue['toast']>((t) => {
    const id = ++idRef.current;
    const variant = t.variant ?? 'default';
    const hapticsOn = useSettings.getState().hapticsEnabled;
    const wantHaptic = t.haptic ?? variant === 'success';
    if (wantHaptic && hapticsOn) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setQueue((prev) => {
      // Latest wins; keep at most two waiting so a burst can't stack screens.
      const next = [...prev, {
        id,
        title: t.title,
        description: t.description,
        variant,
        action: t.action,
        durationMs: t.durationMs !== undefined ? t.durationMs : defaultDuration(variant, !!t.action),
      }];
      return next.slice(-3);
    });
  }, []);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (current && current.durationMs != null) {
      timerRef.current = setTimeout(dismiss, current.durationMs);
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [current, dismiss]);

  // An error stays until tapped, but only where it happened: walking on to
  // another screen has seen it. A toast fired together with a navigation
  // (error + back) is younger than this and survives it.
  const pathname = usePathname();
  const shownAt = useRef(0);
  const currentId = current?.id;
  useEffect(() => {
    if (currentId != null) shownAt.current = Date.now();
  }, [currentId]);
  const sticky = useRef(false);
  useEffect(() => {
    sticky.current = current != null && current.durationMs == null;
  }, [current]);
  useEffect(() => {
    if (sticky.current && Date.now() - shownAt.current > STICKY_MIN_MS) dismiss();
  }, [pathname, dismiss]);

  const IconGlyph = current ? variantIcon[current.variant] : null;

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <View pointerEvents="box-none" className="absolute inset-0 z-50 justify-end" style={{ bottom: insetOverride ?? insets.bottom + 88 }}>
        {current ? (
          <View className="items-center px-6">
            <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(160)}>
              {/* Body and action are siblings, not nested Pressables: the action
                  owns its own touch, so Undo can never be eaten by the dismiss. */}
              <View className="flex-row items-center gap-2.5 rounded-2xl border border-border bg-card py-3 pl-4 pr-3 shadow-lg">
                <Pressable
                  onPress={dismiss}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={`${current.title}${current.description ? `. ${current.description}` : ''}. Tap to dismiss.`}
                  className="min-w-0 shrink flex-row items-center gap-2.5">
                  {IconGlyph ? <Icon icon={IconGlyph} size={18} color={variantIconColor[current.variant]} /> : null}
                  {/* shrink, not flex-1: the pill is shrink-wrapped (items-center), so flex-1 collapses the title to zero width. */}
                  <View className="min-w-0 shrink">
                    <Text className="text-sm font-semibold text-foreground">{current.title}</Text>
                    {current.description ? <Text className="mt-0.5 text-xs text-muted-foreground">{current.description}</Text> : null}
                  </View>
                </Pressable>
                {current.action ? (
                  <Pressable
                    onPress={() => {
                      const run = current.action?.onPress;
                      dismiss();
                      run?.();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={current.action.label}
                    hitSlop={8}
                    className="rounded-xl bg-primary/15 px-3 py-1.5">
                    <Text className="text-xs font-semibold text-primary-text">{current.action.label}</Text>
                  </Pressable>
                ) : null}
              </View>
            </Animated.View>
          </View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}
