import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CloseThread } from "@/components/close-thread";
import { ThreadView } from "@/components/thread-view";
import { getAdminThread } from "@/lib/message-actions";
import { contextText, threadTitle } from "../../../../../../src/contracts/people/threads";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conversation", robots: { index: false } };

export default async function AdminThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await getAdminThread((await params).id);
  if (data === "missing") notFound();
  if (!data) return <p className="text-sm text-zinc-500">Couldn&apos;t load this conversation. Reload to try again.</p>;
  const { thread, messages } = data;
  const name = thread.name ?? "No name yet";
  const details = contextText(thread.context);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <Link href="/admin/messages" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          Messages
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight break-words">{threadTitle(thread)}</h1>
          <CloseThread thread={thread.id} closed={thread.status === "closed"} />
        </div>
        <p className="mt-1 text-sm break-words text-zinc-500">
          <Link href={`/admin/people/${thread.user_id}`} className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
            {name}
          </Link>
          {details ? `. ${details}` : ""}
        </p>
      </div>
      <ThreadView thread={thread.id} messages={messages} admin other={name} />
    </div>
  );
}
