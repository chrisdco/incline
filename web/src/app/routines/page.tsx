import Link from "next/link";
import { IntentLink } from "@/components/intent-link";
import { Plus } from "lucide-react";

import { getRoutines } from "@/lib/queries";
import { Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function RoutinesPage() {
  const routines = await getRoutines();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Routines</h1>
          <p className="text-sm text-zinc-500">Edits here reach your phone on its next sync.</p>
        </div>
        <Link
          href="/routines/new"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white outline-none hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300"
        >
          <Plus size={16} aria-hidden="true" /> New routine
        </Link>
      </div>
      {routines.length === 0 ? (
        <EmptyState
          title="No routines yet"
          description="Two ways to start (both sync to your phone):"
          steps={[
            { label: "Create a routine", hint: "Pick exercises, sets and reps", href: "/routines/new" },
            { label: "Import from Strong or Hevy", hint: "Bring your workout history", href: "/import" },
          ]}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {routines.map((r) => (
            <IntentLink idle="outline" key={r.id} href={`/routines/${r.id}`}>
              <Card className="transition-colors motion-reduce:transition-none hover:border-zinc-300 dark:hover:border-zinc-700">
                <p className="font-semibold">{r.name}</p>
                {r.description ? <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{r.description}</p> : null}
                <p className="mt-2 text-xs text-zinc-500">{r.difficulty} · {r.estimated_minutes} min</p>
              </Card>
            </IntentLink>
          ))}
        </div>
      )}
    </div>
  );
}
