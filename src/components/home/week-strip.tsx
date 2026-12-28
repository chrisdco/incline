import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Check } from 'lucide-react-native';

import { cn } from '@/lib/cn';
import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';

const DAY_MS = 86_400_000;
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Local midnight of the first day of `now`'s week. */
export function weekStartMs(now: number, weekStartsOn: 'monday' | 'sunday'): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() - (weekStartsOn === 'monday' ? 1 : 0) + 7) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/**
 * Home's week, said once (UI pass, Home A): seven days, trained days filled
 * with a tick, today ringed, and one line under it. Replaces the three
 * stat boxes and the "This week" caption.
 */
export function WeekStrip({
  trainedAt,
  weekStartsOn,
  goal,
  streakWeeks,
  now,
  action,
}: {
  /** Start times of finished workouts (any range; only this week counts). */
  trainedAt: number[];
  weekStartsOn: 'monday' | 'sunday';
  /** Weekly goal; 0 = none. */
  goal: number;
  streakWeeks: number;
  /** The caller's clock (render stays pure). */
  now: number;
  /** Trailing link on the summary line (Ask about the week). */
  action?: ReactNode;
}) {
  const start = weekStartMs(now, weekStartsOn);
  // DST-safe: index by calendar day, not by 24h steps.
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });
  const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const trained = new Set(trainedAt.filter((t) => t >= start && t < start + 8 * DAY_MS).map((t) => keyOf(new Date(t))));
  const todayKey = keyOf(new Date(now));
  const count = days.filter((d) => trained.has(keyOf(d))).length;
  const sessions = trainedAt.filter((t) => t >= start && trained.has(keyOf(new Date(t)))).length;

  const parts = [goal > 0 ? `${sessions} of ${goal} this week` : `${sessions} workout${sessions === 1 ? '' : 's'} this week`];
  if (streakWeeks > 1) parts.push(`${streakWeeks}-week streak`);

  return (
    <View>
      <View
        className="flex-row justify-between"
        accessible
        accessibilityLabel={`This week: trained ${count} of 7 days`}>
        {days.map((d) => {
          const key = keyOf(d);
          const on = trained.has(key);
          const isToday = key === todayKey;
          return (
            <View key={key} className="items-center gap-1.5" accessibilityLabel={`${NAMES[d.getDay()]}${on ? ', trained' : ''}`}>
              <Text className={cn('text-xs', isToday ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {LETTERS[d.getDay()]}
              </Text>
              <View
                className={cn(
                  'h-8 w-8 items-center justify-center rounded-full',
                  on ? 'bg-primary' : 'bg-surface2',
                  isToday && !on && 'border-2 border-primary',
                )}>
                {on ? <Icon icon={Check} size={16} color="primary-foreground" /> : null}
              </View>
            </View>
          );
        })}
      </View>
      <View className="mt-2 flex-row items-center justify-between gap-3">
        <Caption className="flex-1">{parts.join(' · ')}</Caption>
        {action}
      </View>
    </View>
  );
}
