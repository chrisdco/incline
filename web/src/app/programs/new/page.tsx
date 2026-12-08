import type { Metadata } from "next";
import Link from "next/link";

import { getRoutines } from "@/lib/queries";
import { ProgramEditor } from "@/components/program-editor";

export const metadata: Metadata = { title: "New program" };
export const dynamic = "force-dynamic";

export default async function NewProgramPage() {
  const routines = await getRoutines();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/programs" className="text-sm text-zinc-500 hover:underline">
          ← Programs
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">New program</h1>
      </div>
      <ProgramEditor initial={{ id: null, name: "", description: "", weeks: 4, slots: [] }} routines={routines.map((r) => ({ id: r.id, name: r.name }))} />
    </div>
  );
}
