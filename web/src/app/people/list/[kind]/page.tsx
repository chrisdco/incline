import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { IntentLink } from "@/components/intent-link";
import { AnswerButtons, FollowButton } from "@/components/people";
import { PersonRow } from "@/components/person-row";
import { EmptyState, PageHeader, ROWS } from "@/components/ui";
import { getPeople } from "@/lib/friends-actions";
import { isPeopleList, PEOPLE_LIST_COPY } from "../../../../../../src/contracts/social/people";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Friends" };

export default async function PeopleListPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isPeopleList(kind)) notFound();
  const people = await getPeople(kind);
  const copy = PEOPLE_LIST_COPY[kind];
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div><IntentLink href="/people" className="text-sm font-medium text-zinc-500 hover:underline">Friends</IntentLink><PageHeader title={copy.title} context={people ? undefined : "Couldn't load this. Reload to try again."} /></div>
      {people?.length ? (
        <ul className={ROWS}>{people.map((p) => <PersonRow key={p.handle} person={p}>{kind === "requests" ? <AnswerButtons person={p} /> : <FollowButton person={p} />}</PersonRow>)}</ul>
      ) : people ? <EmptyState title={copy.empty} description={copy.hint} action={kind === "following" ? <IntentLink href="/people" className="text-sm font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300">Find people</IntentLink> : undefined} /> : null}
    </div>
  );
}
