import Link from "next/link";
import { notFound } from "next/navigation";

import { getPrefs, getProfile, getWorkout, isWorkingSetRow } from "@/lib/queries";
import { localToday } from "@/lib/viewer-day";
import { dumbbellLabel, dumbbellPrefKey, isDumbbellExercise } from "@/lib/dumbbell-load";
import { formatDateTime, formatDuration, formatVolume, formatWeight, toDisplayWeight } from "@/lib/format";
import { Badge, Card, SectionTitle, StatRow } from "@/components/ui";
import type { SetEntryRow } from "@/lib/types";
import { bestSet, displayE1rm } from "../../../../../src/contracts/coaching/best-set";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [workout, profile, { tz }] = await Promise.all([getWorkout(id), getProfile(), localToday()]);
  if (!workout) notFound();
  const { log, sets, names } = workout;
  const unit = profile?.unit ?? "metric";
  const show = (weight: number) => formatWeight(toDisplayWeight(weight, log.unit, unit), unit);

  // Account prefs only when there's a dumbbell exercise to label.
  const prefs = [...names.values()].some((n) => isDumbbellExercise(n.equipment)) ? await getPrefs() : {};
  const groups = new Map<string, { name: string; muscle: string; weightIs: string | null; sets: SetEntryRow[] }>();
  for (const s of sets) {
    const key = `${s.ref_type}:${s.ref_type === "catalog" ? s.catalog_external_id : s.user_exercise_id}`;
    const resolved = names.get(key);
    const entry = groups.get(key) ?? {
      name: resolved?.name ?? "Exercise",
      muscle: resolved?.muscle ?? "",
      weightIs: dumbbellLabel(resolved?.equipment, dumbbellPrefKey(s.ref_type, s.catalog_external_id, s.user_exercise_id), prefs),
      sets: [],
    };
    entry.sets.push(s);
    groups.set(key, entry);
  }
  const completed = sets.filter((s) => s.completed).length;
  const workingVolume = sets.filter(isWorkingSetRow).reduce((a, s) => a + s.weight * s.reps, 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/workouts" className="text-sm text-zinc-500 hover:underline">← Workouts</Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{log.name}</h1>
        <p className="text-sm text-zinc-500">{formatDateTime(log.started_at, tz)}</p>
        {log.notes ? <p className="mt-2 text-sm">{log.notes}</p> : null}
      </div>

      <StatRow
        stats={[
          { label: "Volume", value: formatVolume(toDisplayWeight(workingVolume, log.unit, unit), unit) },
          ...(log.duration_seconds > 0 ? [{ label: "Duration", value: formatDuration(log.duration_seconds) }] : []),
          { label: "Sets", value: completed === sets.length ? String(completed) : `${completed} of ${sets.length}` },
        ]}
      />

      <div>
        <SectionTitle>Exercises ({groups.size})</SectionTitle>
        <div className="flex flex-col gap-3">
          {[...groups.entries()].map(([key, group]) => {
            // Same pick as the app's feed card and summary (contracts/coaching/best-set).
            const best = bestSet(group.sets.map((s) => ({ id: s.id, weightKg: s.weight, reps: s.reps, completed: s.completed, setType: s.set_type })));
            return (
            <Card key={key}>
              <div className="mb-2 flex items-center justify-between">
                <p className="font-semibold">{group.name}</p>
                {group.muscle ? <Badge>{group.muscle}</Badge> : null}
              </div>
              <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <caption className="sr-only">Sets for {group.name}</caption>
                <thead>
                  <tr className="text-left text-xs text-zinc-500">
                    <th scope="col" className="py-1 font-medium">Set</th>
                    <th scope="col" className="font-medium">Weight{group.weightIs ? <span className="font-normal"> ({group.weightIs})</span> : null}</th>
                    <th scope="col" className="font-medium">Reps</th>
                    <th scope="col" className="font-medium">Type</th>
                    <th scope="col" className="font-medium">RPE</th>
                    <th scope="col" className="text-right font-medium">e1RM</th>
                  </tr>
                </thead>
                <tbody>
                  {group.sets.map((s, i) => {
                    const e1rm = displayE1rm(s.weight, s.reps);
                    const isBest = best?.id === s.id;
                    return (
                    <tr key={s.id} className={`border-t border-zinc-100 tabular-nums dark:border-zinc-800${isBest ? " font-semibold" : ""}`}>
                      <td className="py-1.5 text-zinc-500">{i + 1}</td>
                      <td>{s.weight > 0 ? show(s.weight) : <span className="text-zinc-500">Body</span>}</td>
                      <td>{s.reps}</td>
                      <td className="text-zinc-500">{s.set_type}{s.completed ? "" : " · open"}</td>
                      <td>{s.rpe}{s.rep_quality === "dirty" ? <span className="ml-1 text-amber-600">dirty</span> : null}</td>
                      <td className="text-right">
                        {e1rm != null ? show(e1rm) : ""}
                        {isBest ? <span className="ml-1 text-xs font-medium text-zinc-500">best</span> : null}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
