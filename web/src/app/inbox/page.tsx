import type { Metadata } from "next";

import InboxClient from "@/components/inbox";
import { getInbox } from "@/lib/inbox-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inbox" };

/** Same list as the app's Inbox (src/contracts/inbox/items.ts). */
export default async function InboxPage() {
  const items = await getInbox();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Inbox</h1>
        <p className="mt-1 text-sm text-zinc-500">Notes about your account and AI limits.</p>
      </div>
      {items ? <InboxClient items={items} /> : <p className="text-sm text-zinc-500">Couldn&apos;t load your inbox. Reload to try again.</p>}
    </div>
  );
}
