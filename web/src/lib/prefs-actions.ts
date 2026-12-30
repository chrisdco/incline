"use server";

import { revalidatePath } from "next/cache";

import { isMascotPref } from "../../../src/contracts/visual/mascot";
import { savePref } from "./save-pref";

/** Settings → Character. Merges into the synced account prefs payload, like the app. */
export async function setMascotAction(formData: FormData): Promise<void> {
  const mascot = formData.get("mascot");
  if (!isMascotPref(mascot)) return;
  await savePref({ mascot });
  // The layout hands the look to every page (sidebar, empty states), so refresh it too.
  revalidatePath("/", "layout");
}
