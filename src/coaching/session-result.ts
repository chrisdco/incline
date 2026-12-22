import { estimated1RM } from '@/db/calc';

interface Lift {
  weight: number;
  reps: number;
}
export interface RecordResult extends Lift {
  estimated1RM: number;
  /** Best set of this lift before the workout; null the first time it is logged. */
  previous: Lift | null;
}

/**
 * The record that leads the summary: the biggest step up on a lift you had
 * done before. A first-ever lift beats nothing, so it only leads when it is
 * all there is.
 */
export function bestRecord<T extends RecordResult>(records: readonly T[]): T | null {
  const gain = (r: T) => (r.previous ? r.estimated1RM / Math.max(1, estimated1RM(r.previous.weight, r.previous.reps)) : 0);
  return records.reduce<T | null>((best, r) => (best && gain(best) >= gain(r) ? best : r), null);
}

/**
 * Cut short: well under the sets of last time. Its volume can't be compared
 * with a full workout ("Volume -95%" after one set is noise, not news).
 */
export function isShortSession(sets: number, lastSets: number): boolean {
  return lastSets >= 4 && sets <= lastSets * 0.6;
}
