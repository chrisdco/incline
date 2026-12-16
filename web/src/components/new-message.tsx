"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { sendMessageAction } from "@/lib/message-actions";
import { cn } from "@/lib/cn";
import { isTopic, MESSAGE_MAX, THREAD_TOPICS, type ThreadTopic } from "../../../src/contracts/people/threads";

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
    on ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200" : "border-hairline hover:bg-surface-2",
  );

/** Start a conversation with Incline: the app's "Message Incline" screen. */
export function NewMessage() {
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("topic");
  const [topic, setTopic] = useState<ThreadTopic>(isTopic(asked) ? asked : "bug");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = useRef<{ thread: string; id: string } | null>(null);
  const hint = THREAD_TOPICS.find((t) => t.id === topic)!.hint;

  const send = () =>
    start(async () => {
      ids.current ??= { thread: crypto.randomUUID(), id: crypto.randomUUID() };
      const { thread } = ids.current;
      const res = await sendMessageAction({ ...ids.current, body: text, topic, from: params.get("from") }).catch(() => ({
        ok: false as const,
        error: "Couldn't send it. Check your connection.",
      }));
      if (res.ok) router.push(`/messages/${thread}`);
      else setError(res.error);
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="What is this about">
        {THREAD_TOPICS.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === topic} className={chip(t.id === topic)} onClick={() => setTopic(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="message-text">
        {hint}
      </label>
      <textarea
        id="message-text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          ids.current = null;
        }}
        readOnly={pending}
        maxLength={MESSAGE_MAX}
        rows={5}
        placeholder={hint}
        className="w-full resize-y rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      />
      <p className="text-xs text-zinc-500">Only what you write is sent, and which page you came from.</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={!text.trim() || pending}
          className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white outline-none hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send"}
        </button>
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      </div>
    </div>
  );
}
