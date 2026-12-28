import { auth } from "@/lib/auth";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

import { DEMO } from "./demo/flag";

/**
 * Per-request Supabase client acting as the signed-in user: Clerk's session
 * token (Supabase third-party auth, no JWT template) is the Bearer token, so
 * the existing RLS policies (user_id = auth.jwt()->>'sub') apply unchanged.
 * No service keys anywhere in this app — same trust boundary as mobile.
 * Cached per request (React `cache`), so a page's many queries share one
 * auth check and one client.
 */
export const supabaseForUser = cache(async (): Promise<{
  supabase: SupabaseClient;
  userId: string;
}> => {
  const { userId, getToken } = await auth();
  if (!userId) throw new Error("Not signed in");
  if (DEMO) {
    // In-memory tables (lib/demo/db.ts); loaded lazily so it never ships to a real build.
    const { demoClient } = await import("./demo/db");
    return { supabase: demoClient(), userId };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Supabase env vars are missing");
  const token = await getToken();
  const supabase = createClient(url, anon, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  });
  return { supabase, userId };
});
