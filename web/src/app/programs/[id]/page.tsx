import Link from "next/link";
import { KeepDatesToggle, NormalSetsButton, PickUpButton, PutBackButton, RunAgainButton, SuggestionCard, TodayShiftButtons } from "@/components/plan-shift-controls";
import { localToday } from "@/lib/viewer-day";
import { awayOffer } from "../../../../../src/contracts/plans/plan-shift";
import { notFound } from "next/navigation";

import { getActiveProgramId, getKeyLiftProgress, getPlanBodyTrend, getPlanOverview, getPlanReport, getPlanSuggestions, getProfile, getProgram } from "@/lib/queries";
import { BODY_TREND_COPY, bandLine, sanitizeStepsGoal, type BodyTrend } from "../../../../../src/contracts/plans/arcs";
import { formatWeight, kgToDisplay } from "@/lib/format";
import { BODY_GOAL_COPY, KEY_LIFT_STATUS_COPY, PLAN_GOAL_COPY, isBodyGoal, isPlanGoal, sanitizeKeyLifts, type BodyGoal, type KeyLift, type KeyLiftProgress } from "../../../../../src/contracts/plans/plan-goal";
import { PHASE_COPY, planPhases, scheduleBlocks, type PlanOverview } from "../../../../../src/contracts/plans/plan-overview";
import type { PlanReport } from "../../../../../src/contracts/plans/plan-report";
import type { PlanSuggestion } from "../../../../../src/contracts/plans/plan-adapt";
import { nextPlanOffer } from "../../../../../src/contracts/plans/crowds";
import { ActiveProgramButton } from "@/components/active-program-button";
import { Card, ROWS, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function ProgramDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [program, activeId, profile, viewer] = await Promise.all([getProgram(id), getActiveProgramId(), getProfile(), localToday()]);
  const todayYmd = viewer.ymd;
  const unit = profile?.unit ?? "metric";
  if (!program) notFound();

  const weeks = [...new Set(program.slots.map((s) => s.week))].sort((a, b) => a - b);
  const [overview, liftProgress] = activeId === id
    ? await Promise.all([
        getPlanOverview(id),
        getKeyLiftProgress(program.program.key_lifts),
      ])
    : [null, null];
  const goal = isPlanGoal(program.program.goal) ? program.program.goal : null;
  const bodyGoal = isBodyGoal(program.program.body_goal) ? program.program.body_goal : null;
  const lifts: (KeyLift | KeyLiftProgress)[] = liftProgress ?? sanitizeKeyLifts(program.program.key_lifts);
  const [trend, report, adapt] = await Promise.all([
    activeId === id && bodyGoal ? getPlanBodyTrend(bodyGoal) : null,
    overview && liftProgress ? getPlanReport(overview, liftProgress) : null,
    overview ? getPlanSuggestions(overview) : null,
  ]);
  const stepsGoal = sanitizeStepsGoal(program.program.steps_goal);
  const phases =
    overview?.phases ??
    planPhases(
      program.program.weeks,
      program.slots.map((s) => ({ week: s.week, name: s.user_template_id ? program.routineNames.get(s.user_template_id) ?? null : null })),
    );
  const slotName = (s: (typeof program.slots)[number]) =>
    (s.user_template_id && program.routineNames.get(s.user_template_id)) || (s.ref_type === "seed" ? `Template #${s.seed_template_id}` : "Routine");
  // Weeks that repeat are said once, like the app's plan page.
  const blocks = scheduleBlocks(phases, program.slots, (s) => s.user_template_id ?? `${s.ref_type}:${s.seed_template_id}`);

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
        <p className="mt-1 text-sm text-zinc-500">
          {[goal ? PLAN_GOAL_COPY[goal].label : null, bodyGoal ? BODY_GOAL_COPY[bodyGoal] : null, `${program.program.weeks} weeks`].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ActiveProgramButton programId={id} active={activeId === id} todayYmd={todayYmd} />
          <Link href={`/programs/${id}/edit`} className="rounded-xl border border-hairline px-4 py-2 text-sm font-semibold hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            Edit
          </Link>
        </div>
      </div>
      {overview && adapt ? <OverviewBlock o={overview} light={adapt.light} suggestions={adapt.suggestions} /> : null}
      {lifts.length ? <KeyLiftsBlock lifts={lifts} endsOn={overview?.endsOn ?? null} unit={unit} /> : null}
      {bodyGoal || stepsGoal ? <BodyBlock bodyGoal={bodyGoal} trend={trend} stepsGoal={stepsGoal} unit={unit} /> : null}
      {report?.ready ? <ReportBlock r={report} unit={unit} /> : null}
      {report ? <WhatNext r={report} programId={id} /> : null}
      {weeks.length === 0 ? <p className="text-sm text-zinc-500">No workouts yet. Edit the plan to add routines to days.</p> : null}
      {blocks.length && weeks.length ? (
        <div>
          <SectionTitle>Schedule</SectionTitle>
          <div className="flex flex-col gap-5">
            {blocks.map((b) => {
              const now = !!overview?.started && !overview.finished && overview.week >= b.from && overview.week <= b.to;
              return (
                <div key={b.from}>
                  <p className={`mb-1 text-sm font-medium ${now ? "text-teal-700 dark:text-teal-300" : "text-zinc-500"}`}>
                    {b.from === b.to ? `Week ${b.from}` : `Weeks ${b.from}–${b.to}`} · {PHASE_COPY[b.phase].label}
                    {now ? (b.from === b.to ? " · this week" : ` · now in week ${overview.week}`) : ""}
                  </p>
                  {b.slots.length === 0 ? (
                    <p className="text-sm text-zinc-500">Rest week</p>
                  ) : (
                    <ul className={ROWS}>
                      {b.slots.map((s) => (
                        <li key={s.id} className="flex gap-3 py-2.5 text-sm">
                          <span className="w-10 shrink-0 text-zinc-500">{DAYS[s.day - 1]}</span>
                          <span className="min-w-0 truncate font-medium">{slotName(s)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const STATUS: Record<string, string> = { done: "Done", missed: "Missed", today: "Today", upcoming: "Coming up", skipped: "Skipped", wont_fit: "Won’t fit" };
const shortDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const muscleName = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);

function phaseLine(o: PlanOverview): string {
  if (!o.started) return `Starts ${fmtDay(o.startsOn)} · ${o.totalWeeks} weeks`;
  if (o.finished) return `Plan complete · ${o.totalWeeks} weeks`;
  const ends = new Date(o.endsOn).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${PHASE_COPY[o.phase].label} · week ${o.week} of ${o.totalWeeks} · ends ${ends}`;
}

/** Today, this week and sets per muscle: the app's plan screen, same contract (PLANS.md). */
/** Bodyweight trend vs the goal's weekly range, and the daily walk habit (arcs contract). */
function BodyBlock({ bodyGoal, trend, stepsGoal, unit }: { bodyGoal: BodyGoal | null; trend: BodyTrend | null; stepsGoal: number | null; unit: string }) {
  const w = (kg: number) => formatWeight(kgToDisplay(kg, unit), unit);
  return (
    <div>
      <SectionTitle>{bodyGoal ? "Bodyweight" : "Daily habit"}</SectionTitle>
      {bodyGoal ? (
        <Card>
          <p className="font-medium">{trend ? BODY_TREND_COPY[bodyGoal][trend.status] : BODY_TREND_COPY[bodyGoal].no_data}</p>
          <p className="text-sm text-zinc-500">Target {bandLine(bodyGoal)}</p>
          {trend && trend.status !== "no_data" ? (
            <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div><dt className="text-xs text-zinc-500">Start</dt><dd className="font-bold tabular-nums">{trend.startKg != null ? w(trend.startKg) : "–"}</dd></div>
              <div><dt className="text-xs text-zinc-500">Last 7 days</dt><dd className="font-bold tabular-nums">{trend.currentKg != null ? w(trend.currentKg) : "–"}</dd></div>
              <div><dt className="text-xs text-zinc-500">Per week</dt><dd className="font-bold tabular-nums">{trend.weeklyKg != null ? `${trend.weeklyKg > 0 ? "+" : trend.weeklyKg < 0 ? "−" : ""}${w(Math.abs(trend.weeklyKg))}` : "–"}</dd></div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">The trend needs 3 weigh-ins over a week since the plan started.</p>
          )}
        </Card>
      ) : null}
      {stepsGoal ? <p className="mt-3 text-sm">Daily walk: {stepsGoal.toLocaleString()} steps <span className="text-zinc-500">(counted on your phone)</span></p> : null}
    </div>
  );
}

/** Key lifts against their targets; same status words as the app (plan-goal contract). */
function KeyLiftsBlock({ lifts, endsOn, unit }: { lifts: (KeyLift | KeyLiftProgress)[]; endsOn: number | null; unit: string }) {
  const w = (kg: number) => formatWeight(kgToDisplay(kg, unit), unit);
  const by = endsOn ? new Date(endsOn).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" }) : null;
  return (
    <div>
      <SectionTitle action={by ? <span className="text-sm text-zinc-500">by {by}</span> : undefined}>Key lifts</SectionTitle>
      <ul className="divide-y divide-hairline border-y border-hairline">
        {lifts.map((l) => {
          const p = "status" in l ? l : null;
          const good = p && (p.status === "ahead" || p.status === "on_track" || p.status === "reached");
          return (
            <li key={l.key} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{l.name}</span>
                {p ? <span className={good ? "text-teal-700 dark:text-teal-300" : "text-zinc-500"}>{KEY_LIFT_STATUS_COPY[p.status]}</span> : null}
              </div>
              <p className="text-sm text-zinc-500 tabular-nums">
                {[
                  p?.bestE1rm ? `Est. 1RM ${w(p.bestE1rm)}` : null,
                  l.target ? `target ${w(l.target.kg)} × ${l.target.reps}` : "no target set",
                ].filter(Boolean).join(" · ")}
              </p>
              {p?.fraction != null ? (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-teal-600" style={{ width: `${Math.round(p.fraction * 100)}%` }} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const PHASE_LABEL: Record<string, string> = { base: "Base", build: "Build", peak: "Peak", deload: "Deload" };

/** The plan report (PLANS.md §8): same contract and sentence as the app, MCP and Ask. */
/** When the plan ends (PLANS.md §7): run it again, or a new plan (a shorter one if few sessions got done). */
function WhatNext({ r, programId }: { r: PlanReport; programId: string }) {
  const offer = nextPlanOffer(r);
  if (!offer) return null;
  return (
    <div>
      <SectionTitle>What next</SectionTitle>
      <div className="border-y border-hairline py-3">
        <p>{offer.text}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <RunAgainButton programId={programId} primary={!offer.crowd} />
          <Link href="/programs/new" prefetch={false} className="rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
            New plan
          </Link>
        </div>
        {offer.crowd ? <p className="mt-2 text-sm text-zinc-500">The plan builder on the phone has a “Short on time” preset: 2 days, 30 minutes each.</p> : null}
      </div>
    </div>
  );
}

function ReportBlock({ r, unit }: { r: PlanReport; unit: string }) {
  const w = (kg: number) => formatWeight(kgToDisplay(kg, unit), unit);
  const signed = (kg: number) => `${kg > 0 ? "+" : kg < 0 ? "−" : ""}${w(Math.abs(kg))}`;
  const low = (r.muscles ?? [])
    .map((p) => ({ p, low: p.muscles.filter((m) => m.status === "below").map((m) => m.muscle) }))
    .filter((x) => x.low.length);
  const rows: { k: string; title: string; value: string; detail: string | null }[] = [
    ...r.adherence.byPhase.map((p) => ({
      k: `${p.phase}-${p.from}`,
      title: `${PHASE_LABEL[p.phase]} · week${p.from === p.to ? ` ${p.from}` : `s ${p.from}–${p.to}`}`,
      value: p.due ? `${p.done} of ${p.due}` : "Not yet",
      detail: [p.moved ? `${p.moved} moved` : null, p.skipped ? `${p.skipped} skipped` : null, p.missed ? `${p.missed} missed` : null].filter(Boolean).join(" · ") || null,
    })),
    ...r.lifts
      .filter((l) => l.changeKg != null)
      .map((l) => ({
        k: l.key,
        title: l.name,
        value: signed(l.changeKg!),
        detail: `Est. 1RM ${w(l.startE1rm!)} → ${w(l.bestE1rm!)} (${l.changePct! > 0 ? "+" : ""}${l.changePct}%)`,
      })),
    ...(r.records.count ? [{ k: "records", title: "Records", value: String(r.records.count), detail: r.records.latest.map((x) => x.name).join(", ") }] : []),
    ...(r.bodyweight ? [{ k: "bw", title: "Bodyweight", value: signed(r.bodyweight.changeKg), detail: `${w(r.bodyweight.startKg)} → ${w(r.bodyweight.endKg)}` }] : []),
  ];
  return (
    <div>
      <SectionTitle>{r.final ? "Plan report" : "So far"}</SectionTitle>
      <p className="mb-2 text-sm">{r.summary}</p>
      <ul className="divide-y divide-hairline border-y border-hairline">
        {rows.map((x) => (
          <li key={x.k} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{x.title}</span>
              <span className="font-medium tabular-nums">{x.value}</span>
            </div>
            {x.detail ? <p className="text-sm text-zinc-500 tabular-nums">{x.detail}</p> : null}
          </li>
        ))}
      </ul>
      {low.length ? (
        <p className="mt-2 text-sm text-zinc-500">
          Under {r.band[0]}–{r.band[1]} sets a week: {low.map((x) => `${PHASE_LABEL[x.p.phase].toLowerCase()} ${x.low.join(", ")}`).join("; ")}.
        </p>
      ) : null}
    </div>
  );
}

function OverviewBlock({ o, light, suggestions }: { o: PlanOverview; light: readonly string[]; suggestions: PlanSuggestion[] }) {
  const lightSet = new Set(light);
  const a = o.adherence;
  const away = awayOffer(o);
  const today = !o.started
    ? `Starts ${fmtDay(o.startsOn)}. Until then, train as usual.`
    : o.finished
      ? `Plan complete: ${a.done} of ${a.scheduled} sessions done.`
      : o.today.status === "done"
        ? `Done today: ${o.today.did}`
        : o.today.status === "session"
          ? `Today: ${o.today.planned}${o.today.movedFrom !== null ? ` (moved from ${shortDay(o.today.movedFrom)})` : ""}`
          : "Rest day";
  const next = o.next ? `Next: ${o.next.planned ?? "Workout"} · ${fmtDay(o.next.date)}${o.next.movedFrom !== null ? ` (moved from ${shortDay(o.next.movedFrom)})` : ""}` : null;
  return (
    <div className="flex flex-col gap-6">
      {away && o.progress.awaySince !== null ? (
        <div>
          <SectionTitle>Welcome back</SectionTitle>
          <div className="border-y border-hairline py-3">
            <p>{away.text}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <PickUpButton awaySince={new Date(o.progress.awaySince).toISOString().slice(0, 10)} week={o.week} />
              <span className="text-sm text-zinc-500">Or restart: stop the plan and start it again.</span>
            </div>
          </div>
        </div>
      ) : null}
      <div>
        <SectionTitle>Today</SectionTitle>
        <div className="border-y border-hairline py-3">
          <p className="font-medium">{today}</p>
          {next && o.today.status !== "session" ? <p className="text-sm text-zinc-500">{next}</p> : null}
          {o.today.key && lightSet.has(o.today.key) && o.today.status === "session" ? <p className="text-sm text-zinc-500">Lighter today: half the working sets.</p> : null}
          {o.today.status === "session" && o.today.key ? <TodayShiftButtons sessionKey={o.today.key} /> : null}
        </div>
        <p className="mt-2 text-sm text-zinc-500">{PHASE_COPY[o.phase].hint}</p>
      </div>
      {suggestions.length ? (
        <div>
          <SectionTitle>Suggested</SectionTitle>
          <div className="flex flex-col gap-3">
            {suggestions.map((x) => (
              <SuggestionCard key={x.id} s={x} />
            ))}
          </div>
        </div>
      ) : null}
      {o.thisWeek.length ? (
        <div>
          <SectionTitle action={<span className="text-sm text-zinc-500 tabular-nums">{a.weekDone} of {a.weekScheduled} done</span>}>This week</SectionTitle>
          <ul className="divide-y divide-hairline border-y border-hairline">
            {o.thisWeek.map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="w-28 text-zinc-500 tabular-nums">{d.status === "skipped" || d.status === "wont_fit" ? "–" : fmtDay(d.date)}</span>
                <span className={`flex-1 ${d.status === "missed" || d.status === "skipped" || d.status === "wont_fit" ? "text-zinc-500" : "font-medium"}`}>
                  {d.planned ?? "Workout"}
                  {d.status === "done" && d.did && d.did !== d.planned ? <span className="ml-2 text-zinc-500">did {d.did}</span> : null}
                  {d.movedFrom !== null && !(d.status === "done" && d.did && d.did !== d.planned) ? <span className="ml-2 text-zinc-500">moved from {shortDay(d.movedFrom)}</span> : null}
                  {lightSet.has(d.key) && d.status !== "done" ? <span className="ml-2 text-zinc-500">lighter</span> : null}
                </span>
                {d.status === "skipped" ? (
                  <PutBackButton sessionKey={d.key} />
                ) : lightSet.has(d.key) && d.status !== "done" ? (
                  <NormalSetsButton sessionKey={d.key} />
                ) : (
                  <span className={d.status === "done" ? "text-teal-700 dark:text-teal-300" : "text-zinc-500"}>{STATUS[d.status]}</span>
                )}
              </li>
            ))}
          </ul>
          {o.wontFit.length ? (
            <p className="mt-2 text-sm text-zinc-500">{`${o.wontFit.join(" and ")} won’t fit before the week ends, so the week moves on. Skip another session to make room.`}</p>
          ) : null}
          <p className="mt-2 text-sm text-zinc-500 tabular-nums">
            {a.due === 0 ? `${a.scheduled} sessions in this plan` : `Whole plan: ${a.done} of ${a.due} due sessions done`}{o.progress.streak > 1 ? ` · ${o.progress.streak} in a row` : ""}
            {o.progress.pauses.length ? ` · paused ${o.progress.pauses.length} wk` : ""}
          </p>
          <KeepDatesToggle on={o.progress.keepDates} />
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
