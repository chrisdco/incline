import type { Metadata } from "next";

import { getMyUsage } from "@/lib/usage-actions";
import AiLimitsClient from "@/components/ai-limits";
import { FeatureOff } from "@/components/feature-off";
import { getMyAccess } from "@/lib/access";
import { showsAnyAi } from "../../../../src/contracts/access/features";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI limits" };

/** Same page as the app's AI settings → AI limits (contracts/ai/usage.ts). */
export default async function AiLimitsPage({ searchParams }: { searchParams: Promise<{ meter?: string }> }) {
  const { access } = await getMyAccess();
  if (!showsAnyAi(access)) return <FeatureOff name="AI" access={access} />;
  const [usage, { meter }] = await Promise.all([getMyUsage(), searchParams]);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">AI limits</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Incline AI is free while we test it, so each feature has a daily allowance. Each one resets 24 hours after its first use.
        </p>
      </div>
      <AiLimitsClient usage={usage} meter={meter ?? null} />
    </div>
  );
}
