import type { Metadata } from "next";
import Link from "next/link";

import { CoachLinkForm } from "@/components/coach-link";
import { getCoachLinks } from "@/lib/coach-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your coach" };

/** Same as the app's coach screen: answer an invite, change what they see, or end it. */
export default async function CoachPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, links] = await Promise.all([params, getCoachLinks()]);
  const link = links?.find((l) => l.id === id);
  const pending = link?.status === "pending";
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <Link href="/settings" className="text-sm font-medium text-zinc-500 hover:underline focus-visible:ring-2 focus-visible:ring-teal-600">
          Settings
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight break-words">
          {link ? (pending ? `${link.from_name} wants to coach you` : link.from_name) : "Your coach"}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          {links === null
            ? "Couldn't load this. Reload to try again."
            : link
              ? pending
                ? `Choose what ${link.from_name} can see. You can change this or stop at any time.`
                : "Your coach. Changes here take effect right away."
              : "This invite was taken back, or the coaching ended. Nothing is shared."}
        </p>
      </div>
      {link ? <CoachLinkForm key={link.status} link={link} /> : null}
    </div>
  );
}
