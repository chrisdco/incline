/** What a download of your own data holds, shared by the app and the web. */
import { parsePeople, type PeopleList } from '../social/people';

export interface ExportFriend {
  username: string;
  name: string;
}

export type ExportFriends = Record<PeopleList, ExportFriend[]>;

export const EXPORT_FRIEND_LISTS: readonly PeopleList[] = ['following', 'followers', 'requests', 'blocked'];

export const NO_FRIENDS: ExportFriends = { following: [], followers: [], requests: [], blocked: [] };

/** Only what the lists show: a username and a name, never anything of the other person's training. */
export async function readFriends(list: (kind: PeopleList) => Promise<unknown>): Promise<ExportFriends> {
  const lists = await Promise.all(EXPORT_FRIEND_LISTS.map(async (kind) =>
    [kind, parsePeople(await list(kind)).map((p) => ({ username: p.handle, name: p.name }))] as const));
  return { ...NO_FRIENDS, ...Object.fromEntries(lists) };
}

export function countFriends(friends: ExportFriends): number {
  return EXPORT_FRIEND_LISTS.reduce((n, kind) => n + friends[kind].length, 0);
}

/**
 * Every row, however many: a server hands out at most so many per request and
 * says nothing about the rest. Asks for what comes after the last id until
 * nothing is left.
 */
export async function readAllRows<T extends { id: string }>(after: (lastId: string | null) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const page = await after(all.length ? all[all.length - 1]!.id : null);
    if (page.length === 0) return all;
    all.push(...page);
  }
}
