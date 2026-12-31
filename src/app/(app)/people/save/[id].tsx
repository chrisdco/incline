import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';

import { useAppAuth } from '@/auth/use-app-auth';
import { FeatureGate } from '@/components/common/feature-gate';
import { ListSkeleton } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Body, Caption } from '@/components/common/text';
import { ExerciseThumb } from '@/components/exercise/exercise-media';
import { FlushGroup, Section } from '@/components/layout';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { routeWorkoutId, type SharedWorkout } from '@/contracts/social/people';
import { routineFromShared, type RoutineRow } from '@/contracts/social/save';
import { lookAtSharedRoutine, saveSharedRoutine } from '@/db/queries';
import { useDbQuery } from '@/hooks/use-data';
import { TABLES } from '@/lib/query-keys';
import { routineLine } from '@/lib/routine-text';
import { useSharedWorkout } from '@/lib/social';
import { writeOrSay } from '@/lib/write-or-say';
import { useFriends } from '@/store/friends-store';

/** How long Save waits to hear whether it is still shared; after that, what I looked at is what I get. */
const ASK_MS = 4000;

/** A look at what saving a friend's workout gives me, then Save. Nothing is written before that. */
export default function SaveWorkoutScreen() {
  return (
    <FeatureGate feature="share.copy" name="Saving workouts">
      <SaveWorkoutPage />
    </FeatureGate>
  );
}

function SaveWorkoutPage() {
  const router = useRouter();
  const id = routeWorkoutId(useLocalSearchParams<{ id: string }>().id);
  const { query } = useSharedWorkout(id);
  const workout = query.data;
  const rows = workout ? routineFromShared(workout) : [];
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScreenHeader title="Save as routine" />
      {workout && rows.length ? (
        <Look workout={workout} rows={rows} stillShared={() => Promise.race([query.refetch().then((r) => r.data !== null), new Promise<boolean>((done) => setTimeout(() => done(true), ASK_MS))])} />
      ) : (
        <View className="flex-1 px-4">
          {id && query.isPending ? (
            <ListSkeleton count={3} />
          ) : query.isError || workout ? (
            <ErrorState title="Couldn’t load this workout" description="Check your connection and try again." onRetry={() => void query.refetch()} />
          ) : (
            <EmptyState mood="idle" title="No longer shared" description="It was deleted, or isn’t shared with you any more. Nothing was saved." actionLabel="Go back" onAction={() => router.back()} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

function Look({ workout, rows, stillShared }: { workout: SharedWorkout; rows: RoutineRow[]; stillShared: () => Promise<boolean> }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { toast } = useToast();
  const { userId } = useAppAuth();
  const source = workout.origin ?? workout.id;
  const { data: look, error, refetch } = useDbQuery(TABLES.templates, ['sharedRoutine', workout.id, rows], () =>
    lookAtSharedRoutine(rows, { name: workout.name, person: workout.person, source }),
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = typed ?? look?.name ?? '';
  const first = workout.person.split(/\s+/)[0];
  const added = look?.rows.filter((r) => r.exerciseId == null).length ?? 0;

  const save = async () => {
    setSaving(true);
    // They may have stopped sharing it while I looked: then the page says so. Gone back meanwhile: nothing is saved.
    if ((await stillShared()) && navigation.isFocused()) {
      let saved = 0;
      const ok = await writeOrSay(toast, 'Couldn’t save the routine', 'routine.save-shared', async () => {
        saved = await saveSharedRoutine(rows, { name: name.trim(), minutes: workout.minutes, source });
      });
      if (ok) {
        // A copy of a copy belongs to someone else: the server says who.
        if (userId && source === workout.id) useFriends.getState().credit(userId, source, { handle: workout.handle, name: workout.person });
        toast({ title: 'Saved to your routines', variant: 'success' });
        if (navigation.isFocused()) router.replace(`/workout/${saved}` as Href);
        return;
      }
    }
    setSaving(false);
  };

  if (error) {
    return (
      <View className="flex-1 px-4">
        <ErrorState title="Couldn’t open your routines" description="Try again." onRetry={() => void refetch()} />
      </View>
    );
  }
  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding" enabled={Platform.OS === 'ios'}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {look?.have ? (
          <Card className="mb-4 flex-row items-center gap-3">
            <View className="min-w-0 flex-1">
              <Body className="font-semibold text-foreground">{source === workout.id ? 'You have this already' : 'You saved one like this'}</Body>
              <Caption className="mt-0.5" numberOfLines={1}>{look.have.name}</Caption>
            </View>
            <Button size="sm" variant="secondary" accessibilityLabel={`Open ${look.have.name}`} onPress={() => router.replace(`/workout/${look.have!.id}` as Href)}>
              Open it
            </Button>
          </Card>
        ) : null}
        <View className="gap-1">
          <Label>Name</Label>
          <Input value={name} onChangeText={setTyped} placeholder="e.g. Push day" maxLength={80} />
        </View>
        <Caption className="mt-2">{`From ${workout.person}. Your own weights are filled in when you train it; ${first}’s weights and effort stay with ${first}.`}</Caption>
        <Section title={`Exercises · ${(look?.rows ?? rows).length}`}>
          <FlushGroup>
            {(look?.rows ?? rows).map((row, i) => (
              <View key={`${i}-${row.name}`} className="flex-row gap-3 py-3">
                <ExerciseThumb name={row.name} />
                <View className="min-w-0 flex-1">
                  <Body className="font-medium text-foreground" numberOfLines={2}>{row.name}</Body>
                  <Caption className="mt-0.5 tabular-nums">{routineLine(row)}</Caption>
                  {'exerciseId' in row && row.exerciseId == null ? <Caption className="mt-0.5 font-medium text-foreground">New: added to your exercises</Caption> : null}
                </View>
              </View>
            ))}
          </FlushGroup>
        </Section>
      </ScrollView>
      <View className="border-t border-divider bg-background px-4 pb-4 pt-3">
        <Button size="lg" onPress={() => void save()} loading={saving} disabled={!look || !name.trim()}>
          {look?.have ? 'Save another' : added ? `Save with ${added} new exercise${added === 1 ? '' : 's'}` : 'Save routine'}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
