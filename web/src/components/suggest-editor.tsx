"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";

import { CHANGED, ExercisePicker, FIELD, NumberField } from "@/components/routine-fields";
import { ROWS } from "@/components/ui";
import { cn } from "@/lib/cn";
import { suggestChangesAction } from "@/lib/coach-actions";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { refKey, toUnit, unitLabel, KG_PER_LB } from "../../../src/contracts/mcp/tools";
import { draftLines, MAX_KG, MAX_REASON, type CoachRoutine, type SuggestedRow } from "../../../src/contracts/people/suggestions";
import { MAX_TEMPLATE_ROWS } from "../../../src/contracts/templates/template-edit";

type Row = SuggestedRow & { out: boolean };

/**
 * A coach's changes to someone's routine (docs/design/coaching.html, 14): what
 * differs stands out, and is listed as they will read it. Nothing changes until they say so.
 */
export function SuggestEditor({ person, routine }: { person: string; routine: CoachRoutine }) {
  const router = useRouter();
  const before = useMemo(() => routine.rows.map(({ id, ref, name, make, sets, repsMin, repsMax, restSeconds, warmupSets, notes }): SuggestedRow => ({ id, ref, name, make, sets, repsMin, repsMax, restSeconds, warmupSets, notes, kg: null })), [routine.rows]);
  const was = new Map(routine.rows.map((r) => [r.id, r]));
  const [rows, setRows] = useState<Row[]>(() => before.map((r) => ({ ...r, out: false })));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [sending, start] = useTransition();
  const whyId = useId();

  const first = routine.person.split(/\s+/)[0]!;
  const after = rows.filter((r) => !r.out).map(({ out: _, ...r }) => r);
  const lines = draftLines(before, after, routine.unit, (id) => was.get(id)?.last?.kg ?? null);
  const backwards = after.find((r) => r.repsMin > r.repsMax);
  const problem = !after.length ? "Leave at least one exercise in." : backwards ? `${backwards.name}: the first number of reps is higher than the second.` : null;
  useUnsavedGuard(!sent && (lines.length > 0 || reason.trim() !== ""), `Leave without sending your changes to ${first}?`);

  const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const send = () => {
    setError(null);
    start(async () => {
      const failed = await suggestChangesAction(person, routine.id, { reason, before, after }).catch(() => "Couldn't reach Incline. Your changes are still here; try again.");
      if (failed) return setError(failed);
      setSent(true);
      router.replace(`/coaching/${person}`);
    });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending) send();
      }}
      className="mt-5 grid items-start gap-8 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
    >
      <div className="min-w-0">
        <ul className={ROWS}>
          {rows.map((r) => {
            const old = was.get(r.id);
            return (
              <li key={r.id} className="flex flex-wrap items-end gap-x-4 gap-y-2 py-3">
                <div className="min-w-40 flex-1 self-center">
                  <p className={cn("text-sm font-medium break-words", r.out && "text-zinc-500 line-through")}>{r.name}</p>
                  <p className={cn("text-xs", old ? "text-zinc-500 tabular-nums" : "font-medium text-teal-700 dark:text-teal-300")}>
                    {!old ? "New" : old.last ? `last ${toUnit(old.last.kg, routine.unit)} ${unitLabel(routine.unit)} × ${old.last.reps}` : ""}
                  </p>
                </div>
                {r.out ? (
                  <button type="button" onClick={() => update(r.id, { out: false })} className="min-h-9 rounded-lg px-2 text-sm font-medium text-teal-700 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600 dark:text-teal-300">
                    Put back
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={`Take ${r.name} out`}
                      onClick={() => (old ? update(r.id, { out: true }) : setRows((rs) => rs.filter((x) => x.id !== r.id)))}
                      className="flex h-9 w-9 self-center sm:order-3 items-center justify-center rounded-lg text-zinc-500 hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                    <div className="flex basis-full items-end gap-3 sm:order-2 sm:basis-auto">
                      <NumberField label="Sets" value={r.sets} min={1} max={10} onChange={(sets) => update(r.id, { sets })} rowName={r.name} changed={!!old && old.sets !== r.sets} />
                      <div className="flex items-end gap-1">
                        <NumberField label="Reps" value={r.repsMin} min={1} max={100} onChange={(repsMin) => update(r.id, { repsMin })} rowName={r.name} changed={!!old && old.repsMin !== r.repsMin} />
                        <span className="pb-2 text-zinc-500">–</span>
                        <NumberField label="Max reps" hideLabel value={r.repsMax} min={1} max={100} onChange={(repsMax) => update(r.id, { repsMax })} rowName={r.name} changed={!!old && old.repsMax !== r.repsMax} />
                      </div>
                      <WeightField row={r} unit={routine.unit} onChange={(kg) => update(r.id, { kg })} />
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <ExercisePicker
          disabled={rows.length >= MAX_TEMPLATE_ROWS}
          onPick={(ex) => setRows((rs) => [...rs, { id: crypto.randomUUID(), ref: refKey(ex.ref), name: ex.name, make: null, sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90, warmupSets: 0, notes: "", kg: null, out: false }])}
        />
      </div>

      <section aria-labelledby={`${whyId}-sees`} className="min-w-0 rounded-2xl border border-hairline bg-surface-1 p-4 lg:sticky lg:top-6">
        <h2 id={`${whyId}-sees`} className="text-base font-semibold tracking-tight">
          What {first} sees
        </h2>
        {lines.length ? (
          <ul className={cn(ROWS, "mt-2")}>
            {lines.map((l) => (
              <li key={l.key} className="flex items-baseline justify-between gap-4 py-2.5">
                <span className="min-w-0 text-sm font-medium break-words">{l.name}</span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block text-sm font-medium">{l.to}</span>
                  <span className="block text-xs text-zinc-500">{l.was}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-zinc-500">Nothing yet. Change a number, or add an exercise.</p>
        )}
        <label htmlFor={whyId} className="mt-3 mb-1.5 block text-sm font-medium">
          Why
        </label>
        <textarea id={whyId} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={MAX_REASON} rows={3} required placeholder={`${first} reads this first`} className={cn(FIELD, "w-full resize-y")} />
        {error || problem ? (
          <p role="alert" className="mt-2 text-sm text-danger-text">
            {error ?? problem}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={sending || !lines.length || !!problem || !reason.trim()}
          className="mt-3 min-h-11 w-full rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-50 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300"
        >
          {sending ? "Sending…" : lines.length ? `Send ${lines.length} change${lines.length === 1 ? "" : "s"}` : "Send"}
        </button>
        <p className="mt-2 text-xs text-zinc-500">
          {first} decides on each change. A weight counts for the next workout, then Incline takes over again.
          {routine.waiting ? ` This replaces the suggestion ${first} hasn't opened yet.` : ""}
        </p>
      </section>
    </form>
  );
}

/** Empty means Incline decides, as it does now. */
function WeightField({ row, unit, onChange }: { row: SuggestedRow; unit: CoachRoutine["unit"]; onChange: (kg: number | null) => void }) {
  const [text, setText] = useState("");
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-zinc-500">Next weight ({unitLabel(unit)})</span>
      <input
        value={text}
        inputMode="decimal"
        autoComplete="off"
        placeholder="Incline decides"
        aria-label={`Next weight for ${row.name}, in ${unitLabel(unit)}`}
        onChange={(e) => {
          const next = e.target.value;
          if (!/^\d{0,4}([.,]\d{0,2})?$/.test(next)) return;
          const n = Number(next.replace(",", ".")) * (unit === "imperial" ? KG_PER_LB : 1);
          if (n > MAX_KG) return;
          setText(next);
          onChange(n > 0 ? n : null);
        }}
        className={cn(FIELD, "w-30 tabular-nums", row.kg !== null && CHANGED)}
      />
    </label>
  );
}
