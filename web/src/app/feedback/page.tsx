import type { Metadata } from "next";
import { Suspense } from "react";

import { getMyFeedback } from "@/lib/feedback-actions";
import { FeedbackClient } from "@/components/feedback-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send feedback" };

/** Same as the app's Settings → Send feedback (contracts/telemetry/events.ts). */
export default async function FeedbackPage() {
  const sent = await getMyFeedback();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Send feedback</h1>
        <p className="mt-1 text-sm text-zinc-500">Report a problem, share an idea or ask a question. You&apos;ll see a reply here.</p>
      </div>
      <Suspense>
        <FeedbackClient sent={sent} />
      </Suspense>
    </div>
  );
}
