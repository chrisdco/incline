"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActivityItem, TokenAccess, UndoError } from "../../../src/contracts/mcp/activity";

/**
 * Connected AI on the web: the same incline-mcp endpoints the phone calls
 * (`/tokens`, `/activity`), with the user's Clerk session as the Bearer token.
 * Tokens and the activity log are service-role tables, so nothing here reads
 * Supabase directly.
 */
export interface McpToken {
  id: string;
  label: string;
  scopes?: string[];
  kind?: "pat" | "oauth";
  revoked_at?: string | null;
  created_at: string;
  last_used_at: string | null;
}

const Id = z.uuid();

function mcpServerUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!url) throw new Error("Supabase env vars are missing");
  return `${url}/functions/v1/incline-mcp`;
}

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const { userId, getToken } = await auth();
  if (!userId) return { status: 401, body: null };
  const token = await getToken();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !anon) return { status: 401, body: null };
  try {
    const res = await fetch(`${mcpServerUrl()}${path}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, body: null };
  }
}

export async function getConnectedAi(): Promise<{ tokens: McpToken[] | null; activity: ActivityItem[] | null }> {
  const [t, a] = await Promise.all([call("/tokens"), call("/activity")]);
  return {
    tokens: t.status === 200 ? ((t.body?.tokens as McpToken[]) ?? []) : null,
    activity: a.status === 200 ? ((a.body?.activity as ActivityItem[]) ?? []) : null,
  };
}

export type MintResult = { ok: true; token: string; label: string } | { ok: false; error: string };

export async function mintTokenAction(label: string, access: TokenAccess): Promise<MintResult> {
  const clean = typeof label === "string" ? label.trim().slice(0, 60) : "";
  const res = await call("/tokens", { method: "POST", body: JSON.stringify({ label: clean || "MCP client", access: access === "read" ? "read" : "write" }) });
  revalidatePath("/connected-ai");
  if (res.status === 200 && typeof res.body?.token === "string") return { ok: true, token: res.body.token, label: String(res.body.label ?? clean) };
  if (res.status === 409) return { ok: false, error: "You have 5 connections. Remove one first." };
  if (res.status === 503) return { ok: false, error: "AI connections aren't enabled for this account." };
  return { ok: false, error: "Couldn't create a connection. Try again." };
}

export async function revokeTokenAction(id: string): Promise<boolean> {
  if (!Id.safeParse(id).success) return false;
  const res = await call(`/tokens/${id}`, { method: "DELETE" });
  revalidatePath("/connected-ai");
  return res.status === 200;
}

export async function restoreTokenAction(id: string): Promise<boolean> {
  if (!Id.safeParse(id).success) return false;
  const res = await call(`/tokens/${id}/restore`, { method: "POST" });
  revalidatePath("/connected-ai");
  return res.status === 200;
}

export async function undoActivityAction(id: string): Promise<{ ok: true } | { ok: false; error: UndoError }> {
  if (!Id.safeParse(id).success) return { ok: false, error: "gone" };
  const res = await call(`/activity/${id}/undo`, { method: "POST" });
  revalidatePath("/connected-ai");
  revalidatePath("/routines");
  revalidatePath("/programs");
  if (res.status === 200) return { ok: true };
  const code = res.body?.error;
  return { ok: false, error: code === "changed_since" || code === "gone" || code === "already" ? code : "failed" };
}
