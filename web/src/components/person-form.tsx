"use client";

import { useState, useTransition } from "react";

import { selectCls } from "@/components/usage-requests";
import { savePersonAction } from "@/lib/people-actions";
import { profileDefaults, type FeatureKey } from "../../../src/contracts/access/features";
import type { ProfileOption } from "../../../src/contracts/access/invites";
import { SWITCHABLE, type Person, type PersonEdit } from "../../../src/contracts/access/people";

type Choice = "default" | "on" | "off";

const same = (a: FeatureKey[], b: FeatureKey[]) => a.length === b.length && a.every((k) => b.includes(k));

/** One person's access: their profile, single switches on top, and pause. */
export function PersonForm({ person, profiles, switchedOff }: { person: Person; profiles: ProfileOption[]; switchedOff: FeatureKey[] }) {
  const [profileId, setProfileId] = useState(person.profileId ?? "");
  const [choices, setChoices] = useState<Partial<Record<FeatureKey, Choice>>>(() =>
    Object.fromEntries([...person.on.map((k) => [k, "on"]), ...person.off.map((k) => [k, "off"])]),
  );
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const profile = profiles.find((p) => p.id === profileId) ?? null;
  const defaults = profileDefaults(profile, person.ownTier);
  const keys = (c: Choice) => SWITCHABLE.map((s) => s.key).filter((k) => choices[k] === c);
  const edit: PersonEdit = { profileId: profileId || null, status: person.status, on: keys("on"), off: keys("off") };
  const dirty = edit.profileId !== person.profileId || !same(edit.on, person.on) || !same(edit.off, person.off);
  const paused = person.status === "suspended";

  const save = (change: PersonEdit, done: string) =>
    start(async () => {
      const res = await savePersonAction(person.id, change);
      setAsking(false);
      setNote(res.ok ? { ok: true, text: done } : { ok: false, text: res.error });
    });
  // Pausing never carries unsaved edits along: it sends what is stored.
  const setStatus = (status: PersonEdit["status"]) => save({ profileId: person.profileId, status, on: person.on, off: person.off }, "");

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(edit, "Saved. Their phone follows the next time they open the app.");
        }}
        className="rounded-2xl border border-hairline p-4"
      >
        <h2 className="text-sm font-semibold">What they can use</h2>
        <label className="mt-3 flex flex-col gap-1 text-xs font-medium text-zinc-500">
          Profile
          <select value={profileId} onChange={(e) => setProfileId(e.target.value)} className={`${selectCls} h-9 self-start text-foreground`}>
            <option value="">No profile</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <ul className="mt-3 divide-y divide-hairline">
          {SWITCHABLE.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-zinc-500">{switchedOff.includes(s.key) ? "Off for everyone right now" : s.hint}</p>
              </div>
              <select
                aria-label={s.label}
                value={choices[s.key] ?? "default"}
                onChange={(e) => setChoices({ ...choices, [s.key]: e.target.value as Choice })}
                className={`${selectCls} shrink-0`}
              >
                <option value="default">{`${profile ? "As profile" : "Default"} (${defaults.includes(s.key) ? "on" : "off"})`}</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending || !dirty}
            className="h-9 rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save"}
          </button>
          <p role="status" aria-live="polite" className={`text-sm ${note && !note.ok ? "text-danger-text" : "text-zinc-500"}`}>
            {note && !note.ok ? note.text : dirty && !pending ? "Not saved yet." : note?.text}
          </p>
        </div>
      </form>

      <section className="rounded-2xl border border-hairline p-4">
        <h2 className="text-sm font-semibold">{paused ? "Access is paused" : "Pause access"}</h2>
        <p className="mt-0.5 text-sm text-zinc-500">
          {paused ? "AI and connected apps are off. They can still log, and nothing was deleted." : "Turns off AI and connected apps. They can still log, and nothing is deleted."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {paused ? (
            <Plain disabled={pending} onClick={() => setStatus("active")}>
              Turn access back on
            </Plain>
          ) : asking ? (
            <>
              <Plain danger disabled={pending} onClick={() => setStatus("suspended")}>
                Pause access
              </Plain>
              <Plain disabled={pending} onClick={() => setAsking(false)}>
                Keep it on
              </Plain>
            </>
          ) : (
            <Plain disabled={pending} onClick={() => setAsking(true)}>
              Pause…
            </Plain>
          )}
        </div>
      </section>
    </>
  );
}

function Plain({ danger, disabled, onClick, children }: { danger?: boolean; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 ${danger ? "text-danger-text" : ""}`}
    >
      {children}
    </button>
  );
}
