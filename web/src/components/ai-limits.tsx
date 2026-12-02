"use client";

import { useState, useTransition } from "react";

import { requestMoreAction, type MyUsage } from "@/lib/usage-actions";
import { boostText, isMeterId, NEAR_LIMIT_SHARE, REQUEST_REASON_MAX, requestStatusText, resetsInText, usedShare, usedText } from "../../../src/contracts/ai/usage";

export default function AiLimitsClient({ usage, meter }: { usage: MyUsage | null; meter: string | null }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!usage) {
    return <p className="text-sm text-zinc-500">Couldn&apos;t load your limits. Reload the page to try again.</p>;
  }
  const meters = usage.meters;
  const target = isMeterId(meter) ? meter : ([...meters].sort((a, b) => usedShare(b) - usedShare(a))[0]?.meter ?? null);
  const open = usage.request?.status === "pending" ? usage.request : null;

  const send = () => {
    if (!target) return;
    start(async () => {
      const res = await requestMoreAction(target, reason);
      if (res.ok) {
        setReason("");
        setNote(res.existing ? "Your earlier request is still waiting." : "Request sent.");
      } else setNote(res.error);
    });
  };

  return (
    <>
      <section aria-labelledby="today" className="rounded-2xl border border-hairline p-4">
        <h2 id="today" className="text-sm font-semibold">Today</h2>
        {boostText(usage.multiplier, usage.boost_until) ? <p className="mt-1 text-xs text-teal-700 dark:text-teal-400">{boostText(usage.multiplier, usage.boost_until)}</p> : null}
        {meters.length ? (
          <ul className="mt-2 divide-y divide-hairline">
            {meters.map((q) => {
              const share = usedShare(q);
              return (
                <li key={q.meter} className="flex flex-col gap-1.5 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium">{q.label}</span>
                    <span className="text-sm tabular-nums text-zinc-500">{usedText(q)}</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${q.label} used`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(share * 100)}
                    className="h-1.5 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className={share >= 1 ? "h-full rounded-full bg-rose-600" : share >= NEAR_LIMIT_SHARE ? "h-full rounded-full bg-amber-500" : "h-full rounded-full bg-teal-600"}
                      style={{ width: `${Math.round(share * 100)}%` }}
                    />
                  </div>
                  <span className="text-xs text-zinc-500">{q.used > 0 ? `Resets ${resetsInText(q.resetsAt)}` : "Not used in the last 24 hours"}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">No AI features are turned on for this account.</p>
        )}
      </section>

      {target ? (
        <section aria-labelledby="more" className="rounded-2xl border border-hairline p-4">
          <h2 id="more" className="text-sm font-semibold">Need more?</h2>
          {open ? (
            <p className="mt-2 text-sm">{requestStatusText(open)}</p>
          ) : (
            <div className="mt-2 flex flex-col gap-3">
              {usage.request ? <p className="text-sm text-zinc-500">{requestStatusText(usage.request)}</p> : null}
              <label htmlFor="reason" className="text-sm text-zinc-500">
                Ask for a higher limit. Saying what you use it for helps decide.
              </label>
              <textarea
                id="reason"
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={REQUEST_REASON_MAX}
                rows={3}
                placeholder="Optional: what do you use it for?…"
                className="rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:outline-none"
              />
              <button
                type="button"
                onClick={send}
                disabled={pending}
                className="inline-flex items-center gap-2 self-start rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-60"
              >
                {pending ? "Sending…" : "Request more"}
              </button>
            </div>
          )}
          {note ? (
            <p role="status" aria-live="polite" className="mt-2 text-xs text-zinc-500">
              {note}
            </p>
          ) : null}
        </section>
      ) : null}

      <p className="text-sm text-zinc-500">
        In the Incline app, Ask can also use your own AI key (Settings → AI). Those calls don&apos;t count against these
        limits.
      </p>
    </>
  );
}
