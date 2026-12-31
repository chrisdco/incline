import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { ArrowUpRight, MoreHorizontal, Share2 } from 'lucide-react-native';
import { Icon } from '@/components/common/icon';
import { Tappable } from '@/components/ui/tappable';

import { Caption, Body, Text } from '@/components/common/text';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { MyReactions } from '@/components/social/likes';
import { ExerciseThumb } from '@/components/exercise/exercise-media';
import { Num, splitUnit, StatBlock } from '@/components/layout';
import { formatWorkoutTime, formatVolume, formatWeight, relativeTime } from '@/db/calc';
import { resolveWeightUnit } from '@/lib/units';
import { useSettings } from '@/store/settings-store';
import type { Counts } from '@/contracts/social/feed';
import type { FeedExercise, FeedWorkoutLog, Unit } from '@/db/types';

const MAX_VISIBLE_EXERCISES = 3;
const THUMB = 32;
/** Cover photo: wide enough to read as the workout's picture, short enough that the lifts stay on screen. */
const COVER_ASPECT = 16 / 9;

/**
 * A completed workout in the Home feed (and the calendar's day list).
 *
 * Anatomy, checked against Strong's history card and Hevy's feed card
 * (2026-12): header (avatar · name · when) → workout name → stats (label over
 * value, like Hevy) → cover photo when the workout has one → exercise rows.
 * Rows follow Strong: the exercise name leads in medium weight and the best
 * set sits right-aligned in tabular digits, so the eye scans names down the
 * left and numbers down the right. A PR is the incline mark ↗ in the accent
 * beside the name (SYSTEM.md §4), never a box. Thumbs are 32 px and full
 * strength; set counts live in the stats line, not in every row.
 */
export function WorkoutFeedCard({
  log,
  unit,
  profileName,
  avatarUrl,
  you = false,
  counts,
  onMenuPress,
  className,
}: {
  log: FeedWorkoutLog;
  unit: Unit;
  profileName: string;
  avatarUrl?: string | null;
  /** Beside other people's workouts: says You. */
  you?: boolean;
  /** Likes and comments from friends; nothing shows while there are none. */
  counts?: Counts;
  /** Opens overflow sheet (edit / save routine / delete). Share has its own icon. */
  onMenuPress?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const exerciseWeightUnits = useSettings((s) => s.exerciseWeightUnits);
  const openDetail = () => router.push(`/summary/${log.id}`);
  const visibleExercises = log.exercises.slice(0, MAX_VISIBLE_EXERCISES);
  const hiddenCount = log.exercises.length - MAX_VISIBLE_EXERCISES;
  const setCount = log.exercises.reduce((n, e) => n + e.setCount, 0);
  const [volumeValue, volumeUnit] = splitUnit(formatVolume(log.totalVolume, unit));
  const cover = log.photos[0] ?? null;

  return (
    <Tappable
      onPress={openDetail}
      pressedOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${log.name}, ${relativeTime(log.startedAt)}. Open workout`}
      className={`bg-card p-4 ${className ?? ''}`}>
      <View className="flex-row items-center gap-3">
        <InitialsAvatar name={profileName} uri={avatarUrl} size={40} />
        <View className="flex-1">
          <Text className="text-sm font-semibold text-foreground">{you ? 'You' : profileName}</Text>
          <Caption>{relativeTime(log.startedAt)}</Caption>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            router.push(`/share/${log.id}` as Href);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Share workout"
          className="h-10 w-10 items-center justify-center rounded-xl">
          <Icon icon={Share2} size={18} color="muted-foreground" />
        </Pressable>
        {onMenuPress ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              onMenuPress();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`More options for ${log.name}`}
            className="h-10 w-10 items-center justify-center rounded-xl">
            <Icon icon={MoreHorizontal} size={20} color="muted-foreground" />
          </Pressable>
        ) : null}
      </View>

      <Body className="mt-3 text-lg font-semibold text-foreground" numberOfLines={2}>{log.name}</Body>

      <View className="mt-2 flex-row">
        <StatBlock align="start" label="Duration" value={formatWorkoutTime(log.durationSeconds)} />
        <StatBlock align="start" label="Volume" value={<Num value={volumeValue} unit={volumeUnit} className="text-lg font-semibold" />} />
        <StatBlock align="start" label="Sets" value={setCount} />
        {log.prCount > 0 ? (
          <StatBlock align="start" label="Records" value={log.prCount} tone="primary" />
        ) : null}
      </View>

      {cover ? (
        <View className="-mx-4 mt-3 overflow-hidden bg-surface2">
          <Image
            source={{ uri: cover.uri }}
            style={{ width: '100%', aspectRatio: COVER_ASPECT }}
            contentFit="cover"
            recyclingKey={cover.uri}
            accessibilityLabel="Workout photo"
          />
          {log.photos.length > 1 ? (
            <View className="absolute bottom-3 right-4 rounded-full bg-black/60 px-2 py-0.5">
              {/* Fixed white on the black/60 scrim over a photo — not a theme color. */}
              <Text className="text-xs font-semibold text-white">+{log.photos.length - 1}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {visibleExercises.length > 0 ? (
        <View className="mt-3 border-t border-divider pt-2">
          <View className="flex-row items-center justify-between py-1">
            <Text className="text-xs text-muted-foreground">Exercise</Text>
            <Text className="text-xs text-muted-foreground">Best set</Text>
          </View>
          {visibleExercises.map((ex) => (
            <Tappable
              key={ex.exerciseId}
              onPress={(e) => {
                e.stopPropagation?.();
                router.push(`/exercise/${ex.exerciseId}`);
              }}
              pressedOpacity={0.6}
              className="min-h-11 flex-row items-center gap-3 py-1.5"
              accessibilityRole="button"
              accessibilityLabel={`${ex.exerciseName}${ex.isPr ? ', personal record' : ''}. Open details`}>
              <ExerciseThumb name={ex.exerciseName} imageUrl={ex.imageUrl} size={THUMB} />
              <View className="min-w-0 flex-1 flex-row items-center gap-1">
                <Body className="flex-shrink text-sm font-medium text-foreground" numberOfLines={1}>
                  {ex.exerciseName}
                </Body>
                {ex.isPr ? <Icon icon={ArrowUpRight} size={14} color="primary" /> : null}
              </View>
              <BestSet ex={ex} unit={resolveWeightUnit(exerciseWeightUnits, ex.exerciseRefKey, unit)} />
            </Tappable>
          ))}
        </View>
      ) : null}

      {/* The workout detail lists every exercise with its sets. */}
      {hiddenCount > 0 ? (
        <Tappable
          onPress={(e) => {
            e.stopPropagation?.();
            openDetail();
          }}
          pressedOpacity={0.6}
          accessibilityRole="button"
          className="mt-1 py-1">
          <Caption className="font-medium text-primary-text">+{hiddenCount} more exercise{hiddenCount !== 1 ? 's' : ''}</Caption>
        </Tappable>
      ) : null}
      {counts && log.uuid ? (
        <View className="-mb-2 mt-1">
          <MyReactions id={log.uuid} name={log.name} counts={counts} />
        </View>
      ) : null}
    </Tappable>
  );
}

function BestSet({ ex, unit }: { ex: FeedExercise; unit: Unit }) {
  if (!ex.best) return <Caption className="tabular-nums">{ex.setCount} set{ex.setCount === 1 ? '' : 's'}</Caption>;
  if (!(ex.best.weight > 0)) {
    return <Num value={`${ex.best.reps}`} unit="reps" className="text-sm font-medium" unitClassName="text-xs" />;
  }
  const [weight, weightUnit] = splitUnit(formatWeight(ex.best.weight, unit));
  return (
    <Text numberOfLines={1} className="text-sm font-medium tabular-nums text-foreground">
      {weight}
      <Text className="text-xs font-normal text-muted-foreground">{` ${weightUnit ?? ''} `}</Text>
      × {ex.best.reps}
    </Text>
  );
}
