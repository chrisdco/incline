import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { leftOpenSince, type OpenWorkout } from '@/contracts/workout-time';
import { getOpenWorkout } from '@/db/queries';

/** The workout someone said they are still doing, and since when: ask again only after new sets went quiet. */
let kept: { id: number; at: number } | null = null;

export interface LeftOpen {
  workout: OpenWorkout;
  /** The last sign of training. */
  at: number;
}

const CHECK_MS = 60_000;

/**
 * Is the open workout forgotten (contracts/workout-time `leftOpenSince`)? Read
 * fresh at launch, whenever the app comes back, and once a minute while a
 * workout is open. `stamp` changes with the open workout, to look again.
 */
export function useLeftOpen(logId: number | null, stamp: unknown) {
  const [found, setFound] = useState<LeftOpen | null>(null);
  const [checked, setChecked] = useState(false);

  const check = useCallback(async () => {
    const workout = await getOpenWorkout().catch(() => null);
    const at = workout ? leftOpenSince(workout, Date.now()) : null;
    const asks = workout != null && at != null && !(kept?.id === workout.id && kept.at === at);
    setFound((was) =>
      !asks ? null : was?.workout.id === workout.id && was.at === at ? was : { workout, at },
    );
    setChecked(true);
  }, []);

  useEffect(() => {
    void check();
    if (logId == null) return;
    const timer = setInterval(() => void check(), CHECK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [check, logId, stamp]);

  const keep = useCallback(() => {
    if (found) kept = { id: found.workout.id, at: found.at };
    setFound(null);
  }, [found]);

  return { leftOpen: logId != null && found?.workout.id === logId ? found : null, checked, keep };
}
