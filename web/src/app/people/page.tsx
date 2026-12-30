import type { Metadata } from "next";

import { FeatureOff } from "@/components/feature-off";
import { IntentLink } from "@/components/intent-link";
import { FollowButton, FriendsSwitches, ShareUsername, TurnOnFriends } from "@/components/people";
import { PersonRow } from "@/components/person-row";
import { Beta, EmptyState, PageHeader, ROW_LINK, ROWS, SectionTitle } from "@/components/ui";
import { getMyAccess } from "@/lib/access";
import { getSocialMe, searchPeople } from "@/lib/friends-actions";
import { showsFeature } from "../../../../src/contracts/access/features";
import { PEOPLE_LIST_COPY, SOCIAL_LIMITS } from "../../../../src/contracts/social/people";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Friends" };

/** Same as the app's Friends screen: find people, and who is connected to me. */
export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim().slice(0, 40) : "";
  const typed = q.replace(/^@+/, "").length >= SOCIAL_LIMITS.searchMin;
  const [{ access }, me, found] = await Promise.all([getMyAccess(), getSocialMe(), typed ? searchPeople(q) : null]);
  if (!showsFeature(access, "social.follow")) return <FeatureOff name="Friends" access={access} />;
  if (!me) return <PageHeader title="Friends" context="Couldn't load this. Reload to try again." />;
  if (!me.on) {
    return (
      <div className="flex max-w-2xl flex-col gap-6">
        <PageHeader title={<>Train with friends<Beta /></>} context="Follow each other and see the workouts you both choose to share." />
        <ul className={ROWS}>
          {[
            ["You decide who follows", "Your account is private unless you change it: people ask, you answer."],
            ["From today on", "Followers see workouts you log from now. You can share older ones too."],
            ["Some things stay yours", "Notes, photos, body weight and measurements are never shown here."],
          ].map(([t, h]) => <li key={t} className="py-3"><p className="text-sm font-medium">{t}</p><p className="text-sm text-zinc-500">{h}</p></li>)}
        </ul>
        {me.handle ? <TurnOnFriends /> : <p className="text-sm">Friends find each other by username. <IntentLink href="/profile" className="font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300">Pick yours first</IntentLink></p>}
      </div>
    );
  }
  const counts = { requests: me.requests, followers: me.followers, following: me.following, blocked: null };
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title={<>Friends<Beta /></>} />
      <form action="/people" role="search" className="flex gap-2">
        <input name="q" type="search" defaultValue={q} minLength={SOCIAL_LIMITS.searchMin} maxLength={40} aria-label="Name or @username" placeholder="Name or @username" autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-950" />
        <button type="submit" className="rounded-xl border border-hairline px-4 py-2 text-sm font-medium hover:bg-surface-2">Search</button>
      </form>
      {typed ? (
        found === null ? <p role="alert" className="text-sm text-danger-text">Couldn&apos;t search. Reload to try again.</p>
        : found.length ? <ul className={ROWS}>{found.map((p) => <PersonRow key={p.handle} person={p}><FollowButton person={p} /></PersonRow>)}</ul>
        : <EmptyState act="search" title="Nobody found" description="They may not use Friends yet, or only be found by their exact @username." />
      ) : null}
      <ul className={ROWS}>
        {(["requests", "followers", "following", "blocked"] as const).map((k) => (
          <li key={k}><IntentLink href={`/people/list/${k}`} className={ROW_LINK}><span className="text-sm font-medium">{PEOPLE_LIST_COPY[k].title}</span><span className="text-sm tabular-nums text-zinc-500">{counts[k] ?? "›"}</span></IntentLink></li>
        ))}
      </ul>
      {me.handle ? <ShareUsername handle={me.handle} /> : null}
      <section><SectionTitle>Who can find you</SectionTitle><FriendsSwitches me={me} /></section>
    </div>
  );
}
