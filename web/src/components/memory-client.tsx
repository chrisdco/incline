"use client";

import { useState, useTransition } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";

import type { MemoryKind } from "../../../src/contracts/ai/chat";
import { MEMORY_KIND_LABEL, MEMORY_KINDS, MEMORY_TEXT_MAX } from "../../../src/contracts/ai/memory";
import {
  addMemoryFactAction,
  forgetMemoryFactsAction,
  restoreMemoryFactsAction,
  updateMemoryFactAction,
  type MemoryActionResult,
  type WebMemoryFact,
} from "@/lib/memory-actions";
import { Card, EmptyState, SectionTitle } from "@/components/ui";
import { cn } from "@/lib/cn";

type Draft = { id: string | null; kind: MemoryKind; text: string };
type Notice = { text: string; tone: "ok" | "error"; undo?: string[] };

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
    on ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200" : "border-hairline hover:bg-surface-2",
  );
const iconButton =
  "inline-flex size-9 items-center justify-center rounded-lg text-zinc-500 outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";
const button =
  "rounded-xl px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

/**
 * Same list as the app's AI → What Incline knows: suggestions wait for a
 * confirm, confirmed facts grouped by kind; add, edit, delete with Undo,
 * clear all. Every change syncs to the phone and to Claude.
 */
export function MemoryClient({ facts }: { facts: WebMemoryFact[] }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();

  const suggested = facts.filter((f) => f.status === "suggested");
  const groups = MEMORY_KINDS.map((k) => ({ kind: k, items: facts.filter((f) => f.status === "confirmed" && f.kind === k) })).filter(
    (g) => g.items.length > 0,
  );

  const run = (fn: () => Promise<MemoryActionResult>, onOk?: (r: MemoryActionResult) => Notice | null) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setNotice({ text: r.error, tone: "error" });
      else setNotice(onOk?.(r) ?? (r.message ? { text: r.message, tone: "ok" } : null));
    });

  const forget = (ids: string[], text: string) =>
    run(() => forgetMemoryFactsAction(ids), () => ({ text, tone: "ok", undo: ids }));

  const save = () => {
    if (!draft || !draft.text.trim()) return;
    const d = draft;
    run(
      () => (d.id ? updateMemoryFactAction(d.id, { text: d.text, kind: d.kind }) : addMemoryFactAction({ kind: d.kind, text: d.text })),
      (r) => {
        setDraft(null);
        return r.ok && r.message ? { text: r.message, tone: "ok" } : { text: d.id ? "Saved." : "Remembered.", tone: "ok" };
      },
    );
  };

  const clearAll = () => {
    if (!window.confirm("Clear everything Incline remembers? Ask and Claude stop using these facts. You can undo right after.")) return;
    const ids = facts.map((f) => f.id);
    forget(ids, `Cleared ${ids.length} ${ids.length === 1 ? "fact" : "facts"}.`);
  };

  return (
    <>
      <div aria-live="polite" className={cn("flex items-center gap-3 text-sm", !notice && "sr-only")}>
        <span className={notice?.tone === "error" ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
          {notice?.text ?? ""}
        </span>
        {notice?.undo ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const ids = notice.undo!;
              run(() => restoreMemoryFactsAction(ids), () => ({ text: "Restored.", tone: "ok" }));
            }}
            className="font-medium underline underline-offset-4 outline-none hover:text-teal-600 focus-visible:ring-2 focus-visible:ring-teal-600">
            Undo
          </button>
        ) : null}
      </div>

      {suggested.length > 0 ? (
        <Card>
          <SectionTitle>Suggested</SectionTitle>
          <p className="-mt-1 mb-2 text-sm text-zinc-500">Not used until you confirm.</p>
          <ul className="divide-y divide-hairline">
            {suggested.map((f) =>
              draft?.id === f.id ? (
                <li key={f.id} className="py-3">
                  <Editor draft={draft} setDraft={setDraft} onSave={save} pending={pending} />
                </li>
              ) : (
                <li key={f.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{f.text}</p>
                    <p className="text-xs text-zinc-500">{MEMORY_KIND_LABEL[f.kind]}</p>
                  </div>
                  <button type="button" className={iconButton} disabled={pending} aria-label={`Confirm: ${f.text}`} onClick={() => run(() => updateMemoryFactAction(f.id, { confirm: true }), () => ({ text: "Confirmed.", tone: "ok" }))}>
                    <Check aria-hidden className="size-4 text-teal-600" />
                  </button>
                  <button type="button" className={iconButton} disabled={pending} aria-label={`Edit: ${f.text}`} onClick={() => setDraft({ id: f.id, kind: f.kind, text: f.text })}>
                    <Pencil aria-hidden className="size-4" />
                  </button>
                  <button type="button" className={iconButton} disabled={pending} aria-label={`Dismiss: ${f.text}`} onClick={() => forget([f.id], "Dismissed.")}>
                    <X aria-hidden className="size-4" />
                  </button>
                </li>
              ),
            )}
          </ul>
        </Card>
      ) : null}

      {groups.map((g) => (
        <Card key={g.kind}>
          <SectionTitle>{MEMORY_KIND_LABEL[g.kind]}</SectionTitle>
          <ul className="divide-y divide-hairline">
            {g.items.map((f) =>
              draft?.id === f.id ? (
                <li key={f.id} className="py-3">
                  <Editor draft={draft} setDraft={setDraft} onSave={save} pending={pending} />
                </li>
              ) : (
                <li key={f.id} className="flex items-center gap-2 py-2">
                  <p className="min-w-0 flex-1 text-sm">{f.text}</p>
                  <button type="button" className={iconButton} disabled={pending} aria-label={`Edit: ${f.text}`} onClick={() => setDraft({ id: f.id, kind: f.kind, text: f.text })}>
                    <Pencil aria-hidden className="size-4" />
                  </button>
                  <button type="button" className={iconButton} disabled={pending} aria-label={`Delete: ${f.text}`} onClick={() => forget([f.id], "Removed from memory.")}>
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </li>
              ),
            )}
          </ul>
        </Card>
      ))}

      {facts.length === 0 && !draft ? (
        <EmptyState title="Nothing remembered yet" description="Try “remember my left knee hurts on deep squats” in Ask, or add a fact here." />
      ) : null}

      {draft && draft.id === null ? (
        <Card>
          <SectionTitle>Add a fact</SectionTitle>
          <Editor draft={draft} setDraft={setDraft} onSave={save} pending={pending} />
        </Card>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft({ id: null, kind: "preference", text: "" })}
            className={cn(button, "inline-flex items-center gap-1.5 border border-hairline hover:bg-surface-2")}>
            <Plus aria-hidden className="size-4" /> Add a fact
          </button>
          {facts.length > 0 ? (
            <button type="button" disabled={pending} onClick={clearAll} className={cn(button, "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950")}>
              Clear all
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}

function Editor({
  draft,
  setDraft,
  onSave,
  pending,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  onSave: () => void;
  pending: boolean;
}) {
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}>
      <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-2">
        {MEMORY_KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })} className={chip(draft.kind === k)}>
            {MEMORY_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="memory-text">
        Fact
      </label>
      <textarea
        id="memory-text"
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
        maxLength={MEMORY_TEXT_MAX}
        rows={2}
        autoFocus
        placeholder="e.g. Left knee: no deep squats"
        className="w-full resize-y rounded-xl border border-hairline bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending || !draft.text.trim()} className={cn(button, "bg-teal-600 text-white hover:bg-teal-700")}>
          {draft.id ? "Save" : "Add"}
        </button>
        <button type="button" onClick={() => setDraft(null)} className={cn(button, "hover:bg-surface-2")}>
          Cancel
        </button>
        <span className="ml-auto text-xs text-zinc-500">
          {draft.text.length}/{MEMORY_TEXT_MAX}
        </span>
      </div>
    </form>
  );
}
