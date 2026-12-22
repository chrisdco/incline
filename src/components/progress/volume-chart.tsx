import { memo, useState } from "react";
import { type AccessibilityActionEvent, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { Caption, Text } from "@/components/common/text";
import { Num, splitUnit } from "@/components/layout";
import type { SoFarNote } from "@/contracts/progress/so-far";
import { cn } from "@/lib/cn";
import { formatDisplayVolume } from "@/db/calc";
import { kgToDisplay } from "@/lib/units";
import type { Unit } from "@/db/types";

import { useChartScrub } from "./use-chart-scrub";

export interface VolumeBar {
  /** Short axis label (e.g. "Mon", "11/10", "Nov"). */
  label: string;
  /** Readout label for the selected bar (e.g. "Week of Nov 10"). */
  detail: string;
  /** Canonical kg. */
  value: number;
  sessions: number;
}

/** At most this many axis labels; the rest of the bars stay unlabeled. */
const MAX_LABELS = 7;
/** Bar gap (gap-1), mirrored for the scrub geometry. */
const BAR_GAP = 4;
/** Widest bar; its column still takes a full share, so few bars span the card too. */
const BAR_MAX = 72;
/** Axis label box: fits "12/10" or "Sep" in text-2xs. */
const LABEL_W = 44;

/**
 * Volume over the selected range as flex bars (plain Views, no chart lib).
 * The caller passes every bucket in the range, empty ones included, so the
 * chart always spans the card instead of a few bars bunched at the left.
 * Tap a bar, or press and drag across the bars, to select one; the readout
 * above the chart follows the finger (no floating tooltip) with a selection
 * haptic per bar, and the last bar touched stays selected. The latest bar is
 * selected by default. Screen readers step through bars (adjustable).
 *
 * Replaced react-native-gifted-charts here: fixed bar widths left short
 * ranges looking partial, and its press pointer drew an offset label.
 */
export const VolumeChart = memo(function VolumeChart({
  data,
  unit,
  height = 150,
  formatValue,
  chartLabel = "Volume chart",
  lead,
}: {
  data: VolumeBar[];
  unit: Unit;
  height?: number;
  /** Readout for a bar's value; defaults to volume in the display unit. */
  formatValue?: (value: number) => string;
  chartLabel?: string;
  /** The screen's one big number, shown until a bar is picked. */
  lead?: { label: string; value: number; note: SoFarNote | null; sessions?: string | null };
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const n = data.length;
  const barW =
    n > 0 && width > 0 ? (width - BAR_GAP * (n - 1)) / n : 0;
  const { gesture } = useChartScrub({
    count: n,
    first: barW / 2,
    step: barW + BAR_GAP,
    onSelect: (i) => {
      if (i != null) setPicked(i);
    },
  });
  if (n === 0) return <Caption>No data yet</Caption>;

  const selected =
    picked != null && picked < data.length ? picked : data.length - 1;
  const max = Math.max(1, ...data.map((d) => d.value));
  const every = Math.ceil(data.length / MAX_LABELS);
  const sel = data[selected]!;
  const fmt = formatValue ?? ((v: number) => formatDisplayVolume(kgToDisplay(v, unit), unit));
  const [bigValue, bigUnit] = splitUnit(fmt(lead && picked == null ? lead.value : sel.value));
  const avg = data.reduce((a, d) => a + d.value, 0) / data.length;
  const onA11yAction = (e: AccessibilityActionEvent) => {
    const d =
      e.nativeEvent.actionName === "increment"
        ? 1
        : e.nativeEvent.actionName === "decrement"
          ? -1
          : 0;
    if (d) setPicked(Math.min(n - 1, Math.max(0, selected + d)));
  };

  return (
    <View className="gap-3">
      {lead ? (
        // Same lines either way, so picking a bar moves nothing.
        <View>
          <Caption>{picked == null ? lead.label : sel.detail}</Caption>
          <Num
            value={bigValue}
            unit={bigUnit}
            className="mt-0.5 text-3xl font-bold"
            unitClassName="text-base"
          />
          <Caption className="mt-0.5" numberOfLines={1}>
            {picked != null ? (
              sessionsLabel(sel.sessions)
            ) : (
              <>
                {lead.note?.change ? (
                  <Text className="text-sm font-semibold text-foreground">{`${lead.note.change} `}</Text>
                ) : null}
                {lead.note?.text ?? " "}
              </>
            )}
          </Caption>
          {lead.sessions ? (
            <Caption className="mt-0.5" numberOfLines={1}>{picked == null ? lead.sessions : " "}</Caption>
          ) : null}
        </View>
      ) : (
        <View className="flex-row items-end justify-between">
          <View>
            <Caption>{sel.detail}</Caption>
            <Text className="text-xl font-semibold text-foreground">
              {fmt(sel.value)}
            </Text>
          </View>
          <Caption>{sessionsLabel(sel.sessions)}</Caption>
        </View>
      )}

      <GestureDetector gesture={gesture}>
        <View
          style={{ height }}
          className="flex-row items-end gap-1"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={chartLabel}
          accessibilityHint="Swipe up or down to move between bars"
          accessibilityValue={{
            text: `${sel.detail}: ${fmt(sel.value)}`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={onA11yAction}
        >
          {/* Average across the range: a quiet reference, not a target. */}
          <View
            pointerEvents="none"
            className="absolute inset-x-0 border-t border-dashed border-border"
            style={{ bottom: (avg / max) * height }}
          />
          {data.map((d, i) => (
            <View
              key={`${d.label}-${i}`}
              className="h-full flex-1 items-center justify-end"
            >
              <View
                className={cn(
                  "w-full rounded-md",
                  barTone(d.value, i === selected),
                )}
                style={{ maxWidth: BAR_MAX, height: Math.max(3, (d.value / max) * height) }}
              />
            </View>
          ))}
        </View>
      </GestureDetector>

      <View className="flex-row gap-1">
        {data.map((d, i) => (
          <View
            key={`${d.label}-${i}`}
            className="flex-1 items-center"
          >
            {i % every === (data.length - 1) % every ? (
              // Wider than a narrow bar on purpose: centred, it spills into
              // the unlabeled neighbours instead of clipping to "12/…".
              <View style={{ width: LABEL_W }} className="items-center">
                <Caption className="text-2xs" numberOfLines={1}>
                  {d.label}
                </Caption>
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
});

function barTone(value: number, selected: boolean): string {
  if (value <= 0) return "bg-muted";
  return selected ? "bg-primary" : "bg-primary/45";
}

function sessionsLabel(n: number): string {
  if (n === 0) return "Rest";
  return `${n} session${n === 1 ? "" : "s"}`;
}
