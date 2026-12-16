import type { Metadata } from "next";
import { Suspense } from "react";

import { IntentLink } from "@/components/intent-link";
import { NewMessage } from "@/components/new-message";
import { getThreads } from "@/lib/message-actions";
import { inboxAge } from "../../../../src/contracts/inbox/items";
import { threadStatusText, threadTitle } from "../../../../src/contracts/people/threads";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Messages" };

/** Same conversations as the app's Settings → Messages. */
export default async function MessagesPage() {
  const threads = await getThreads();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Messages</h1>
        <p className="mt-1 text-sm text-zinc-500">Report a problem, share an idea or ask a question. Replies arrive here and in your inbox.</p>
      </div>
      <Suspense>
        <NewMessage />
      </Suspense>
      {threads === null ? <p className="text-sm text-zinc-500">Couldn&apos;t load your conversations. Reload to try again.</p> : null}
      {threads?.length ? (
        <section aria-labelledby="threads-title">
          <h2 id="threads-title" className="text-sm font-semibold">
            Your conversations
          </h2>
          <ul className="mt-1 divide-y divide-hairline">
            {threads.map((t) => (
              <li key={t.id}>
                <IntentLink
                  href={`/messages/${t.id}`}
                  early={false}
                  className="-mx-2 flex items-center justify-between gap-4 rounded-xl px-2 py-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{threadTitle(t)}</span>
                    <span className={`block text-xs ${t.status === "answered" ? "text-teal-700 dark:text-teal-400" : "text-zinc-500"}`}>{threadStatusText(t.status)}</span>
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">{inboxAge(t.updated_at, undefined, "en")}</span>
                </IntentLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
