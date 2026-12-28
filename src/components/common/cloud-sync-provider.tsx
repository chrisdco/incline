import { useCloudSync } from '@/hooks/use-cloud-sync';
import { useKeptWorkouts } from '@/hooks/use-kept-workouts';
import { useAccessSync } from '@/lib/access';

/** Mounts sync lifecycle (foreground push/pull) inside the signed-in app shell. */
export function CloudSyncProvider({ children }: { children: React.ReactNode }) {
  const { status } = useCloudSync();
  useKeptWorkouts(status?.lastPullAt);
  useAccessSync();
  return <>{children}</>;
}
