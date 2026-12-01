"use client";

import { useState } from "react";

import { formatUsd } from "../../../src/contracts/ai/usage";
import type { AdminDay } from "@/lib/usage-actions";

const fmt = new Intl.NumberFormat();

function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Requests per day: one series, so no legend (the heading names it). Bars
 * grow from the baseline with a 2px gap; hover or focus shows the day's
 * detail. The table below the chart carries the same numbers.
 */
export default function UsageChart({ days }: { days: AdminDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.requests));
  const shown = active === null ? null : days[active];

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative">
        <div className="flex h-40 items-end gap-0.5 border-b border-hairline" onMouseLeave={() => setActive(null)}>
          {days.map((d, i) => (
            <div
              key={d.day}
              tabIndex={0}
              role="img"
              aria-label={`${dayLabel(d.day)}: ${d.requests} requests`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
            >
              <div
                className={`w-full rounded-t-[4px] bg-teal-600 transition-opacity motion-reduce:transition-none ${active !== null && active !== i ? "opacity-40" : ""} group-focus-visible:ring-2 group-focus-visible:ring-teal-600`}
                style={{ height: d.requests ? `${Math.max(2, (d.requests / max) * 100)}%` : 0 }}
              />
            </div>
          ))}
        </div>
        {shown ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 rounded-xl border border-hairline bg-surface-1 px-3 py-2 text-xs shadow-sm"
            style={active! < days.length / 2 ? { left: `${((active! + 1) / days.length) * 100}%` } : { right: `${((days.length - active!) / days.length) * 100}%` }}
          >
            <p className="font-semibold">{dayLabel(shown.day)}</p>
            <p className="tabular-nums">{`${fmt.format(shown.requests)} requests · ${fmt.format(shown.users)} people`}</p>
            <p className="tabular-nums text-zinc-500">{`${fmt.format(shown.input_tokens + shown.output_tokens)} tokens · ${formatUsd(shown.cost_micros)}`}</p>
            <p className="tabular-nums text-zinc-500">{`${shown.auto_requests} by the app · ${shown.errors} failed · ${shown.quota_hits} over limit`}</p>
          </div>
        ) : null}
      </div>
      <div className="flex justify-between text-xs text-zinc-500">
        <span>{days.length ? dayLabel(days[0].day) : ""}</span>
        <span>{`Peak ${fmt.format(max)}`}</span>
        <span>{days.length ? dayLabel(days[days.length - 1].day) : ""}</span>
      </div>
    </figure>
  );
}
