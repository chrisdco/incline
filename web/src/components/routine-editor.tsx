"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { ExercisePicker, FIELD, NumberField } from "@/components/routine-fields";
import { deleteRoutineAction, saveRoutineAction } from "@/lib/routine-actions";
import type { RoutineExerciseRef } from "../../../src/contracts/templates/routine-form";
import { estimateRoutineMinutes } from "../../../src/contracts/mcp/tools";

export interface EditorRow {
  /** Stable React key; also the synced row id for existing rows. */
  key: string;
  id: string | null;
  ref: RoutineExerciseRef;
  name: string;
  muscle: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  warmupSets: number;
  notes: string;
  supersetGroup: number | null;
}

export interface EditorInitial {
  id: string | null;
  name: string;
  description: string;
  rows: EditorRow[];
}

const ICON_BTN =
  "flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-30";

/** The fields that are saved (display-only name/muscle and the React key are not). */
const toFormRow = (r: EditorRow) => ({
  id: r.id,
  ref: r.ref,
  sets: r.sets,
  repsMin: r.repsMin,
  repsMax: r.repsMax,
  restSeconds: r.restSeconds,
  warmupSets: r.warmupSets,
  notes: r.notes,
  supersetGroup: r.supersetGroup,
});

const snapshot = (name: string, description: string, rows: EditorRow[]) =>
  JSON.stringify([name.trim(), description.trim(), rows.map(toFormRow)]);

/**
 * Routine editor (web): name, exercises in order, sets / reps / rest /
 * warm-ups / notes per row. Saves the whole routine at once; leaving with
 * unsaved changes asks first (no silent loss).
 */
export function RoutineEditor({ initial }: { initial: EditorInitial }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [rows, setRows] = useState<EditorRow[]>(initial.rows);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, startSave] = useTransition();
  const [baseline, setBaseline] = useState(() => snapshot(initial.name, initial.description, initial.rows));
  const dirty = snapshot(name, description, rows) !== baseline;
  const minutes = estimateRoutineMinutes(rows);
  const formRef = useRef<HTMLFormElement>(null);

  useUnsavedGuard(dirty, "Discard your unsaved changes to this routine?");

  const update = (key: string, patch: Partial<EditorRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) =>
    setRows((rs) => {
      const next = [...rs];
      const [row] = next.splice(index, 1);
      next.splice(index + by, 0, row);
      return next;
    });

  const save = () => {
    setError(null);
    startSave(async () => {
      const result = await saveRoutineAction(initial.id, { name, description, rows: rows.map(toFormRow) }).catch(() => ({
        ok: false as const,
        error: "Couldn't reach Incline. Your edits are still here; try again.",
      }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBaseline(snapshot(name, description, rows));
      // Replace, not push: Back after saving goes to where you came from, not the editor.
      router.replace(`/routines/${result.id}`);
    });
  };

  const remove = () => {
    if (!initial.id) return;
    startSave(async () => {
      const result = await deleteRoutineAction(initial.id!).catch(() => ({ ok: false as const, error: "Couldn't reach Incline. Try again." }));
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
        return;
      }
      setBaseline(snapshot(name, description, rows));
      router.replace("/routines");
    });
  };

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
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={cn(FIELD, "text-lg font-semibold")} placeholder="e.g. Push A…" autoComplete="off" name="routine-name" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-zinc-500">Description (optional)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={280} rows={2} className={cn(FIELD, "resize-y")} />
        </label>
      </div>

      <section aria-labelledby="exercises-title">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="exercises-title" className="text-base font-semibold tracking-tight">
            Exercises ({rows.length})
          </h2>
          <p className="text-xs text-zinc-500 tabular-nums">{minutes > 0 ? `~${minutes} min` : ""}</p>
        </div>
        {rows.length === 0 ? <p className="mb-3 text-sm text-zinc-500">No exercises yet. Add the first one below.</p> : null}
        <ol className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={r.key} className="rounded-2xl border border-hairline bg-surface-1 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    <span className="mr-2 text-zinc-500 tabular-nums">{i + 1}</span>
                    {r.name}
                  </p>
                  <p className="text-xs text-zinc-500 capitalize">
                    {r.muscle.replace(/_/g, " ")}
                    {r.supersetGroup != null ? " · in a superset" : ""}
                  </p>
                </div>
                <div className="flex shrink-0">
                  <button type="button" className={ICON_BTN} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r.name} up`}>
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className={ICON_BTN} onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move ${r.name} down`}>
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className={ICON_BTN} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.name}`}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2 text-sm">
                <NumberField label="Warm-up" value={r.warmupSets} min={0} max={5} onChange={(v) => update(r.key, { warmupSets: v })} rowName={r.name} />
                <NumberField label="Sets" value={r.sets} min={1} max={10} onChange={(v) => update(r.key, { sets: v })} rowName={r.name} />
                <div className="flex items-end gap-1">
                  <NumberField label="Reps" value={r.repsMin} min={1} max={100} onChange={(v) => update(r.key, { repsMin: v })} rowName={r.name} />
                  <span className="pb-2 text-zinc-500">–</span>
                  <NumberField label="Max reps" hideLabel value={r.repsMax} min={1} max={100} onChange={(v) => update(r.key, { repsMax: v })} rowName={r.name} />
                </div>
                <NumberField label="Rest (s)" value={r.restSeconds} min={0} max={600} step={15} onChange={(v) => update(r.key, { restSeconds: v })} rowName={r.name} />
                <label className="flex min-w-40 flex-1 flex-col gap-1">
                  <span className="text-xs text-zinc-500">Notes</span>
                  <input value={r.notes} onChange={(e) => update(r.key, { notes: e.target.value })} maxLength={200} className={FIELD} aria-label={`Notes for ${r.name}`} />
                </label>
              </div>
            </li>
          ))}
        </ol>
        <ExercisePicker
          onPick={(ex) =>
            setRows((rs) => [
              ...rs,
              {
                key: `new-${crypto.randomUUID()}`,
                id: null,
                ref: ex.ref,
                name: ex.name,
                muscle: ex.muscle,
                sets: 3,
                repsMin: 8,
                repsMax: 12,
                restSeconds: 90,
                warmupSets: 0,
                notes: "",
                supersetGroup: null,
              },
            ])
          }
          disabled={rows.length >= 30}
        />
      </section>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-background/95 px-4 py-3 backdrop-blur md:mx-0 md:rounded-2xl md:border">
        <div className="flex items-center gap-2">
          {initial.id ? (
            confirmDelete ? (
              <>
                <span className="text-sm">Delete this routine on all your devices?</span>
                <button type="button" onClick={remove} disabled={saving} className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg px-3 py-1.5 text-sm text-zinc-500 hover:text-foreground">
                  Keep
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-zinc-500 hover:text-rose-600">
                <Trash2 size={15} aria-hidden="true" /> Delete routine
              </button>
            )
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <p className="hidden text-xs text-zinc-500 sm:block" aria-live="polite">
            {saving ? "Saving…" : dirty ? "Unsaved changes" : "No changes"}
          </p>
          <Link href={initial.id ? `/routines/${initial.id}` : "/routines"} className="rounded-lg px-3 py-2 text-sm text-zinc-500 hover:text-foreground">
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving || (!dirty && initial.id !== null) || !name.trim()}
            aria-keyshortcuts="Control+S Meta+S"
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white outline-none hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300"
          >
            {saving ? "Saving…" : initial.id ? "Save" : "Create routine"}
          </button>
        </div>
      </div>
      <p className="-mt-3 text-xs text-zinc-500">Changes reach your phone on its next sync. Ctrl+S saves.</p>
    </form>
  );
}
