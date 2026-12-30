import type { Metadata } from "next";
import { Lock } from "lucide-react";

import { IntentLink } from "@/components/intent-link";
import { AnswerButtons, FollowButton, PersonSafety } from "@/components/people";
import { Card, EmptyState, PageHeader, SectionTitle, StatRow } from "@/components/ui";
import { formatDate, formatDuration, formatVolume, formatWeight, kgToDisplay } from "@/lib/format";
import { getPerson, getSharedWorkouts, getSocialMe } from "@/lib/friends-actions";
import { getProfile } from "@/lib/queries";
import { localToday } from "@/lib/viewer-day";
import { FRIENDS_OFF_COPY, routeHandle, SOCIAL_LIMITS, viewerOf, type SharedExercise } from "../../../../../src/contracts/social/people";
import { isLockedFor } from "../../../../../src/contracts/social/visibility";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Friends" };

/** Someone else's profile: only what the server says this person may see. */
export default async function PersonPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ before?: string | string[] }> }) {
  const [{ handle: raw }, { before: rawBefore }] = await Promise.all([params, searchParams]);
  const handle = routeHandle(decodeURIComponent(raw));
  const before = typeof rawBefore === "string" && Number.isFinite(Date.parse(rawBefore)) ? new Date(rawBefore).toISOString() : null;
  const { tz } = await localToday();
  const [{ person, failed }, workouts, me, mine] = handle
    ? await Promise.all([getPerson(handle), getSharedWorkouts(handle, before), getSocialMe(), getProfile()])
    : [{ person: null, failed: false }, null, null, null];
  if (!person && me && !me.on) {
    return <EmptyState title={FRIENDS_OFF_COPY.title} description={FRIENDS_OFF_COPY.hint} action={<IntentLink href="/people" className="text-sm font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300">Open Friends</IntentLink>} />;
  }
  if (!person) {
    return failed ? <PageHeader title="Friends" context="Couldn't load this. Reload to try again." /> : <EmptyState title="This profile isn’t available" description="The username may have changed, or they don’t use Friends." action={<IntentLink href="/people" className="text-sm font-medium underline underline-offset-4">Back to Friends</IntentLink>} />;
  }
  const own = me?.handle === person.handle;
  const unit = mine?.unit ?? "metric";
  const first = person.name.split(" ")[0];
  const shares = !person.blocked && person.workouts != null;
  const locked = !own && isLockedFor(viewerOf(person), person.account);
  const stats = ([["Workouts", person.workouts], ["Followers", person.followers], ["Following", person.following]] as const).flatMap(([label, n]) => (n == null ? [] : [{ label, value: String(n) }]));
  const note = person.blocked
    ? { title: `You blocked ${first}`, text: "You can’t see or find each other. Unblocking doesn’t bring back who followed whom." }
    : locked
      ? { title: "This account is private", text: person.mine === "requested" ? `You asked. You’ll see their workouts if ${first} says yes.` : "Ask to follow to see their workouts." }
      : { title: "Workouts aren’t shared", text: person.mine === "following" ? `${first} keeps them private.` : `${first} shares workouts with followers.` };
  const best = (e: SharedExercise) => (!e.best ? `${e.sets} sets` : e.best.weightKg > 0 ? `${formatWeight(kgToDisplay(e.best.weightKg, unit), unit)} × ${e.best.reps}` : `${e.best.reps} reps`);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <IntentLink href="/people" className="text-sm font-medium text-zinc-500 hover:underline">Friends</IntentLink>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight break-words">{person.name}{person.account === "private" ? <Lock aria-label="Private account" className="h-4 w-4 shrink-0 text-zinc-500" /> : null}</h1>
        <p className="text-sm text-zinc-500">@{person.handle}{person.theirs === "following" ? " · follows you" : ""}</p>
        {person.bio.trim() ? <p className="mt-2 text-sm break-words">{person.bio.trim()}</p> : null}
      </div>
      {person.theirs === "requested" && !person.blocked ? (
        <Card className="flex flex-wrap items-center gap-2"><p className="basis-full font-semibold">{first} wants to follow you</p><AnswerButtons person={person} /></Card>
      ) : null}
      {own ? null : <div className="flex flex-wrap items-center gap-2"><FollowButton person={person} /></div>}
      {stats.length ? <StatRow stats={stats} /> : null}
      {!shares ? (
        <Card className="flex flex-col items-center py-10 text-center"><Lock aria-hidden className="h-6 w-6 text-zinc-500" /><p className="mt-3 font-semibold">{note.title}</p><p className="text-sm text-zinc-500">{note.text}</p></Card>
      ) : workouts === null ? <p role="alert" className="text-sm text-danger-text">Couldn&apos;t load workouts. Reload to try again.</p>
      : workouts.length === 0 ? <EmptyState title={before ? "Nothing older" : "No workouts yet"} description={before ? undefined : `${first}’s next one shows up here.`} />
      : (
        <section className="flex flex-col gap-3">
          <SectionTitle>Workouts</SectionTitle>
          {workouts.map((w) => (
            <Card key={w.id}>
              <h3 className="font-semibold">{w.name}</h3>
              <p className="text-sm text-zinc-500">{formatDate(w.startedAt, tz)} · {formatDuration(w.minutes * 60)} · {formatVolume(kgToDisplay(w.volumeKg, unit), unit)} · {w.sets} sets</p>
              <ul className="mt-3 divide-y divide-hairline border-t border-hairline text-sm">
                {w.exercises.map((e, i) => <li key={`${i}-${e.name}`} className="flex justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{e.name}</span><span className="shrink-0 tabular-nums">{best(e)}</span></li>)}
              </ul>
            </Card>
          ))}
          {workouts.length === SOCIAL_LIMITS.page ? <IntentLink href={`/people/${person.handle}?before=${encodeURIComponent(workouts[workouts.length - 1]!.startedAt)}`} className="self-start text-sm font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300">Older workouts</IntentLink> : null}
        </section>
      )}
      {own ? null : <PersonSafety person={person} />}
    </div>
  );
}
