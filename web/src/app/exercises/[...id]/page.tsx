import Link from "next/link";
import { TrendChart } from "@/components/charts-lazy";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { getCatalogExercise, getCustomExercise, getExerciseHistory, getPrefs, getProfile } from "@/lib/queries";
import { dumbbellLabel, dumbbellPrefKey } from "@/lib/dumbbell-load";
import { formatDate, formatWeight, kgToDisplay } from "@/lib/format";
import { localToday, ymdReader } from "@/lib/viewer-day";
import { Badge, Card, EmptyState, SectionTitle, StatRow } from "@/components/ui";
import { Mascot } from "@/components/mascot";
import { liftFace } from "../../../../../src/contracts/visual/mascot";
import { resolveSections, sanitizeSectionLayouts, SECTION_SCREENS } from "../../../../../src/contracts/layout/sections";
import { EXERCISE_PROGRESS_SECTIONS, exerciseProgress, PREVIOUS_SPAN } from "../../../../../src/contracts/progress/exercise-progress";

export const dynamic = "force-dynamic";

/**
 * Catch-all: catalog ids carry a slash ("pectorals/dumbbell-incline-bench-press"),
 * which a single [id] segment never matched (every such link was a 404).
 */
export default async function ExerciseDetailPage({ params }: { params: Promise<{ id: string[] }> }) {
  const id = (await params).id.map(decodeURIComponent).join("/");
  const isCustom = id.startsWith("custom-");
  const catalog = isCustom ? null : await getCatalogExercise(id);
  const custom = isCustom ? await getCustomExercise(id.slice("custom-".length)) : null;
  const exercise = catalog ?? custom;
  if (!exercise) notFound();

  const name = exercise.name;
  const muscle = "target_muscle" in exercise ? exercise.target_muscle : exercise.primary_muscle;
  const [history, profile, prefs, today] = await Promise.all([
    getExerciseHistory(
      isCustom
        ? { ref_type: "custom", custom_id: (exercise as { id: string }).id }
        : { ref_type: "catalog", catalog_external_id: (exercise as { external_id: string }).external_id },
    ),
    getProfile(),
    getPrefs(),
    localToday(),
  ]);
  const day = ymdReader(today.tz);
  const weightIs = dumbbellLabel(
    exercise.equipment,
    isCustom
      ? dumbbellPrefKey("custom", null, (exercise as { id: string }).id)
      : dumbbellPrefKey("catalog", (exercise as { external_id: string }).external_id, null),
    prefs,
  );
  const unit = profile?.unit ?? "metric";
  // History rows are canonical kg; convert once for every display below.
  const working = history
    .filter((h) => h.weight > 0)
    .map((h) => ({ ...h, weight: kgToDisplay(h.weight, unit), oneRm: h.oneRm === null ? null : kgToDisplay(h.oneRm, unit) }));
  const heaviest = working.reduce((m, h) => Math.max(m, h.weight), 0);
  const bestE1rm = working.reduce((m, h) => Math.max(m, h.oneRm ?? 0), 0);
  // Same numbers as the app's Progress tab (last 3 months), in the person's
  // saved section order; sections the web doesn't draw yet are skipped.
  const progress = exerciseProgress(
    history.map((h) => ({ date: day(h.startedAt), weightKg: h.weight, reps: h.reps })),
    "3m",
    today.ymd,
  );
  const layout = sanitizeSectionLayouts((prefs as { sectionLayouts?: unknown }).sectionLayouts)[SECTION_SCREENS.exerciseProgress];
  const webSections = resolveSections(EXERCISE_PROGRESS_SECTIONS, layout)
    .filter((s) => !s.hidden && (s.id === "overview" || s.id === "repBests" || s.id === "records"))
    .map((s) => s.id);
  const fmtKg = (kg: number) => formatWeight(kgToDisplay(kg, unit), unit);
  const o = progress.overview;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/exercises" className="text-sm text-zinc-500 hover:underline">← Exercises</Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{name}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge>{muscle}</Badge>
          <Badge>{exercise.equipment}</Badge>
          {"difficulty" in exercise && exercise.difficulty ? <Badge>{exercise.difficulty}</Badge> : null}
        </div>
        {"instructions" in exercise && exercise.instructions.length > 0 ? (
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
            {exercise.instructions.slice(0, 6).map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        ) : null}
        {"tips" in exercise && exercise.tips ? <p className="mt-2 text-sm text-zinc-500">Tip: {exercise.tips}</p> : null}
        {weightIs ? <p className="mt-2 text-sm text-zinc-500">Weights are {weightIs}. Change this in the app: the exercise&rsquo;s ⋯ menu in a workout, or Settings.</p> : null}
      </div>

      {history.length > 0 ? (
        <StatRow
          stats={[
            ...(heaviest > 0 ? [{ label: "Heaviest", value: formatWeight(heaviest, unit) }] : []),
            ...(bestE1rm > 0 ? [{ label: "Best e1RM", value: formatWeight(bestE1rm, unit) }] : []),
            { label: "Sessions", value: String(new Set(history.map((h) => h.logId)).size) },
          ]}
        />
      ) : null}

      {history.length > 0 && webSections.length > 0 ? (
        <div>
          <SectionTitle>Last 3 months</SectionTitle>
          <Card className="flex flex-col gap-5">
            {webSections.map((id) =>
              id === "overview" ? (
                <p key={id} className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                  <span className="shrink-0"><Mascot {...liftFace({ hasFix: false, latestIsRecord: false, changeKg: o.changeKg })} gaze="down" size={20} /></span>
                  <span>
                  {o.sessions} session{o.sessions === 1 ? "" : "s"}, {o.sets} sets
                  {o.bestE1rm > 0 ? <>, best e1RM <span className="font-semibold text-zinc-900 dark:text-zinc-100">{fmtKg(o.bestE1rm)}</span></> : null}
                  {o.changeKg != null && o.changeKg !== 0 ? `, ${o.changeKg > 0 ? "up" : "down"} ${fmtKg(Math.abs(o.changeKg))} ${PREVIOUS_SPAN["3m"]}` : null}.
                  </span>
                </p>
              ) : id === "repBests" ? (
                <div key={id}>
                  <p className="mb-2 text-sm font-semibold">Best weight by reps</p>
                  {progress.repBests.length === 0 ? (
                    <p className="text-sm text-zinc-500">No weighted sets in this range.</p>
                  ) : (
                    <table className="w-full text-sm tabular-nums">
                      <tbody>
                        {progress.repBests.map((r) => (
                          <tr key={r.reps} className="border-t border-zinc-100 dark:border-zinc-800">
                            <td className="py-2">{r.reps}+ reps</td>
                            <td className="py-2 text-right font-semibold">{fmtKg(r.weightKg)}{r.gainKg ? <span className="ml-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">+{fmtKg(r.gainKg)}</span> : null}</td>
                            <td className="py-2 text-right text-zinc-500">{formatDate(`${r.date}T12:00:00`)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div key={id}>
                  <p className="mb-2 text-sm font-semibold">Records</p>
                  {progress.records.length === 0 ? (
                    <p className="text-sm text-zinc-500">No new records in this range.</p>
                  ) : (
                    <ul className="text-sm tabular-nums">
                      {progress.records.map((r) => (
                        <li key={r.date} className="flex justify-between gap-3 border-t border-zinc-100 py-2 dark:border-zinc-800">
                          <span className="text-zinc-500">{formatDate(`${r.date}T12:00:00`)}</span>
                          <span>{fmtKg(r.weightKg)} × {r.reps}</span>
                          <span className="font-semibold">{fmtKg(r.e1rm)} <span className="text-xs font-normal text-emerald-700 dark:text-emerald-400">+{fmtKg(r.gainKg)}</span></span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            )}
          </Card>
        </div>
      ) : null}

      <div>
        <SectionTitle>Top-set progression</SectionTitle>
        <Card>
          {working.length >= 2 ? (
            <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none dark:bg-zinc-900" />}>
              <TrendChart data={working.slice(-60).map((h) => ({ date: day(h.startedAt), value: h.weight }))} unit={unit} />
            </Suspense>
          ) : (
            <p className="text-sm text-zinc-500">Log at least twice to see a trend.</p>
          )}
        </Card>
      </div>

      <div>
        <SectionTitle>History</SectionTitle>
        {history.length === 0 ? (
          <EmptyState title="No history yet" description="Sets you log on mobile appear here after sync." />
        ) : (
          <div className="flex flex-col gap-2">
            {[...history].reverse().slice(0, 30).map((raw) => ({ ...raw, weight: kgToDisplay(raw.weight, unit), oneRm: raw.oneRm === null ? null : kgToDisplay(raw.oneRm, unit) })).map((h, i) => (
              <Link key={`${h.logId}-${i}`} href={`/workouts/${h.logId}`}>
                <Card className="py-3 transition-colors motion-reduce:transition-none hover:border-zinc-300 dark:hover:border-zinc-700">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{formatWeight(h.weight, unit)} × {h.reps}</p>
                      <p className="text-xs text-zinc-500">{h.logName} · {formatDate(h.startedAt, today.tz)}</p>
                    </div>
                    {h.oneRm !== null ? <p className="text-sm text-zinc-500">e1RM {formatWeight(h.oneRm, unit)}</p> : null}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
