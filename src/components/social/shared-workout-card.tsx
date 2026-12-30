import { useState } from 'react';
import { View } from 'react-native';

import { Body, Caption, Text } from '@/components/common/text';
import { Num, splitUnit, StatBlock } from '@/components/layout';
import { Tappable } from '@/components/ui/tappable';
import type { SharedExercise, SharedWorkout } from '@/contracts/social/people';
import { formatVolume, formatWeight, formatWorkoutTime, relativeTime } from '@/db/calc';
import type { Unit } from '@/db/types';

const SHORT = 4;

/** Someone else's workout. Same reading order as WorkoutFeedCard; opens in place, as there is nothing more to load. */
export function SharedWorkoutCard({ workout, unit }: { workout: SharedWorkout; unit: Unit }) {
  const [open, setOpen] = useState(false);
  const [volume, volumeUnit] = splitUnit(formatVolume(workout.volumeKg, unit));
  const shown = open ? workout.exercises : workout.exercises.slice(0, SHORT);
  const more = workout.exercises.length - SHORT;
  return (
    <View className="bg-card p-4">
      <Body className="text-lg font-semibold text-foreground" numberOfLines={2}>
        {workout.name}
      </Body>
      <Caption>{relativeTime(Date.parse(workout.startedAt))}</Caption>
      <View className="mt-2 flex-row">
        <StatBlock align="start" label="Duration" value={formatWorkoutTime(workout.minutes * 60)} />
        <StatBlock align="start" label="Volume" value={<Num value={volume} unit={volumeUnit} className="text-lg font-semibold" />} />
        <StatBlock align="start" label="Sets" value={workout.sets} />
      </View>
      {shown.length ? (
        <View className="mt-3 border-t border-divider pt-2">
          <View className="flex-row items-center justify-between py-1">
            <Text className="text-xs text-muted-foreground">Exercise</Text>
            <Text className="text-xs text-muted-foreground">Best set</Text>
          </View>
          {shown.map((e, i) => (
            <View key={`${i}-${e.name}`} className="flex-row items-center gap-3 py-1.5">
              <Body className="min-w-0 flex-1 text-sm font-medium text-foreground" numberOfLines={1}>
                {e.name}
              </Body>
              <Text className="text-sm tabular-nums text-foreground">{best(e, unit)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {more > 0 ? (
        <Tappable onPress={() => setOpen(!open)} pressedOpacity={0.6} accessibilityRole="button" className="mt-1 min-h-11 justify-center">
          <Caption className="font-medium text-primary-text">{open ? 'Show less' : `+${more} more exercise${more === 1 ? '' : 's'}`}</Caption>
        </Tappable>
      ) : null}
    </View>
  );
}

function best(e: SharedExercise, unit: Unit): string {
  if (!e.best) return `${e.sets} set${e.sets === 1 ? '' : 's'}`;
  return e.best.weightKg > 0 ? `${formatWeight(e.best.weightKg, unit)} × ${e.best.reps}` : `${e.best.reps} reps`;
}
