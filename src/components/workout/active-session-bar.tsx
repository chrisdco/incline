import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronUp, Trash2 } from 'lucide-react-native';
import { Tappable } from '@/components/ui/tappable';

import { cn } from '@/lib/cn';
import { Icon } from '@/components/common/icon';
import { Text } from '@/components/common/text';
import { formatDuration } from '@/db/calc';
import { getWorkoutLog } from '@/db/queries';
import { pausedMsAt, useSessionEngine } from '@/features/session';
import { setCachedSession } from '@/lib/query-keys';

/**
 * Floating session bar shown above the tab bar when a workout is in progress.
 * Matches reference app style.
 */
export function ActiveSessionBar({
  logId,
  name,
  startedAt,
  leftOpenAt,
  onLeftOpen,
  nextExercise,
  refetch,
  onDiscard,
  embedded,
  compact,
  className,
}: {
  logId: number;
  name?: string;
  startedAt?: number;
  /** Nothing logged since then, for hours: the clock stops and the bar asks. */
  leftOpenAt?: number | null;
  onLeftOpen?: () => void;
  nextExercise?: string;
  refetch?: () => void;
  onDiscard?: () => void;
  /** Inside the native tab bar accessory: the system draws the capsule, so no own chrome. */
  embedded?: boolean;
  /** iOS minimized tab bar (inline placement): one line, no next exercise. */
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  // Pauses count here as they do inside the workout (known once it was opened).
  const pausedAt = useSessionEngine((s) => (s.logId === logId ? s.pausedAt : null));
  const totalPausedMs = useSessionEngine((s) => (s.logId === logId ? s.totalPausedMs : 0));
  const [elapsed, setElapsed] = useState(() => (startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0));

  useEffect(() => {
    if (!startedAt || leftOpenAt != null) return;
    const tick = () => {
      const now = Date.now();
      setElapsed(Math.floor((now - startedAt - pausedMsAt({ pausedAt, totalPausedMs }, now)) / 1000));
    };
    tick();
    if (pausedAt != null) return;
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [startedAt, pausedAt, totalPausedMs, leftOpenAt]);

  useEffect(() => {
    if (!refetch) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  const displayName = name ?? 'Workout';

  // Warm the reopen cache before pushing: by the time the push animation
  // finishes, the session screen usually mounts onto cached rows instead of
  // a spinner. Fire-and-forget — mount still refreshes from SQLite.
  const open = () => {
    if (leftOpenAt != null && onLeftOpen) return onLeftOpen();
    void getWorkoutLog(logId)
      .then((s) => {
        if (s) setCachedSession(s);
      })
      .catch(() => {});
    router.push(`/session/${logId}`);
  };

  return (
    <View
      style={embedded ? undefined : { borderRadius: 9999 }}
      className={cn(
        embedded
          ? 'flex-1 flex-row items-center px-2'
          : 'mx-4 mb-2 flex-row items-center border border-border bg-surface2 px-3 py-3 shadow-lg',
        className,
      )}>
      {/* Whole bar opens — only the trash circle deletes. */}
      <Tappable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel="Open workout"
        pressedOpacity={0.6}
        className={cn('items-center justify-center rounded-full bg-muted', embedded ? 'h-9 w-9' : 'h-14 w-14')}>
        <Icon icon={ChevronUp} size={embedded ? 20 : 30} color="foreground" />
      </Tappable>

      <Tappable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel="Open workout"
        pressedOpacity={0.6}
        className="flex-1 flex-row items-center px-2">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <View className={cn('h-3 w-3 rounded-full', leftOpenAt != null ? 'bg-muted-foreground' : 'bg-success')} />
            <Text className="shrink text-base font-semibold text-foreground" numberOfLines={1}>{displayName}</Text>
            {startedAt && leftOpenAt == null ? (
              <Text className="text-base text-muted-foreground">{formatDuration(elapsed)}</Text>
            ) : null}
          </View>
          {leftOpenAt != null && !compact ? (
            <Text className="text-base text-muted-foreground" numberOfLines={1}>Still training?</Text>
          ) : nextExercise && !compact ? (
            <Text className="text-base text-muted-foreground" numberOfLines={1}>{nextExercise}</Text>
          ) : null}
        </View>
      </Tappable>

      {onDiscard ? (
        <Tappable
          onPress={onDiscard}
          accessibilityRole="button"
          accessibilityLabel="Discard workout"
          hitSlop={8}
          pressedOpacity={0.6}
          className={cn('items-center justify-center rounded-full bg-muted', embedded ? 'h-9 w-9' : 'h-14 w-14')}>
          <Icon icon={Trash2} size={embedded ? 18 : 20} color="muted-foreground" />
        </Tappable>
      ) : null}
    </View>
  );
}
