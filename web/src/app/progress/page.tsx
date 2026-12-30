import Link from "next/link";
import { stallContext } from "../../../../src/contracts/plans/plan-adapt";
import { VolumeChart } from "@/components/charts-lazy";
import { Suspense } from "react";

import { getActiveProgramId, getAllTimeVolume, getDashboard, getMuscleSplit, getPlanOverview, getRecords, getTrainingDays, getVolumeSeries, muscleLabels } from "@/lib/queries";
import { localToday } from "@/lib/viewer-day";
import { Card, SectionTitle, StatRow } from "@/components/ui";
import { formatVolume, formatWeight } from "@/lib/format";
import { StalledLifts } from "@/components/stalled-lifts";
import { getProgression } from "@/lib/progression";
import { foldMuscles, reviewMuscleSets, type ReviewTone } from "@/lib/muscle-review";
import { DonutChart } from "@/components/ui-stacks/donut-chart";
import { WeekCompare } from "@/components/week-compare";
import { Mascot } from "@/components/mascot";
import { periodHeadlineText } from "../../../../src/contracts/progress/period-headline";
import { weekSoFar } from "@/lib/week-so-far";
import { periodMood } from "../../../../src/contracts/visual/mascot";

export const dynamic = "force-dynamic";

function ChartSkeleton() {
  return <div className="h-64 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none dark:bg-zinc-900" />;
}

function CalendarYear({ days, year }: { days: Map<string, number>; year: number }) {
  const jan1 = new Date(year, 0, 1);
  const startOffset = (jan1.getDay() + 6) % 7; // Monday start
  const cells: (string | null)[] = Array.from({ length: startOffset }, () => null);
  const isLeap = new Date(year, 1, 29).getMonth() === 1;
  const daysInYear = isLeap ? 366 : 365;
  for (let i = 0; i < daysInYear; i++) {
    const d = new Date(year, 0, 1 + i);
    cells.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const activeDays = [...days.values()].filter((c) => c > 0).length;
  // ~370 cells: shared look lives on the grid (`*:` variants), each cell only
  // carries its level and tooltip. Was ~190 bytes a cell, twice (HTML + React payload).
  return (
    <div role="img" aria-label={`${year} training calendar: ${activeDays} active days`} className="overflow-x-auto pb-1">
      <div
        aria-hidden="true"
        className="grid w-max grid-flow-col grid-rows-7 gap-[3px] *:size-[11px] *:rounded-[3px] *:border *:border-zinc-200/60 dark:*:border-zinc-800 *:data-[l=0]:border-transparent *:data-[l=1]:bg-zinc-100 dark:*:data-[l=1]:bg-zinc-900 *:data-[l=2]:bg-teal-200 dark:*:data-[l=2]:bg-teal-900 *:data-[l=3]:bg-teal-500 *:data-[l=4]:bg-teal-700 dark:*:data-[l=4]:bg-teal-400"
      >
        {cells.map((day, i) => {
          const count = day ? (days.get(day) ?? 0) : 0;
          const level = !day ? 0 : count === 0 ? 1 : count === 1 ? 2 : count === 2 ? 3 : 4;
          return <i key={i} data-l={level} title={day ? `${day}: ${count} workout${count === 1 ? "" : "s"}` : undefined} />;
        })}
      </div>
    </div>
  );
}

export default async function ProgressPage() {
  // Stats paint first; each heavy section below streams in on its own.
  const [dashboard, muscles30, today] = await Promise.all([getDashboard(), getMuscleSplit(30), localToday()]);
  const year = Number(today.ymd.slice(0, 4));
  const unit = dashboard.profile?.unit ?? "metric";
  // Same facts, words and face as the app's Progress: the running week against the same days last week.
  const { soFar, volume, sessions } = weekSoFar(dashboard);
  const top = foldMuscles(muscles30).sort((a, b) => b.sets - a.sets)[0];
  const facts = { sessions: dashboard.last30Sessions, topMuscle: top ? muscleLabels([top.muscle])[0] : null };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Progress</h1>
        <p className="mt-1 flex items-start gap-2 text-sm text-zinc-500">
          <span className="shrink-0">
            <Mascot mood={periodMood({ sessions: facts.sessions, records: 0, volumeDeltaPct: soFar.deltaPct })} size={20} />
          </span>
          <span>
            {periodHeadlineText(facts, "30d")}
            {volume?.change ? ` This week: volume ${volume.change} ${volume.text}${sessions ? `; ${sessions}` : ""}.` : sessions ? ` This week: ${sessions}.` : null}
          </span>
        </p>
      </div>

      <StatRow
        stats={[
          { label: "Workouts", value: String(dashboard.totalSessions) },
          { label: "In a row", value: `${dashboard.streakWeeks} week${dashboard.streakWeeks === 1 ? "" : "s"}` },
          { label: "Volume this week", value: formatVolume(dashboard.weekVolume, unit) },
          { label: "Volume, all time", value: <Suspense fallback="…"><AllTimeVolume unit={unit} /></Suspense> },
        ]}
      />

      <WeekCompare current={dashboard.weekByDay.current} previous={dashboard.weekByDay.previous} unit={unit} />

      <Card>
        <SectionTitle>Stalled lifts</SectionTitle>
        <Suspense fallback={<ChartSkeleton />}>
          <StalledSection />
        </Suspense>
      </Card>

      <Card>
        <SectionTitle>Volume, last 26 weeks</SectionTitle>
        <Suspense fallback={<ChartSkeleton />}>
          <VolumeSection unit={unit} />
        </Suspense>
      </Card>

      <Suspense fallback={<ChartSkeleton />}>
        <MusclesSection muscles30={muscles30} />
      </Suspense>

      <div>
        <SectionTitle>Records, all time</SectionTitle>
        <Suspense fallback={<ChartSkeleton />}>
          <RecordsSection unit={unit} />
        </Suspense>
      </div>

      <Card>
        <SectionTitle>Days trained in {year}</SectionTitle>
        <Suspense fallback={<ChartSkeleton />}>
          <CalendarSection year={year} />
        </Suspense>
      </Card>
    </div>
  );
}

async function AllTimeVolume({ unit }: { unit: string }) {
  return formatVolume(await getAllTimeVolume(unit), unit);
}

async function StalledSection() {
  const [data, activeId, { tz }] = await Promise.all([getProgression(), getActiveProgramId(), localToday()]);
  const plan = activeId ? await getPlanOverview(activeId).catch(() => null) : null;
  const planContext = plan?.started && !plan.finished ? stallContext(plan.phase, plan.week, plan.phases) : null;
  return <StalledLifts data={data} planContext={planContext} tz={tz} />;
}

async function VolumeSection({ unit }: { unit: string }) {
  const series = await getVolumeSeries(26);
  const monthly = new Map<string, { sessions: number; volume: number }>();
  for (const w of series) {
    const key = w.weekStart.slice(0, 7);
    const m = monthly.get(key) ?? { sessions: 0, volume: 0 };
    m.sessions += w.sessions;
    m.volume += w.volume;
    monthly.set(key, m);
  }
  if (series.length === 0) return <p className="text-sm text-zinc-500">No training yet.</p>;
  return (
    <>
      <VolumeChart data={series} />
      {monthly.size > 0 ? (
        <div className="mt-4 grid grid-cols-3 gap-2 md:grid-cols-6">
          {[...monthly.entries()].slice(-6).map(([month, m]) => (
            <div key={month} className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">{new Date(`${month}-02T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</p>
              <p className="text-sm font-semibold">{formatVolume(m.volume, unit)}</p>
              <p className="text-xs text-zinc-500">{m.sessions} sessions</p>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

const TONE_STYLE: Record<ReviewTone, string> = {
  act: "bg-rose-500",
  watch: "bg-amber-500",
  good: "bg-teal-600",
};

async function MusclesSection({ muscles30 }: { muscles30: Awaited<ReturnType<typeof getMuscleSplit>> }) {
  const muscles60 = await getMuscleSplit(60);
  const current = foldMuscles(muscles30);
  const recent = new Map(current.map((m) => [m.muscle, m.sets]));
  const review = reviewMuscleSets({
    weeks: 30 / 7,
    current,
    // The 30 days before: the 60-day split minus the last 30.
    previous: foldMuscles(muscles60).map((m) => ({ muscle: m.muscle, sets: m.sets - (recent.get(m.muscle) ?? 0) })),
  });
  const topMuscleSets = muscles30.reduce((a, m) => a + m.sets, 0);
  if (muscles30.length === 0)
    return (
      <Card>
        <SectionTitle>Muscles, last 30 days</SectionTitle>
        <p className="text-sm text-zinc-500">No working sets in range.</p>
      </Card>
    );
  // The donut takes the five biggest and folds the rest into Other (it reads best with 3 to 6 slices).
  const top = current.slice().sort((a, b) => b.sets - a.sets);
  const rest = top.slice(5).reduce((a, m) => a + m.sets, 0);
  const slices = [
    ...top.slice(0, 5).map((m) => ({ label: m.muscle.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), value: m.sets })),
    ...(rest > 0 ? [{ label: "Other", value: rest }] : []),
  ];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
      {slices.length >= 2 ? (
        <DonutChart title="Where your sets went" description="Working sets, last 30 days" totalLabel="Sets" slices={slices} />
      ) : null}
      <Card>
      <SectionTitle>Muscles, last 30 days</SectionTitle>
      <div className="flex flex-col gap-2">
        {muscles30.slice(0, 10).map((m) => (
          <div key={m.muscle} className="flex items-center gap-3" role="progressbar" aria-valuenow={m.sets} aria-valuemin={0} aria-valuemax={Math.max(1, muscles30[0].sets)} aria-label={`${m.muscle.replace(/_/g, " ")}: ${m.sets} sets`}>
            <p className="w-28 shrink-0 truncate text-sm capitalize">{m.muscle.replace(/_/g, " ")}</p>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-full rounded-full bg-teal-600" style={{ width: `${Math.max(4, Math.round((m.sets / Math.max(1, muscles30[0].sets)) * 100))}%` }} />
            </div>
            <p className="w-24 shrink-0 text-right text-xs text-zinc-500">{m.sets} sets · {topMuscleSets > 0 ? Math.round((m.sets / topMuscleSets) * 100) : 0}%</p>
          </div>
        ))}
      </div>
      {review ? (
        <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <p className="text-sm font-medium">{review.summary}</p>
          <ul className="mt-3 flex flex-col gap-3">
            {review.points.map((p) => (
              <li key={p.id} className="flex gap-3">
                <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_STYLE[p.tone]}`} />
                <div>
                  <p className="text-sm font-medium">{p.title}</p>
                  <p className="text-xs text-zinc-500">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      </Card>
    </div>
  );
}

async function RecordsSection({ unit }: { unit: string }) {
  const records = await getRecords(unit);
  if (records.length === 0) return <p className="text-sm text-zinc-500">Log working sets to set records.</p>;
  const leader = records.reduce((m, r) => (r.sets > m.sets ? r : m), records[0]);
  return (
    <>
    <table className="w-full text-sm">
      <caption className="sr-only">All-time best lifts per exercise</caption>
      <thead>
        <tr className="text-left text-xs text-zinc-500">
          <th scope="col" className="py-1 font-medium">Exercise</th>
          <th scope="col" className="font-medium">Heaviest</th>
          <th scope="col" className="font-medium">Best e1RM</th>
        </tr>
      </thead>
      <tbody>
        {records.slice(0, 10).map((r) => (
          <tr key={r.key} className="border-t border-zinc-100 dark:border-zinc-800">
            <td className="py-1.5 pr-2">
              <Link
                href={r.key.startsWith("custom:") ? `/exercises/custom-${r.key.slice("custom:".length)}` : `/exercises/${r.key.slice("catalog:".length)}`}
                className="font-medium hover:underline"
              >
                {r.name}
              </Link>
              <span className="ml-2 text-xs text-zinc-500">{r.muscle}</span>
            </td>
            <td>{formatWeight(r.heaviest, unit)}</td>
            <td>{r.bestE1rm > 0 ? formatWeight(r.bestE1rm, unit) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {leader ? (
      <p className="mt-3 text-xs text-zinc-500">Most logged: <span className="font-medium capitalize text-zinc-700 dark:text-zinc-300">{leader.name}</span> ({leader.sets} sets)</p>
    ) : null}
    </>
  );
}

async function CalendarSection({ year }: { year: number }) {
  const days = await getTrainingDays(year);
  return <CalendarYear days={days} year={year} />;
}
