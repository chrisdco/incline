import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";

import { getDashboard, getMuscleSplit, getPrefs, type WindowTotals } from "@/lib/queries";
import { Mascot } from "@/components/mascot";
import { DEFAULT_MASCOT, greetingMood, isMascotPref, type MascotPref } from "../../../src/contracts/visual/mascot";
import { getNextWorkout, type NextWorkout } from "@/lib/dashboard";
import { getProgression } from "@/lib/progression";
import { foldMuscles, reviewMuscleSets } from "@/lib/muscle-review";
import { formatDateTime, formatVolume, toDisplayWeight } from "@/lib/format";
import { localToday } from "@/lib/viewer-day";
import { cn } from "@/lib/cn";
import { BodyHeatMap } from "@/components/body-heat-map";
import { Card, EmptyState, SectionTitle } from "@/components/ui";
import { WhatsNew } from "@/components/whats-new";
import { plateauSentence } from "../../../src/contracts/coaching/progression";
import { WeekVolumeCard } from "@/components/week-volume-card";

export const dynamic = "force-dynamic";

const LINK = "text-sm font-medium text-teal-700 dark:text-teal-300";

function SectionSkeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-surface-2 motion-reduce:animate-none", className)} />;
}

/**
 * Dashboard, in the order you'd ask: what's next, what changed this week,
 * where the work went, what needs a look. Header data (profile, totals, next
 * workout) loads together; the heavier sections stream in behind it.
 */
export default async function HomePage() {
  // Signed out, "/" is the landing page; signed in, it's your dashboard.
  const { userId } = await auth();
  if (!userId) {
    // Loaded only when rendered: signed-in visits don't download the landing page (or its animations).
    const { Landing } = await import("@/components/landing/landing");
    return <Landing />;
  }
  return <DashboardPage />;
}

async function DashboardPage() {
  const [dashboard, next, prefs, { tz }] = await Promise.all([getDashboard(), getNextWorkout(), getPrefs().catch(() => ({}) as Record<string, unknown>), localToday()]);
  // One prefs read for both the look and the weekly goal (synced account prefs, src/sync/account-prefs.ts).
  const look: MascotPref = isMascotPref(prefs.mascot) ? prefs.mascot : DEFAULT_MASCOT;
  const weeklyGoal = typeof prefs.weeklyWorkoutGoal === "number" ? prefs.weeklyWorkoutGoal : 4;
  const unit = dashboard.profile?.unit ?? "metric";
  const name = dashboard.profile?.name?.trim().split(" ")[0] || "Athlete";
  const headline = next.rest ? (next.rest.title === "Rest day" ? "Rest day today" : next.rest.title) : next.routine ? `${next.routine.name} is next` : `Welcome back, ${name}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-zinc-500">
          {next.routine || next.restDay ? `Welcome back, ${name}` : "Your training at a glance"}
          {dashboard.totalSessions > 0 ? ` · ${dashboard.totalSessions} workouts · ${dashboard.streakWeeks}-week streak` : ""}
        </p>
        {/* Tilt greets beside the headline, like Home in the app; on a rest day it sleeps on the card instead. */}
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-balance md:text-3xl">{headline}</h1>
          {next.restDay ? null : (
            <Mascot look={look} mood={greetingMood({ streakWeeks: dashboard.streakWeeks, weekSessions: dashboard.weekSessions, weeklyGoal })} size={28} tappable />
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <NextWorkoutCard next={next} look={look} className="md:col-span-2" />
        <WeekCard last={dashboard.last7} prev={dashboard.prev7} unit={unit} />
      </div>

      {dashboard.totalSessions === 0 ? (
        <EmptyState title="No workouts yet" description="Log your first session in the mobile app. Your week, muscle map and stalled lifts show up here after it syncs." />
      ) : (
        <>
          <Card>
            <SectionTitle action={<Link href="/progress" className={LINK}>Progress</Link>}>Muscles, last 7 days</SectionTitle>
            <Suspense fallback={<SectionSkeleton className="h-64" />}>
              <MusclesSection />
            </Suspense>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <SectionTitle action={<Link href="/progress" className={LINK}>All stalled lifts</Link>}>Needs a look</SectionTitle>
              <Suspense fallback={<SectionSkeleton className="h-24" />}>
                <StalledSection />
              </Suspense>
            </Card>
            <Card>
              <SectionTitle action={<Link href="/workouts" className={LINK}>All workouts</Link>}>Recent workouts</SectionTitle>
              <ul className="-mx-2 flex flex-col">
                {dashboard.recent.slice(0, 4).map((log) => (
                  <li key={log.id}>
                    <Link href={`/workouts/${log.id}`} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 transition-colors motion-reduce:transition-none hover:bg-surface-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{log.name}</span>
                        <span className="block text-xs text-zinc-500">{formatDateTime(log.started_at, tz)}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">
                        {formatVolume(dashboard.workingVolumeByLog[log.id] ?? toDisplayWeight(log.total_volume, log.unit, unit), unit)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}

      <WhatsNew />
    </div>
  );
}

function NextWorkoutCard({ next, look, className }: { next: NextWorkout; look: MascotPref; className?: string }) {
  const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const eyebrow = next.program?.finished
    ? `${next.program.name} is complete · next up from your recent sessions`
    : next.program?.startsOn
      ? `${next.program.name} starts ${shortDay(next.program.startsOn)} · next up from your recent sessions`
      : next.program
        ? `Next up · ${next.program.name}, week ${next.program.week}${next.program.movedFrom ? ` · moved from ${shortDay(next.program.movedFrom).split(" ")[0]}` : ""}`
        : "Next up · from your recent sessions";
  if (next.rest && !next.routine) {
    return (
      <Card className={className}>
        <p className="mb-1 text-sm text-zinc-500">{eyebrow}</p>
        <p className="flex items-center gap-2 text-lg font-semibold">
          {next.rest.title} <Mascot look={look} mood="sleep" size={24} />
        </p>
        <p className="mt-1 text-sm text-zinc-500">{next.rest.line}</p>
      </Card>
    );
  }
  if (!next.routine) {
    return (
      <Card className={className}>
        <SectionTitle>Next up</SectionTitle>
        <p className="text-sm text-zinc-500">No routines yet. Create one here or in the app, and it shows here.</p>
        <Link href="/routines/new" className={cn(LINK, "mt-3 inline-block")}>Create a routine</Link>
      </Card>
    );
  }
  const r = next.routine;
  return (
    <Card className={cn("flex flex-col", className)}>
      <p className="mb-1 text-sm text-zinc-500">{eyebrow}</p>
      <div className="flex flex-1 gap-4">
        <div className="min-w-0 flex-1">
          {/* Nothing left today: the card already shows what comes next, so the day off has something to look at. */}
          <p className="flex items-center gap-2 text-lg font-semibold">
            <span className="min-w-0 truncate">{next.rest ? next.rest.line.replace(/\.$/, "") : r.name}</span>
            {next.rest ? <Mascot look={look} mood="sleep" size={24} /> : null}
          </p>
          <p className="mt-0.5 text-sm">{r.sentence}</p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {r.exercises.map((e, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="w-[4.5rem] shrink-0 whitespace-nowrap text-zinc-500 tabular-nums">{e.sets} × {e.reps}</span>
                <span className="min-w-0 truncate">{e.name}</span>
              </li>
            ))}
            {r.more > 0 ? <li className="text-sm text-zinc-500">+{r.more} more</li> : null}
          </ul>
        </div>
        {r.muscles.length > 0 ? (
          <BodyHeatMap
            counts={Object.fromEntries(r.muscles.map((m) => [m, 1]))}
            size="sm"
            label={`Trains ${r.muscles.join(", ")}`}
            className="hidden shrink-0 sm:flex"
          />
        ) : null}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-hairline pt-3">
        <p className="text-xs text-zinc-500">{next.rest ? "Want to train today? Start any routine in the app." : "Start it from the app on your phone."}</p>
        <Link href={`/routines/${r.id}`} className={cn(LINK, "inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap")}>
          Open routine <ChevronRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

function Delta({ now, before, format }: { now: number; before: number; format: (n: number) => string }) {
  if (before === 0 && now === 0) return null;
  const diff = now - before;
  if (diff === 0) return <span className="text-xs text-zinc-500">same as the week before</span>;
  const up = diff > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs tabular-nums", up ? "text-teal-700 dark:text-teal-300" : "text-zinc-500")}>
      <Icon size={13} aria-hidden="true" />
      {format(Math.abs(diff))} {up ? "more" : "less"}
    </span>
  );
}

/**
 * Last 7 days: volume leads as a stat card (week-volume-card.tsx), workouts
 * and time trained sit under it as plain rows.
 */
function WeekCard({ last, prev, unit }: { last: WindowTotals; prev: WindowTotals; unit: string }) {
  const rows = [
    { label: "Workouts", now: last.sessions, before: prev.sessions, show: (n: number) => String(n) },
    { label: "Time trained", now: last.minutes, before: prev.minutes, show: (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} min`) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <WeekVolumeCard
        volume={last.volume}
        prevVolume={prev.volume}
        cumulative={last.cumulative}
        prevCumulative={prev.cumulative}
        unit={unit}
      />
      <Card>
        <dl className="flex flex-col gap-3">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-xs text-zinc-500">{r.label}</dt>
              <dd className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-xl font-bold tracking-tight tabular-nums">{r.show(r.now)}</span>
                <Delta now={r.now} before={r.before} format={r.show} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-zinc-500">Compared with the 7 days before.</p>
      </Card>
    </div>
  );
}

const TONE_DOT = { good: "bg-teal-600 dark:bg-teal-400", watch: "bg-amber-500", act: "bg-rose-500" } as const;

async function MusclesSection() {
  const [week, fortnight] = await Promise.all([getMuscleSplit(7), getMuscleSplit(14)]);
  const current = foldMuscles(week).sort((a, b) => b.sets - a.sets);
  const now = new Map(current.map((m) => [m.muscle, m.sets]));
  const previous = foldMuscles(fortnight).map((m) => ({ muscle: m.muscle, sets: m.sets - (now.get(m.muscle) ?? 0) }));
  const before = new Map(previous.map((m) => [m.muscle, m.sets]));
  const review = reviewMuscleSets({ weeks: 1, current, previous });
  const flagged = review?.points.find((p) => p.tone !== "good") ?? null;
  const shown = current.filter((m) => m.muscle !== "other" && m.sets > 0);

  if (shown.length === 0) {
    return <p className="text-sm text-zinc-500">No working sets in the last 7 days.</p>;
  }
  const max = Math.max(...shown.map((m) => m.sets));
  return (
    <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-start">
      <BodyHeatMap counts={Object.fromEntries(shown.map((m) => [m.muscle, m.sets]))} />
      <div className="min-w-0">
        <ul className="flex flex-col gap-2">
          {shown.slice(0, 9).map((m) => {
            const diff = m.sets - (before.get(m.muscle) ?? 0);
            return (
              <li key={m.muscle} className="flex items-center gap-3">
                <span className="w-24 shrink-0 truncate text-sm capitalize">{m.muscle.replace(/_/g, " ")}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                  <span className="block h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: `${Math.max(4, Math.round((m.sets / max) * 100))}%` }} />
                </span>
                <span className="w-28 shrink-0 text-right text-xs tabular-nums">
                  {m.sets} sets
                  {diff !== 0 ? <span className="text-zinc-500"> · {diff > 0 ? "+" : "−"}{Math.abs(diff)}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        {review ? (
          <div className="mt-4 border-t border-hairline pt-3">
            <p className="text-sm font-medium">{review.summary}</p>
            {flagged ? (
              <p className="mt-2 flex gap-2 text-xs text-zinc-500">
                <span aria-hidden="true" className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", TONE_DOT[flagged.tone])} />
                <span>
                  <span className="font-medium text-foreground">{flagged.title}.</span> {flagged.body}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="mt-3 text-[11px] text-zinc-500">Sets count 1 for the main muscle and ½ for each helper, like the app. Change is against the 7 days before.</p>
      </div>
    </div>
  );
}

async function StalledSection() {
  const { findings, autonomy } = await getProgression();
  if (findings.length === 0) {
    return <p className="text-sm text-zinc-500">Nothing stalled. A lift shows here after several sessions without progress.</p>;
  }
  const [f, ...rest] = findings;
  return (
    <div>
      <p className="font-semibold">{f.name}</p>
      <p className="text-sm text-zinc-500">{plateauSentence(f.sessions)}</p>
      <p className="mt-1 text-sm">{f.causeText}</p>
      {autonomy !== "off" ? (
        <Link href="/progress" className={cn(LINK, "mt-3 inline-flex items-center gap-0.5")}>
          See the suggested fix <ChevronRight size={15} aria-hidden="true" />
        </Link>
      ) : null}
      {rest.length > 0 ? <p className="mt-2 text-xs text-zinc-500">+{rest.length} more stalled</p> : null}
    </div>
  );
}
