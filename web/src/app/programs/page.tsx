import Link from "next/link";
import { IntentLink } from "@/components/intent-link";

import { getActiveProgramId, getPrograms } from "@/lib/queries";
import { Card, EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ProgramsPage() {
  const [programs, activeId] = await Promise.all([getPrograms(), getActiveProgramId()]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Plans</h1>
          <p className="text-sm text-zinc-500">Weeks of your routines, with a phase for each. Changes sync to your phone.</p>
        </div>
        <Link href="/programs/new" className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600">
          New plan
        </Link>
      </div>
      {programs.length === 0 ? (
        <EmptyState
          title="No plans yet"
          description="A plan sets your weeks: which routine on which day, with lighter weeks built in. The AI plan builder is in the app."
          steps={[{ label: "Make one from your routines", hint: "Choose a routine for each day", href: "/programs/new" }]}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {programs.map((p) => (
            <IntentLink idle="outline" key={p.id} href={`/programs/${p.id}`}>
              <Card className="transition-colors motion-reduce:transition-none hover:border-zinc-300 dark:hover:border-zinc-700">
                <p className="flex items-center gap-2 font-semibold">
                  {p.name}
                  {p.id === activeId ? <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-900 dark:text-teal-200">Active</span> : null}
                </p>
                {p.description ? <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{p.description}</p> : null}
                <p className="mt-2 text-xs text-zinc-500">{p.weeks} weeks</p>
              </Card>
            </IntentLink>
          ))}
        </div>
      )}
    </div>
  );
}
