import Link from "next/link";
import { notFound } from "next/navigation";

import { getRoutine } from "@/lib/queries";
import { RoutineEditor, type EditorRow } from "@/components/routine-editor";

export const dynamic = "force-dynamic";

export default async function EditRoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getRoutine(id);
  if (!detail) notFound();

  const rows: EditorRow[] = detail.exercises.map((e) => {
    const resolved = detail.names.get(`${e.ref_type}:${e.ref_type === "catalog" ? e.catalog_external_id : e.user_exercise_id}`);
    return {
      key: e.id,
      id: e.id,
      ref:
        e.ref_type === "catalog"
          ? { refType: "catalog", externalId: e.catalog_external_id ?? "" }
          : { refType: "custom", userExerciseId: e.user_exercise_id ?? "" },
      name: resolved?.name ?? "Exercise",
      muscle: resolved?.muscle ?? "",
      sets: e.target_sets,
      repsMin: e.target_reps_min,
      repsMax: e.target_reps_max,
      restSeconds: e.rest_seconds,
      warmupSets: e.warmup_sets ?? 0,
      notes: e.notes ?? "",
      supersetGroup: e.superset_group ?? null,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href={`/routines/${id}`} className="text-sm text-zinc-500 hover:underline">← {detail.routine.name}</Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Edit routine</h1>
      </div>
      <RoutineEditor initial={{ id, name: detail.routine.name, description: detail.routine.description ?? "", rows }} />
    </div>
  );
}
