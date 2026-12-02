"use client";

import { useState, useTransition } from "react";

import { boostUntilText, GRANT_MULTIPLIERS, type GrantDays } from "../../../src/contracts/ai/usage";
import { DurationSelect, selectCls } from "@/components/usage-requests";
import { giveBoostAction } from "@/lib/usage-actions";

const btn =
  "rounded-xl border border-hairline px-2.5 py-1 text-xs font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

/**
 * Give someone more AI for a while (or for good) without waiting for a
 * request, or end a running boost. The person gets an inbox note.
 */
export default function BoostControl({ userId, who, boost, until }: { userId: string; who: string; boost: number | null; until: string | null }) {
  const [open, setOpen] = useState(false);
  const [multiplier, setMultiplier] = useState<number>(GRANT_MULTIPLIERS[0]);
  const [days, setDays] = useState<GrantDays>(7);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const run = (input: Parameters<typeof giveBoostAction>[0]) =>
    start(async () => {
      const res = await giveBoostAction(input);
      setNote(res.ok ? "Saved." : (res.error ?? "Failed."));
      if (res.ok) setOpen(false);
    });

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {boost && until ? (
        <>
          <span className="text-xs tabular-nums">{`×${boost} ${boostUntilText(until)}`}</span>
          <button type="button" className={btn} disabled={pending} onClick={() => run({ user_id: userId, clear: true })} aria-label={`End boost for ${who}`}>
            End
          </button>
        </>
      ) : null}
      {open ? (
        <>
          <select aria-label={`Boost for ${who}`} value={multiplier} onChange={(e) => setMultiplier(Number(e.target.value))} className={selectCls}>
            {GRANT_MULTIPLIERS.map((m) => (
              <option key={m} value={m}>{`×${m}`}</option>
            ))}
          </select>
          <DurationSelect value={days} onChange={setDays} label={`How long the boost for ${who} lasts`} />
          <button type="button" className={btn} disabled={pending} onClick={() => run({ user_id: userId, multiplier, days })}>
            Give
          </button>
          <button type="button" className={btn} disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" className={btn} onClick={() => setOpen(true)} aria-label={`Boost ${who}`}>
          Boost
        </button>
      )}
      {note ? (
        <span role="status" aria-live="polite" className="text-xs text-zinc-500">
          {note}
        </span>
      ) : null}
    </div>
  );
}
