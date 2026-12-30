import { View } from 'react-native';

import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { LeftOpen } from '@/hooks/use-left-open';
import { startOfLocalDay } from '@/lib/route-params';

type DiscardProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  /** While the discard is running: disables both buttons, spins the confirm. */
  pending?: boolean;
};

/** Confirm permanently discarding the active session. */
export function DiscardSessionDialog({ open, onOpenChange, onConfirm, pending }: DiscardProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Discard workout?"
      description="This session and all logged sets will be permanently deleted."
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onPress={onConfirm} disabled={pending} loading={pending}>
            Discard
          </Button>
        </>
      }
    />
  );
}

/** "today at 19:42", "yesterday at 19:42", "Fri 25 Dec at 19:42". */
export function whenText(at: number, now = Date.now()): string {
  const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / 86_400_000);
  if (days <= 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  return `${new Date(at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`;
}

type LeftOpenProps = {
  leftOpen: LeftOpen | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFinish: () => void;
  onKeep: () => void;
  onDiscard: () => void;
};

/**
 * A workout nobody has logged in for hours (WORKOUT-SETS.md "Left open"). It
 * only asks: closing or deleting it is always the person's tap.
 */
export function LeftOpenDialog({ leftOpen, open, onOpenChange, onFinish, onKeep, onDiscard }: LeftOpenProps) {
  const lastSetAt = leftOpen?.workout.lastSetAt ?? null;
  return (
    <Dialog
      open={open && leftOpen != null}
      onOpenChange={onOpenChange}
      title="Still training?"
      description={
        leftOpen == null
          ? undefined
          : lastSetAt != null
            ? `${leftOpen.workout.name} is still open. Your last set was ${whenText(lastSetAt)}. Finishing ends it there, so the time since doesn’t count.`
            : `${leftOpen.workout.name} has been open since ${whenText(leftOpen.workout.startedAt)} with no sets done.`
      }
      footer={
        <View className="w-full gap-2">
          {lastSetAt != null ? <Button onPress={onFinish}>Finish at my last set</Button> : null}
          <Button variant={lastSetAt != null ? 'outline' : 'default'} onPress={onKeep}>Keep going</Button>
          <Button variant="ghost" onPress={onDiscard}>Discard workout</Button>
        </View>
      }
    />
  );
}

type ResumeProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResume: () => void;
};

/**
 * Cold-start prompt when an unfinished session is found. It never deletes: one
 * stray tap on launch must not lose a workout. The session bar's discard asks.
 */
export function ResumeSessionDialog({ open, onOpenChange, onResume }: ResumeProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Resume your workout?"
      description="You have an unfinished session. Pick up where you left off, or find it later in the bar above the tabs."
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            Not now
          </Button>
          <Button onPress={onResume}>Resume</Button>
        </>
      }
    />
  );
}
