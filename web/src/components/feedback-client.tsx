"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";

import { FEEDBACK_KINDS, FEEDBACK_MAX, type FeedbackKind } from "../../../src/contracts/telemetry/events";
import { sendWebFeedback, type WebFeedback } from "@/lib/feedback-actions";
import { cn } from "@/lib/cn";

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
    on ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200" : "border-hairline hover:bg-surface-2",
  );

const STATUS: Record<WebFeedback["status"], string> = {
  new: "Sent",
  seen: "Read",
  planned: "Planned",
  done: "Done",
  wont: "Not planned",
};

/** Send a problem, idea or question; see what you sent and any reply. */
export function FeedbackClient({ sent }: { sent: WebFeedback[] }) {
  const from = useSearchParams().get("from");
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [pending, start] = useTransition();
  const meta = FEEDBACK_KINDS.find((k) => k.kind === kind)!;

  const send = () =>
    start(async () => {
      const r = await sendWebFeedback(kind, text, from);
      if (r.ok) {
        setText("");
        setNotice({ text: "Sent. Thank you.", tone: "ok" });
      } else setNotice({ text: r.error, tone: "error" });
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What is this about">
          {FEEDBACK_KINDS.map((k) => (
            <button key={k.kind} type="button" role="radio" aria-checked={k.kind === kind} className={chip(k.kind === kind)} onClick={() => setKind(k.kind)}>
              {k.label}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="feedback-text">
          {meta.hint}
        </label>
        <textarea
          id="feedback-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={FEEDBACK_MAX}
          rows={6}
          placeholder={meta.hint}
          className="w-full resize-y rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        />
        <p className="text-xs text-zinc-500">The page you came from is included, nothing from your workouts.</p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() || pending}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white outline-none hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50">
            {pending ? "Sending…" : "Send"}
          </button>
          <p aria-live="polite" className={cn("text-sm", notice?.tone === "error" ? "text-red-600" : "text-zinc-500")}>
            {notice?.text}
          </p>
        </div>
      </div>

      {sent.length ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold">What you sent</h2>
          <ul className="divide-y divide-hairline">
            {sent.map((f) => (
              <li key={f.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="line-clamp-3 text-sm">{f.message}</p>
                  <span className="shrink-0 text-xs text-zinc-500">{STATUS[f.status]}</span>
                </div>
                {f.reply ? <p className="mt-1 text-sm text-zinc-500">Reply: {f.reply}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
