import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Invites from "@/components/invites";
import { PeopleList, Switches } from "@/components/people-list";
import { getPeople } from "@/lib/people-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "People", robots: { index: false } };

/** Owner and staff: who has an account, who is invited and what they can use (docs/decisions/PEOPLE.md §5). */
export default async function PeoplePage() {
  const data = await getPeople();
  if (data === "forbidden") notFound();
  const waiting = data?.people.reduce((n, p) => n + (p.waiting ?? 0), 0) ?? 0;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">People</h1>
        <p className="mt-1 text-sm text-zinc-500">Incline is invite only. An invite lasts a month and works for one email address.</p>
        <p className="mt-2 text-sm">
          <Link href="/admin/messages" className="font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-teal-600">
            {waiting ? `${waiting} ${waiting === 1 ? "conversation" : "conversations"} waiting for a reply` : "Messages"}
          </Link>
        </p>
      </div>
      {data ? (
        <>
          <PeopleList people={data.people} profiles={data.profiles} />
          <Invites invites={data.invites} profiles={data.profiles} />
          {data.owner ? <Switches switchedOff={data.switchedOff} /> : null}
        </>
      ) : (
        <p className="text-sm text-zinc-500">Couldn&apos;t load people. Reload to try again.</p>
      )}
    </div>
  );
}
