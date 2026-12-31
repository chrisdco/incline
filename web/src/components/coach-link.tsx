"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { answerCoachAction, endCoachAction, markCoachSeenAction, setCoachScopeAction } from "@/lib/coach-actions";
import { COACH_SCOPES, NEVER_SHARED, scopeHint, STARTING_SCOPES, type CoachLink, type CoachScope } from "../../../src/contracts/people/coach";

const FAILED = "Nothing changed. Try again.";
const quiet =
  "min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

/** The app's coach screen on the web: a draft until Accept, then each switch saves as it flips. `current` coaches them already. */
export function CoachLinkForm({ link, current }: { link: CoachLink; current: CoachLink | null }) {
  const router = useRouter();
  const pending = link.status === "pending";
  const [scopes, setScopes] = useState<CoachScope[]>(pending ? STARTING_SCOPES : link.scopes);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => void markCoachSeenAction(link.id).catch(() => {}), [link.id]);

  const run = (work: () => Promise<{ ok: boolean }>, after: (ok: boolean) => void) =>
    start(async () => {
      const { ok } = await work().catch(() => ({ ok: false }));
      after(ok);
    });

  const flip = (id: CoachScope) => {
    const before = scopes;
    const next = COACH_SCOPES.map((s) => s.id).filter((s) => (s === id ? !before.includes(s) : before.includes(s)));
    setScopes(next);
    if (pending) return;
    run(
      () => setCoachScopeAction(link.id, id, next.includes(id)),
      (ok) => {
        if (!ok) setScopes(before);
        setNote(ok ? { ok, text: "Saved." } : { ok, text: FAILED });
      },
    );
  };
  const leave = (work: () => Promise<{ ok: boolean }>) => run(work, (ok) => (ok ? router.push("/settings") : setNote({ ok, text: FAILED })));

  return (
    <section className="rounded-2xl border border-hairline p-4" aria-label="What they can do">
      <ul className="divide-y divide-hairline">
        {COACH_SCOPES.map((s) => {
          const on = scopes.includes(s.id);
          return (
            <li key={s.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-zinc-500">{scopeHint(s, link.from_name)}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={s.label}
                disabled={busy}
                onClick={() => flip(s.id)}
                className={`relative h-6 w-10 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50 ${on ? "bg-teal-600" : "bg-zinc-400 dark:bg-zinc-600"}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform duration-150 motion-reduce:transition-none ${on ? "translate-x-4" : ""}`}
                />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-xs text-zinc-500">{NEVER_SHARED}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {pending ? (
          <>
            {current ? (
              <p className="w-full text-sm">
                You can have one coach at a time. Stop with{" "}
                <Link href={`/coach/${current.id}`} className="font-medium text-teal-700 underline underline-offset-4 dark:text-teal-300">
                  {current.from_name}
                </Link>{" "}
                first, then come back to accept.
              </p>
            ) : null}
            <button
              type="button"
              disabled={busy || !!current}
              onClick={() =>
                run(
                  () => answerCoachAction(link.id, true, scopes),
                  (ok) => (ok ? router.refresh() : setNote({ ok, text: FAILED })),
                )
              }
              className="h-9 rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50"
            >
              Accept
            </button>
            <button type="button" disabled={busy} onClick={() => leave(() => answerCoachAction(link.id, false, []))} className={quiet}>
              Decline
            </button>
          </>
        ) : asking ? (
          <>
            <button type="button" disabled={busy} onClick={() => leave(() => endCoachAction(link.id))} className={`${quiet} text-danger-text`}>
              Stop coaching
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={quiet}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className={quiet}>
            Stop coaching…
          </button>
        )}
        <p role="status" aria-live="polite" className={`text-sm ${note && !note.ok ? "text-danger-text" : "text-zinc-500"}`}>
          {note?.text ?? (asking ? `${link.from_name} can't see or suggest anything from then on. Your workouts and plans stay.` : "")}
        </p>
      </div>
    </section>
  );
}
