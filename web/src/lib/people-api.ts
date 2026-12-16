import "server-only";

import { auth } from "@/lib/auth";

/** One call to the `people` edge function with the person's own session. It decides who may do what. */
export async function peopleApi(path: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const { userId, getToken } = await auth();
  const token = userId ? await getToken() : null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return { status: 401, body: null };
  try {
    const res = await fetch(`${url}/functions/v1/people${path}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, body: null };
  }
}
