"use client";

import { StatCard } from "@/components/ui-stacks/stat-card";
import { formatVolume } from "@/lib/format";

/** Day labels for the 7-day window, oldest first (relative, so no timezone guessing). */
const WINDOW_DAYS = ["6 days ago", "5 days ago", "4 days ago", "3 days ago", "2 days ago", "Yesterday", "Today"];

/**
 * The dashboard's volume for the last 7 days as a UI Stacks stat card: the
 * number, its change against the 7 days before, and both weeks' running
 * totals to scrub through. Client side because the card takes a formatter.
 */
export function WeekVolumeCard({
  volume,
  prevVolume,
  cumulative,
  prevCumulative,
  unit,
}: {
  volume: number;
  prevVolume: number;
  cumulative: number[];
  prevCumulative: number[];
  unit: string;
}) {
  const change = prevVolume > 0 ? Math.round(((volume - prevVolume) / prevVolume) * 1000) / 10 : undefined;
  return (
    <StatCard
      label="Volume, last 7 days"
      value={volume}
      format={(n) => formatVolume(n, unit)}
      delta={change}
      goodDirection="up"
      comparison="vs the 7 days before"
      data={cumulative}
      previous={prevVolume > 0 ? prevCumulative : undefined}
      labels={WINDOW_DAYS}
    />
  );
}
