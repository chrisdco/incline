import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { dayClock } from '@/lib/day-clock';
import { invalidateAllTables } from '@/lib/query-client';

/** Mounted once at the root: coming back to the app, and midnight with it open. */
export function useDayClock(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        dayClock.tick();
        wait();
      }, dayClock.msToNextDay());
    };
    // "Today", "this week" and the plan's session are all answers from a day ago.
    const offNewDay = dayClock.onNewDay(invalidateAllTables);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      dayClock.tick();
      wait();
    });
    wait();
    return () => {
      clearTimeout(timer);
      offNewDay();
      sub.remove();
    };
  }, []);
}

/** Now, for "today", "this week" and "2h ago": fresh on focus, on return to the app and at midnight. */
export function useNowMs(): number {
  useFocusEffect(useCallback(() => dayClock.tick(), []));
  return useSyncExternalStore(dayClock.subscribe, dayClock.now, dayClock.now);
}
