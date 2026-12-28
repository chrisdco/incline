"use client";

import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useUser } from "@/lib/client-auth";
import { DEMO, DEMO_NAME } from "@/lib/demo/flag";
import { Bot, ChevronDown, Download, Menu, PanelLeftClose, PanelLeftOpen, Search, Upload, UserRound, X } from "lucide-react";
import { Suspense, use, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { IntentLink } from "@/components/intent-link";
import { cn } from "@/lib/cn";
import { useNav } from "@/components/access-provider";
import { NAV_SECTIONS, isActive, isTyping, type NavItem } from "@/lib/nav";
import { usePendingHref } from "@/lib/pending-nav";
import type { ShellData } from "@/lib/shell";
import { ThemeToggle } from "@/components/theme-toggle";
import { Mascot } from "@/components/mascot";
import { OPEN_PALETTE_EVENT, PaletteButton } from "@/components/command-palette";

/**
 * App shell navigation (docs/design/WEB-PASS.md §2).
 *
 * Desktop: a sidebar that carries state, not just links. A Today block (the
 * next session from the active plan), groups that fold, live children (the
 * active plan under Plans, its key lifts under Progress), an unread count on
 * Inbox, and an account row whose menu holds the rare pages. Ctrl+B folds it
 * to an icon rail; the choice is remembered per browser.
 *
 * Phone width: a top bar (brand, search, theme, account) and a bottom bar
 * like the app's tabs, with More opening every page as a sheet.
 *
 * `shell` is a promise from the layout, so links paint at once and the live
 * parts stream in behind their own skeletons.
 */

// ── Remembered UI state (localStorage, shared across tabs) ─────────────────

const PREF_EVENT = "incline:shell-pref";

function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

function subscribePref(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(PREF_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PREF_EVENT, cb);
  };
}

function usePref(key: string, fallback: boolean): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(subscribePref, () => readPref(key, fallback), () => fallback);
  const set = useCallback(
    (next: boolean) => {
      try {
        localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // Private mode: the choice lasts this page only.
      }
      window.dispatchEvent(new Event(PREF_EVENT));
    },
    [key],
  );
  return [value, set];
}

const RAIL_KEY = "incline.shell.rail";
const groupKey = (id: string) => `incline.shell.group.${id}`;

// ── Shared pieces ──────────────────────────────────────────────────────────

const ROW = "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors motion-reduce:transition-none";
const ROW_IDLE = "text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100";
const ROW_ON = "bg-zinc-100 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-white";

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-auto min-w-5 rounded-full bg-teal-100 px-1.5 text-center text-[11px] leading-5 font-semibold text-teal-800 tabular-nums dark:bg-teal-900 dark:text-teal-200">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

function InboxCount({ shell }: { shell: Promise<ShellData> }) {
  return <Count n={use(shell).unread} />;
}

/** Demo mode has no Clerk: a plain avatar that opens Profile. */
function DemoAccountButton() {
  return (
    <IntentLink idle="outline" href="/profile" aria-label="Profile" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800 dark:bg-teal-900 dark:text-teal-200">
      {DEMO_NAME[0]}
    </IntentLink>
  );
}

/** Account menu: Clerk's menu plus the pages that left the sidebar. */
const AccountButton = DEMO ? DemoAccountButton : ClerkAccountButton;

function ClerkAccountButton() {
  const connected = useNav().some((n) => n.href === "/connected-ai");
  return (
    <UserButton>
      <UserButton.MenuItems>
        <UserButton.Link label="Profile" labelIcon={<UserRound size={14} />} href="/profile" />
        <UserButton.Link label="Import" labelIcon={<Upload size={14} />} href="/import" />
        <UserButton.Link label="Export" labelIcon={<Download size={14} />} href="/export" />
        {connected ? <UserButton.Link label="Connected AI" labelIcon={<Bot size={14} />} href="/connected-ai" /> : null}
      </UserButton.MenuItems>
    </UserButton>
  );
}

function AccountName() {
  const { user } = useUser();
  const name = user?.firstName || user?.fullName || user?.username || "Your account";
  return <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>;
}

// ── Today block ────────────────────────────────────────────────────────────

const TODAY_TONE: Record<ShellData["today"]["state"], string> = {
  session: "bg-teal-500",
  rest: "bg-zinc-400",
  finished: "bg-amber-500",
  none: "bg-zinc-300 dark:bg-zinc-600",
};

function TodayCard({ shell, onNavigate }: { shell: Promise<ShellData>; onNavigate?: () => void }) {
  const { today } = use(shell);
  return (
    <IntentLink idle="outline"
      href={today.href}
      onClick={onNavigate}
      className="block rounded-xl border border-hairline bg-background px-3 py-2.5 transition-colors motion-reduce:transition-none hover:border-zinc-300 dark:hover:border-zinc-700"
    >
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
        <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", TODAY_TONE[today.state])} />
        Today
      </span>
      <span className="mt-0.5 block truncate text-sm font-semibold">{today.title}</span>
      {today.sub ? <span className="block truncate text-xs text-zinc-500">{today.sub}</span> : null}
    </IntentLink>
  );
}

function TodaySkeleton() {
  return (
    <div className="rounded-xl border border-hairline px-3 py-2.5" aria-hidden="true">
      <div className="h-3 w-10 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
      <div className="mt-1.5 h-4 w-32 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
      <div className="mt-1 h-3 w-24 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
    </div>
  );
}

// ── Nav rows ───────────────────────────────────────────────────────────────

function Children({ item, shell, pathname, onNavigate }: { item: NavItem; shell: Promise<ShellData>; pathname: string; onNavigate?: () => void }) {
  const data = use(shell);
  const kids: { name: string; href: string; hint: string | null }[] =
    item.nest === "plan"
      ? data.plan
        ? [{ name: data.plan.name, href: `/programs/${data.plan.id}`, hint: "Active" }]
        : []
      : item.nest === "lifts"
        ? data.keyLifts.slice(0, 4).map((l) => ({ name: l.name, href: l.href, hint: null }))
        : [];
  if (!kids.length) return null;
  return (
    <ul className="mt-0.5 ml-[18px] flex flex-col gap-0.5 border-l border-hairline pl-2.5">
      {kids.map((k) => {
        const on = pathname === k.href || pathname.startsWith(`${k.href}/`);
        return (
          <li key={k.href}>
            <IntentLink idle="outline" href={k.href} onClick={onNavigate} aria-current={on ? "page" : undefined} className={cn(ROW, "min-h-8 px-2 text-[13px]", on ? ROW_ON : ROW_IDLE)}>
              <span className="min-w-0 flex-1 truncate">{k.name}</span>
              {k.hint ? <span className="text-[11px] text-zinc-400">{k.hint}</span> : null}
            </IntentLink>
          </li>
        );
      })}
    </ul>
  );
}

function SideLink({
  item,
  pathname,
  rail,
  shell,
  trailing,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  rail: boolean;
  shell: Promise<ShellData>;
  trailing?: ReactNode;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const active = isActive(item, pathname);
  return (
    <li>
      <IntentLink idle="page"
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-keyshortcuts={`g ${item.key}`}
        title={rail ? item.label : `${item.label} (G then ${item.key.toUpperCase()})`}
        className={cn(ROW, active ? ROW_ON : ROW_IDLE, rail && "justify-center px-0")}
      >
        <Icon size={17} strokeWidth={active ? 2.25 : 1.9} aria-hidden="true" className="shrink-0" />
        <span className={cn("truncate", rail && "sr-only")}>{item.label}</span>
        {rail ? null : trailing}
      </IntentLink>
      {item.nest && !rail ? (
        <Suspense fallback={null}>
          <Children item={item} shell={shell} pathname={pathname} onNavigate={onNavigate} />
        </Suspense>
      ) : null}
    </li>
  );
}

function Group({ id, label, rail, children }: { id: string; label: string | null; rail: boolean; children: ReactNode }) {
  const [open, setOpen] = usePref(groupKey(id), true);
  if (!label) return <ul className="flex flex-col gap-0.5">{children}</ul>;
  if (rail) return <ul className="flex flex-col gap-0.5 border-t border-hairline pt-2">{children}</ul>;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-1 rounded-md px-2.5 pb-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
      >
        {label}
        <ChevronDown size={13} aria-hidden="true" className={cn("transition-transform duration-150 motion-reduce:transition-none", !open && "-rotate-90")} />
      </button>
      {open ? <ul className="flex flex-col gap-0.5">{children}</ul> : null}
    </div>
  );
}

function NavTree({ shell, pathname, rail, onNavigate }: { shell: Promise<ShellData>; pathname: string; rail: boolean; onNavigate?: () => void }) {
  const nav = useNav();
  return (
    <>
      {NAV_SECTIONS.map((section) => (
        <Group key={section.id} id={section.id} label={section.label} rail={rail}>
          {nav.filter((n) => n.section === section.id).map((item) => (
            <SideLink key={item.href} item={item} pathname={pathname} rail={rail} shell={shell} onNavigate={onNavigate} />
          ))}
        </Group>
      ))}
    </>
  );
}

function FooterLinks({ shell, pathname, rail, onNavigate }: { shell: Promise<ShellData>; pathname: string; rail: boolean; onNavigate?: () => void }) {
  const nav = useNav();
  return (
    <ul className="flex flex-col gap-0.5">
      {nav.filter((n) => n.section === "footer").map((item) => (
        <SideLink
          key={item.href}
          item={item}
          pathname={pathname}
          rail={rail}
          shell={shell}
          onNavigate={onNavigate}
          trailing={
            item.href === "/inbox" ? (
              <Suspense fallback={null}>
                <InboxCount shell={shell} />
              </Suspense>
            ) : null
          }
        />
      ))}
    </ul>
  );
}

/** Unread dot on More: the inbox lives in the sheet at phone width. */
function MoreDot({ shell }: { shell: Promise<ShellData> }) {
  const { unread } = use(shell);
  if (!unread) return null;
  return (
    <span className="block h-2 w-2 rounded-full bg-teal-500">
      <span className="sr-only">{unread} unread in inbox</span>
    </span>
  );
}

// ── Shell ──────────────────────────────────────────────────────────────────

export function Sidebar({ shell }: { shell: Promise<ShellData> }) {
  const here = usePathname() ?? "/";
  // The clicked page counts as current at once, not when it arrives.
  const pathname = usePendingHref()?.split(/[?#]/)[0] ?? here;
  const [rail, setRail] = usePref(RAIL_KEY, false);
  const [moreOpen, setMoreOpen] = useState(false);
  const bar = useNav().filter((n) => n.bar);

  // Ctrl/⌘+B folds the sidebar, like most editors and dashboards; Esc closes More.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !isTyping(e.target)) {
        e.preventDefault();
        setRail(!rail);
      }
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rail, setRail]);

  // Signed out there is nothing to navigate; the sign-in page has its own header.
  if (pathname.startsWith("/sign-in")) return null;
  const closeMore = () => setMoreOpen(false);

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto border-r border-hairline bg-surface-1 transition-[width] duration-150 motion-reduce:transition-none md:flex",
          rail ? "w-[60px]" : "w-64",
        )}
      >
        <div className={cn("flex items-center gap-2 pt-4 pb-3", rail ? "flex-col px-2" : "px-4")}>
          <IntentLink idle="outline" href="/" className="flex items-center gap-1.5" aria-label="Incline home">
            <Mascot mood="idle" size={20} />
            {rail ? null : <span className="text-[17px] font-extrabold tracking-tight">Incline</span>}
          </IntentLink>
          <button
            type="button"
            onClick={() => setRail(!rail)}
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
            aria-keyshortcuts="Control+B Meta+B"
            title={`${rail ? "Expand" : "Collapse"} sidebar (Ctrl B)`}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
              !rail && "ml-auto",
            )}
          >
            {rail ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          </button>
        </div>

        <div className={rail ? "px-2" : "px-3"}>
          {rail ? (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
              aria-label="Search"
              title="Search (Ctrl K)"
              className={cn(ROW, ROW_IDLE, "w-full justify-center px-0")}
            >
              <Search size={17} aria-hidden="true" />
            </button>
          ) : (
            <PaletteButton />
          )}
        </div>

        {rail ? null : (
          <div className="px-3 pt-3">
            <Suspense fallback={<TodaySkeleton />}>
              <TodayCard shell={shell} />
            </Suspense>
          </div>
        )}

        <nav aria-label="Main" className={cn("flex flex-1 flex-col gap-4 pt-4 pb-3", rail ? "px-2" : "px-3")}>
          <NavTree shell={shell} pathname={pathname} rail={rail} />
          <div className="mt-auto flex flex-col gap-2">
            <FooterLinks shell={shell} pathname={pathname} rail={rail} />
            <div className={cn("flex items-center gap-2 border-t border-hairline pt-3", rail && "flex-col")}>
              <AccountButton />
              {rail ? null : <AccountName />}
              <ThemeToggle />
            </div>
          </div>
        </nav>
      </aside>

      {/* Phone width: top bar */}
      <header className="sticky top-0 z-20 border-b border-hairline bg-background/90 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-2.5">
          <IntentLink idle="outline" href="/" className="flex items-center gap-1.5" aria-label="Incline home">
            <span className="text-lg font-extrabold tracking-tight">Incline</span>
            <Mascot mood="idle" size={20} />
          </IntentLink>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
              aria-label="Search"
              className="flex h-11 w-11 touch-manipulation items-center justify-center rounded-full border border-hairline text-zinc-500"
            >
              <Search size={17} aria-hidden="true" />
            </button>
            <ThemeToggle />
            <AccountButton />
          </div>
        </div>
      </header>

      {/* Phone width: bottom bar, like the app's tabs */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="grid auto-cols-fr grid-flow-col">
          {bar.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, pathname);
            return (
              <li key={item.href}>
                <IntentLink idle="outline"
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                    active ? "text-teal-700 dark:text-teal-300" : "text-zinc-500",
                  )}
                >
                  <Icon size={20} strokeWidth={active ? 2.25 : 1.9} aria-hidden="true" />
                  {item.label}
                </IntentLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-expanded={moreOpen}
              aria-controls="more-sheet"
              className="relative flex min-h-14 w-full touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-zinc-500"
            >
              <Menu size={20} aria-hidden="true" />
              More
              <span className="absolute top-2 right-[calc(50%-16px)]">
                <Suspense fallback={null}>
                  <MoreDot shell={shell} />
                </Suspense>
              </span>
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="All pages" id="more-sheet">
          <button type="button" aria-label="Close" onClick={closeMore} className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-hairline bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
            <div className="flex items-center justify-between pb-3">
              <span className="text-base font-semibold">All pages</span>
              <button type="button" onClick={closeMore} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-500">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <Suspense fallback={<TodaySkeleton />}>
              <TodayCard shell={shell} onNavigate={closeMore} />
            </Suspense>
            <div className="flex flex-col gap-4 pt-4">
              <NavTree shell={shell} pathname={pathname} rail={false} onNavigate={closeMore} />
              <FooterLinks shell={shell} pathname={pathname} rail={false} onNavigate={closeMore} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
