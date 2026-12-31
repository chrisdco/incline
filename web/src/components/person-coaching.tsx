import { AskToCoach, EndCoaching } from "@/components/coach-buttons";
import { IntentLink } from "@/components/intent-link";
import type { Person } from "../../../src/contracts/access/people";

/** The coach link on someone's account page: ask, wait, or go to their training. */
export function PersonCoaching({ person, name }: { person: Person; name: string }) {
  const link = person.coaching;
  return (
    <section className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-hairline p-4" aria-labelledby="coaching-title">
      <div className="min-w-0">
        <h2 id="coaching-title" className="text-sm font-semibold">
          Coaching
        </h2>
        <p className="mt-0.5 text-sm text-zinc-500">
          {!link
            ? `Ask to coach ${name}. They choose what you see, and nothing is shared until they say yes.`
            : link.status === "pending"
              ? "Waiting for their answer. It's in their inbox."
              : `You coach ${name}.`}
        </p>
      </div>
      {!link ? (
        <AskToCoach person={person.id} />
      ) : link.status === "pending" ? (
        <EndCoaching id={link.id} pending />
      ) : (
        <IntentLink href={`/coaching/${person.id}`} className="min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600">
          Open coaching
        </IntentLink>
      )}
    </section>
  );
}
