"use server";

import { revalidatePath } from "next/cache";

import { DEMO } from "@/lib/demo/flag";
import { DEMO_ADMIN_THREADS } from "@/lib/demo/people";
import { peopleApi } from "@/lib/people-api";
import { supabaseForUser } from "@/lib/supabase";
import {
  isTopic,
  isUuid,
  MESSAGE_COLUMNS,
  messageText,
  parseReply,
  THREAD_COLUMNS,
  THREAD_PAGE,
  type AdminThread,
  type AdminThreadPage,
  type Thread,
  type ThreadMessage,
} from "../../../src/contracts/people/threads";

/**
 * Messages with Incline on the web (docs/decisions/PEOPLE.md "Threads"): a
 * person's own conversations through RLS and `thread_send`, and the owner's
 * side through the `people` function. The browser makes the message id, so
 * sending again after a lost answer can't send it twice.
 */
export async function getThreads(): Promise<Thread[] | null> {
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.from("threads").select(THREAD_COLUMNS).order("updated_at", { ascending: false }).limit(THREAD_PAGE);
  return error ? null : ((data ?? []) as Thread[]);
}

/** null: couldn't load. "missing": not this person's, or gone. */
export async function getThread(id: string): Promise<{ thread: Thread; messages: ThreadMessage[] } | "missing" | null> {
  if (!isUuid(id)) return "missing";
  const { supabase } = await supabaseForUser();
  const [thread, messages] = await Promise.all([
    supabase.from("threads").select(THREAD_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("thread_messages").select(MESSAGE_COLUMNS).eq("thread_id", id).order("seq", { ascending: false }).limit(500),
    // Reading the conversation is reading its note in the inbox.
    supabase.from("inbox_items").update({ read_at: new Date().toISOString() }).eq("kind", "message_reply").eq("data->>thread", id).is("read_at", null),
  ]);
  if (thread.error || messages.error) return null;
  if (!thread.data) return "missing";
  return { thread: thread.data as Thread, messages: (messages.data as ThreadMessage[]).reverse() };
}

export type SendResult = { ok: true } | { ok: false; error: string };
const FAILED = "Couldn't send it. Try again in a moment.";

export async function sendMessageAction(input: { thread: string; id: string; body: string; topic?: string; from?: string | null }): Promise<SendResult> {
  const body = messageText(input.body);
  if (!body) return { ok: false, error: "Write a few words first." };
  if (!isUuid(input.thread) || !isUuid(input.id)) return { ok: false, error: FAILED };
  const { supabase } = await supabaseForUser();
  const { error } = await supabase.rpc("thread_send", {
    p_thread: input.thread,
    p_id: input.id,
    p_body: body,
    p_topic: isTopic(input.topic) ? input.topic : null,
    p_context: { platform: "web", ...(input.from ? { screen: input.from.slice(0, 120) } : {}) },
  });
  if (error) return { ok: false, error: error.code === "54000" ? "That's a lot of messages in an hour. Try again later." : FAILED };
  revalidatePath("/messages", "layout");
  return { ok: true };
}

/* Owner and staff */

export async function getAdminThreads(): Promise<AdminThread[] | "forbidden" | null> {
  if (DEMO) return DEMO === "empty" ? [] : DEMO_ADMIN_THREADS.map(({ thread, messages }) => ({ ...thread, last: messages.at(-1)?.body ?? "" }));
  const res = await peopleApi("/admin/messages");
  if (res.status === 404 || res.status === 401) return "forbidden";
  return res.status === 200 ? (res.body?.threads as AdminThread[]) : null;
}

export async function getAdminThread(id: string): Promise<AdminThreadPage | "missing" | null> {
  if (!isUuid(id)) return "missing";
  if (DEMO) return DEMO_ADMIN_THREADS.find((t) => t.thread.id === id) ?? "missing";
  const res = await peopleApi(`/admin/messages/${id}`);
  if (res.status === 404 || res.status === 401) return "missing";
  return res.status === 200 ? (res.body as unknown as AdminThreadPage) : null;
}

export async function replyAction(input: { thread: string; id: string; body: string }): Promise<SendResult> {
  const reply = parseReply(input);
  if (!reply || !isUuid(input.thread)) return { ok: false, error: "Write a few words first." };
  const res = await peopleApi(`/admin/messages/${input.thread}`, { method: "POST", body: JSON.stringify(reply) });
  if (res.status !== 200) return { ok: false, error: FAILED };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function closeThreadAction(thread: string, closed: boolean): Promise<{ ok: boolean }> {
  if (!isUuid(thread)) return { ok: false };
  const res = await peopleApi(`/admin/messages/${thread}/closed`, { method: "POST", body: JSON.stringify({ closed }) });
  revalidatePath("/admin", "layout");
  return { ok: res.status === 200 };
}
