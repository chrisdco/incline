import type { Metadata } from "next";
import { notFound } from "next/navigation";

import Invites from "@/components/invites";
import { getPeople } from "@/lib/people-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "People", robots: { index: false } };

/** Owner and staff: who is invited and with which profile (docs/decisions/PEOPLE.md §5). */
export default async function PeoplePage() {
  const data = await getPeople();
  if (data === "forbidden") notFound();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">People</h1>
        <p className="mt-1 text-sm text-zinc-500">Incline is invite only. An invite lasts a month and works for one email address.</p>
      </div>
      {data ? <Invites {...data} /> : <p className="text-sm text-zinc-500">Couldn&apos;t load invites. Reload to try again.</p>}
    </div>
  );
}
