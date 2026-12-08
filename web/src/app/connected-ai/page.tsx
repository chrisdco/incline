import type { Metadata } from "next";

import { getConnectedAi } from "@/lib/mcp-actions";
import ConnectedAiClient from "@/components/connected-ai";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connected AI" };

/** Same page as the app's Settings → Connected AI (contracts/mcp/activity.ts). */
export default async function ConnectedAiPage() {
  const { tokens, activity } = await getConnectedAi();
  const serverUrl = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/functions/v1/incline-mcp`;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Connected AI</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Let Claude and other AI apps read your training and, if you allow it, update your routines.
        </p>
      </div>
      <ConnectedAiClient serverUrl={serverUrl} tokens={tokens} activity={activity} />
    </div>
  );
}
