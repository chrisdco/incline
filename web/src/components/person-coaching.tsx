import { Suspense } from "react";

import { AskToCoach, EndCoaching } from "@/components/coach-buttons";
import { getCoachView } from "@/lib/coach-actions";
import type { Person } from "../../../src/contracts/access/people";
import { COACH_SCOPES, FRICTION_DAYS, type CoachFriction, type CoachTraining } from "../../../src/contracts/people/coach";

const day = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The coach's side of a link on the person page: ask, wait, or see what they share. */
export function PersonCoaching({ person, name }: { person: Person; name: string }) {
  const link = person.coaching;
  return (
    <section className="rounded-2xl border border-hairline p-4" aria-labelledby="coaching-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="coaching-title" className="text-sm font-semibold">
            Coaching
          </h2>
          <p className="mt-0.5 text-sm text-zinc-500">
            {!link
              ? `Ask to coach ${name}. They choose what you see, and nothing is shared until they say yes.`
              : link.status === "pending"
                ? "Waiting for their answer. It's in their inbox."
                : link.scopes.length
                  ? `Shares ${COACH_SCOPES.filter((s) => link.scopes.includes(s.id)).map((s) => s.short).join(" and ")} with you.`
                  : "You coach them, but they share nothing right now."}
          </p>
        </div>
        {link ? <EndCoaching id={link.id} pending={link.status === "pending"} /> : <AskToCoach person={person.id} />}
      </div>
      {link?.status === "active" && link.scopes.length ? (
        <Suspense fallback={<div aria-hidden="true" className="mt-4 h-72 rounded-xl bg-surface-2" />}>
          <Shared person={person.id} name={name} />
        </Suspense>
      ) : null}
    </section>
  );
}

async function Shared({ person, name }: { person: string; name: string }) {
  const view = await getCoachView(person);
  if (!view) return <p className="mt-4 text-sm text-zinc-500">Couldn&apos;t load their training. Reload to try again.</p>;
  return (
    <>
      {view.training ? <Training t={view.training} /> : null}
      {view.friction ? <Friction f={view.friction} name={name} /> : null}
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
      <dt className="text-xs text-zinc-500">{label}</dt>
    </div>
  );
}

function Training({ t }: { t: CoachTraining }) {
  if (!t.lastTrained && !t.plan) return <p className="mt-4 text-sm text-zinc-500">No workouts yet.</p>;
  return (
    <>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 [&>div]:flex [&>div]:flex-col">
        {t.plan ? <Stat value={`${t.plan.weekDone} of ${t.plan.weekScheduled}`} label="plan sessions this week" /> : null}
        <Stat value={String(t.week)} label={`${t.week === 1 ? "workout" : "workouts"} in 7 days`} />
        <Stat value={plural(t.streakWeeks, "week")} label="streak" />
        <Stat value={String(t.stalled.length)} label={t.stalled.length === 1 ? "stalled lift" : "stalled lifts"} />
      </dl>
      {t.plan ? (
        <p className="mt-4 text-sm">
          <span className="font-medium">{t.plan.name}</span>{" "}
          <span className="text-zinc-500">{t.plan.finished ? "finished" : `week ${t.plan.week} of ${t.plan.weeks}`}</span>
        </p>
      ) : null}
      {t.stalled.length ? (
        <Rows title="Stalled">
          {t.stalled.map((s) => (
            <Row key={s.exercise} title={s.exercise} detail={s.why} end={`${s.best}, ${plural(s.sessions, "session")}`} />
          ))}
        </Rows>
      ) : null}
      {t.workouts.length ? (
        <Rows title="Recent workouts">
          {t.workouts.map((w) => (
            <Row key={w.id} title={w.name} detail={`${plural(w.sets, "set")}, ${w.minutes} min`} end={day.format(new Date(w.date))} />
          ))}
        </Rows>
      ) : null}
    </>
  );
}

function Friction({ f, name }: { f: CoachFriction; name: string }) {
  return (
    <Rows title={`Where ${name} got stuck, last ${FRICTION_DAYS} days`}>
      {f.searches.map((s) => (
        <Row key={s.query} title={`Searched "${s.query}", picked nothing`} end={plural(s.times, "time")} />
      ))}
      {f.discarded ? <Row title="Started a workout, then discarded it" end={plural(f.discarded, "time")} /> : null}
      {!f.searches.length && !f.discarded ? <li className="py-3 text-sm text-zinc-500">Nothing.</li> : null}
    </Rows>
  );
}

function Rows({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h3 className="mt-5 text-sm font-semibold">{title}</h3>
      <ul className="divide-y divide-hairline">{children}</ul>
    </>
  );
}

function Row({ title, detail, end }: { title: string; detail?: string; end: string }) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">{title}</p>
        {detail ? <p className="text-xs text-zinc-500">{detail}</p> : null}
      </div>
      <span className="shrink-0 text-xs text-zinc-500 tabular-nums">{end}</span>
    </li>
  );
}
