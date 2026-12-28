"use client";

import Link from "next/link";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import { updateInboxAction } from "@/lib/inbox-actions";
import { Mascot } from "@/components/mascot";
import { EmptyState } from "@/components/ui";
import {
  filterInbox,
  inboxDigest,
  inboxFilters,
  inboxGroupLabel,
  inboxGroupOf,
  inboxWebHref,
  type InboxFilter,
  type InboxItem,
} from "../../../src/contracts/inbox/items";

const btn =
  "rounded-xl border border-hairline px-3 py-1.5 text-sm font-medium hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50";

type Op = { ids: string[]; action: "read" | "unread" | "delete" | "restore" };

/**
 * Filter chips, open-to-read, delete with Undo, mark all read. Updates show at once and settle on the server.
 * `ages` ("5 h", "Dec 14") come from the server in the viewer's timezone: worked out here too, the two could disagree.
 */
export default function InboxClient({ items, ages }: { items: InboxItem[]; ages: Record<string, string> }) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [undo, setUndo] = useState<string[] | null>(null);
  const [error, setError] = useState(false);
  const [, start] = useTransition();
  const [shownItems, apply] = useOptimistic(items, (state: InboxItem[], op: Op) => {
    if (op.action === "delete") return state.filter((i) => !op.ids.includes(i.id));
    if (op.action === "read" || op.action === "unread")
      return state.map((i) => (op.ids.includes(i.id) ? { ...i, read_at: op.action === "read" ? new Date().toISOString() : null } : i));
    return state;
  });
  const run = (op: Op) =>
    start(async () => {
      apply(op);
      const res = await updateInboxAction(op);
      setError(!res.ok);
      if (res.ok && op.action === "delete") setUndo(op.ids);
      if (op.action === "restore") setUndo(null);
    });

  const filters = useMemo(() => inboxFilters(shownItems), [shownItems]);
  const list = filterInbox(shownItems, filter);
  const unread = shownItems.filter((i) => !i.read_at).map((i) => i.id);

  const digest = inboxDigest(shownItems);

  if (!shownItems.length && !undo) return <EmptyState mood="happy" title="All caught up" description="Replies and notes about your account arrive here." />;
  return (
    <section aria-label="Inbox" className="flex flex-col gap-3">
      {/* Same line as the app (inboxDigest); hidden when a filter is empty, which shows its own face. */}
      {digest && list.length ? (
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <Mascot mood={digest.mood} size={20} gaze="right" act={digest.act} />
          {digest.line}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filter" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-teal-600 ${
                filter === f.id ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-hairline text-zinc-500 hover:bg-surface-2"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {unread.length ? (
          <button type="button" className={btn} onClick={() => run({ ids: unread, action: "read" })}>
            Mark all read
          </button>
        ) : null}
      </div>

      {list.length ? (
        <ul className="divide-y divide-hairline rounded-2xl border border-hairline">
          {list.map((item) => {
            const href = inboxWebHref(item);
            const unreadItem = !item.read_at;
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-2 text-xs text-zinc-500">
                  <span>{inboxGroupLabel(inboxGroupOf(item.kind))}</span>
                  <time dateTime={item.created_at} className="tabular-nums">
                    {ages[item.id]}
                  </time>
                </span>
                <span className={`block text-sm ${unreadItem ? "font-semibold" : "font-medium"}`}>{item.title}</span>
                {item.body ? <span className="block text-sm break-words text-zinc-500">{item.body}</span> : null}
              </>
            );
            const markRead = () => (unreadItem ? run({ ids: [item.id], action: "read" }) : undefined);
            return (
              <li key={item.id} className="flex items-start gap-3 p-3">
                <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${unreadItem ? "bg-teal-600" : "bg-transparent"}`} />
                {href ? (
                  <Link href={href} onClick={markRead} className="min-w-0 flex-1 rounded-lg focus-visible:ring-2 focus-visible:ring-teal-600">
                    {body}
                  </Link>
                ) : (
                  <button type="button" onClick={markRead} className="min-w-0 flex-1 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-teal-600">
                    {body}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete: ${item.title}`}
                  onClick={() => run({ ids: [item.id], action: "delete" })}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState mood="idle" act="search" title="Nothing here" description="Try another filter." />
      )}

      <div role="status" aria-live="polite" className="text-xs text-zinc-500">
        {error ? "Couldn't save that. Reload to try again." : null}
        {undo ? (
          <span>
            Deleted.{" "}
            <button type="button" className="font-semibold underline underline-offset-2" onClick={() => run({ ids: undo, action: "restore" })}>
              Undo
            </button>
          </span>
        ) : null}
      </div>
    </section>
  );
}
