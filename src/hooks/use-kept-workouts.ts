import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { useToast } from '@/components/ui/toast';
import { captureError } from '@/lib/error-sink';
import { keptWorkoutsMessage } from '@/lib/kept-workouts';
import { keptWorkoutsTold, listKeptWorkouts } from '@/sync/keep-finished';

/**
 * Says so when a sync put back a finished workout that another phone had
 * deleted. Waits until the app is on screen; stays until tapped.
 */
export function useKeptWorkouts(lastSyncAt: number | null | undefined): void {
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const tell = async () => {
      if (AppState.currentState !== 'active') return;
      const kept = await listKeptWorkouts();
      const message = keptWorkoutsMessage(kept);
      if (!active || !message) return;
      await keptWorkoutsTold();
      toast({
        ...message,
        variant: 'info',
        durationMs: null,
        action: kept.length === 1
          ? { label: 'Open', onPress: () => router.push(`/summary/${kept[0].logId}` as Href) }
          : undefined,
      });
    };
    void tell().catch((err) => captureError(err, { where: 'sync.kept' }));
    return () => {
      active = false;
    };
  }, [lastSyncAt, toast, router]);
}
