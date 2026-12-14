"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";

import { FEEDBACK_MAX, isFeedbackKind, type FeedbackKind } from "../../../src/contracts/telemetry/events";
import { supabaseForUser } from "./supabase";

/** Feedback on the web: same table and rules as the app (contracts/telemetry/events.ts). */

export type WebFeedback = {
  id: string;
  kind: FeedbackKind;
  message: string;
  status: "new" | "seen" | "planned" | "done" | "wont";
  reply: string | null;
  createdAt: string;
};

export async function getMyFeedback(): Promise<WebFeedback[]> {
  const { supabase, userId } = await supabaseForUser();
  const { data } = await supabase
    .from("feedback")
    .select("id, kind, message, status, reply, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    kind: isFeedbackKind(r.kind) ? r.kind : "idea",
    message: String(r.message ?? ""),
    status: (["new", "seen", "planned", "done", "wont"].includes(String(r.status)) ? r.status : "new") as WebFeedback["status"],
    reply: typeof r.reply === "string" ? r.reply : null,
    createdAt: String(r.created_at ?? ""),
  }));
}

export async function sendWebFeedback(kind: string, message: string, screen: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const text = message.trim().slice(0, FEEDBACK_MAX);
  if (!text) return { ok: false, error: "Write a few words first." };
  if (!isFeedbackKind(kind)) return { ok: false, error: "Pick what this is about." };
  const { supabase, userId } = await supabaseForUser();
  const { error } = await supabase.from("feedback").insert({
    id: randomUUID(),
    user_id: userId,
    kind,
    message: text,
    screen: screen?.slice(0, 120) ?? null,
    platform: "web",
    created_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: "Could not send it. Try again in a moment." };
  revalidatePath("/feedback");
  return { ok: true };
}
