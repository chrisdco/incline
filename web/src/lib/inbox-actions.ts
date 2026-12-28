"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { supabaseForUser } from "@/lib/supabase";
import { INBOX_COLUMNS, INBOX_PAGE, type InboxItem } from "../../../src/contracts/inbox/items";

/**
 * Inbox on the web (docs/decisions/INBOX.md): the same `inbox_items` rows the
 * app reads, as the signed-in user (RLS: own rows; only read_at and
 * deleted_at can change).
 */
export async function getInbox(): Promise<InboxItem[] | null> {
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.from("inbox_items").select(INBOX_COLUMNS).is("deleted_at", null).order("created_at", { ascending: false }).limit(INBOX_PAGE);
  return error ? null : ((data ?? []) as InboxItem[]);
}

const Patch = z.object({
  ids: z.array(z.uuid()).min(1).max(INBOX_PAGE),
  action: z.enum(["read", "unread", "delete", "restore"]),
});

export async function updateInboxAction(input: { ids: string[]; action: "read" | "unread" | "delete" | "restore" }): Promise<{ ok: boolean }> {
  const parsed = Patch.safeParse(input);
  if (!parsed.success) return { ok: false };
  const now = new Date().toISOString();
  const values =
    parsed.data.action === "read"
      ? { read_at: now }
      : parsed.data.action === "unread"
        ? { read_at: null }
        : parsed.data.action === "delete"
          ? { deleted_at: now }
          : { deleted_at: null };
  const { supabase } = await supabaseForUser();
  const { error } = await supabase.from("inbox_items").update(values).in("id", parsed.data.ids);
  // The layout too: the sidebar's unread count reads the same rows.
  revalidatePath("/", "layout");
  return { ok: !error };
}
