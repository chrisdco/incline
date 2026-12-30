import type { Metadata } from "next";

import { getMemoryFacts } from "@/lib/memory-actions";
import { MemoryClient } from "@/components/memory-client";
import { FeatureOff } from "@/components/feature-off";
import { getMyAccess } from "@/lib/access";
import { showsAnyAi } from "../../../../src/contracts/access/features";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "What Incline knows" };

/** Same list as the app's AI → What Incline knows (contracts/ai/memory.ts). */
export default async function MemoryPage() {
  const { access } = await getMyAccess();
  if (!showsAnyAi(access)) return <FeatureOff name="AI" access={access} />;
  const facts = await getMemoryFacts();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">What Incline knows</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Ask uses these to tailor answers, and Claude can read them when connected. Changes here reach your phone on its next sync.
        </p>
      </div>
      <MemoryClient facts={facts} />
    </div>
  );
}
