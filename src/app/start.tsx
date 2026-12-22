import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { getActiveWorkout, getTemplate, getTodayProgramSlot, startWorkout } from '@/db/queries';
import { useActiveWorkout } from '@/store/active-workout-store';

/**
 * `incline:///start` — the Today widgets' button. Resumes the running session
 * if there is one (never starts a second), otherwise:
 * - `?routine=12` starts that routine, exactly what the widget showed;
 * - without it, today's plan session if one is still due, else an empty workout.
 * Null when the routine is gone: the person picks one instead of landing in an
 * empty workout they didn't ask for. Replaces itself so Back returns to Home.
 */
async function resumeOrStart(routine: number | null): Promise<number | null> {
  const active = await getActiveWorkout();
  if (active) return active.id;
  if (routine !== null) {
    const template = await getTemplate(routine);
    return template ? startWorkout(template.id, template.name) : null;
  }
  const slot = await getTodayProgramSlot();
  const due = slot?.sessionKey ? slot.workout : null;
  if (due?.templateId != null) return startWorkout(due.templateId, due.templateName ?? 'Workout');
  return startWorkout(null, 'Workout');
}

export default function StartRoute() {
  const router = useRouter();
  const { routine } = useLocalSearchParams<{ routine?: string }>();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const id = Number(routine);
    resumeOrStart(Number.isInteger(id) && id > 0 ? id : null).then(
      (logId) => {
        if (logId === null) {
          router.replace('/workouts' as Href);
          return;
        }
        useActiveWorkout.getState().setActive(logId);
        router.replace(`/session/${logId}`);
      },
      () => router.replace('/'),
    );
  }, [router, routine]);

  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator />
    </View>
  );
}
