import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { FeatureGate } from '@/components/common/feature-gate';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Body, Caption, Text } from '@/components/common/text';
import { BLEED_MARGIN } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { useFeature } from '@/lib/access';
import { bestSetText, Reactions, SharedWorkoutStats, WorkoutPerson } from '@/components/social/shared-workout-card';
import { SummarySetTable } from '@/components/workout/summary-set-table';
import { routeWorkoutId, type SharedExercise, type SharedSet } from '@/contracts/social/people';
import { formatFullDateTime } from '@/db/calc';
import { isSetType, type Unit } from '@/db/types';
import { SCREEN_CONTENT } from '@/lib/layout';
import { setNumbers } from '@/lib/set-marker';
import { useKnownMe, useSharedWorkout } from '@/lib/social';
import { useSettings } from '@/store/settings-store';

/** Someone else's workout, every set, read only. The card you came from shows at once; the sets follow. */
export default function SharedWorkoutScreen() {
  return (
    <FeatureGate feature="social.follow" name="Friends">
      <SharedWorkoutPage />
    </FeatureGate>
  );
}

function SharedWorkoutPage() {
  const router = useRouter();
  const unit = useSettings((s) => s.unit);
  const likeable = useFeature('social.feed');
  const copyable = useFeature('share.copy');
  const id = routeWorkoutId(useLocalSearchParams<{ id: string }>().id);
  const { query, card } = useSharedWorkout(id);
  const retry = () => void query.refetch();
  // null is the server's answer: gone, whatever the card still says.
  const workout = query.data === null ? null : query.data ?? card;
  const full = query.data != null;
  const me = useKnownMe();
  // Mine is saved from its own summary. An answer without what a routine needs has nothing to save.
  const savable = copyable && workout?.handle !== me?.handle && !!query.data?.exercises.some((e) => e.plan);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title={workout?.name ?? 'Workout'} />
      {workout ? (
        <>
        <FlashList
          data={workout.exercises}
          keyExtractor={(e, i) => `${i}-${e.name}`}
          renderItem={({ item }) => (
            <View style={BLEED_MARGIN} className="bg-card px-4 pb-1 pt-3">
              <SharedSets exercise={item} unit={unit} />
            </View>
          )}
          ItemSeparatorComponent={Gap}
          contentContainerStyle={SCREEN_CONTENT}
          onRefresh={retry}
          refreshing={query.isRefetching}
          ListHeaderComponent={
            <View className="pb-4 pt-2">
              <WorkoutPerson workout={workout} when={formatFullDateTime(Date.parse(workout.startedAt))} />
              <View className="mt-2">
                <SharedWorkoutStats workout={workout} unit={unit} />
              </View>
            </View>
          }
          ListEmptyComponent={<Caption>No finished sets.</Caption>}
          ListFooterComponent={
            full ? null : query.isError ? (
              <View className="pt-4">
                <ErrorState title="Couldn’t load every set" description="These are the best sets. Check your connection and try again." onRetry={retry} />
              </View>
            ) : null
          }
        />
        {/* Within reach of the thumb, however long the workout is. */}
        {likeable || savable ? (
          <View className="min-h-14 flex-row items-center justify-between border-t border-divider px-4 py-1">
            {likeable ? <Reactions workout={workout} /> : <View />}
            {savable ? (
              <Button size="sm" variant="secondary" onPress={() => router.push(`/(app)/people/save/${workout.id}` as Href)}>
                Save as routine
              </Button>
            ) : null}
          </View>
        ) : null}
        </>
      ) : (
        <View className="flex-1 px-4">
          {id && query.isPending ? (
            <ListSkeleton count={3} />
          ) : query.isError ? (
            <ErrorState title="Couldn’t load this workout" description="Check your connection and try again." onRetry={retry} />
          ) : (
            <EmptyState mood="idle" title="No longer shared" description="It was deleted, or isn’t shared with you any more." actionLabel="Go back" onAction={() => router.back()} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function Gap() {
  return <View className="h-2" />;
}

function SharedSets({ exercise, unit }: { exercise: SharedExercise; unit: Unit }) {
  const sets = exercise.list?.map(row);
  return (
    <>
      <View className="mb-2 min-h-11 flex-row items-center gap-3">
        <Body className="min-w-0 flex-1 font-semibold text-foreground" numberOfLines={2}>
          {exercise.name}
        </Body>
        {exercise.list ? (
          <Caption className="tabular-nums">{`${exercise.sets} set${exercise.sets === 1 ? '' : 's'}`}</Caption>
        ) : (
          <Text className="text-sm tabular-nums text-foreground">{bestSetText(exercise, unit)}</Text>
        )}
      </View>
      {sets ? <SummarySetTable sets={sets} numbers={setNumbers(sets)} unit={unit} showRpe={false} prSetId={null} /> : null}
    </>
  );
}

const row = (s: SharedSet, id: number) => ({ id, weight: s.weightKg, reps: s.reps, rpe: null, setType: isSetType(s.kind) ? s.kind : ('working' as const) });
