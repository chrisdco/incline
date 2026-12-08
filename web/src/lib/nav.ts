import {
  Activity,
  Bot,
  ClipboardList,
  Download,
  Dumbbell,
  FileText,
  Inbox,
  Layers,
  LayoutDashboard,
  Ruler,
  Settings,
  Sparkles,
  TrendingUp,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";

/**
 * One list for the sidebar, the command palette (Ctrl+K) and the G-then-key
 * shortcuts, so a new page shows up in all three. `key` is the letter after G;
 * D is taken by the theme toggle only when pressed on its own.
 *
 * `section` groups the sidebar; null keeps a page out of it (rare, one-off
 * pages: still in Ctrl+K, G-shortcuts and linked from Settings).
 */
export type NavSection = "main" | "train" | "review" | "footer";
export type NavItem = { href: string; label: string; key: string; exact?: boolean; icon: LucideIcon; section: NavSection | null };

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", key: "d", exact: true, icon: LayoutDashboard, section: "main" },
  { href: "/ask", label: "Ask", key: "a", icon: Sparkles, section: "main" },
  { href: "/workouts", label: "Workouts", key: "w", icon: Dumbbell, section: "train" },
  { href: "/routines", label: "Routines", key: "r", icon: ClipboardList, section: "train" },
  { href: "/programs", label: "Programs", key: "o", icon: Layers, section: "train" },
  { href: "/exercises", label: "Exercises", key: "e", icon: Activity, section: "train" },
  { href: "/progress", label: "Progress", key: "p", icon: TrendingUp, section: "review" },
  { href: "/measurements", label: "Measurements", key: "m", icon: Ruler, section: "review" },
  { href: "/reports", label: "Reports", key: "t", icon: FileText, section: "review" },
  { href: "/import", label: "Import", key: "i", icon: Upload, section: null },
  { href: "/export", label: "Export", key: "x", icon: Download, section: null },
  { href: "/connected-ai", label: "Connected AI", key: "c", icon: Bot, section: null },
  { href: "/profile", label: "Profile", key: "u", icon: UserRound, section: "footer" },
  { href: "/inbox", label: "Inbox", key: "n", icon: Inbox, section: "footer" },
  { href: "/settings", label: "Settings", key: "s", icon: Settings, section: "footer" },
];

/** Sidebar groups in order; `label` null draws no heading. */
export const NAV_SECTIONS: { id: Exclude<NavSection, "footer">; label: string | null }[] = [
  { id: "main", label: null },
  { id: "train", label: "Train" },
  { id: "review", label: "Review" },
];

export function isActive(item: NavItem, pathname: string): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** True when a key press is meant for a text field, not a shortcut. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
