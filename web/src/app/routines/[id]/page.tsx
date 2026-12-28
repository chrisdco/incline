import Link from "next/link";
import { Pencil } from "lucide-react";
import { notFound } from "next/navigation";

import { getRoutine, muscleLabels } from "@/lib/queries";
import { formatRest } from "../../../../../src/lib/format-rest";
import { ROWS, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function RoutineDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const routine = await getRoutine(id);
  if (!routine) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/routines" className="text-sm text-zinc-500 hover:underline">← Routines</Link>
        <div className="mt-1 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight">{routine.routine.name}</h1>
          <Link
            href={`/routines/${id}/edit`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <Pencil size={14} aria-hidden="true" /> Edit
          </Link>
        </div>
        {routine.routine.description ? <p className="mt-1 text-sm text-zinc-500">{routine.routine.description}</p> : null}
        <p className="mt-1 text-xs text-zinc-500">{routine.routine.difficulty} · {routine.routine.estimated_minutes} min · {routine.routine.category}</p>
      </div>
      <div>
        <SectionTitle>Exercises ({routine.exercises.length})</SectionTitle>
        <div className={ROWS}>
          {routine.exercises.map((ex) => {
            const key = `${ex.ref_type}:${ex.ref_type === "catalog" ? ex.catalog_external_id : ex.user_exercise_id}`;
            const resolved = routine.names.get(key);
            return (
              <div key={ex.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{resolved?.name ?? "Exercise"}</p>
                    <p className="text-sm text-zinc-500">
                      {ex.warmup_sets ? `${ex.warmup_sets} warm-up + ` : ""}
                      {ex.target_sets} × {ex.target_reps_min === ex.target_reps_max ? ex.target_reps_min : `${ex.target_reps_min}–${ex.target_reps_max}`} {ex.rest_seconds > 0 ? ` · ${formatRest(ex.rest_seconds)} rest` : ""}
                      {ex.superset_group != null ? " · Superset" : ""}
                    </p>
                    {ex.notes ? <p className="mt-0.5 truncate text-xs text-zinc-500">{ex.notes}</p> : null}
                  </div>
                  {resolved?.muscle ? <span className="shrink-0 text-sm text-zinc-500">{muscleLabels([resolved.muscle])[0]}</span> : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
