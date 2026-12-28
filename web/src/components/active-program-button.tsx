"use client";

import { useState, useTransition } from "react";

import { setActiveProgramAction } from "@/lib/program-actions";

/** The next 8 days (YYYY-MM-DD) from the viewer's today, today first. */
function nextDays(todayYmd: string): { ymd: string; label: string }[] {
  const base = Date.parse(`${todayYmd}T00:00:00Z`);
  return Array.from({ length: 8 }, (_, i) => {
    const d = new Date(base + i * 86_400_000);
    const ymd = d.toISOString().slice(0, 10);
    const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
    return { ymd, label };
  });
}

/**
 * Start this plan (today or a day this coming week; weeks run from it), or
 * stop it. The phone picks it up on its next sync.
 */
export function ActiveProgramButton({ programId, active, todayYmd }: { programId: string; active: boolean; todayYmd: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const days = nextDays(todayYmd);
  const [day, setDay] = useState(days[0]!.ymd);
  const run = () =>
    start(async () => {
      setError(null);
      const res = await setActiveProgramAction(active ? null : programId, active ? undefined : day).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!res.ok) setError(res.error);
    });
  return (
    <div className="flex flex-wrap items-center gap-3">
      {active ? null : (
        <select
          aria-label="Start day"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className="rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          {days.map((d) => (
            <option key={d.ymd} value={d.ymd}>
              {d.label}
            </option>
          ))}
        </select>
      )}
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
        {pending ? "…" : active ? "Stop plan" : day === days[0]!.ymd ? "Start from today" : "Start plan"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
