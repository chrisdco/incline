import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { SessionWorkout } from '@/db/queries';
import { setCachedSession } from '@/lib/query-keys';
import { useActiveWorkout } from '@/store/active-workout-store';

type Props = {
  open: boolean;
  /** The workout in the way; with sets done, saving it comes before deleting it. */
  session: SessionWorkout | null;
  onOpenChange: (open: boolean) => void;
  onResume: () => void;
  onStartNew: () => void;
  onCancel?: () => void;
};

/** Shared "active session conflict" dialog when starting a new workout. */
export function ActiveSessionConflictDialog({
  open,
  session,
  onOpenChange,
  onResume,
  onStartNew,
  onCancel,
}: Props) {
  const router = useRouter();
  const done = session?.sets.filter((s) => s.completed).length ?? 0;
  const finishOld = () => {
    if (!session) return;
    onOpenChange(false);
    onCancel?.();
    setCachedSession(session);
    useActiveWorkout.getState().askFinish(session.id);
    router.push(`/session/${session.id}`);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="You have a workout in progress"
      description={
        done > 0
          ? `${session?.name ?? 'It'} has ${done} ${done === 1 ? 'set' : 'sets'} done. Finish it to keep what you did, or delete it for good.`
          : 'Starting a new workout deletes the open one. It has no sets done.'
      }
      footer={
        <View className="w-full gap-2">
          {done > 0 ? <Button onPress={finishOld}>Finish and save it</Button> : null}
          <Button variant={done > 0 ? 'outline' : 'default'} onPress={onResume}>Resume workout in progress</Button>
          <Button variant="destructiveTonal" onPress={onStartNew}>
            Delete it and start new
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              onOpenChange(false);
              onCancel?.();
            }}>
            Cancel
          </Button>
        </View>
      }
    />
  );
}
