import type { Metadata } from "next";

import { EndCoaching } from "@/components/coach-buttons";
import { FeatureOff } from "@/components/feature-off";
import { IntentLink } from "@/components/intent-link";
import { Initial } from "@/components/person-row";
import { EmptyState, PageHeader, ROW_LINK, ROWS, SectionTitle } from "@/components/ui";
import { getMyAccess } from "@/lib/access";
import { getCoached } from "@/lib/coach-actions";
import { cn } from "@/lib/cn";
import { daysAgo, localToday } from "@/lib/viewer-day";
import { showsFeature } from "../../../../src/contracts/access/features";
import { coachNeeds, sortCoached, type CoachedPerson } from "../../../../src/contracts/people/coach";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Coaching", robots: { index: false } };

const COLUMNS = "md:grid-cols-[1.4fr_1.3fr_1fr_1fr]";

/** Everyone this person coaches (docs/design/coaching.html, 12): who needs something comes first. */
export default async function CoachingPage() {
  const [{ access }, people, { tz }] = await Promise.all([getMyAccess(), getCoached(), localToday()]);
  if (!showsFeature(access, "coach.others")) return <FeatureOff name="Coaching" access={access} />;
  if (!people) return <PageHeader title="Coaching" context="Couldn't load this. Reload to try again." />;
  const active = sortCoached(people.filter((p) => p.status === "active"));
  const asked = people.filter((p) => p.status === "pending");
  const need = active.filter((p) => coachNeeds(p.training)).length;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Coaching" context={!active.length ? undefined : need === 0 ? "Nobody needs you right now" : need === 1 ? "1 person needs you" : `${need} people need you`} />
      {active.length ? (
        <div>
          <div aria-hidden className={cn("hidden gap-4 pb-2 text-xs text-zinc-500 md:grid", COLUMNS)}>
            <span>Name</span>
            <span>Needs you</span>
            <span>Plan</span>
            <span>Last trained</span>
          </div>
          <ul className={ROWS}>
            {active.map((p) => (
              <Coached key={p.id} p={p} tz={tz} />
            ))}
          </ul>
        </div>
      ) : (
        <EmptyState title="You don't coach anyone yet" description={asked.length ? "Their training shows up here once they say yes." : "Ask someone from their page under People. They choose what you see."} />
      )}
      {asked.length ? (
        <section>
          <SectionTitle>Waiting for an answer</SectionTitle>
          <ul className={ROWS}>
            {asked.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p className="min-w-0 text-sm">
                  <span className="font-medium break-words">{p.name}</span> <span className="text-zinc-500">Asked {daysAgo(tz, p.since)}. You see nothing until they say yes.</span>
                </p>
                <EndCoaching id={p.id} pending />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Two({ label, a, b, quiet }: { label: string; a: string; b?: string; quiet?: boolean }) {
  return (
    <span className="min-w-0 text-sm">
      <span className="sr-only">{label}: </span>
      <span className={cn("block break-words", quiet && "text-zinc-500")}>{a}</span>
      {b ? <span className="block text-xs text-zinc-500 tabular-nums">{b}</span> : null}
    </span>
  );
}

function Coached({ p, tz }: { p: CoachedPerson; tz: string }) {
  const t = p.training;
  const needs = coachNeeds(t);
  const unshared = p.scopes.includes("view_training") ? "Couldn't load" : "Not shared";
  return (
    <li>
      <IntentLink href={`/coaching/${p.person}`} className={cn(ROW_LINK, "grid grid-cols-2 items-start gap-x-4 gap-y-3 md:items-center", COLUMNS)}>
        <span className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
          <Initial name={p.name} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{p.name}</span>
            <span className="block text-xs text-zinc-500">{sinceText(p.since, tz)}</span>
          </span>
        </span>
        {t ? (
          <>
            <span className={cn("col-span-2 md:col-span-1", !needs && "max-md:hidden")}>
              <Two label="Needs you" a={needs?.title ?? "Nothing"} b={needs?.detail} quiet={!needs} />
            </span>
            {t.plan && !t.plan.finished ? <Two label="Plan" a={`Week ${t.plan.week} of ${t.plan.weeks}`} b={`${t.plan.weekDone} of ${t.plan.weekScheduled} this week`} /> : <Two label="Plan" a={t.plan ? "Finished" : "No plan"} quiet />}
            <Two label="Last trained" a={t.lastTrained ? capital(daysAgo(tz, t.lastTrained)) : "Not yet"} b={t.lastSynced ? `synced ${daysAgo(tz, t.lastSynced)}` : undefined} />
          </>
        ) : (
          <span className="col-span-2 text-sm text-zinc-500 md:col-span-3">Training: {unshared.toLowerCase()}</span>
        )}
      </IntentLink>
    </li>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function sinceText(iso: string, tz: string): string {
  return `Since ${new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: tz }).format(new Date(iso))}`;
}
