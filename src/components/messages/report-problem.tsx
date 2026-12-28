import { useRouter, type Href } from 'expo-router';

import { Caption } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import type { ThreadSubject } from '@/contracts/people/threads';

/** A new message with the workout, exercise or plan it is about filled in. */
export function messageHref(subject: ThreadSubject): Href {
  return { pathname: '/(app)/feedback', params: subject } as unknown as Href;
}

/** The quiet line at the end of an exercise or plan. */
export function ReportProblem({ subject }: { subject: ThreadSubject }) {
  const router = useRouter();
  return (
    <Tappable
      onPress={() => router.push(messageHref(subject))}
      pressedOpacity={0.55}
      accessibilityRole="button"
      accessibilityHint="Opens a message to Incline"
      className="mt-6 min-h-11 items-center justify-center">
      <Caption className="font-medium">Report a problem</Caption>
    </Tappable>
  );
}
