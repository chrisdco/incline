"use client";

import { useState, useTransition } from "react";

import { setActiveProgramAction } from "@/lib/program-actions";

/** Start this program from today, or stop it. The phone picks it up on its next sync. */
export function ActiveProgramButton({ programId, active }: { programId: string; active: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = () =>
    start(async () => {
      setError(null);
      const res = await setActiveProgramAction(active ? null : programId).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!res.ok) setError(res.error);
    });
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className={
          active
            ? "rounded-xl border border-hairline px-4 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
            : "rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
        }
      >
        {pending ? "…" : active ? "Stop program" : "Start from today"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
