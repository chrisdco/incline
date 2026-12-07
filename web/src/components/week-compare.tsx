"use client";

import { CompareBars } from "@/components/ui-stacks/compare-bars";
import { formatVolume } from "@/lib/format";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Progress: this Monday-week's volume per day against last week's (UI Stacks
 * compare bars). Days still to come show as stubs; the dashed outlines are
 * last week. Client side because the card takes a formatter.
 */
export function WeekCompare({
  current,
  previous,
  unit,
}: {
  current: (number | null)[];
  previous: number[];
  unit: string;
}) {
  return (
    <CompareBars
      title="Volume by day"
      labels={DAYS}
      periods={[
        { id: "this-week", label: "This week", values: current },
        { id: "last-week", label: "Last week", values: previous },
      ]}
      format={(n) => formatVolume(n, unit)}
      describe={({ count, complete }) =>
        complete ? "lifted that week" : `lifted so far, ${count} of 7 days`
      }
      statLabels={["Biggest day", "Daily average"]}
      compare
    />
  );
}
