"use client";

import { useState, useTransition } from "react";

import { removeReportedAction } from "@/lib/report-actions";

/** Two taps: it is gone for everyone and can't be brought back. */
export function RemoveReported({ report, person }: { report: string; person: string }) {
  const [sure, setSure] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (!sure) return setSure(true);
          start(async () => {
            const ok = await removeReportedAction(report, person).catch(() => false);
            setFailed(!ok);
            setSure(false);
          });
        }}
        className="min-h-11 rounded-xl border border-hairline px-4 font-medium text-red-700 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-60 dark:text-red-400"
      >
        {busy ? "Removing" : sure ? "Remove it for everyone" : "Remove comment"}
      </button>
      {sure && !busy ? (
        <button type="button" onClick={() => setSure(false)} className="min-h-11 font-medium text-zinc-500 focus-visible:ring-2 focus-visible:ring-teal-600">
          Keep it
        </button>
      ) : null}
      {failed ? <p role="alert" className="text-zinc-500">Nothing changed. Try again.</p> : null}
    </div>
  );
}
