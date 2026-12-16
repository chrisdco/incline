/**
 * Messages this phone wrote (docs/decisions/PEOPLE.md "Threads"). They are
 * saved in the local event log first, so nothing is lost offline, and stay
 * there 30 days after sending. The server's copy is the conversation; these
 * rows fill in what has not arrived yet.
 */
import { EVENT_MESSAGE } from '@/contracts/telemetry/events';
import { isTopic, messageText, parseSubject, type ThreadSubject, type ThreadTopic } from '@/contracts/people/threads';
import { openDatabase } from '@/db/client';
import { mutate } from '@/db/write';
import { newUuid } from '@/lib/uuid';

export const MESSAGE_TABLES = ['app_events'] as const;

export type LocalMessage = {
  id: string;
  threadId: string;
  topic: ThreadTopic;
  subject: ThreadSubject | null;
  context: Record<string, string>;
  body: string;
  at: number;
  sent: boolean;
};

export type NewMessage = {
  /** Omit to start a conversation. */
  threadId?: string;
  topic?: ThreadTopic;
  subject?: ThreadSubject | null;
  context?: Record<string, string>;
  body: string;
};

/** Save it on the phone. Returns the conversation it belongs to. */
export async function saveMessage(input: NewMessage): Promise<string> {
  const body = messageText(input.body);
  if (!body) throw new Error('empty');
  const thread = input.threadId ?? newUuid();
  const props = { thread, topic: input.topic ?? 'question', subject: input.subject ?? null, context: input.context ?? {}, body };
  await mutate(MESSAGE_TABLES, (tx) =>
    tx.runAsync('INSERT INTO app_events (uuid, name, props, screen, at) VALUES (?, ?, ?, NULL, ?)', newUuid(), EVENT_MESSAGE, JSON.stringify(props), Date.now()),
  );
  return thread;
}

/** Oldest first. */
export async function listLocalMessages(): Promise<LocalMessage[]> {
  const db = await openDatabase();
  const rows = await db.getAllAsync<{ uuid: string; props: string; at: number; sent_at: number | null }>(
    'SELECT uuid, props, at, sent_at FROM app_events WHERE name = ? ORDER BY id',
    EVENT_MESSAGE,
  );
  return rows.map((r) => {
    const p = JSON.parse(r.props) as { thread: string; topic: unknown; subject: unknown; context: Record<string, string>; body: string };
    return {
      id: r.uuid,
      threadId: p.thread,
      topic: isTopic(p.topic) ? p.topic : 'question',
      subject: parseSubject(p.subject),
      context: p.context,
      body: p.body,
      at: r.at,
      sent: r.sent_at != null,
    };
  });
}

export type SendMessage = (m: LocalMessage) => Promise<boolean>;

let running: Promise<number> | null = null;

/**
 * Send what is waiting, in order. One run at a time: a sync and a tap on Send
 * can ask together. When a message fails, later ones in the same conversation
 * wait for it; other conversations still go. Resolves to how many were sent.
 */
export function uploadMessages(send: SendMessage): Promise<number> {
  const next = (running ?? Promise.resolve(0)).catch(() => 0).then(() => run(send));
  const tracked = next.finally(() => {
    if (running === tracked) running = null;
  });
  running = tracked;
  return tracked;
}

async function run(send: SendMessage): Promise<number> {
  const waiting = (await listLocalMessages()).filter((m) => !m.sent);
  const stuck = new Set<string>();
  let sent = 0;
  for (const m of waiting) {
    if (stuck.has(m.threadId)) continue;
    if (!(await send(m))) {
      stuck.add(m.threadId);
      continue;
    }
    await mutate(MESSAGE_TABLES, (tx) => tx.runAsync('UPDATE app_events SET sent_at = ? WHERE uuid = ?', Date.now(), m.id));
    sent += 1;
  }
  return sent;
}
