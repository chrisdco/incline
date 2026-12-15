import type { Metadata } from "next";

import { AskChat, type AskContext } from "@/components/ask-chat";
import { FeatureOff } from "@/components/feature-off";
import { getMyAccess } from "@/lib/access";
import { showsFeature } from "../../../../src/contracts/access/features";
import { getMascot, getProfile } from "@/lib/queries";
import { getProgression, loadProgressionInputs } from "@/lib/progression";
import { buildAskBrief, MIN_SESSIONS } from "../../../../src/contracts/ai/ask-brief";
import { weekKey } from "../../../../src/contracts/visual/ask-scenes";

export const metadata: Metadata = { title: "Ask" };
export const dynamic = "force-dynamic";

const FALLBACK_STARTERS = [
  "How did my training go this week compared with last week?",
  "Am I training any muscle too little?",
  "What are my best lifts so far?",
  "Which of my lifts is progressing best?",
];

/**
 * The app's Ask brief (src/contracts/ai/ask-brief): headline, dither scene and
 * insight cards by rules from logged sets, then a stalled lift and questions
 * any account can ask (ASK-UI.md). No model call.
 */
export default async function AskPage() {
  const { access } = await getMyAccess();
  if (!showsFeature(access, "ai.ask")) return <FeatureOff name="Ask" access={access} />;
  const [profile, inputs, progression, mascot] = await Promise.all([
    getProfile(),
    loadProgressionInputs().catch(() => null),
    getProgression().catch(() => null),
    getMascot(),
  ]);
  const brief = inputs ? buildAskBrief(inputs.norm, inputs.unit) : null;
  const ready = brief !== null && brief.sessions >= MIN_SESSIONS && brief.cards.length > 0;
  const stalled = progression?.findings[0]?.name;
  const starters: AskContext["starters"] = ready ? brief.cards.map((c) => ({ question: c.question, metric: c.metric })) : [];
  const extra = [stalled ? `Why has my ${stalled} stalled, and what should I change?` : null, ...FALLBACK_STARTERS];
  for (const q of extra) {
    if (starters.length >= 4) break;
    if (q && !starters.some((s) => s.question === q)) starters.push({ question: q });
  }
  const context: AskContext = {
    unit: profile?.unit === "imperial" || profile?.unit === "lb" ? "lb" : "kg",
    goal: profile?.goal || null,
    experience: profile?.experience_level || null,
    firstName: profile?.name?.trim().split(/\s+/)[0] || null,
    starters,
    headline: ready ? brief.headline : null,
    scene: brief?.scene ?? "mark",
    week: weekKey(),
    mascot,
  };
  return <AskChat context={context} />;
}
