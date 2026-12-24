/**
 * Table-change event: the one place readers (widgets, query caches) learn that
 * SQLite moved under them. Two sources feed it:
 *
 * - `mutate()` emits its declared tables after COMMIT, so a subscriber that
 *   re-reads always sees the committed rows.
 * - expo-sqlite's update hook (`enableChangeListener`) covers writes that do
 *   not go through `mutate()` yet (sync pull, seeding, legacy query modules).
 *   The hook fires per row and before commit, so these are collected for
 *   ROW_WINDOW_MS: a sync writing thousands of rows would otherwise have the
 *   open screen reload over and over while it runs. A read it triggers may see
 *   the pre-commit state, which is fine because every `mutate()` commit emits
 *   again afterwards.
 *
 * Subscribers get a set of table names, never row ids — invalidation is by
 * table, and a burst of thousands of row events collapses into one call.
 */
export type TableChangeListener = (tables: ReadonlySet<string>) => void;

const listeners = new Set<TableChangeListener>();
let pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let timerIsSoon = false;

const ROW_WINDOW_MS = 100;

const versions = new Map<string, number>();

/**
 * Goes up the moment any of these tables changes, before listeners hear of it.
 * Something worked out from them is still right while this stays the same.
 */
export function tablesVersion(tables: readonly string[]): number {
  return tables.reduce((sum, t) => sum + (versions.get(t) ?? 0), 0);
}

function note(table: string): void {
  pending.add(table);
  versions.set(table, (versions.get(table) ?? 0) + 1);
}

/** Subscribe to coalesced table changes. Returns the unsubscribe function. */
export function onTablesChanged(listener: TableChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tables a commit changed; listeners run once per tick with the union. */
export function emitTablesChanged(tables: Iterable<string>): void {
  for (const t of tables) note(t);
  if (timerIsSoon) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 0);
  timerIsSoon = true;
}

/** One row written, committed or not (the update hook). */
export function emitRowChanged(table: string): void {
  note(table);
  timer ??= setTimeout(flush, ROW_WINDOW_MS);
}

function flush(): void {
  const tables = pending;
  pending = new Set();
  timer = null;
  timerIsSoon = false;
  if (tables.size === 0) return;
  for (const listener of [...listeners]) {
    try {
      listener(tables);
    } catch (err) {
      console.warn('[db] table-change listener failed', err);
    }
  }
}
