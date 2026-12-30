import Link from "next/link";
import { TrendChart } from "@/components/charts-lazy";
import { Suspense } from "react";

import { kgToDisplay, toDisplayWeight } from "@/lib/format";
import { ymdReader, localToday } from "@/lib/viewer-day";
import { getBodyweight, getMeasurementMetrics, getMeasurements, getProfile } from "@/lib/queries";
import { Mascot } from "@/components/mascot";
import { Card, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function MeasurementsPage({ searchParams }: { searchParams: Promise<{ metric?: string }> }) {
  const params = await searchParams;
  // Bodyweight + metric list start together; the measurements query needs the
  // resolved metric, so it follows (unless ?metric= is already present).
  const [bodyweight, metrics, profile, { tz }] = await Promise.all([getBodyweight(365), getMeasurementMetrics(), getProfile(), localToday()]);
  const unit = profile?.unit ?? "metric";
  const day = ymdReader(tz);
  const shownWeight = (b: { weight: number; unit: string }) =>
    Math.round((b.unit === "lb" ? toDisplayWeight(b.weight, "imperial", unit) : kgToDisplay(b.weight, unit)) * 10) / 10;
  const activeMetric = params.metric ?? metrics[0] ?? "";
  const measurements = activeMetric ? await getMeasurements(activeMetric, 365) : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Measurements" context="Bodyweight and tape, logged on your phone." />

      <Card>
        <SectionTitle>Bodyweight ({bodyweight.length})</SectionTitle>
        {bodyweight.length >= 2 ? (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none dark:bg-zinc-900" />}>
            <TrendChart
              data={bodyweight.map((b) => ({ date: day(b.recorded_at), value: shownWeight(b) }))}
              unit={unit === "imperial" ? "lb" : "kg"}
            />
          </Suspense>
        ) : (
          <p className="text-sm text-zinc-500">Log your bodyweight in the app to see the trend.</p>
        )}
      </Card>

      <div>
        <SectionTitle>Tape measurements</SectionTitle>
        {metrics.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-zinc-500">
            {/* Same ruler as the app's empty Measurements screen. */}
            <Mascot mood="idle" prop="ruler" size={20} />
            No tape measurements yet. Log them under Measures in the app.
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {metrics.map((m) => (
                <Link
                  key={m}
                  href={`/measurements?metric=${encodeURIComponent(m)}`}
                  aria-current={activeMetric === m ? "page" : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${activeMetric === m ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
                >
                  {m.replace(/_/g, " ")}
                </Link>
              ))}
            </div>
            <Card>
              {measurements.length >= 2 ? (
                <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none dark:bg-zinc-900" />}>
                  <TrendChart
                    data={measurements.map((r) => ({ date: day(r.recorded_at), value: r.value }))}
                    unit={measurements[measurements.length - 1]?.unit ?? "cm"}
                  />
                </Suspense>
              ) : (
                <p className="text-sm text-zinc-500">Need at least two entries for a trend ({measurements.length}).</p>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
