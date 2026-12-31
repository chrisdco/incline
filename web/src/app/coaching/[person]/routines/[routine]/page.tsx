import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { IntentLink } from "@/components/intent-link";
import { SuggestEditor } from "@/components/suggest-editor";
import { PageHeader } from "@/components/ui";
import { getCoachRoutine } from "@/lib/coach-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Suggest a change", robots: { index: false } };

/** Changes to one routine of someone this person coaches (docs/design/coaching.html, 14). */
export default async function SuggestPage({ params }: { params: Promise<{ person: string; routine: string }> }) {
  const { person, routine } = await params;
  const found = await getCoachRoutine(person, routine);
  if (found === "gone") notFound();
  const first = found?.person.split(/\s+/)[0];
  return (
    <div>
      <IntentLink href={`/coaching/${person}`} className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
        {found?.person ?? "Coaching"}
      </IntentLink>
      <PageHeader title={found ? `Change ${first}'s ${found.name}` : "Suggest a change"} context={found ? undefined : "Couldn't load this routine. Reload to try again."} />
      {found ? <SuggestEditor person={person} routine={found} /> : null}
    </div>
  );
}
