import { useMemo } from 'react';
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';

import { useAppAuth } from '@/auth/use-app-auth';
import { MESSAGE_COLUMNS, THREAD_COLUMNS, THREAD_PAGE, type Thread, type ThreadMessage, type ThreadTopic } from '@/contracts/people/threads';
import { listLocalMessages, MESSAGE_TABLES, saveMessage, uploadMessages, type LocalMessage, type NewMessage } from '@/db/queries/messages';
import { captureError } from '@/lib/error-sink';
import { INBOX_KEY } from '@/lib/inbox';
import { mergeMessages, mergeThreads } from '@/lib/messages-merge';
import { dbKey, queryClient } from '@/lib/query-client';
import { getTelemetryScreen, recordEvent } from '@/lib/telemetry/events';
import { getSyncStatus } from '@/sync/state';
import { getAuthedSupabase, type GetToken } from '@/sync/supabase-auth';

/**
 * Messages with Incline (docs/decisions/PEOPLE.md "Threads"). Written on the
 * phone first, sent right away when there is a connection, otherwise with the
 * next sync. Conversations are read from the server when a screen opens;
 * nothing polls.
 */
const THREADS_KEY = ['threads'] as const;

/** Send what is waiting with an already signed-in client (sync calls this too). */
export async function sendWaiting(client: SupabaseClient): Promise<void> {
  const sent = await uploadMessages(async (m) => {
    const { error } = await client.rpc('thread_send', {
      p_thread: m.threadId,
      p_id: m.id,
      p_body: m.body,
      p_at: new Date(m.at).toISOString(),
      p_topic: m.topic,
      p_subject: m.subject,
      p_context: m.context,
    });
    // Offline is expected; the message keeps waiting.
    if (error?.code) captureError(error, { where: 'messages.send' });
    return !error;
  });
  if (sent) await queryClient.invalidateQueries({ queryKey: THREADS_KEY });
}

async function sendNow(getToken: GetToken): Promise<void> {
  const client = await getAuthedSupabase(getToken);
  if (client) await sendWaiting(client);
}

async function details(topic: ThreadTopic): Promise<Record<string, string>> {
  const screen = getTelemetryScreen();
  const base: Record<string, string> = screen ? { screen } : {};
  // Versions and sync state only help with a problem, so only a problem sends them.
  if (topic !== 'bug') return base;
  const sync = await getSyncStatus().catch(() => null);
  const last = Math.max(sync?.lastPushAt ?? 0, sync?.lastPullAt ?? 0);
  return {
    ...base,
    platform: `${Platform.OS} ${Platform.Version}`,
    ...(Application.nativeApplicationVersion ? { app_version: Application.nativeApplicationVersion } : {}),
    ...(last ? { last_sync: new Date(last).toISOString() } : {}),
    ...(sync?.lastError ? { sync_error: sync.lastError.slice(0, 200) } : {}),
  };
}

/** Resolves once it is safe on the phone; sending goes on behind it. */
export function useSendMessage(): (input: Omit<NewMessage, 'context'>) => Promise<string> {
  const { getToken } = useAppAuth();
  return async (input) => {
    const topic = input.topic ?? 'question';
    const thread = await saveMessage({ ...input, context: input.threadId ? {} : await details(topic) });
    if (!input.threadId) recordEvent('feedback_sent', { kind: topic });
    void sendNow(getToken).catch((err) => captureError(err, { where: 'messages.send' }));
    return thread;
  };
}

const NONE: LocalMessage[] = [];
function useLocalMessages(): LocalMessage[] {
  return useQuery({ queryKey: dbKey(MESSAGE_TABLES, 'messages'), queryFn: listLocalMessages }).data ?? NONE;
}

async function signedIn(getToken: GetToken): Promise<SupabaseClient> {
  const client = await getAuthedSupabase(getToken);
  if (!client) throw new Error('signed_out');
  // Opening a conversation is also when anything left behind gets another try.
  void sendWaiting(client).catch((err) => captureError(err, { where: 'messages.send' }));
  return client;
}

export function useThreads() {
  const { isSignedIn, getToken } = useAppAuth();
  const local = useLocalMessages();
  const query = useQuery({
    queryKey: [...THREADS_KEY, 'list'],
    queryFn: async () => {
      const client = await signedIn(getToken);
      const { data, error } = await client.from('threads').select(THREAD_COLUMNS).order('updated_at', { ascending: false }).limit(THREAD_PAGE);
      if (error) throw new Error('failed');
      return data as Thread[];
    },
    enabled: isSignedIn,
    staleTime: 0,
    retry: 1,
  });
  const threads = useMemo(() => mergeThreads(query.data ?? [], local), [query.data, local]);
  return { threads, loading: isSignedIn && query.isPending, failed: query.isError, refreshing: query.isRefetching, refetch: query.refetch };
}

export function useThread(id: string) {
  const { isSignedIn, getToken } = useAppAuth();
  const all = useLocalMessages();
  const query = useQuery({
    queryKey: [...THREADS_KEY, id],
    queryFn: async () => {
      const client = await signedIn(getToken);
      const [thread, messages] = await Promise.all([
        client.from('threads').select(THREAD_COLUMNS).eq('id', id).maybeSingle(),
        client.from('thread_messages').select(MESSAGE_COLUMNS).eq('thread_id', id).order('seq', { ascending: false }).limit(500),
      ]);
      if (thread.error || messages.error) throw new Error('failed');
      // Reading the conversation is reading its note in the inbox.
      const note = await client.from('inbox_items').update({ read_at: new Date().toISOString() }).eq('kind', 'message_reply').eq('data->>thread', id).is('read_at', null).select('id');
      if (note.data?.length) void queryClient.invalidateQueries({ queryKey: INBOX_KEY });
      return { thread: thread.data as Thread | null, messages: (messages.data as ThreadMessage[]).reverse() };
    },
    enabled: isSignedIn,
    staleTime: 0,
    retry: 1,
  });
  const local = useMemo(() => all.filter((m) => m.threadId === id), [all, id]);
  const messages = useMemo(() => mergeMessages(query.data?.messages ?? [], local), [query.data, local]);
  return {
    about: query.data?.thread ?? local[0] ?? null,
    messages,
    loading: isSignedIn && query.isPending,
    failed: query.isError,
    refreshing: query.isRefetching,
    refetch: query.refetch,
  };
}
