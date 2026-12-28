import Link from "next/link";
import { IntentLink } from "@/components/intent-link";

import { searchExercises } from "@/lib/queries";
import { EmptyState, PageHeader, ROW_LINK, ROWS, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "core", "glutes", "calves", "forearms", "traps", "full_body"];

export default async function ExercisesPage({ searchParams }: { searchParams: Promise<{ q?: string; muscle?: string }> }) {
  const params = await searchParams;
  const q = params.q ?? "";
  const muscle = params.muscle ?? "";
  const { catalog, custom } = await searchExercises(q, muscle);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Exercises" context="How each one is done, and your history with it." />
      <form method="get" className="flex flex-col gap-2">
        <label htmlFor="exercise-search" className="sr-only">Search exercises</label>
        <input
          id="exercise-search"
          name="q"
          type="search"
          autoComplete="off"
          spellCheck={false}
          defaultValue={q}
          placeholder="Search exercises… e.g. bench press"
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <div className="flex flex-wrap gap-1.5">
          {/* Filter chips and rows don't prefetch: each would be a server render of this page. */}
          <Link
            prefetch={false}
            href={`/exercises${q ? `?q=${encodeURIComponent(q)}` : ""}`}
            aria-current={!muscle ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-xs font-medium ${!muscle ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
          >
            All
          </Link>
          {MUSCLES.map((m) => (
            <Link
              key={m}
              prefetch={false}
              aria-current={muscle === m ? "page" : undefined}
              href={`/exercises?${new URLSearchParams({ ...(q ? { q } : {}), muscle: m }).toString()}`}
              className={`rounded-full px-3 py-1 text-xs font-medium ${muscle === m ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
            >
              {m.replace("_", " ")}
            </Link>
          ))}
        </div>
      </form>

      {custom.length > 0 ? (
        <div>
          <SectionTitle>Yours ({custom.length})</SectionTitle>
          <div className={ROWS}>
            {custom.map((ex) => (
              <IntentLink key={ex.id} href={`/exercises/custom-${ex.id}`} className={ROW_LINK}>
                <span className="font-semibold">{ex.name}</span>
                <span className="shrink-0 text-sm text-zinc-500 capitalize">{ex.primary_muscle.replace(/_/g, " ")}</span>
              </IntentLink>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <SectionTitle>Catalog ({catalog.length})</SectionTitle>
        {catalog.length === 0 ? (
          <EmptyState mood="idle" act="search" title="No exercises found" description="Try a different search." />
        ) : (
          <div className={ROWS}>
            {catalog.map((ex) => (
              <IntentLink key={ex.external_id} href={`/exercises/${ex.external_id}`} className={ROW_LINK}>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{ex.name}</span>
                  <span className="block text-xs text-zinc-500">{ex.equipment}</span>
                </span>
                <span className="shrink-0 text-sm text-zinc-500 capitalize">{ex.target_muscle.replace(/_/g, " ")}</span>
              </IntentLink>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
