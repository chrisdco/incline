"use client";

import { useState, useTransition } from "react";

import { adjustPlanAction, planSuggestionAction, setActiveProgramAction } from "@/lib/program-actions";
import type { PlanSuggestion } from "../../../src/contracts/plans/plan-adapt";

const quiet =
  "rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

function useAdjust() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (op: string, key?: string, awaySince?: string) =>
    start(async () => {
      setError(null);
      const res = await adjustPlanAction(op, key, awaySince).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!res.ok) setError(res.error);
    });
  return { pending, error, run };
}

function Err({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
  ) : null;
}

/** Today's session: move it to tomorrow (the week shifts behind it) or skip it this week. Same rule as the app. */
export function TodayShiftButtons({ sessionKey }: { sessionKey: string }) {
  const { pending, error, run } = useAdjust();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" className={quiet} disabled={pending} onClick={() => run("not_today", sessionKey)}>
        Not today
      </button>
      <button type="button" className={quiet} disabled={pending} onClick={() => run("skip", sessionKey)}>
        Skip this week
      </button>
      <Err error={error} />
    </div>
  );
}

/** Put a skipped session back on its day. */
export function PutBackButton({ sessionKey }: { sessionKey: string }) {
  const { pending, error, run } = useAdjust();
  return (
    <>
      <button type="button" className="text-sm font-medium text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300" disabled={pending} onClick={() => run("restore", sessionKey)}>
        Put back
      </button>
      <Err error={error} />
    </>
  );
}

/** Keep dates fixed, or let a missed week pause the plan (the default). */
export function KeepDatesToggle({ on }: { on: boolean }) {
  const { pending, error, run } = useAdjust();
  return (
    <label className="mt-3 flex items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-teal-600" checked={on} disabled={pending} onChange={(e) => run(e.target.checked ? "keep_dates" : "pause_on_miss")} />
      <span>
        <span className="font-medium">Keep dates fixed</span>
        <span className="block text-zinc-500">{on ? "A missed week stays missed; the plan ends on its date." : "Off: a week with nothing done pauses the plan and moves the end."}</span>
        <Err error={error} />
      </span>
    </label>
  );
}

/** "Pick up where I left off" after two or more weeks away. */
export function PickUpButton({ awaySince, week }: { awaySince: string; week: number }) {
  const { pending, error, run } = useAdjust();
  return (
    <>
      <button type="button" className={quiet} disabled={pending} onClick={() => run("pick_up", undefined, awaySince)}>
        Pick up at week {week}
      </button>
      <Err error={error} />
    </>
  );
}

/** One plan suggestion (plan-adapt): apply it (sessions run lighter) or hide it. */
export function SuggestionCard({ s }: { s: PlanSuggestion }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (op: "light_on" | "dismiss", arg: string[]) =>
    start(async () => {
      setError(null);
      const res = await planSuggestionAction(op, arg).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!res.ok) setError(res.error);
    });
  return (
    <div className="rounded-2xl border border-hairline p-4">
      <p className="font-semibold">{s.title}</p>
      <p className="mt-1 text-sm text-zinc-500">{s.body}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {s.light ? (
          <button type="button" disabled={pending} onClick={() => act("light_on", s.light!)} className="rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50">
            {s.kind === "light_today" ? "Make today lighter" : "Lighter week"}
          </button>
        ) : null}
        <button type="button" disabled={pending} onClick={() => act("dismiss", [s.id])} className={quiet}>
          {s.light ? "Not now" : "Got it"}
        </button>
        <Err error={error} />
      </div>
    </div>
  );
}

/** A session marked lighter: put it back to its normal sets. */
export function NormalSetsButton({ sessionKey }: { sessionKey: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await planSuggestionAction("light_off", [sessionKey]).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
            if (!res.ok) setError(res.error);
          })
        }
        className="text-sm font-medium text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300">
        Normal sets
      </button>
      <Err error={error} />
    </>
  );
}

/** The plan ended: start the same plan again from today (the app's "Run it again"). */
export function RunAgainButton({ programId, primary }: { programId: string; primary: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await setActiveProgramAction(programId).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
            if (!res.ok) setError(res.error);
          })
        }
        className={primary ? "rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50" : quiet}>
        Run it again
      </button>
      <Err error={error} />
    </>
  );
}
