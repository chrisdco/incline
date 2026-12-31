import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onTablesChanged } from '@/db/changes';
import { listWorkoutsForHealth } from '@/db/queries/health-write';
import { listMealsForHealth, markMealsInHealth } from '@/db/queries/meals';
import { getHealthPort } from '@/health';
import { syncMealsToHealth } from '@/health/write-meals';
import { syncWorkoutsToHealth } from '@/health/write-workouts';
import { useSettings } from '@/store/settings-store';

/** A finish or a sync pull writes many rows; one pass after the burst. */
const DEBOUNCE_MS = 2000;

async function writeWorkouts(): Promise<void> {
  const s = useSettings.getState();
  await syncWorkoutsToHealth({
    port: getHealthPort(),
    list: listWorkoutsForHealth,
    cursor: s.healthWriteCursor,
    floor: s.healthWriteFloor,
    setCursor: (n) => useSettings.getState().setHealthWriteCursor(n),
  });
}

async function writeMeals(): Promise<void> {
  const s = useSettings.getState();
  await syncMealsToHealth({
    port: getHealthPort(),
    list: listMealsForHealth,
    mark: markMealsInHealth,
    floor: s.healthWriteMeals ? s.healthMealsFloor : null,
  });
}

/**
 * What Incline saves to the health store: the table that starts a pass, its own switch, and the pass.
 * Meals always run: one removed after saving was switched off still has to go.
 */
const WRITERS = [
  { table: 'workout_logs', on: () => useSettings.getState().healthWriteWorkouts, pass: writeWorkouts },
  { table: 'meal_logs', on: () => true, pass: writeMeals },
] as const;
type Writer = (typeof WRITERS)[number];

const running = new Set<Writer>();
/** Changed while its pass was running: go once more, or an edit made just then waits for the next app open. */
const again = new Set<Writer>();

/** Module-level so React Compiler never sees the try/finally. */
async function runPass(w: Writer): Promise<void> {
  if (!useSettings.getState().healthConnectEnabled || !w.on()) return;
  if (running.has(w)) {
    again.add(w);
    return;
  }
  running.add(w);
  try {
    await w.pass();
  } catch (err) {
    console.warn(`[health] ${w.table} write failed; retrying on the next change`, err);
  } finally {
    running.delete(w);
  }
  if (again.delete(w)) await runPass(w);
}

/**
 * "Save workouts" and "Save meals" to Health Connect: a pass on mount, on
 * foreground, and after the table changes (finish, edit, delete, sync pull).
 * Write sites never call it; a pass is cheap when nothing changed.
 */
export function useHealthWrite(): void {
  const on = useSettings((s) => (s.healthConnectEnabled ? `${s.healthWriteWorkouts} ${s.healthWriteMeals}` : ''));
  useEffect(() => {
    if (!on) return;
    const all = () => WRITERS.forEach((w) => void runPass(w));
    all();
    const timers = new Map<Writer, ReturnType<typeof setTimeout>>();
    const off = onTablesChanged((tables) => {
      for (const w of WRITERS) {
        if (!tables.has(w.table)) continue;
        clearTimeout(timers.get(w));
        timers.set(w, setTimeout(() => void runPass(w), DEBOUNCE_MS));
      }
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') all();
    });
    return () => {
      off();
      sub.remove();
      for (const t of timers.values()) clearTimeout(t);
    };
  }, [on]);
}
