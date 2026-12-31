import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PersonCoaching } from "@/components/person-coaching";
import { PersonForm } from "@/components/person-form";
import { PersonPhotos } from "@/components/person-photos";
import { PersonReports } from "@/components/person-reports";
import { getPeople } from "@/lib/people-actions";
import { personName, roleOf } from "@/lib/person-text";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Person", robots: { index: false } };

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** One account: what they can use, and their training only as far as a coach link they accepted allows. */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, data] = await Promise.all([params, getPeople()]);
  if (data === "forbidden") notFound();
  if (!data) return <p className="text-sm text-zinc-500">Couldn&apos;t load this account. Reload to try again.</p>;
  const person = data.people.find((p) => p.id === id);
  if (!person) notFound();
  const name = personName(person);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/people" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          People
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight break-words">{name}</h1>
        <p className="mt-1 text-sm break-words text-zinc-500">
          {person.email && person.email !== name ? `${person.email}. ` : ""}
          {roleOf(person, data.profiles)}, joined {day.format(person.joinedAt)}
          {person.lastActiveAt ? `, last seen ${day.format(person.lastActiveAt)}` : ""}.
        </p>
        <p className="mt-1 text-sm text-zinc-500">
          {person.aiWeek === 1 ? "1 AI request" : `${person.aiWeek} AI requests`} in the last 7 days.{" "}
          <Link href="/admin/usage" className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
            AI usage and limits
          </Link>
        </p>
      </div>
      <Suspense fallback={null}>
        <PersonReports person={person.id} />
      </Suspense>
      <Suspense fallback={null}>
        <PersonPhotos person={person.id} />
      </Suspense>
      {person.id === data.me ? null : <PersonCoaching person={person} name={name} />}
      {person.editable ? (
        <PersonForm person={person} profiles={data.profiles} switchedOff={data.switchedOff} />
      ) : (
        <p className="rounded-2xl border border-hairline p-4 text-sm text-zinc-500">
          {person.tier === "owner" ? "An owner can use everything, and can't be changed here." : "You can't change this account."}
        </p>
      )}
    </div>
  );
}
