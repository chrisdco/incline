/**
 * Messages between a person and Incline (docs/decisions/PEOPLE.md "Threads",
 * tables in supabase/threads.sql). Text only, append-only. The app saves a
 * message on the phone first and sends it with a client-made id, so a retry
 * can't send it twice. Coach threads will reuse this.
 */
export const MESSAGE_MAX = 2000;

export const THREAD_TOPICS = [
  { id: 'bug', label: 'Something is wrong', hint: 'What happened, and what did you expect?' },
  { id: 'idea', label: 'An idea', hint: 'What would make this better for you?' },
  { id: 'question', label: 'A question', hint: 'Ask anything about Incline.' },
] as const;
export type ThreadTopic = (typeof THREAD_TOPICS)[number]['id'];

export type ThreadStatus = 'open' | 'answered' | 'closed';

/** What a thread was started from. The label is kept because the thing itself may change or go. */
export const SUBJECT_TYPES = ['workout', 'exercise', 'plan'] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];
export type ThreadSubject = { type: SubjectType; id: string; label: string };

export type Thread = {
  id: string;
  topic: ThreadTopic;
  subject: ThreadSubject | null;
  status: ThreadStatus;
  created_at: string;
  updated_at: string;
};

export type ThreadMessage = { id: string; thread_id: string; seq: number; from_team: boolean; body: string; created_at: string };

/** Columns a client selects (own threads only, RLS). */
export const THREAD_COLUMNS = 'id, topic, subject, status, created_at, updated_at';
export const THREAD_PAGE = 50;
export const MESSAGE_COLUMNS = 'id, thread_id, seq, from_team, body, created_at';

/** What the owner sees on top: who wrote and the details sent along. */
export type AdminThread = Thread & { user_id: string; name: string | null; context: Record<string, unknown>; last: string };
export type AdminThreadPage = { thread: Omit<AdminThread, 'last'>; messages: ThreadMessage[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function isTopic(value: unknown): value is ThreadTopic {
  return THREAD_TOPICS.some((t) => t.id === value);
}

/** Trimmed text that fits, or null. */
export function messageText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= MESSAGE_MAX ? text : null;
}

export function parseSubject(value: unknown): ThreadSubject | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!SUBJECT_TYPES.includes(v.type as SubjectType) || typeof v.id !== 'string' || typeof v.label !== 'string') return null;
  const label = v.label.trim().slice(0, 80);
  return v.id && v.id.length <= 80 && label ? { type: v.type as SubjectType, id: v.id, label } : null;
}

export function parseReply(body: unknown): { id: string; body: string } | null {
  const b = (body ?? {}) as { id?: unknown; body?: unknown };
  const text = messageText(b.body);
  return isUuid(b.id) && text ? { id: b.id, body: text } : null;
}

const SUBJECT_LABEL: Record<SubjectType, string> = { workout: 'Workout', exercise: 'Exercise', plan: 'Plan' };

/** "Workout: Push day", or the topic when it isn't about one thing. */
export function threadTitle(t: { topic: ThreadTopic; subject: ThreadSubject | null }): string {
  if (t.subject) return `${SUBJECT_LABEL[t.subject.type]}: ${t.subject.label}`;
  return THREAD_TOPICS.find((x) => x.id === t.topic)?.label ?? 'Message';
}

/** The person's side: did anyone answer. */
export function threadStatusText(status: ThreadStatus): string {
  return status === 'answered' ? 'Replied' : status === 'closed' ? 'Closed' : 'Sent';
}

/** "App 1.0.0, android, from /settings": the details line the owner sees. */
export function contextText(context: Record<string, unknown>): string {
  const s = (k: string) => (typeof context[k] === 'string' && context[k] ? (context[k] as string) : null);
  return [s('app_version') ? `App ${s('app_version')}` : null, s('platform'), s('screen') ? `from ${s('screen')}` : null, s('last_sync') ? `last sync ${s('last_sync')!.slice(0, 16).replace('T', ' ')} UTC` : null, s('sync_error') ? `sync error: ${s('sync_error')}` : null]
    .filter(Boolean)
    .join(', ');
}
