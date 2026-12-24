import { kvStorage } from '@/db/kv';
import { parseSavedRest, type SavedRest } from '@/lib/rest-clock';

/** One rest runs at a time, so one key: the next rest replaces it. */
const KEY = 'session-rest';

/** Writes land in the order they were made: a Skip never loses to an older start. */
let queue: Promise<void> = Promise.resolve();

/** Keep the running rest (null = none). Best effort: the bar never waits for it. */
export function saveRest(rest: SavedRest | null): Promise<void> {
  queue = queue
    .then(() => (rest ? kvStorage.setItem(KEY, JSON.stringify(rest)) : kvStorage.removeItem(KEY)))
    .catch(() => {});
  return queue;
}

export function readSavedRest(): Promise<SavedRest | null> {
  return queue.then(() => kvStorage.getItem(KEY)).then(parseSavedRest, () => null);
}
