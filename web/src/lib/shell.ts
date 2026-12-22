import { cache } from "react";

import { getNextWorkout } from "./dashboard";
import { supabaseForUser } from "./supabase";
import { sanitizeKeyLifts } from "../../../src/contracts/plans/plan-goal";

/**
 * What the sidebar shows besides links (docs/design/WEB-PASS.md §2): the
 * Today block, the active plan nested under Plans, its key lifts nested
 * under Progress, and the unread inbox count. Every part fails soft: a
 * broken read hides that part, never the navigation.
 */
export interface ShellData {
  today: { title: string; sub: string | null; href: string; state: "session" | "rest" | "finished" | "none" };
  plan: { id: string; name: string } | null;
  keyLifts: { name: string; href: string }[];
  unread: number;
}

/** `catalog:<external id>` → /exercises/<id>; `custom:<uuid>` → /exercises/custom-<uuid>. External ids hold colons (`seed:1`). */
export function liftHref(key: string): string | null {
  const at = key.indexOf(":");
  const kind = key.slice(0, at);
  const id = at > 0 ? key.slice(at + 1) : "";
  if (!id) return null;
  if (kind === "catalog") return `/exercises/${encodeURIComponent(id)}`;
  if (kind === "custom") return `/exercises/custom-${encodeURIComponent(id)}`;
  return null;
}

async function activePlan() {
  const { supabase, userId } = await supabaseForUser();
  const { data: active } = await supabase
    .from("user_active_program")
    .select("custom_program_id")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  const id = (active as { custom_program_id: string | null } | null)?.custom_program_id;
  if (!id) return null;
  const { data } = await supabase.from("user_programs").select("id,name,weeks,key_lifts").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  return data as { id: string; name: string; weeks: number; key_lifts: unknown } | null;
}

async function unreadCount(): Promise<number> {
  const { supabase, userId } = await supabaseForUser();
  const { count } = await supabase
    .from("inbox_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("deleted_at", null)
    .is("read_at", null);
  return count ?? 0;
}

export const getShellData = cache(async (): Promise<ShellData> => {
  const [next, plan, unread] = await Promise.all([
    getNextWorkout().catch(() => null),
    activePlan().catch(() => null),
    unreadCount().catch(() => 0),
  ]);
  const planHref = plan ? `/programs/${plan.id}` : "/programs";
  const startsOn = next?.program?.startsOn
    ? new Date(`${next.program.startsOn}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    : null;
  const weekLine = startsOn && plan
    ? `${plan.name} starts ${startsOn}`
    : next?.program && plan
      ? `${plan.name}, week ${next.program.week} of ${plan.weeks}`
      : (next?.program?.name ?? null);

  let today: ShellData["today"];
  if (next?.program?.finished) today = { title: "Plan complete", sub: next.program.name, href: planHref, state: "finished" };
  else if (next?.restDay) today = { title: next.rest?.title ?? "Rest day", sub: weekLine, href: planHref, state: "rest" };
  else if (next?.routine)
    today = {
      title: next.routine.name,
      sub: weekLine ?? (next.routine.minutes ? `About ${next.routine.minutes} min` : "Ready when you are"),
      href: `/routines/${next.routine.id}`,
      state: "session",
    };
  else today = { title: "Nothing planned", sub: "Pick a plan to see what's next", href: "/programs", state: "none" };

  const keyLifts = plan
    ? sanitizeKeyLifts(plan.key_lifts).flatMap((l) => {
        const href = liftHref(l.key);
        return href ? [{ name: l.name, href }] : [];
      })
    : [];
  return { today, plan: plan ? { id: plan.id, name: plan.name } : null, keyLifts, unread };
});
