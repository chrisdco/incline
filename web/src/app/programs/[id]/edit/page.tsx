import Link from "next/link";
import { notFound } from "next/navigation";

import { getProgram, getRoutines } from "@/lib/queries";
import { ProgramEditor, type ProgramEditorSlot } from "@/components/program-editor";

export const dynamic = "force-dynamic";

export default async function EditProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, routines] = await Promise.all([getProgram(id), getRoutines()]);
  if (!detail) notFound();

  const slots: ProgramEditorSlot[] = detail.slots.map((s) => ({
    key: s.id,
    id: s.id,
    week: s.week,
    day: s.day,
    ref:
      s.ref_type === "seed"
        ? { refType: "seed", seedTemplateId: s.seed_template_id ?? 0 }
        : { refType: "custom", userTemplateId: s.user_template_id ?? "" },
    name: s.user_template_id ? (detail.routineNames.get(s.user_template_id) ?? "Deleted routine") : "Built-in template (from the app)",
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href={`/programs/${id}`} className="text-sm text-zinc-500 hover:underline">
          ← {detail.program.name}
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Edit program</h1>
      </div>
      <ProgramEditor
        initial={{ id, name: detail.program.name, description: detail.program.description ?? "", weeks: detail.program.weeks, slots }}
        routines={routines.map((r) => ({ id: r.id, name: r.name }))}
      />
    </div>
  );
}
