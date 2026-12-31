import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { EndCoaching, TakeBack } from "@/components/coach-buttons";
import { IntentLink } from "@/components/intent-link";
import { Initial } from "@/components/person-row";
import { PageHeader, ROWS, SectionTitle, StatRow } from "@/components/ui";
import { getCoachView } from "@/lib/coach-actions";
import { daysAgo, localToday } from "@/lib/viewer-day";
import { sentText, type CoachRoutineItem, type SentSuggestion } from "../../../../../src/contracts/people/suggestions";
import { COACH_SCOPES, FRICTION_DAYS, seenText, type CoachFriction, type CoachTraining, type CoachView } from "../../../../../src/contracts/people/coach";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Coaching", robots: { index: false } };

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** One person this coach works with (docs/design/coaching.html, 13): what needs an answer, then how it goes. */
export default async function CoachedPage({ params }: { params: Promise<{ person: string }> }) {
  const [{ person }, { tz }] = await Promise.all([params, localToday()]);
  const view = await getCoachView(person);
  if (view === "gone") notFound();
  const back = (
    <IntentLink href="/coaching" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
      Coaching
    </IntentLink>
  );
  if (!view) {
    return (
      <div>
        {back}
        <PageHeader title="Coaching" context="Couldn't load their training. Reload to try again." />
      </div>
    );
  }
  const { name, training: t, friction, routines, sent } = view;
  const first = name.split(/\s+/)[0]!;
  return (
    <div className="flex flex-col gap-8">
      <div>
        {back}
        <div className="mt-1 flex items-center gap-3">
          <Initial name={name} />
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight break-words">{name}</h1>
            <p className="text-sm text-zinc-500">{sharing(view, tz)}</p>
          </div>
        </div>
      </div>
      {t ? <Numbers t={t} tz={tz} /> : null}
      {t || friction || routines ? (
        <div className="grid items-start gap-8 md:grid-cols-2">
          {/* What needs an answer keeps to one side; the log runs down the other. */}
          <div className="grid min-w-0 gap-8">
            {t ? <Stalled t={t} person={person} routines={routines} /> : null}
            {sent.length ? <Sent sent={sent} first={first} tz={tz} /> : null}
            {friction ? <Friction f={friction} name={first} /> : null}
          </div>
          <div className="grid min-w-0 gap-8">
          {routines ? <Routines routines={routines} person={person} first={first} /> : null}
          {t?.workouts.length ? (
            <List title="Recent workouts">
              {t.workouts.map((w) => (
                <Row key={w.id} title={w.name} detail={`${plural(w.sets, "set")}, ${w.minutes} min`} end={dayOf(w.date, tz)} />
              ))}
            </List>
          ) : null}
          </div>
        </div>
      ) : null}
      <div>
        <EndCoaching id={view.id} pending={false} />
      </div>
    </div>
  );
}

const dayOf = (iso: string, tz: string) => new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));

/** What they share, what they don't, and how fresh it is. */
function sharing(v: CoachView, tz: string): string {
  const seen = seenText(v.scopes);
  const not = COACH_SCOPES.flatMap((s) => ("short" in s && !v.scopes.includes(s.id) ? [s.short] : []));
  return [
    seen ? `Shares ${seen}.` : `${v.name} shares nothing right now.`,
    seen && not.length ? `Not shared: ${not.join(", ")}.` : "",
    v.training?.lastSynced ? `Last synced ${daysAgo(tz, v.training.lastSynced)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function Numbers({ t, tz }: { t: CoachTraining; tz: string }) {
  if (!t.lastTrained && !t.plan) return <p className="text-sm text-zinc-500">No workouts yet. They show up here once the first one has synced.</p>;
  const plan = t.plan && !t.plan.finished ? t.plan : null;
  return (
    <StatRow
      stats={[
        plan ? { label: "This week", value: `${plan.weekDone} of ${plan.weekScheduled}` } : { label: "Last 7 days", value: plural(t.week, "workout") },
        { label: "Streak", value: plural(t.streakWeeks, "week") },
        { label: t.plan?.name ?? "Plan", value: plan ? `Week ${plan.week} of ${plan.weeks}` : t.plan ? "Finished" : "None" },
        { label: "Last trained", value: t.lastTrained ? dayOf(t.lastTrained, tz) : "Not yet" },
      ]}
    />
  );
}

const LINK = "shrink-0 rounded text-sm font-medium text-teal-700 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600 dark:text-teal-300";

function Routines({ routines, person, first }: { routines: CoachRoutineItem[]; person: string; first: string }) {
  return (
    <List title={`${first}'s routines`}>
      {routines.map((r) => (
        <Row
          key={r.id}
          title={r.name}
          detail={r.exercises.join(", ") || "No exercises yet"}
          end={
            <IntentLink href={`/coaching/${person}/routines/${r.id}`} aria-label={`Suggest a change to ${r.name}`} className={LINK}>
              Suggest a change
            </IntentLink>
          }
        />
      ))}
      {routines.length ? null : <li className="py-3 text-sm text-zinc-500">{first} has no routines yet.</li>}
    </List>
  );
}

function Sent({ sent, first, tz }: { sent: SentSuggestion[]; first: string; tz: string }) {
  return (
    <List title={`Sent to ${first}`}>
      {sent.map((s) => (
        <Row
          key={s.id}
          title={`${s.title}, ${plural(s.total, "change")}`}
          detail={`Sent ${daysAgo(tz, s.at)}`}
          end={
            <span className="flex items-center gap-3">
              {sentText(s)}
              {s.status === "open" ? <TakeBack id={s.id} what={s.title} /> : null}
            </span>
          }
        />
      ))}
    </List>
  );
}

function Stalled({ t, person, routines }: { t: CoachTraining; person: string; routines: CoachRoutineItem[] | null }) {
  const where = (exercise: string) => routines?.find((r) => r.exercises.some((e) => e.toLowerCase() === exercise.toLowerCase()));
  return (
    <List title="Needs you">
      {t.stalled.map((s) => (
        <Row
          key={s.exercise}
          title={`${s.exercise} has stalled`}
          detail={`${s.best}, ${plural(s.sessions, "session")}. ${s.why}`}
          end={
            where(s.exercise) ? (
              <IntentLink href={`/coaching/${person}/routines/${where(s.exercise)!.id}`} aria-label={`Suggest a change for ${s.exercise}`} className={LINK}>
                Suggest a change
              </IntentLink>
            ) : (
              ""
            )
          }
        />
      ))}
      {t.stalled.length ? null : <li className="py-3 text-sm text-zinc-500">Nothing. No lift is stuck.</li>}
    </List>
  );
}

function Friction({ f, name }: { f: CoachFriction; name: string }) {
  return (
    <List title={`Where ${name} got stuck, last ${FRICTION_DAYS} days`}>
      {f.searches.map((s) => (
        <Row key={s.query} title={`Searched "${s.query}", picked nothing`} end={plural(s.times, "time")} />
      ))}
      {f.discarded ? <Row title="Started a workout, then discarded it" end={plural(f.discarded, "time")} /> : null}
      {!f.searches.length && !f.discarded ? <li className="py-3 text-sm text-zinc-500">Nothing.</li> : null}
    </List>
  );
}

function List({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <SectionTitle>{title}</SectionTitle>
      <ul className={ROWS}>{children}</ul>
    </section>
  );
}

function Row({ title, detail, end }: { title: string; detail?: string; end: ReactNode }) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">{title}</p>
        {detail ? <p className="line-clamp-2 text-xs text-zinc-500">{detail}</p> : null}
      </div>
      <span className="shrink-0 text-xs text-zinc-500 tabular-nums">{end}</span>
    </li>
  );
}
