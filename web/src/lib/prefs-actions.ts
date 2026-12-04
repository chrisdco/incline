"use server";

import { revalidatePath } from "next/cache";

import { isMascotPref } from "../../../src/contracts/visual/mascot";
import { supabaseForUser } from "./supabase";

/** Settings → Character. Merges into the synced account prefs payload, like the app. */
export async function setMascotAction(formData: FormData): Promise<void> {
  const mascot = formData.get("mascot");
  if (!isMascotPref(mascot)) return;
  const { supabase, userId } = await supabaseForUser();
  const { data } = await supabase.from("user_preferences").select("payload").eq("user_id", userId).maybeSingle();
  const payload = { ...((data as { payload?: Record<string, unknown> } | null)?.payload ?? {}), mascot };
  await supabase
    .from("user_preferences")
    .upsert({ user_id: userId, payload, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  // The layout hands the look to every page (sidebar, empty states), so refresh it too.
  revalidatePath("/", "layout");
}
