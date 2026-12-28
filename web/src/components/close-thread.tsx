"use client";

import { useState, useTransition } from "react";

import { closeThreadAction } from "@/lib/message-actions";

/** Take a conversation off the waiting list without a reply, or put it back. */
export function CloseThread({ thread, closed }: { thread: string; closed: boolean }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex shrink-0 items-center gap-3">
      {failed ? (
        <p role="alert" className="text-xs text-danger-text">
          Couldn&apos;t change it. Try again.
        </p>
      ) : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setFailed(!(await closeThreadAction(thread, !closed).catch(() => ({ ok: false }))).ok))}
        className="rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
      >
        {closed ? "Open again" : "Close"}
      </button>
    </div>
  );
}
