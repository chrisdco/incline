import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { IntentLink } from "@/components/intent-link";
import { getAdminThreads } from "@/lib/message-actions";
import { inboxAge } from "../../../../../src/contracts/inbox/items";
import { threadTitle, type AdminThread } from "../../../../../src/contracts/people/threads";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Messages from people", robots: { index: false } };

function List({ title, threads }: { title: string; threads: AdminThread[] }) {
  if (!threads.length) return null;
  return (
    <section className="rounded-2xl border border-hairline p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-2 divide-y divide-hairline">
        {threads.map((t) => (
          <li key={t.id}>
            <IntentLink
              href={`/admin/messages/${t.id}`}
              early={false}
              className="-mx-2 flex items-start justify-between gap-4 rounded-xl px-2 py-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{t.name ?? "No name yet"}</span>
                <span className="block truncate text-xs text-zinc-500">{threadTitle(t)}</span>
                <span className="mt-1 line-clamp-2 text-sm break-words">{t.last}</span>
              </span>
              <span className="shrink-0 text-xs text-zinc-500">{inboxAge(t.updated_at, undefined, "en")}</span>
            </IntentLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Owner and staff: what people wrote, the longest wait first. */
export default async function AdminMessagesPage() {
  const threads = await getAdminThreads();
  if (threads === "forbidden") notFound();
  const waiting = threads?.filter((t) => t.status === "open") ?? [];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/people" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          People
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Messages</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {threads === null ? "Couldn't load messages. Reload to try again." : waiting.length ? "Replies are sent as Incline and arrive in the person's inbox." : "Nobody is waiting for a reply."}
        </p>
      </div>
      <List title="Waiting for a reply" threads={waiting} />
      <List title="Answered and closed" threads={threads?.filter((t) => t.status !== "open") ?? []} />
    </div>
  );
}
