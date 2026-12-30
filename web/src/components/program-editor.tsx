"use client";

import { useRouter } from "next/navigation";
import { Copy, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { okToLeave, setUnsaved } from "@/lib/unsaved";
import { deleteProgramAction, saveProgramAction } from "@/lib/program-actions";
import { MAX_SLOTS_PER_DAY, PROGRAM_WEEKS, type ProgramSlotRef } from "../../../src/contracts/plans/program-form";

export interface ProgramEditorSlot {
  /** Stable React key; also the synced row id for existing slots. */
  key: string;
  id: string | null;
  week: number;
  day: number;
  ref: ProgramSlotRef;
  name: string;
}

export interface ProgramEditorInitial {
  id: string | null;
  name: string;
  description: string;
  weeks: number;
  slots: ProgramEditorSlot[];
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FIELD =
  "rounded-lg border border-hairline bg-surface-1 px-2.5 py-1.5 text-sm outline-none focus-visible:border-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600/30";

const toFormSlot = (s: ProgramEditorSlot) => ({ id: s.id, week: s.week, day: s.day, ref: s.ref });
const snapshot = (name: string, description: string, weeks: number, slots: ProgramEditorSlot[]) =>
  JSON.stringify([name.trim(), description.trim(), weeks, slots.filter((s) => s.week <= weeks).map(toFormSlot)]);
const sameRef = (a: ProgramSlotRef, b: ProgramSlotRef) => JSON.stringify(a) === JSON.stringify(b);

let keySeq = 0;
const newKey = () => `new-${++keySeq}`;

/**
 * Program editor (web): name, length and the week x day grid of routines.
 * Saves the whole program at once; leaving with unsaved changes asks first
 * (no silent loss). Bundled (seed) slots from the app can stay or go, not be
 * picked here.
 */
export function ProgramEditor({ initial, routines }: { initial: ProgramEditorInitial; routines: { id: string; name: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [weeks, setWeeks] = useState(initial.weeks);
  const [slots, setSlots] = useState<ProgramEditorSlot[]>(initial.slots);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, startSave] = useTransition();
  const [baseline, setBaseline] = useState(() => snapshot(initial.name, initial.description, initial.weeks, initial.slots));
  const dirty = snapshot(name, description, weeks, slots) !== baseline;
  const formRef = useRef<HTMLFormElement>(null);
  const dropped = slots.filter((s) => s.week > weeks).length;
  const routineName = new Map(routines.map((r) => [r.id, r.name]));

  // No silent loss: browser close/reload and in-app links both ask first (the command palette asks through lib/unsaved).
  useEffect(() => {
    if (!dirty) return;
    setUnsaved("Discard your unsaved changes to this plan?");
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank" || e.defaultPrevented) return;
      if (!okToLeave()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      setUnsaved(null);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  // Ctrl/⌘+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const add = (week: number, day: number, routineId: string) => {
    const label = routineName.get(routineId);
    if (!label) return;
    setSlots((ss) => [...ss, { key: newKey(), id: null, week, day, ref: { refType: "custom", userTemplateId: routineId }, name: label }]);
  };
  const remove = (key: string) => setSlots((ss) => ss.filter((s) => s.key !== key));

  /** Week 1 repeated into every other week (replacing them). Matching slots keep their ids, so the phone updates rather than re-creates. */
  const repeatWeekOne = () =>
    setSlots((ss) => {
      const first = ss.filter((s) => s.week === 1);
      const later = ss.filter((s) => s.week > 1);
      const copies = Array.from({ length: weeks - 1 }, (_, i) => first.map((s) => ({ ...s, key: newKey(), id: null as string | null, week: i + 2 }))).flat();
      const reused = copies.map((c) => {
        const i = later.findIndex((l) => l.week === c.week && l.day === c.day && sameRef(l.ref, c.ref));
        if (i < 0) return c;
        const [hit] = later.splice(i, 1);
        return { ...c, id: hit.id, key: hit.key };
      });
      return [...first, ...reused];
    });

  const save = () => {
    setError(null);
    startSave(async () => {
      const result = await saveProgramAction(initial.id, { name, description, weeks, slots: slots.map(toFormSlot) }).catch(() => ({
        ok: false as const,
        error: "Couldn't reach Incline. Your edits are still here; try again.",
      }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBaseline(snapshot(name, description, weeks, slots));
      // Replace, not push: Back after saving goes to where you came from, not the editor.
      router.replace(`/programs/${result.id}`);
    });
  };

  const del = () => {
    if (!initial.id) return;
    const id = initial.id;
    startSave(async () => {
      const result = await deleteProgramAction(id).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
        return;
      }
      setBaseline(snapshot(name, description, weeks, slots));
      router.replace("/programs");
    });
  };

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) save();
      }}
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-zinc-500">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            className={cn(FIELD, "text-lg font-semibold")}
            placeholder="e.g. 8-week strength…"
            autoComplete="off"
            name="program-name"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-zinc-500">Description (optional)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} rows={2} className={cn(FIELD, "resize-y")} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-zinc-500">Weeks</span>
            <input
              type="number"
              inputMode="numeric"
              min={PROGRAM_WEEKS[0]}
              max={PROGRAM_WEEKS[1]}
              value={weeks}
              onChange={(e) => setWeeks(Math.min(PROGRAM_WEEKS[1], Math.max(PROGRAM_WEEKS[0], Math.round(Number(e.target.value) || 1))))}
              className={cn(FIELD, "w-20 text-center tabular-nums")}
              name="program-weeks"
            />
          </label>
          {weeks > 1 ? (
            <button
              type="button"
              onClick={repeatWeekOne}
              className="flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-1.5 text-sm hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <Copy size={15} aria-hidden="true" /> Repeat week 1 in every week
            </button>
          ) : null}
        </div>
        {dropped > 0 ? (
          <p className="text-sm text-amber-700 dark:text-amber-400" role="status">
            {dropped} {dropped === 1 ? "workout is" : "workouts are"} past week {weeks} and will be removed when you save.
          </p>
        ) : null}
      </div>

      {routines.length === 0 ? <p className="text-sm text-zinc-500">You have no routines yet. Make one under Routines, then add it to days here.</p> : null}

      {Array.from({ length: weeks }, (_, i) => i + 1).map((week) => (
        <section key={week} aria-labelledby={`week-${week}`}>
          <h2 id={`week-${week}`} className="mb-2 text-base font-semibold tracking-tight">
            Week {week}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
            {DAYS.map((label, d) => {
              const day = d + 1;
              const here = slots.filter((s) => s.week === week && s.day === day);
              return (
                <div key={day} className="flex min-h-24 flex-col gap-1.5 rounded-xl border border-hairline bg-surface-1 p-2">
                  <p className="text-xs font-semibold text-zinc-500">{label}</p>
                  {here.length === 0 ? <p className="text-xs text-zinc-400">Rest</p> : null}
                  {here.map((s) => (
                    <div key={s.key} className="flex items-start justify-between gap-1 rounded-lg bg-surface-2 px-2 py-1">
                      <span className="min-w-0 text-xs font-medium break-words">{s.name}</span>
                      <button
                        type="button"
                        onClick={() => remove(s.key)}
                        aria-label={`Remove ${s.name} from week ${week} ${label}`}
                        className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {routines.length > 0 && here.length < MAX_SLOTS_PER_DAY ? (
                    <select
                      value=""
                      onChange={(e) => add(week, day, e.target.value)}
                      aria-label={`Add a routine to week ${week} ${label}`}
                      className="mt-auto w-full rounded-lg border border-dashed border-hairline bg-transparent px-1.5 py-1 text-xs text-zinc-500 outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <option value="">+ Add</option>
                      {routines.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-hairline bg-background/90 px-4 py-3 backdrop-blur md:mx-0 md:px-0">
        <button
          type="submit"
          disabled={saving || !dirty || !name.trim()}
          className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
        >
          {saving ? "Saving…" : initial.id ? "Save" : "Create plan"}
        </button>
        <span className="text-xs text-zinc-500">{dirty ? "Unsaved changes · Ctrl+S" : "Syncs to your phone"}</span>
        {initial.id ? (
          confirmDelete ? (
            <span className="ml-auto flex items-center gap-2 text-sm">
              Delete this program?
              <button type="button" onClick={del} disabled={saving} className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-600">
                Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg px-3 py-1.5 hover:bg-surface-2">
                Keep
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600 dark:text-red-400 dark:hover:bg-red-950"
            >
              <Trash2 size={15} aria-hidden="true" /> Delete
            </button>
          )
        ) : null}
      </div>
    </form>
  );
}
