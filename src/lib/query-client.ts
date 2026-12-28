import { QueryClient, type QueryKey } from '@tanstack/react-query';

import { onTablesChanged } from '@/db/changes';
import type { DbTable } from '@/db/write';
import { isTransientReadError } from '@/lib/load-error';

/**
 * One QueryClient for local SQLite reads. SQLite is the source of truth and
 * the cache is disposable, so:
 *
 * - `staleTime: Infinity` — data never goes stale on a timer; it goes stale
 *   when a table it reads changes (the table-change event below).
 * - `networkMode: 'always'` — these are local reads; never pause them offline.
 * - retry only a busy database (a sync write finishing); any other failing
 *   local query will fail the same way again.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      networkMode: 'always',
      retry: (failures, error) => failures < 2 && isTransientReadError(error),
      retryDelay: 300,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * Every query key starts with the tables the query reads. Invalidation is by
 * table: a change to any of them marks the query stale (and refetches it if a
 * focused screen observes it).
 */
export function dbKey(tables: readonly DbTable[], ...rest: unknown[]): QueryKey {
  return [tables, ...rest];
}

export function invalidateTables(changed: ReadonlySet<string>): void {
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const tables = query.queryKey[0];
      return Array.isArray(tables) && tables.some((t) => changed.has(t as string));
    },
  });
}

/** Every answer read from the database: a new day changes them without a write. */
export function invalidateAllTables(): void {
  void queryClient.invalidateQueries({ predicate: (query) => Array.isArray(query.queryKey[0]) });
}

onTablesChanged(invalidateTables);
