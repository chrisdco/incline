import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ThreadView } from "@/components/thread-view";
import { getThread } from "@/lib/message-actions";
import { threadTitle } from "../../../../../src/contracts/people/threads";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conversation" };

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const data = await getThread((await params).id);
  if (data === "missing") notFound();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <Link href="/messages" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          Messages
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight break-words">{data ? threadTitle(data.thread) : "Conversation"}</h1>
      </div>
      {data ? (
        <ThreadView thread={data.thread.id} messages={data.messages} admin={false} other="Incline" />
      ) : (
        <p className="text-sm text-zinc-500">Couldn&apos;t load this conversation. Reload to try again.</p>
      )}
    </div>
  );
}
