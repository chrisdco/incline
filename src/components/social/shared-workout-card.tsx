import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { CommentButton } from '@/components/social/comments';
import { LikeButton } from '@/components/social/likes';
import { PersonAvatar } from '@/components/social/person-avatar';
import { Body, Caption, Text } from '@/components/common/text';
import { Num, splitUnit, StatBlock } from '@/components/layout';
import { Tappable } from '@/components/ui/tappable';
import type { SharedExercise, SharedWorkout } from '@/contracts/social/people';
import { formatVolume, formatWeight, formatWorkoutTime, relativeTime } from '@/db/calc';
import type { Unit } from '@/db/types';
import { useFeature } from '@/lib/access';

const SHORT = 3;

/**
 * Someone else's workout, in the reading order and spacing of WorkoutFeedCard
 * so both sit in one list. `showPerson`: in a feed, not on their own profile.
 */
export function SharedWorkoutCard({ workout, unit, showPerson = false }: { workout: SharedWorkout; unit: Unit; showPerson?: boolean }) {
  const router = useRouter();
  const likeable = useFeature('social.feed');
  const when = relativeTime(Date.parse(workout.startedAt));
  const more = workout.exercises.length - SHORT;
  return (
    <Tappable
      onPress={() => router.push(`/(app)/people/workout/${workout.id}` as Href)}
      pressedOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${workout.name} by ${workout.person}, ${when}. Open workout`}
      className="bg-card p-4">
      {showPerson ? <WorkoutPerson workout={workout} when={when} /> : null}
      <Body className={`text-lg font-semibold text-foreground ${showPerson ? 'mt-3' : ''}`} numberOfLines={2}>
        {workout.name}
      </Body>
      {showPerson ? null : <Caption>{when}</Caption>}
      <SharedWorkoutStats workout={workout} unit={unit} />
      {workout.exercises.length ? (
        <View className="mt-3 border-t border-divider pt-2">
          <View className="flex-row items-center justify-between py-1">
            <Text className="text-xs text-muted-foreground">Exercise</Text>
            <Text className="text-xs text-muted-foreground">Best set</Text>
          </View>
          {workout.exercises.slice(0, SHORT).map((e, i) => (
            <View key={`${i}-${e.name}`} className="flex-row items-center gap-3 py-1.5">
              <Body className="min-w-0 flex-1 text-sm font-medium text-foreground" numberOfLines={1}>
                {e.name}
              </Body>
              <Text className="text-sm tabular-nums text-foreground">{bestSetText(e, unit)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {more > 0 ? <Caption className="mt-2 font-medium text-primary-text">{`+${more} more exercise${more === 1 ? '' : 's'}`}</Caption> : null}
      {likeable ? (
        <View className="-mb-2 mt-1">
          <Reactions workout={workout} />
        </View>
      ) : null}
    </Tappable>
  );
}

/** Heart and comments, the same row on the card and on the workout's page. */
export function Reactions({ workout }: { workout: SharedWorkout }) {
  return (
    <View className="flex-row gap-2">
      <LikeButton workout={workout} />
      {workout.comments == null ? null : <CommentButton workout={workout.id} count={workout.comments} of={`${workout.name} by ${workout.person}`} />}
    </View>
  );
}

/** Whose it is; opens their profile. */
export function WorkoutPerson({ workout, when }: { workout: SharedWorkout; when: string }) {
  const router = useRouter();
  return (
    <Tappable
      onPress={(e) => {
        e.stopPropagation?.();
        router.push(`/(app)/people/${workout.handle}` as Href);
      }}
      pressedOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={`${workout.person}. Open profile`}
      className="min-h-11 flex-row items-center gap-3">
      <PersonAvatar name={workout.person} photo={workout.photo} size={40} />
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
          {workout.person}
        </Text>
        <Caption>{when}</Caption>
      </View>
    </Tappable>
  );
}

export function SharedWorkoutStats({ workout, unit }: { workout: SharedWorkout; unit: Unit }) {
  const [volume, volumeUnit] = splitUnit(formatVolume(workout.volumeKg, unit));
  return (
    <View className="mt-2 flex-row">
      <StatBlock align="start" label="Duration" value={formatWorkoutTime(workout.minutes * 60)} />
      <StatBlock align="start" label="Volume" value={<Num value={volume} unit={volumeUnit} className="text-lg font-semibold" />} />
      <StatBlock align="start" label="Sets" value={workout.sets} />
    </View>
  );
}

export function bestSetText(e: SharedExercise, unit: Unit): string {
  if (!e.best) return `${e.sets} set${e.sets === 1 ? '' : 's'}`;
  return e.best.weightKg > 0 ? `${formatWeight(e.best.weightKg, unit)} × ${e.best.reps}` : `${e.best.reps} reps`;
}
