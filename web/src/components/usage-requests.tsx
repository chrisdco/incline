"use client";

import { useState, useTransition } from "react";

import { GRANT_MULTIPLIERS, meterOf } from "../../../src/contracts/ai/usage";
import { resolveRequestAction, type AdminRequest } from "@/lib/usage-actions";

const btn =
  "rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

/** Pending "request more" rows with Approve ×N / Deny. A grant never lowers someone's current multiplier. */
export default function UsageRequests({ requests }: { requests: AdminRequest[] }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const act = (id: string, action: "approve" | "deny", multiplier?: number) =>
    start(async () => {
      const res = await resolveRequestAction({ id, action, multiplier });
      setNote(res.ok ? (action === "approve" ? `Approved ×${multiplier}.` : "Denied.") : (res.error ?? "Failed."));
    });

  if (!requests.length) return <p className="text-sm text-zinc-500">No requests in the last 30 days.</p>;
  return (
    <>
      <ul className="divide-y divide-hairline">
        {requests.map((r) => {
          const current = Number(r.ai_multiplier) || null;
          return (
            <li key={r.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">
                  {r.label?.trim() || `…${r.user_id.slice(-6)}`}
                  <span className="ml-2 text-xs text-zinc-500">{r.tier ?? "free"}</span>
                </span>
                <span className="text-xs text-zinc-500">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              <p className="text-sm text-zinc-500">
                {`${meterOf(r.meter)?.label ?? r.meter}: ${r.used ?? "?"} of ${r.limit_value ?? "?"} used`}
                {current ? ` · now ×${current}` : ""}
              </p>
              {r.reason ? <p className="text-sm break-words">“{r.reason}”</p> : null}
              {r.status === "pending" ? (
                <div className="flex flex-wrap gap-2">
                  {GRANT_MULTIPLIERS.map((m) => (
                    <button key={m} type="button" disabled={pending || (current !== null && current >= m)} onClick={() => act(r.id, "approve", m)} className={btn}>
                      {`Approve ×${m}`}
                    </button>
                  ))}
                  <button type="button" disabled={pending} onClick={() => act(r.id, "deny")} className={`${btn} text-red-600 dark:text-red-400`}>
                    Deny
                  </button>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">{r.status === "approved" ? `Approved ×${r.granted_multiplier}` : "Denied"}</p>
              )}
            </li>
          );
        })}
      </ul>
      {note ? (
        <p role="status" aria-live="polite" className="text-xs text-zinc-500">
          {note}
        </p>
      ) : null}
    </>
  );
}
