"use client";

import { useState, useTransition } from "react";

import { endCoachAction, inviteToCoachAction, takeBackSuggestionAction } from "@/lib/coach-actions";

const button =
  "min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

export function AskToCoach({ person }: { person: string }) {
  const [busy, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const ask = () =>
    start(async () => {
      const res = await inviteToCoachAction(person).catch(() => ({ ok: false, note: "Couldn't ask. Try again." }));
      setNote(res.ok ? null : res.note);
    });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy} onClick={ask} className={button}>
        Ask to coach
      </button>
      {note ? (
        <p role="alert" className="text-sm text-danger-text">
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** A suggestion they haven't answered. If they just did, the page reloads and says so. */
export function TakeBack({ id, what }: { id: string; what: string }) {
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const take = () => start(async () => setFailed(!(await takeBackSuggestionAction(id).catch(() => ({ ok: false }))).ok));
  return (
    <>
      {failed ? (
        <span role="alert" className="text-danger-text">
          Couldn&apos;t take it back
        </span>
      ) : null}
      <button type="button" disabled={busy} onClick={take} aria-label={`Take back ${what}`} className="text-sm font-medium text-teal-700 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:text-teal-300">
        Take back
      </button>
    </>
  );
}

/** Take back an invite at once; ending active coaching asks first. */
export function EndCoaching({ id, pending }: { id: string; pending: boolean }) {
  const [busy, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const end = () =>
    start(async () => {
      const { ok } = await endCoachAction(id).catch(() => ({ ok: false }));
      setFailed(!ok);
      setAsking(false);
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {failed ? (
        <p role="alert" className="text-sm text-danger-text">
          Couldn&apos;t change it. Try again.
        </p>
      ) : null}
      {asking ? (
        <>
          <button type="button" disabled={busy} onClick={end} className={`${button} text-danger-text`}>
            Stop coaching
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking(false)} className={button}>
            Keep it
          </button>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={pending ? end : () => setAsking(true)} className={button}>
          {pending ? "Take it back" : "Stop coaching…"}
        </button>
      )}
    </div>
  );
}
