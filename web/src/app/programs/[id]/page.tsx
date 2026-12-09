import Link from "next/link";
import { notFound } from "next/navigation";

import { getActiveProgramId, getPlanOverview, getProgram } from "@/lib/queries";
import { PHASE_COPY, planPhases, type PlanOverview } from "../../../../../src/contracts/plans/plan-overview";
import { ActiveProgramButton } from "@/components/active-program-button";
import { Card, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function ProgramDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [program, activeId] = await Promise.all([getProgram(id), getActiveProgramId()]);
  if (!program) notFound();

  const weeks = [...new Set(program.slots.map((s) => s.week))].sort((a, b) => a - b);
  const overview = activeId === id ? await getPlanOverview(id, program.program.weeks, program.slots, program.routineNames) : null;
  const phases =
    overview?.phases ??
    planPhases(
      program.program.weeks,
      program.slots.map((s) => ({ week: s.week, name: s.user_template_id ? program.routineNames.get(s.user_template_id) ?? null : null })),
    );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/programs" className="text-sm text-zinc-500 hover:underline">← Plans</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight">{program.program.name}</h1>
          {activeId === id ? <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-900 dark:text-teal-200">Active</span> : null}
        </div>
        {program.program.description ? <p className="mt-1 text-sm text-zinc-500">{program.program.description}</p> : null}
        {overview ? (
          <p className="mt-1 text-sm font-medium text-teal-700 dark:text-teal-300">{phaseLine(overview)}</p>
        ) : null}
        <p className="mt-1 text-sm text-zinc-500">{program.program.weeks} weeks</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ActiveProgramButton programId={id} active={activeId === id} />
          <Link href={`/programs/${id}/edit`} className="rounded-xl border border-hairline px-4 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Edit
          </Link>
        </div>
      </div>
      {overview ? <OverviewBlock o={overview} /> : null}
      {weeks.length === 0 ? <p className="text-sm text-zinc-500">No workouts yet. Edit the plan to add routines to days.</p> : null}
      {weeks.map((week) => (
        <div key={week}>
          <SectionTitle>
            Week {week}
            {phases[week - 1] ? ` · ${PHASE_COPY[phases[week - 1]!.phase].label}` : ""}
            {overview && !overview.finished && overview.week === week ? " · this week" : ""}
          </SectionTitle>
          <div className="grid gap-2 md:grid-cols-2">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
              const slots = program.slots.filter((s) => s.week === week && s.day === day);
              if (slots.length === 0) return null;
              return (
                <Card key={day} className="py-3">
                  <p className="mb-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{DAYS[day - 1]}</p>
                  {slots.map((s) => (
                    <p key={s.id} className="text-sm font-medium">
                      {s.user_template_id && program.routineNames.get(s.user_template_id)
                        ? program.routineNames.get(s.user_template_id)
                        : s.ref_type === "seed"
                          ? `Template #${s.seed_template_id}`
                          : "Routine"}
                    </p>
                  ))}
                </Card>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

const STATUS: Record<string, string> = { done: "Done", missed: "Missed", today: "Today", upcoming: "Coming up" };
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const muscleName = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);

function phaseLine(o: PlanOverview): string {
  if (o.finished) return `Plan complete · ${o.totalWeeks} weeks`;
  const ends = new Date(o.endsOn).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${PHASE_COPY[o.phase].label} · week ${o.week} of ${o.totalWeeks} · ends ${ends}`;
}

/** Today, this week and sets per muscle: the app's plan screen, same contract (PLANS.md). */
function OverviewBlock({ o }: { o: PlanOverview }) {
  const a = o.adherence;
  const today = o.finished
    ? `Plan complete: ${a.done} of ${a.scheduled} sessions done.`
    : o.today.status === "done"
      ? `Done today: ${o.today.did}`
      : o.today.status === "session"
        ? `Today: ${o.today.planned}`
        : "Rest day";
  const next = o.next ? `Next: ${o.next.planned ?? "Workout"} · ${fmtDay(o.next.date)}` : null;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <SectionTitle>Today</SectionTitle>
        <div className="border-y border-hairline py-3">
          <p className="font-medium">{today}</p>
          {next && o.today.status !== "session" ? <p className="text-sm text-zinc-500">{next}</p> : null}
        </div>
        <p className="mt-2 text-sm text-zinc-500">{PHASE_COPY[o.phase].hint}</p>
      </div>
      {o.thisWeek.length ? (
        <div>
          <SectionTitle action={<span className="text-sm text-zinc-500 tabular-nums">{a.weekDone} of {a.weekScheduled} done</span>}>This week</SectionTitle>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {o.thisWeek.map((d) => (
              <li key={d.date} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="w-28 text-zinc-500 tabular-nums">{fmtDay(d.date)}</span>
                <span className={`flex-1 ${d.status === "missed" ? "text-zinc-500" : "font-medium"}`}>
                  {d.planned ?? "Workout"}
                  {d.status === "done" && d.did && d.did !== d.planned ? <span className="ml-2 text-zinc-500">did {d.did}</span> : null}
                </span>
                <span className={d.status === "done" ? "text-teal-700 dark:text-teal-300" : "text-zinc-500"}>{STATUS[d.status]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-zinc-500 tabular-nums">
            {a.due === 0 ? `${a.scheduled} sessions in this plan` : `Whole plan: ${a.done} of ${a.due} due sessions done`}{o.progress.streak > 1 ? ` · ${o.progress.streak} in a row` : ""}
          </p>
        </div>
      ) : null}
      {o.muscles ? (
        <div>
          <SectionTitle action={<span className="text-sm text-zinc-500 tabular-nums">target {o.muscles[0]?.band[0]}–{o.muscles[0]?.band[1]}</span>}>
            Sets per muscle this week
          </SectionTitle>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {o.muscles.map((m) => {
              const scale = Math.max(m.band[1] * 1.25, m.done, m.planned ?? 0, 1);
              const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
              return (
                <li key={m.muscle} className="py-2.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{muscleName(m.muscle)}</span>
                    <span className="tabular-nums">
                      {m.done}
                      {m.planned != null ? <span className="text-zinc-500"> / {m.planned}</span> : null}
                      {!o.deloadWeek && m.status !== "in" ? <span className="ml-2 text-xs text-zinc-500">{m.status} range</span> : null}
                    </span>
                  </div>
                  <div className="relative mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="absolute h-full bg-teal-600/20" style={{ left: pct(m.band[0]), width: `${((m.band[1] - m.band[0]) / scale) * 100}%` }} />
                    <div className="relative h-full rounded-full bg-teal-600" style={{ width: pct(m.done) }} />
                    {m.planned ? <div className="absolute top-0 h-full w-0.5 bg-zinc-500" style={{ left: pct(m.planned) }} /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-sm text-zinc-500">
            {o.deloadWeek
              ? "Deload week: lighter on purpose, so the band doesn't apply."
              : "Working sets logged this plan week; a secondary muscle counts half. The tick is what this week's routines plan."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
