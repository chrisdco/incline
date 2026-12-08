import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { INBOX_COLUMNS, INBOX_PAGE, unreadCount, type InboxItem } from '@/contracts/inbox/items';
import { getAuthedSupabase } from '@/sync/supabase-auth';
import type { GetToken } from '@/sync/supabase-auth';

/**
 * The inbox (docs/decisions/INBOX.md): server-written rows in `inbox_items`,
 * read with the person's own token (RLS: own rows). Server data,
 * not workout data, so it lives in the query cache only and is fetched when a
 * screen that shows it opens. Marking read and deleting update the cache
 * first and roll back if the server refuses.
 */
export const INBOX_KEY = ['inbox_items'] as const;

async function fetchInbox(getToken: GetToken): Promise<InboxItem[]> {
  const db = await getAuthedSupabase(getToken);
  if (!db) throw new Error('signed_out');
  const { data, error } = await db
    .from('inbox_items')
    .select(INBOX_COLUMNS)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(INBOX_PAGE);
  if (error) throw new Error('failed');
  return (data ?? []) as InboxItem[];
}

export function useInbox(opts: { enabled?: boolean } = {}) {
  const { isSignedIn, getToken } = useAppAuth();
  const query = useQuery({
    queryKey: INBOX_KEY,
    queryFn: () => fetchInbox(getToken),
    enabled: isSignedIn && opts.enabled !== false,
    // Opening the inbox or a screen with its badge reads fresh; nothing polls.
    staleTime: 30_000,
    retry: 1,
  });
  return { ...query, unread: unreadCount(query.data ?? []) };
}

export function useInboxActions() {
  const { getToken } = useAppAuth();
  const queryClient = useQueryClient();

  const patch = async (ids: string[], values: { read_at?: string | null; deleted_at?: string | null }): Promise<boolean> => {
    if (!ids.length) return true;
    const before = queryClient.getQueryData<InboxItem[]>(INBOX_KEY);
    queryClient.setQueryData<InboxItem[]>(INBOX_KEY, (items) =>
      (items ?? [])
        .filter((i) => !(values.deleted_at && ids.includes(i.id)))
        .map((i) => (ids.includes(i.id) && 'read_at' in values ? { ...i, read_at: values.read_at ?? null } : i)),
    );
    const db = await getAuthedSupabase(getToken);
    const { error } = db ? await db.from('inbox_items').update(values).in('id', ids) : { error: true };
    if (error) {
      queryClient.setQueryData(INBOX_KEY, before);
      return false;
    }
    if (values.deleted_at === null) void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
    return true;
  };

  const now = () => new Date().toISOString();
  return {
    markRead: (ids: string[]) => patch(ids, { read_at: now() }),
    markUnread: (ids: string[]) => patch(ids, { read_at: null }),
    remove: (ids: string[]) => patch(ids, { deleted_at: now() }),
    /** Undo for a delete: the row comes back as it was. */
    restore: (ids: string[]) => patch(ids, { deleted_at: null }),
  };
}
