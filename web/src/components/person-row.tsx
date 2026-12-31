import type { ReactNode } from "react";
import { Lock } from "lucide-react";

import { IntentLink } from "@/components/intent-link";
import { personLine, type Person } from "../../../src/contracts/social/people";

/** The first letter of a name, where there is no photo. */
export function Initial({ name }: { name: string }) {
  return <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-500 font-semibold text-white">{name.replace("@", "").slice(0, 1).toUpperCase()}</span>;
}

export function PersonRow({ person, children }: { person: Person; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <IntentLink href={`/people/${person.handle}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-teal-600">
        <Initial name={person.name} />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 font-medium"><span className="truncate">{person.name}</span>{person.account === "private" ? <Lock aria-label="Private account" className="h-3 w-3 shrink-0 text-zinc-500" /> : null}</span>
          <span className="block text-sm break-words text-zinc-500">{personLine(person)}</span>
        </span>
      </IntentLink>
      {children}
    </li>
  );
}
