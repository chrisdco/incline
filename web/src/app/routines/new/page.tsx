import Link from "next/link";

import { RoutineEditor } from "@/components/routine-editor";

export const metadata = { title: "New routine" };

export default function NewRoutinePage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/routines" className="text-sm text-zinc-500 hover:underline">← Routines</Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">New routine</h1>
      </div>
      <RoutineEditor initial={{ id: null, name: "", description: "", rows: [] }} />
    </div>
  );
}
