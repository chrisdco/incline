/** Rows the server hands out per request at most; it says nothing about the rest. */
const PAGE = 1000;

type Result = { data: unknown; error?: unknown };

interface Pageable {
  gt(column: string, value: unknown): Pageable;
  order(column: string): Pageable;
  limit(count: number): PromiseLike<Result>;
}

/** The data of a read, or an error, so a failed load never looks like an empty account. */
export function must<T>(res: { data: T; error?: unknown }): T {
  if (res.error) throw new Error("Couldn't load your data. Check your connection and try again.");
  return res.data;
}

/**
 * Every row of a read, however many, in the order of `key` (a unique column that must be selected).
 * `make` builds the query with its filters. One request unless a page comes back full.
 */
export async function allRows<T>(make: () => unknown, key = "id"): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    let query = make() as Pageable;
    const last = all[all.length - 1] as Record<string, unknown> | undefined;
    if (last) query = query.gt(key, last[key]);
    const page = (must(await query.order(key).limit(PAGE)) ?? []) as T[];
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

/** Reads a long list of ids in small parallel requests. */
export async function inChunks<T>(ids: readonly string[], size: number, read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return (await Promise.all(chunks.map(read))).flat();
}
