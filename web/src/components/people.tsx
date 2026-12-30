"use client";

import { useState, useTransition } from "react";

import { followAction, personAction, reportAction, setFriendsAction, type Reply } from "@/lib/friends-actions";
import { followButton, leaveQuestion, REPORT_REASONS, shareUsername, type Person, type SocialMe } from "../../../src/contracts/social/people";

const quiet =
  "min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";
const strong =
  "min-h-9 rounded-xl bg-teal-600 px-4 py-1.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50";

function useAct() {
  const [busy, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const run = (work: () => Promise<Reply>, then?: () => void) =>
    start(async () => {
      const res = await work().catch(() => ({ ok: false, note: "Nothing changed. Try again." }) as Reply);
      setNote(res.ok ? null : (res.note ?? null));
      if (res.ok) then?.();
    });
  return { busy, run, failed: note ? <p role="alert" className="basis-full text-sm text-danger-text">{note}</p> : null };
}

type Question = { title: string; body: string; confirm: string; work: () => Promise<Reply> };

/** Asked in place, where the button was. */
function Ask({ q, busy, onYes, onNo }: { q: Question; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div role="group" aria-label={q.title} className="flex basis-full flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3">
      <p className="basis-full text-sm"><span className="font-semibold">{q.title}</span> {q.body}</p>
      <button type="button" disabled={busy} onClick={onYes} className={`${quiet} text-danger-text`}>{q.confirm}</button>
      <button type="button" disabled={busy} onClick={onNo} className={quiet}>Cancel</button>
    </div>
  );
}

export function FollowButton({ person }: { person: Person }) {
  const { busy, run, failed } = useAct();
  const [asking, setAsking] = useState(false);
  const b = followButton(person);
  const q = leaveQuestion(person);
  const act = () => (b.action === "follow" ? followAction(person.handle) : personAction(person.handle, b.action));
  if (asking && q) return <Ask q={{ ...q, work: act }} busy={busy} onYes={() => run(act, () => setAsking(false))} onNo={() => setAsking(false)} />;
  return (
    <>
      <button type="button" disabled={busy} aria-label={`${b.label}, ${person.name}`} onClick={() => (b.action === "unfollow" && q ? setAsking(true) : run(act))} className={b.strong ? strong : quiet}>
        {b.label}
      </button>
      {failed}
    </>
  );
}

export function AnswerButtons({ person }: { person: Person }) {
  const { busy, run, failed } = useAct();
  return (
    <>
      <button type="button" disabled={busy} aria-label={`Accept ${person.name}`} onClick={() => run(() => personAction(person.handle, "accept"))} className={strong}>Accept</button>
      <button type="button" disabled={busy} aria-label={`Decline ${person.name}`} onClick={() => run(() => personAction(person.handle, "decline"))} className={quiet}>Decline</button>
      {failed}
    </>
  );
}

/** Remove follower, block and report, under the profile. */
export function PersonSafety({ person }: { person: Person }) {
  const { busy, run, failed } = useAct();
  const [q, setQ] = useState<Question | null>(null);
  const [report, setReport] = useState<"closed" | "open" | "sent">("closed");
  const name = person.name;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {q ? (
        <Ask q={q} busy={busy} onYes={() => run(q.work, () => setQ(null))} onNo={() => setQ(null)} />
      ) : (
        <>
          {person.theirs === "following" ? (
            <button type="button" className={quiet} onClick={() => setQ({ title: `Remove ${name}?`, body: "They stop seeing your workouts right away. They aren’t told, and can ask again.", confirm: "Remove", work: () => personAction(person.handle, "remove") })}>
              Remove follower
            </button>
          ) : null}
          {person.blocked ? null : (
            <button type="button" className={quiet} onClick={() => setQ({ title: `Block ${name}?`, body: "You stop following each other, coaching between you ends, and neither can find the other. They aren’t told.", confirm: "Block", work: () => personAction(person.handle, "block") })}>
              Block
            </button>
          )}
          {report === "closed" ? <button type="button" className={quiet} onClick={() => setReport("open")}>Report</button> : null}
        </>
      )}
      {report === "sent" ? <p role="status" className="text-sm text-zinc-500">Reported. Thank you.</p> : null}
      {report === "open" ? (
        <form
          className="flex basis-full flex-col gap-3 rounded-xl bg-surface-2 p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(() => reportAction(person.handle, String(f.get("reason")), String(f.get("note") ?? "")), () => setReport("sent"));
          }}
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold">Report {name}</legend>
            {REPORT_REASONS.map((r) => (
              <label key={r.id} className="flex min-h-8 items-center gap-2"><input type="radio" name="reason" value={r.id} required /> {r.label}</label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1">What happened? (optional)
            <textarea name="note" rows={2} maxLength={500} className="rounded-xl border border-hairline bg-surface-1 px-3 py-2" />
          </label>
          <p className="text-zinc-500">Incline reads this. They aren’t told.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={strong}>Send report</button>
            <button type="button" className={quiet} onClick={() => setReport("closed")}>Cancel</button>
          </div>
        </form>
      ) : null}
      {failed}
    </div>
  );
}

export function TurnOnFriends() {
  const { busy, run, failed } = useAct();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={() => run(() => setFriendsAction({ on: true }))} className={strong}>Turn on Friends</button>
      {failed}
    </div>
  );
}

/** Copied, not sent: the person picks where it goes. */
export function ShareUsername({ handle }: { handle: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUsername(handle, window.location.origin));
      setSaid("Copied. Send it to a friend.");
    } catch {
      setSaid(`Couldn't copy. Your username is @${handle}.`);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => void copy()} className={quiet}>Copy your invite</button>
      <p role="status" className="text-sm text-zinc-500">{said ?? `Friends find you as @${handle}`}</p>
    </div>
  );
}

export function FriendsSwitches({ me }: { me: SocialMe }) {
  const { busy, run, failed } = useAct();
  const rows = [
    { key: "on", label: "Friends", hint: "Off hides you from everyone at once. Your followers come back when you turn it on again.", on: me.on },
    { key: "findable", label: "Found by name", hint: me.findable ? "People can search for your name" : `Only by your exact username, @${me.handle}`, on: me.findable },
    { key: "shareOlder", label: "Share older workouts", hint: me.shareOlder ? "Followers see all your workouts" : "Followers see workouts since you turned on Friends", on: me.shareOlder },
  ] as const;
  return (
    <ul className="divide-y divide-hairline">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{r.label}</p>
            <p className="text-xs text-zinc-500">{r.hint}</p>
          </div>
          <button type="button" role="switch" aria-checked={r.on} aria-label={r.label} disabled={busy} onClick={() => run(() => setFriendsAction({ [r.key]: !r.on }))}
            className={`relative h-6 w-10 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50 ${r.on ? "bg-teal-600" : "bg-zinc-400 dark:bg-zinc-600"}`}>
            <span aria-hidden="true" className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform duration-150 motion-reduce:transition-none ${r.on ? "translate-x-4" : ""}`} />
          </button>
        </li>
      ))}
      {failed}
    </ul>
  );
}
