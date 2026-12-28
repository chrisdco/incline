"use client";

import { useState, useTransition } from "react";

import { Mascot } from "@/components/mascot";
import { selectCls } from "@/components/usage-requests";
import { cancelInviteAction, sendInviteAction } from "@/lib/people-actions";
import type { Invite, InviteStatus, ProfileOption } from "../../../src/contracts/access/invites";

const STATUS: Record<InviteStatus, string> = { pending: "Waiting", accepted: "Joined", revoked: "Cancelled", expired: "Expired" };
const btn =
  "min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" });

/** Invite someone with a starting profile, then share the link or cancel it. */
export default function Invites({ invites, profiles }: { invites: Invite[]; profiles: ProfileOption[] }) {
  const [email, setEmail] = useState("");
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [sent, setSent] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const note = profiles.find((p) => p.id === profileId)?.note;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(null);
    start(async () => {
      const res = await sendInviteAction(email, profileId);
      if (!res.ok) return setError(res.error);
      setSent(res.invite);
      setEmail("");
    });
  };

  return (
    <>
      <form onSubmit={send} className="rounded-2xl border border-hairline p-4">
        <h2 className="text-sm font-semibold">Invite someone</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-xs font-medium text-zinc-500">
            Email
            <input
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-9 rounded-xl border border-hairline bg-transparent px-3 text-sm font-normal text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-500">
            Profile
            <select value={profileId} onChange={(e) => setProfileId(e.target.value)} className={`${selectCls} h-9 text-foreground`}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={pending || !profileId}
            className="h-9 rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50"
          >
            {pending ? "Sending…" : "Send invite"}
          </button>
        </div>
        {note ? <p className="mt-2 text-xs text-zinc-500">{note}</p> : null}
        <div role="status" aria-live="polite" className="text-sm">
          {error ? <p className="mt-3 text-danger-text">{error}</p> : null}
          {sent ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="min-w-0 break-words">Invite emailed to {sent.email}.</p>
              {sent.url ? <CopyLink url={sent.url} email={sent.email} /> : null}
            </div>
          ) : null}
        </div>
      </form>

      <section className="rounded-2xl border border-hairline p-4" aria-labelledby="invites-title">
        <h2 id="invites-title" className="text-sm font-semibold">
          Invites
        </h2>
        {invites.length ? (
          <ul className="mt-2 divide-y divide-hairline">
            {invites.map((i) => (
              <Row key={i.id} invite={i} profile={i.profileId ? names.get(i.profileId) : undefined} />
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 py-6">
            <Mascot mood="idle" size={28} />
            <p className="text-sm text-zinc-500">No invites yet. Send the first one above.</p>
          </div>
        )}
      </section>
    </>
  );
}

function Row({ invite, profile }: { invite: Invite; profile?: string }) {
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const cancel = () =>
    start(async () => {
      const res = await cancelInviteAction(invite.id);
      setFailed(!res.ok);
      setAsking(false);
    });
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium break-all">{invite.email}</p>
        <p className="text-xs text-zinc-500">
          {STATUS[invite.status]}, sent {day.format(invite.createdAt)}
          {profile ? `, ${profile}` : ""}
        </p>
        {failed ? (
          <p role="alert" className="text-xs text-danger-text">
            Couldn&apos;t cancel it. Try again.
          </p>
        ) : null}
      </div>
      {invite.status === "pending" ? (
        <div className="flex flex-wrap gap-2">
          {asking ? (
            <>
              <button type="button" className={`${btn} text-danger-text`} disabled={pending} onClick={cancel}>
                {pending ? "Cancelling…" : "Cancel the invite"}
              </button>
              <button type="button" className={btn} disabled={pending} onClick={() => setAsking(false)}>
                Keep it
              </button>
            </>
          ) : (
            <>
              {invite.url ? <CopyLink url={invite.url} email={invite.email} /> : null}
              <button type="button" className={btn} onClick={() => setAsking(true)} aria-label={`Cancel invite for ${invite.email}`}>
                Cancel
              </button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

function CopyLink({ url, email }: { url: string; email: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <button type="button" className={btn} onClick={() => void copy()} aria-label={`Copy invite link for ${email}`}>
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy link"}</span>
    </button>
  );
}
