import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Body, Caption } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { WorkoutFeedCard } from '@/components/workout/workout-feed-card';
import { WorkoutLogActionsSheet } from '@/components/workout/workout-log-actions-sheet';
import { CardSkeleton } from '@/components/common/skeleton';
import {
  createTemplateFromWorkoutLog,
  deleteWorkout,
  getWorkoutFeedForDay,
} from '@/db/queries';
import { useSettings } from '@/store/settings-store';
import { useProfile } from '@/hooks/use-data';
import { useMyPhotos } from '@/lib/profile-media';
import { useToast } from '@/components/ui/toast';
import { SCREEN_CONTENT } from '@/lib/layout';
import { parseDayParam } from '@/lib/route-params';
import { writeOrSay } from '@/lib/write-or-say';
import type { FeedWorkoutLog } from '@/db/types';
import { ScreenHeader } from '@/components/layout/screen-header';

/** Day detail: every completed workout for a calendar date, styled like the home feed. */
export default function DayScreen() {
  const { ms } = useLocalSearchParams<{ ms: string }>();
  // NaN / junk params fall back to today instead of "Invalid Date" (#207).
  const dayMs = parseDayParam(ms);
  const router = useRouter();
  const { toast } = useToast();
  const unit = useSettings((s) => s.unit);
  const { data: profile } = useProfile();
  const myPhotos = useMyPhotos(profile);
  const [state, setState] = useState<{ ms: number; items: FeedWorkoutLog[] | null }>({ ms: dayMs, items: null });
  const [menuLog, setMenuLog] = useState<FeedWorkoutLog | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  const reload = () => {
    getWorkoutFeedForDay(dayMs).then((logs) => {
      setState({ ms: dayMs, items: logs });
    });
  };

  useEffect(() => {
    let active = true;
    getWorkoutFeedForDay(dayMs).then((logs) => {
      if (active) setState({ ms: dayMs, items: logs });
    });
    return () => {
      active = false;
    };
  }, [dayMs]);

  const items = state.ms === dayMs ? state.items : null;

  const dateLabel = new Date(dayMs).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const onSaveAsRoutine = async () => {
    if (!menuLog || savingTemplate) return;
    const logId = menuLog.id;
    setSavingTemplate(true);
    setMenuLog(null);
    try {
      const templateId = await createTemplateFromWorkoutLog(logId);
      toast({ title: 'Routine saved', description: 'Open it from Workouts anytime.', variant: 'success' });
      router.push(`/template/${templateId}` as Href);
    } catch (e) {
      toast({
        title: 'Could not save routine',
        description: e instanceof Error ? e.message : 'Try again.',
        variant: 'destructive',
      });
    }
    setSavingTemplate(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScreenHeader
        title={dateLabel}
        subtitle={items ? `${items.length} workout${items.length !== 1 ? 's' : ''}` : undefined}
      />

      {items === null ? (
        <View className="px-4 pt-4">
          <CardSkeleton />
        </View>
      ) : items.length === 0 ? (
        <View className="items-center px-6 py-20">
          <Body className="font-semibold text-foreground">No workouts this day</Body>
          <Caption className="mt-1 text-center">Tap another date on the calendar to see its history.</Caption>
        </View>
      ) : (
        <FlatList
          data={items}
          renderItem={({ item }) => (
            <WorkoutFeedCard
              log={item}
              unit={unit}
              profileName={profile?.name?.trim() || 'Athlete'}
              avatarUrl={myPhotos.avatar.uri}
              onMenuPress={() => setMenuLog(item)}
            />
          )}
          keyExtractor={(item) => String(item.id)}
          ItemSeparatorComponent={() => <View className="h-3" />}
          contentContainerStyle={{ ...SCREEN_CONTENT, paddingTop: 12 }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <WorkoutLogActionsSheet
        open={menuLog !== null}
        onOpenChange={(open) => { if (!open) setMenuLog(null); }}
        title={menuLog?.name ?? ''}
        log={menuLog}
        canSaveAsRoutine={!savingTemplate}
        onEdit={() => {
          if (!menuLog) return;
          router.push({ pathname: '/edit-workout/[id]', params: { id: String(menuLog.id) } } as Href);
        }}
        onSaveAsRoutine={onSaveAsRoutine}
        onDelete={() => {
          if (!menuLog) return;
          setDeleteId(menuLog.id);
          setMenuLog(null);
        }}
      />

      <Dialog
        open={deleteId !== null}
        onOpenChange={(open) => { if (!open) setDeleteId(null); }}
        title="Delete workout?"
        description="This workout will be permanently removed from your history."
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleteId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onPress={async () => {
                if (deleteId === null) return;
                if (!(await writeOrSay(toast, 'Could not delete workout', 'day.delete-workout', () => deleteWorkout(deleteId)))) return;
                setDeleteId(null);
                reload();
                toast({ title: 'Workout deleted', variant: 'info' });
              }}>
              Delete
            </Button>
          </>
        }
      />
    </SafeAreaView>
  );
}
