"use server";

import { revalidatePath } from "next/cache";

import { must } from "./all-rows";
import { supabaseForUser } from "./supabase";
import { AUDIENCES, SECTION_KEYS, compactVisibility, resolveVisibility, type Audience, type SectionKey } from "../../../src/contracts/social/visibility";
import { CLAIM_REFUSAL_COPY, validateHandle, type ClaimRefusal } from "../../../src/contracts/social/handle";
import { BIO_MAX } from "../../../src/contracts/social/profile";

/**
 * Web profile writes (docs/decisions/PROFILE.md §6). Same rules as the app:
 * visibility from the contract, the handle only through claim_handle.
 * updated_at moves forward so the phone pulls the change.
 */
export async function savePrivacyAction(formData: FormData): Promise<void> {
  const { supabase, userId } = await supabaseForUser();
  const data = must(await supabase.from("profiles").select("visibility").eq("user_id", userId).maybeSingle());
  const current = resolveVisibility((data as { visibility?: unknown } | null)?.visibility);
  const next: Record<SectionKey, Audience> = { ...current };
  for (const key of SECTION_KEYS) {
    const v = formData.get(key);
    if (typeof v === "string" && (AUDIENCES as readonly string[]).includes(v)) next[key] = v as Audience;
  }
  const account = formData.get("account_visibility") === "public" ? "public" : "private";
  const { error } = await supabase
    .from("profiles")
    .update({ visibility: compactVisibility(next), account_visibility: account, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/profile");
}

export async function saveBioAction(formData: FormData): Promise<void> {
  const { supabase, userId } = await supabaseForUser();
  const bio = String(formData.get("bio") ?? "").trim().slice(0, BIO_MAX);
  const { error } = await supabase
    .from("profiles")
    .update({ bio, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/profile");
}

export async function claimHandleAction(_prev: { message: string; ok: boolean } | null, formData: FormData): Promise<{ message: string; ok: boolean }> {
  const v = validateHandle(String(formData.get("handle") ?? ""));
  if (!v.ok) return { ok: false, message: v.message };
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc("claim_handle", { p_handle: v.handle });
  if (error) return { ok: false, message: "Could not reach the server. Try again." };
  const res = data as { ok: boolean; handle?: string; reason?: ClaimRefusal };
  if (!res?.ok) return { ok: false, message: CLAIM_REFUSAL_COPY[res?.reason ?? "invalid"] ?? CLAIM_REFUSAL_COPY.invalid };
  revalidatePath("/profile");
  return { ok: true, message: `You're @${res.handle}` };
}
