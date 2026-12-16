import type { Thread, ThreadMessage } from '@/contracts/people/threads';
import type { LocalMessage } from '@/db/queries/messages';

/** One line in a conversation, from the server or still only on this phone. */
export type MessageRow = { id: string; mine: boolean; body: string; at: number; waiting: boolean };

/** The server's order, then what it doesn't have yet. */
export function mergeMessages(server: readonly ThreadMessage[], local: readonly LocalMessage[]): MessageRow[] {
  const known = new Set(server.map((m) => m.id));
  return [
    ...server.map((m) => ({ id: m.id, mine: !m.from_team, body: m.body, at: Date.parse(m.created_at), waiting: false })),
    ...local.filter((m) => !known.has(m.id)).map((m) => ({ id: m.id, mine: true, body: m.body, at: m.at, waiting: !m.sent })),
  ];
}

export type ThreadRow = Pick<Thread, 'id' | 'topic' | 'subject' | 'status'> & { at: number; waiting: boolean };

/** Newest first, including conversations started offline. */
export function mergeThreads(server: readonly Thread[], local: readonly LocalMessage[]): ThreadRow[] {
  const rows = new Map<string, ThreadRow>(
    server.map((t) => [t.id, { id: t.id, topic: t.topic, subject: t.subject, status: t.status, at: Date.parse(t.updated_at), waiting: false }]),
  );
  for (const m of local) {
    const row = rows.get(m.threadId);
    if (!row) rows.set(m.threadId, { id: m.threadId, topic: m.topic, subject: m.subject, status: 'open', at: m.at, waiting: !m.sent });
    else if (!m.sent) rows.set(m.threadId, { ...row, at: Math.max(row.at, m.at), waiting: true });
  }
  return [...rows.values()].sort((a, b) => b.at - a.at);
}
