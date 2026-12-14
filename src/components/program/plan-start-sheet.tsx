import { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/common/chip';
import { Caption } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { addDays } from '@/contracts/plans/plan-progress';

/** The next 8 days from today (local midnight), today first. */
function nextDays(now: number): number[] {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return Array.from({ length: 8 }, (_, i) => addDays(d.getTime(), i));
}

function label(day: number, i: number): string {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  return new Date(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
}

/**
 * When a plan starts (PLANS.md §4a): today, or a day this coming week. Weeks
 * run from that day, so starting on a Monday gives Monday-to-Sunday weeks.
 * Until then Home keeps suggesting from history and says when it starts.
 */
export function PlanStartSheet({
  open,
  onOpenChange,
  name,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onStart: (startsOn: number) => void;
}) {
  const [days] = useState(() => nextDays(Date.now()));
  const [pick, setPick] = useState(0);
  const chosen = days[pick]!;
  const weekday = new Date(chosen).toLocaleDateString(undefined, { weekday: 'long' });
  const lastDay = new Date(addDays(chosen, 6)).toLocaleDateString(undefined, { weekday: 'long' });
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`Start ${name}`}>
      <View className="gap-4 pb-4">
        <View className="flex-row flex-wrap gap-2">
          {days.map((d, i) => (
            <Chip key={d} label={label(d, i)} selected={pick === i} onPress={() => setPick(i)} />
          ))}
        </View>
        <Caption>
          {pick === 0
            ? `Weeks run from today, ${weekday} to ${lastDay}.`
            : `Weeks run ${weekday} to ${lastDay}. Until then, Home suggests from your recent training.`}
          {' A missed session moves to your next free day; a missed week pauses the plan.'}
        </Caption>
        <Button onPress={() => onStart(chosen)}>
          {pick === 0 ? 'Start today' : `Start ${label(chosen, pick)}`}
        </Button>
      </View>
    </Sheet>
  );
}
