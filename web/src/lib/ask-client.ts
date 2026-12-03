import type { ChatErrorCode, Json, ModelPort } from "../../../src/contracts/ai/chat";
import { CHAT_READ_TOOLS } from "../../../src/contracts/ai/chat-tools";
import { AI_CONSENT_HEADER, AI_CONSENT_VERSION } from "../../../src/contracts/ai/consent";
import type { ToolImpl } from "../../../src/contracts/ai/runtime/loop";
import { createOpenAiCompatModel } from "../../../src/contracts/ai/runtime/openai-compat";
import { limitReachedText, parseQuota } from "../../../src/contracts/ai/usage";

/**
 * Ask on the web runs the same loop as the app (src/contracts/ai/runtime):
 * the model through the `ai-chat` gateway, reads through incline-mcp `/ask`
 * (the handlers Claude uses over MCP). Both take the Clerk session token, the
 * same trust boundary as the phone; no keys live in the browser.
 */
type GetToken = () => Promise<string | null>;

function endpoints() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Supabase env vars are missing");
  return { url, anon };
}

export function askModel(getToken: GetToken): ModelPort {
  const { url, anon } = endpoints();
  return createOpenAiCompatModel({
    id: "gateway:chat",
    providerId: "gateway",
    url: `${url}/functions/v1/ai-chat`,
    model: "incline-chat",
    headers: async () => {
      const token = await getToken();
      return {
        apikey: anon,
        [AI_CONSENT_HEADER]: String(AI_CONSENT_VERSION),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
    },
  });
}

class ToolError extends Error {}

export function askTools(getToken: GetToken): ToolImpl[] {
  const { url, anon } = endpoints();
  return CHAT_READ_TOOLS.map((spec) => ({
    spec,
    async run(args: Json, { signal }: { signal?: AbortSignal }): Promise<Json> {
      const token = await getToken();
      const res = await fetch(`${url}/functions/v1/incline-mcp/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: anon, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ name: spec.name, arguments: args && typeof args === "object" && !Array.isArray(args) ? args : {} }),
        signal,
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: Json; error?: string } | null;
      if (res.status === 429) throw new ToolError("Daily limit reached; try again tomorrow.");
      if (!res.ok || !body) throw new ToolError(body?.error ?? `HTTP ${res.status}`);
      // A tool-level miss ("no such exercise") goes back to the model as data it can act on.
      return body.ok ? (body.data ?? null) : { error: body.error ?? "not found" };
    },
  }));
}

// ---------------------------------------------------------------- consent

const CONSENT_KEY = "incline.aiConsent";

/** Per browser, like the phone's per-device consent. A version bump asks again. */
export function readConsent(): boolean {
  try {
    return Number(localStorage.getItem(CONSENT_KEY)) >= AI_CONSENT_VERSION;
  } catch {
    return false;
  }
}

export function writeConsent(on: boolean): void {
  try {
    if (on) localStorage.setItem(CONSENT_KEY, String(AI_CONSENT_VERSION));
    else localStorage.removeItem(CONSENT_KEY);
  } catch {
    // Private mode: consent lasts for this page only.
  }
}

// ---------------------------------------------------------------- copy

/** Same wording as the app (src/ai/chat-turn.ts chatErrorText), adjusted for the web. */
export function askErrorText(code: ChatErrorCode, message = ""): string {
  switch (code) {
    case "offline":
      return "You're offline. Your question is still here; try again when you're connected.";
    case "quota": {
      const q = parseQuota(message);
      return q ? limitReachedText(q) : "You've used today's Ask allowance.";
    }
    case "rate_limited":
      return "Incline AI is busy right now. Try again in a few minutes.";
    case "timeout":
      return "That took too long. Try again.";
    case "consent":
      return "Allow Incline AI to use Ask.";
    case "unavailable":
      return "Your sign-in expired. Reload the page and try again.";
    case "disabled":
      if (message.includes('"paused"')) return "This account is paused, so Ask is off.";
      if (message.includes('"feature_off"')) return "Ask isn't turned on for this account yet.";
      return "Ask is turned off right now. Try again later.";
    case "cancelled":
      return "Stopped.";
    case "no_vision":
      return "Couldn't read the photo: no model that can see images is free right now. Try again later, or ask in words.";
    default:
      return "Couldn't get an answer. Try again.";
  }
}
