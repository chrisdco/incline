"use client";

import { useState, useTransition } from "react";

import { boostUntilText, GRANT_DAYS, grantDaysLabel, GRANT_MULTIPLIERS, meterOf, type GrantDays } from "../../../src/contracts/ai/usage";
import { resolveRequestAction, type AdminRequest } from "@/lib/usage-actions";

const btn =
  "rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

export const selectCls =
  "rounded-xl border border-hairline bg-transparent px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-teal-600";

/** "7 days" … "Permanent" as a select; the value is the day count or "" for permanent. */
export function DurationSelect({ value, onChange, label }: { value: GrantDays; onChange: (d: GrantDays) => void; label: string }) {
  return (
    <select
      aria-label={label}
      value={value === null ? "" : String(value)}
      onChange={(e) => onChange(e.target.value === "" ? null : (Number(e.target.value) as GrantDays))}
      className={selectCls}
    >
      {GRANT_DAYS.map((d) => (
        <option key={d ?? "p"} value={d === null ? "" : String(d)}>
          {grantDaysLabel(d)}
        </option>
      ))}
    </select>
  );
}

/**
 * Pending "request more" rows with Approve ×N / Deny, for the chosen length
 * (temporary by default). A grant never lowers someone's current multiplier.
 */
export default function UsageRequests({ requests }: { requests: AdminRequest[] }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const [days, setDays] = useState<GrantDays>(7);
  const act = (id: string, action: "approve" | "deny", multiplier?: number) =>
    start(async () => {
      const res = await resolveRequestAction({ id, action, multiplier, days: action === "approve" ? days : undefined });
      setNote(res.ok ? (action === "approve" ? `Approved ×${multiplier} (${grantDaysLabel(days).toLowerCase()}).` : "Denied.") : (res.error ?? "Failed."));
    });

  if (!requests.length) return <p className="text-sm text-zinc-500">No requests in the last 30 days.</p>;
  const anyPending = requests.some((r) => r.status === "pending");
  return (
    <>
      {anyPending ? (
        <label className="mb-1 flex items-center gap-2 text-sm text-zinc-500">
          Approvals last
          <DurationSelect value={days} onChange={setDays} label="How long an approval lasts" />
        </label>
      ) : null}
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
                <p className="text-xs text-zinc-500">
                  {r.status === "approved" ? `Approved ×${r.granted_multiplier}${r.granted_until ? ` ${boostUntilText(r.granted_until)}` : ""}` : "Denied"}
                </p>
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
