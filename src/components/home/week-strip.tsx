import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Check } from 'lucide-react-native';

import { cn } from '@/lib/cn';
import { Icon } from '@/components/common/icon';
import { Caption, Text } from '@/components/common/text';

const DAY_MS = 86_400_000;
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Local midnight of the first day of `now`'s week. */
export function weekStartMs(now: number, weekStartsOn: 'monday' | 'sunday'): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() - (weekStartsOn === 'monday' ? 1 : 0) + 7) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

type Week = {
  /** Start times of finished workouts (any range; only this week counts). */
  trainedAt: number[];
  weekStartsOn: 'monday' | 'sunday';
  /** The caller's clock (render stays pure). */
  now: number;
};

const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function weekOf({ trainedAt, weekStartsOn, now }: Week) {
  const start = weekStartMs(now, weekStartsOn);
  // DST-safe: index by calendar day, not by 24h steps.
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });
  const keys = new Set(days.map(keyOf));
  const mine = trainedAt.filter((t) => t >= start && t < start + 8 * DAY_MS).map((t) => keyOf(new Date(t))).filter((k) => keys.has(k));
  return { days, trained: new Set(mine), sessions: mine.length };
}

/** "2 of 4 this week · 3-week streak": Home's week in one line. */
export function WeekLine({
  goal,
  streakWeeks,
  action,
  ...week
}: Week & {
  /** Weekly goal; 0 = none. */
  goal: number;
  streakWeeks: number;
  /** Trailing link (Ask about the week). */
  action?: ReactNode;
}) {
  const { sessions } = weekOf(week);
  const parts = [goal > 0 ? `${sessions} of ${goal} this week` : `${sessions} workout${sessions === 1 ? '' : 's'} this week`];
  if (streakWeeks > 1) parts.push(`${streakWeeks}-week streak`);
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Caption className="flex-1">{parts.join(' · ')}</Caption>
      {action}
    </View>
  );
}

/**
 * The seven days of this week: trained days filled with a tick, today ringed.
 * On Progress; Home says the week in one line (owner, 2026-12-30).
 */
export function WeekStrip(week: Week) {
  const { days, trained } = weekOf(week);
  const todayKey = keyOf(new Date(week.now));

  return (
    <View className="flex-row justify-between" accessible accessibilityLabel={`This week: trained ${trained.size} of 7 days`}>
      {days.map((d) => {
        const key = keyOf(d);
        const on = trained.has(key);
        const isToday = key === todayKey;
        return (
          <View key={key} className="items-center gap-1.5">
            <Text className={cn('text-xs', isToday ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{LETTERS[d.getDay()]}</Text>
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
  );
}
