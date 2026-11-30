import type { Metadata } from "next";

import { AskChat, type AskContext } from "@/components/ask-chat";
import { getProfile } from "@/lib/queries";
import { getProgression } from "@/lib/progression";

export const metadata: Metadata = { title: "Ask" };
export const dynamic = "force-dynamic";

/**
 * Starters by rules from data we already compute (ASK-UI.md): a stalled lift
 * if there is one, then questions any account can ask. No model call.
 */
export default async function AskPage() {
  const [profile, progression] = await Promise.all([getProfile(), getProgression().catch(() => null)]);
  const stalled = progression?.findings[0]?.name;
  const starters = [
    stalled ? `Why has my ${stalled} stalled, and what should I change?` : "Which of my lifts is progressing best?",
    "How did my training go this week compared with last week?",
    "Am I training any muscle too little?",
    "What are my best lifts so far?",
  ];
  const context: AskContext = {
    unit: profile?.unit === "imperial" || profile?.unit === "lb" ? "lb" : "kg",
    goal: profile?.goal || null,
    experience: profile?.experience_level || null,
    firstName: profile?.name?.trim().split(/\s+/)[0] || null,
    starters,
  };
  return <AskChat context={context} />;
}
