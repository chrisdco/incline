"use client";

import { useRef, useState, useTransition } from "react";

import { replyAction, sendMessageAction } from "@/lib/message-actions";
import { cn } from "@/lib/cn";
import { MESSAGE_MAX, type ThreadMessage } from "../../../src/contracts/people/threads";

// One zone for server and browser, so the first paint doesn't change.
const stamp = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC", timeZoneName: "short" });

/** One conversation and its reply box, from either side. */
export function ThreadView({ thread, messages, admin, other }: { thread: string; messages: ThreadMessage[]; admin: boolean; other: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Kept until it is sent, so pressing Send again after an error is the same message.
  const id = useRef<string | null>(null);

  const send = () =>
    start(async () => {
      id.current ??= crypto.randomUUID();
      const input = { thread, id: id.current, body: text };
      const res = await (admin ? replyAction(input) : sendMessageAction(input)).catch(() => ({ ok: false as const, error: "Couldn't send it. Check your connection." }));
      setError(res.ok ? null : res.error);
      if (!res.ok) return;
      id.current = null;
      setText("");
    });

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {messages.map((m) => {
          const mine = m.from_team === admin;
          return (
            <li key={m.id} className={cn("flex max-w-[85%] flex-col gap-1", mine ? "items-end self-end" : "items-start self-start")}>
              <span className="sr-only">{mine ? "You" : other}</span>
              <p className={cn("rounded-2xl px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap", mine ? "bg-surface-2" : "border border-hairline")}>{m.body}</p>
              <time dateTime={m.created_at} className="px-1 text-xs text-zinc-500">
                {stamp.format(new Date(m.created_at))}
              </time>
            </li>
          );
        })}
      </ol>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !pending) send();
        }}
      >
        <label htmlFor="reply" className="sr-only">
          Message
        </label>
        <textarea
          id="reply"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // Different words are a different message.
            id.current = null;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
          readOnly={pending}
          rows={3}
          maxLength={MESSAGE_MAX}
          placeholder={admin ? `Reply to ${other}` : "Message"}
          className="w-full resize-y rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={!text.trim() || pending}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white outline-none hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {pending ? "Sending…" : "Send"}
          </button>
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        </div>
      </form>
    </div>
  );
}
