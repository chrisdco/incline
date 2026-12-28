import { discardWorkout } from '@/db/queries';
import { endRestOf } from '@/lib/rest-end';

/** Throw away the workout in progress from a screen other than its own. */
export async function discardOpenWorkout(logId: number): Promise<void> {
  await discardWorkout(logId);
  await endRestOf(logId);
}
