import type { Metadata } from "next";

import InboxClient from "@/components/inbox";
import { getInbox } from "@/lib/inbox-actions";
import { localToday } from "@/lib/viewer-day";
import { inboxAge } from "../../../../src/contracts/inbox/items";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inbox" };

/** Same list as the app's Inbox (src/contracts/inbox/items.ts). */
export default async function InboxPage() {
  const [items, { tz }] = await Promise.all([getInbox(), localToday()]);
  const now = new Date().getTime();
  const ages = Object.fromEntries((items ?? []).map((i) => [i.id, inboxAge(i.created_at, now, "en-US", tz)]));
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Inbox</h1>
        <p className="mt-1 text-sm text-zinc-500">Replies and notes about your account.</p>
      </div>
      {items ? <InboxClient items={items} ages={ages} /> : <p className="text-sm text-zinc-500">Couldn&apos;t load your inbox. Reload to try again.</p>}
    </div>
  );
}
