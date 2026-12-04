 "use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { Search } from "lucide-react";

import { cn } from "@/lib/cn";
import { NAV, NAV_SECTIONS, isActive, type NavItem } from "@/lib/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { Mascot } from "@/components/mascot";
import { OPEN_PALETTE_EVENT, PaletteButton } from "@/components/command-palette";

export function Sidebar() {
  const pathname = usePathname() ?? "/";
  // Signed out there is nothing to navigate; the sign-in page has its own header.
  if (pathname.startsWith("/sign-in")) return null;
  return (
    <>
      {/* Desktop sidebar: stays put while the page scrolls; rare pages live in Ctrl+K and Settings. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto border-r border-zinc-200 bg-white md:flex dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-2 px-5 pt-6 pb-2">
          <span className="text-xl font-extrabold tracking-tight">Incline</span>
          <Mascot mood="idle" size={22} tappable />
          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-900 dark:text-teal-300">WEB</span>
        </div>
        <div className="px-3 pt-2">
          <PaletteButton />
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-4 p-3">
          {NAV_SECTIONS.map((section) => (
            <div key={section.id} className="flex flex-col gap-1">
              {section.label ? <p className="px-3 pb-1 text-xs font-semibold text-zinc-500">{section.label}</p> : null}
              {NAV.filter((n) => n.section === section.id).map((item) => (
                <SideLink key={item.href} item={item} active={isActive(item, pathname)} />
              ))}
            </div>
          ))}
          <div className="mt-auto flex flex-col gap-1">
            {NAV.filter((n) => n.section === "footer").map((item) => (
              <SideLink key={item.href} item={item} active={isActive(item, pathname) || pathname === "/import" || pathname === "/export"} />
            ))}
          </div>
        </nav>
      </aside>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur md:hidden dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex items-center justify-between px-4 py-3">
          <span className="flex items-center gap-1.5">
            <span className="text-lg font-extrabold tracking-tight">Incline</span>
            <Mascot mood="idle" size={20} tappable />
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
              aria-label="Search"
              className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-full border border-zinc-200 text-zinc-500 dark:border-zinc-800"
            >
              <Search size={17} aria-hidden="true" />
            </button>
            <ThemeToggle />
            <UserButton />
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2">
          {NAV.filter((n) => n.section !== null).map((item) => {
            const active = isActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[44px] items-center rounded-lg px-3 py-1.5 text-sm whitespace-nowrap",
                  active ? "bg-zinc-100 font-semibold dark:bg-zinc-800" : "text-zinc-500",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
    </>
  );
}

function SideLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-keyshortcuts={`g ${item.key}`}
      title={`${item.label} (G then ${item.key.toUpperCase()})`}
      className={cn(
        "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium",
        active ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white" : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-900",
      )}
    >
      <Icon size={17} strokeWidth={active ? 2.25 : 2} aria-hidden="true" />
      {item.label}
    </Link>
  );
}

export function DesktopUserButton() {
  const pathname = usePathname() ?? "/";
  if (pathname.startsWith("/sign-in")) return null;
  return (
    <div className="hidden items-center gap-2 md:flex">
      <ThemeToggle />
      <UserButton />
    </div>
  );
}
