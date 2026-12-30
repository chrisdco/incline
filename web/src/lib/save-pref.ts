import "server-only";

import { must } from "./all-rows";
import { supabaseForUser } from "./supabase";

/** Merges into the synced account prefs. Stops when they can't be read: saving then would drop all the others. */
export async function savePref(change: Record<string, unknown>): Promise<void> {
  const { supabase, userId } = await supabaseForUser();
  const data = must(await supabase.from("user_preferences").select("payload").eq("user_id", userId).maybeSingle());
  const payload = { ...((data as { payload?: Record<string, unknown> } | null)?.payload ?? {}), ...change };
  const { error } = await supabase
    .from("user_preferences")
    .upsert({ user_id: userId, payload, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error("Could not save; try again.");
}
