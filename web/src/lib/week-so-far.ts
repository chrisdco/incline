import type { DashboardData } from "./queries";
import { compareSoFar, sessionsSoFarNote, soFarNote, type SoFar, type SoFarNote } from "../../../src/contracts/progress/so-far";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** This week against the same days last week, in the app's words. */
export function weekSoFar(d: Pick<DashboardData, "weekByDay" | "weekSessionsByDay">): { soFar: SoFar; volume: SoFarNote | null; sessions: string | null } {
  const { current, previous } = d.weekByDay;
  const ahead = current.indexOf(null);
  const base = compareSoFar(current, previous, ahead === -1 ? 6 : ahead - 1);
  const count = (days: number[], through: number) => days.slice(0, through + 1).reduce((a, n) => a + n, 0);
  const soFar: SoFar = {
    ...base,
    sessions: { now: count(d.weekSessionsByDay.current, 6), before: count(d.weekSessionsByDay.previous, base.through) },
  };
  return {
    soFar,
    volume: soFarNote(soFar, "week", WEEKDAYS[Math.max(0, soFar.through)]!),
    sessions: sessionsSoFarNote(soFar, "week"),
  };
}
