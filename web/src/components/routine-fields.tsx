"use client";

import { Plus, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { searchPickerExercisesAction, type PickerExercise } from "@/lib/routine-actions";

/** The number fields and the exercise search of a routine, for its editor and a coach's. */
export const FIELD =
  "rounded-lg border border-hairline bg-surface-1 px-2.5 py-1.5 text-sm outline-none focus-visible:border-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600/30";
const NUM = cn(FIELD, "w-16 text-center tabular-nums");
export const CHANGED = "border-teal-600 font-semibold text-teal-700 dark:border-teal-400 dark:text-teal-300";

export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  rowName,
  hideLabel = false,
  changed = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  rowName: string;
  hideLabel?: boolean;
  /** Stands out: a value that differs from what was there. */
  changed?: boolean;
}) {
  // The field keeps what's typed (it may be empty or out of range mid-edit);
  // in-range numbers apply at once, anything else is clamped on blur.
  const [text, setText] = useState(String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(String(value));
  }
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  return (
    <label className="flex flex-col gap-1">
      <span className={cn("text-xs text-zinc-500", hideLabel && "sr-only")}>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n));
        }}
        onBlur={() => {
          const n = Number(text);
          const next = text.trim() === "" || !Number.isFinite(n) ? value : clamp(n);
          setText(String(next));
          if (next !== value) onChange(next);
        }}
        aria-label={`${label} for ${rowName}`}
        className={cn(NUM, changed && CHANGED)}
      />
    </label>
  );
}

export function ExercisePicker({ onPick, disabled }: { onPick: (ex: PickerExercise) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickerExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const listId = useId();

  useEffect(() => {
    const q = query.trim();
    const mine = ++seq.current;
    if (!q) {
      const t = setTimeout(() => setResults([]), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const rows = await searchPickerExercisesAction(q);
        if (mine === seq.current) setResults(rows);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  const shown = useMemo(() => (query.trim() ? results : []), [query, results]);

  return (
    <div className="mt-3 rounded-2xl border border-dashed border-hairline p-3">
      <label className="flex items-center gap-2">
        <Plus size={16} className="text-zinc-500" aria-hidden="true" />
        <span className="sr-only">Add an exercise</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (shown[0]) {
                onPick(shown[0]);
                setQuery("");
              }
            }
          }}
          disabled={disabled}
          placeholder={disabled ? "A routine holds up to 30 exercises" : "Add an exercise: search by name, muscle or equipment…"}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
          aria-controls={listId}
          autoComplete="off"
        />
        {loading ? <Search size={14} className="animate-pulse text-zinc-500 motion-reduce:animate-none" aria-hidden="true" /> : null}
      </label>
      {shown.length > 0 ? (
        <ul id={listId} className="mt-2 flex max-h-72 flex-col overflow-y-auto" aria-label="Matching exercises">
          {shown.map((ex) => (
            <li key={ex.ref.refType === "custom" ? ex.ref.userExerciseId : ex.ref.externalId}>
              <button
                type="button"
                onClick={() => {
                  onPick(ex);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none hover:bg-surface-2 focus-visible:bg-surface-2"
              >
                <span className="min-w-0 truncate">{ex.name}</span>
                <span className="shrink-0 text-xs text-zinc-500 capitalize">
                  {ex.ref.refType === "custom" ? "yours · " : ""}
                  {ex.muscle.replace(/_/g, " ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : query.trim() && !loading ? (
        <p className="mt-2 px-2 text-sm text-zinc-500">No matches. Custom exercises are made in the app.</p>
      ) : null}
    </div>
  );
}
