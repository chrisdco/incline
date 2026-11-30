import {
  Activity,
  ClipboardList,
  Download,
  Dumbbell,
  FileText,
  Layers,
  LayoutDashboard,
  Ruler,
  Settings,
  Sparkles,
  TrendingUp,
  Upload,
  type LucideIcon,
} from "lucide-react";

/**
 * One list for the sidebar, the command palette (Ctrl+K) and the G-then-key
 * shortcuts, so a new page shows up in all three. `key` is the letter after G;
 * D is taken by the theme toggle only when pressed on its own.
 */
export type NavItem = { href: string; label: string; key: string; exact?: boolean; icon: LucideIcon };

export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", key: "d", exact: true, icon: LayoutDashboard },
  { href: "/ask", label: "Ask", key: "a", icon: Sparkles },
  { href: "/workouts", label: "Workouts", key: "w", icon: Dumbbell },
  { href: "/routines", label: "Routines", key: "r", icon: ClipboardList },
  { href: "/programs", label: "Programs", key: "o", icon: Layers },
  { href: "/exercises", label: "Exercises", key: "e", icon: Activity },
  { href: "/progress", label: "Progress", key: "p", icon: TrendingUp },
  { href: "/measurements", label: "Measurements", key: "m", icon: Ruler },
  { href: "/reports", label: "Reports", key: "t", icon: FileText },
  { href: "/import", label: "Import", key: "i", icon: Upload },
  { href: "/export", label: "Export", key: "x", icon: Download },
  { href: "/settings", label: "Settings", key: "s", icon: Settings },
];

export function isActive(item: NavItem, pathname: string): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** True when a key press is meant for a text field, not a shortcut. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
