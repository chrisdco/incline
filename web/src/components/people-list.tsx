"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { setSwitchAction } from "@/lib/people-actions";
import { personName, roleOf } from "@/lib/person-text";
import type { FeatureKey } from "../../../src/contracts/access/features";
import type { ProfileOption } from "../../../src/contracts/access/invites";
import { SWITCHABLE, type Person } from "../../../src/contracts/access/people";

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" });

/** Everyone with an account, the most recently active first. */
export function PeopleList({ people, profiles }: { people: Person[]; profiles: ProfileOption[] }) {
  return (
    <section className="rounded-2xl border border-hairline p-4" aria-labelledby="people-title">
      <h2 id="people-title" className="text-sm font-semibold">
        Accounts
      </h2>
      <ul className="mt-2 divide-y divide-hairline">
        {people.map((p) => {
          const notes = [
            p.status === "suspended" ? "Paused" : null,
            p.coaching ? (p.coaching.status === "pending" ? "Asked to coach" : "You coach them") : null,
            p.waiting ? `${p.waiting} waiting for a reply` : null,
            p.aiWeek ? `${p.aiWeek} AI requests this week` : null,
          ].filter(Boolean);
          return (
            <li key={p.id}>
              <Link
                href={`/admin/people/${p.id}`}
                prefetch={false}
                className="-mx-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-2 py-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium break-words">{personName(p)}</span>
                  <span className="block text-xs text-zinc-500">
                    {roleOf(p, profiles)}
                    {p.lastActiveAt ? `, last seen ${day.format(p.lastActiveAt)}` : ", not seen yet"}
                  </span>
                </span>
                {notes.length ? <span className="text-xs text-zinc-500">{notes.join(", ")}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Turn a feature off for everybody at once, for when something goes wrong. */
export function Switches({ switchedOff }: { switchedOff: FeatureKey[] }) {
  return (
    <section className="rounded-2xl border border-hairline p-4" aria-labelledby="switches-title">
      <h2 id="switches-title" className="text-sm font-semibold">
        For everyone
      </h2>
      <p className="mt-0.5 text-xs text-zinc-500">Switching one off stops it for every account, yours included.</p>
      <ul className="mt-2 divide-y divide-hairline">
        {SWITCHABLE.map((s) => (
          <SwitchRow key={s.key} feature={s} off={switchedOff.includes(s.key)} />
        ))}
      </ul>
    </section>
  );
}

function SwitchRow({ feature, off }: { feature: (typeof SWITCHABLE)[number]; off: boolean }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const flip = () =>
    start(async () => {
      const res = await setSwitchAction(feature.key, !off);
      setFailed(!res.ok);
    });
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{feature.label}</p>
        <p className="text-xs text-zinc-500">{feature.hint}</p>
        {failed ? (
          <p role="alert" className="text-xs text-danger-text">
            Couldn&apos;t change it. Try again.
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!off}
        aria-label={`${feature.label} for everyone`}
        disabled={pending}
        onClick={flip}
        className={`relative h-6 w-10 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50 ${off ? "bg-zinc-400 dark:bg-zinc-600" : "bg-teal-600"}`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform duration-150 motion-reduce:transition-none ${off ? "" : "translate-x-4"}`}
        />
      </button>
    </li>
  );
}
