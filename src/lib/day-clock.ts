import { startOfDay } from '@/db/calc';

/**
 * The time the screens show things by. Phones keep the app open for days and
 * stored answers never expire on their own, so without this Home still said
 * yesterday's date, and yesterday's plan session, until something was logged.
 */
export function createDayClock(read: () => number = () => Date.now()) {
  let now = read();
  const listeners = new Set<() => void>();
  const onNewDay = new Set<() => void>();
  return {
    now: () => now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Runs when a tick lands on another calendar day, also backwards (travel, a corrected clock). */
    onNewDay(listener: () => void) {
      onNewDay.add(listener);
      return () => void onNewDay.delete(listener);
    },
    tick() {
      const before = now;
      now = read();
      if (startOfDay(now) !== startOfDay(before)) for (const l of onNewDay) l();
      if (now !== before) for (const l of listeners) l();
    },
    /** A second past the next midnight, on the phone's own calendar. */
    msToNextDay() {
      const next = new Date(read());
      next.setHours(24, 0, 1, 0);
      return next.getTime() - read();
    },
  };
}

export const dayClock = createDayClock();
