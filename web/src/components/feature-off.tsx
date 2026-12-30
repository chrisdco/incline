import Link from "next/link";

import { Mascot } from "@/components/mascot";
import type { ClientAccess } from "../../../src/contracts/access/features";

/** A page whose feature is off for this account (docs/decisions/ACCESS.md): say so, don't fail later. */
export function FeatureOff({ name, access }: { name: string; access: ClientAccess | null }) {
  // The paused strip above the page already says why and where to ask.
  if (access?.status === "suspended") return <h1 className="py-16 text-center text-lg font-semibold">{name} is off while your access is paused</h1>;
  if (!access) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-lg font-semibold">Couldn&apos;t check your account</h1>
        <p className="mt-1 text-sm text-zinc-500">Reload the page in a moment. Your training is safe.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center py-16 text-center">
      <Mascot mood="idle" size={28} />
      <h1 className="mt-3 text-lg font-semibold">{name} isn&apos;t on for your account</h1>
      <p className="mt-1 max-w-sm text-sm text-zinc-500">Your training and everything else work as usual. If you&apos;d like it, send a message.</p>
      <Link
        href="/messages?topic=question"
        className="mt-4 rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
      >
        Message Incline
      </Link>
    </div>
  );
}

/** The app's "Access paused" screen, as a strip: the log stays readable. */
export function PausedNotice() {
  return (
    <div role="status" className="mb-6 flex items-center gap-3 rounded-2xl border border-hairline p-4">
      <Mascot mood="sleep" size={28} />
      <p className="text-sm">
        <span className="font-semibold">Your access is paused.</span> Your training is safe and you can still export it.{" "}
        <Link href="/messages?topic=question" className="font-medium underline underline-offset-4">
          Ask why
        </Link>
      </p>
    </div>
  );
}
