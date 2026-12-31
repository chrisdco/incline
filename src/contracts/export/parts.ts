/** What a download of your own data holds, shared by the app and the web. */
import { parseMyMedia, photoPath, MEDIA_KINDS, type MediaKind } from '../social/media';
import { parsePeople, type PeopleList } from '../social/people';

export interface ExportFriend {
  username: string;
  name: string;
}

export interface ExportComment {
  text: string;
  at: string;
  /** Under my workouts: who wrote it, and where. */
  from?: string | null;
  workout?: string;
}
/** A link to the picture itself, good for a week from the download. */
export interface ExportPhoto {
  kind: MediaKind;
  link: string;
}
export const EXPORT_PHOTO_SECONDS = 7 * 24 * 3600;

/** My photo and banner. `sign` turns files into links, in the same order. */
export async function readPhotos(mine: unknown, sign: (paths: string[]) => Promise<(string | null)[]>): Promise<ExportPhoto[]> {
  const media = parseMyMedia(mine);
  const kinds = MEDIA_KINDS.filter((k) => media?.[k]);
  if (!media || !kinds.length) return [];
  const links = await sign(kinds.map((k) => photoPath(media[k]!)));
  return kinds.flatMap((kind, i) => (links[i] ? [{ kind, link: links[i]! }] : []));
}

export type ExportFriends = Record<PeopleList, ExportFriend[]> & { commentsWritten: ExportComment[]; commentsReceived: ExportComment[]; photos?: ExportPhoto[] };

export const EXPORT_FRIEND_LISTS: readonly PeopleList[] = ['following', 'followers', 'requests', 'blocked'];

export const NO_FRIENDS: ExportFriends = { following: [], followers: [], requests: [], blocked: [], commentsWritten: [], commentsReceived: [] };

/**
 * Only what the lists show: a username and a name, never anything of the other person's training. And the
 * comments I wrote, and those under my workouts (`comments_export`).
 */
export async function readFriends(list: (kind: PeopleList) => Promise<unknown>, comments: () => Promise<unknown>, photos: () => Promise<ExportPhoto[]> = async () => []): Promise<ExportFriends> {
  const [pictures, said, ...lists] = await Promise.all([
    photos(),
    comments() as Promise<{ written?: ExportComment[]; received?: ExportComment[] } | null>,
    ...EXPORT_FRIEND_LISTS.map(async (kind) => [kind, parsePeople(await list(kind)).map((p) => ({ username: p.handle, name: p.name }))] as const),
  ]);
  return { ...NO_FRIENDS, ...Object.fromEntries(lists), commentsWritten: said?.written ?? [], commentsReceived: said?.received ?? [], ...(pictures.length ? { photos: pictures } : null) };
}

export function countFriends(friends: ExportFriends): number {
  return EXPORT_FRIEND_LISTS.reduce((n, kind) => n + friends[kind].length, 0) + friends.commentsWritten.length + friends.commentsReceived.length + (friends.photos?.length ?? 0);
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
