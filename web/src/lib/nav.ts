import {
  Activity,
  Bot,
  ClipboardList,
  Download,
  Dumbbell,
  FileText,
  HeartHandshake,
  Inbox,
  Layers,
  LayoutDashboard,
  Ruler,
  Settings,
  Sparkles,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import type { FeatureKey } from "../../../src/contracts/access/features";

/**
 * One list for the sidebar, the command palette (Ctrl+K) and the G-then-key
 * shortcuts, so a new page shows up in all three. `key` is the letter after G;
 * D is taken by the theme toggle only when pressed on its own.
 *
 * `section` groups the sidebar; null keeps a page out of it (account pages:
 * in the account menu, Ctrl+K and the G-shortcuts). `nest` names live
 * children the sidebar draws under the item (lib/shell.ts): the active plan
 * under Plans, its key lifts under Progress. `bar` puts it in the
 * phone-width bottom bar. Layout rules: docs/design/WEB-PASS.md §2.
 */
export type NavSection = "main" | "train" | "insights" | "footer";
export type NavItem = {
  href: string;
  label: string;
  key: string;
  exact?: boolean;
  icon: LucideIcon;
  section: NavSection | null;
  nest?: "plan" | "lifts";
  bar?: boolean;
  /** Other paths that count as this page (Import/Export live under Settings). */
  also?: string[];
  /** Hidden when this feature is off for the account (useNav in access-provider.tsx). */
  feature?: FeatureKey;
  /** Owner and staff only. */
  admin?: boolean;
  /** Only for someone who coaches a person, or has asked to. */
  coaches?: boolean;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Home", key: "d", exact: true, icon: LayoutDashboard, section: "main", bar: true },
  { href: "/ask", label: "Ask", key: "a", icon: Sparkles, section: "main", bar: true, feature: "ai.ask" },
  { href: "/programs", label: "Plans", key: "o", icon: Layers, section: "train", nest: "plan" },
  { href: "/routines", label: "Routines", key: "r", icon: ClipboardList, section: "train" },
  { href: "/workouts", label: "Workouts", key: "w", icon: Dumbbell, section: "train", bar: true },
  { href: "/exercises", label: "Exercises", key: "e", icon: Activity, section: "train" },
  { href: "/progress", label: "Progress", key: "p", icon: TrendingUp, section: "insights", nest: "lifts", bar: true },
  { href: "/measurements", label: "Body", key: "m", icon: Ruler, section: "insights" },
  { href: "/reports", label: "Reports", key: "t", icon: FileText, section: "insights" },
  { href: "/coaching", label: "Coaching", key: "h", icon: HeartHandshake, section: "footer", feature: "coach.others", coaches: true },
  { href: "/inbox", label: "Inbox", key: "n", icon: Inbox, section: "footer" },
  { href: "/settings", label: "Settings", key: "s", icon: Settings, section: "footer", also: ["/import", "/export", "/connected-ai", "/memory", "/ai-limits", "/privacy", "/messages", "/coach"] },
  { href: "/profile", label: "Profile", key: "u", icon: UserRound, section: null },
  { href: "/people", label: "Friends", key: "f", icon: UsersRound, section: null, feature: "social.follow" },
  { href: "/import", label: "Import", key: "i", icon: Upload, section: null },
  { href: "/export", label: "Export", key: "x", icon: Download, section: null },
  { href: "/connected-ai", label: "Connected AI", key: "c", icon: Bot, section: null, feature: "mcp" },
  { href: "/admin/people", label: "People", key: "l", icon: Users, section: "footer", admin: true, also: ["/admin"] },
];

/** Sidebar groups in order; `label` null draws no heading (and can't collapse). */
export const NAV_SECTIONS: { id: Exclude<NavSection, "footer">; label: string | null }[] = [
  { id: "main", label: null },
  { id: "train", label: "Train" },
  { id: "insights", label: "Insights" },
];

/** The account menu (avatar): rare pages that don't earn a sidebar row. */
export const ACCOUNT_LINKS = ["/profile", "/people", "/import", "/export", "/connected-ai"] as const;

function under(path: string, pathname: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return under(item.href, pathname) || (item.also ?? []).some((p) => under(p, pathname));
}

/** True when a key press is meant for a text field, not a shortcut. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
