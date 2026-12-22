"use client";

import { useRouter, usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Search } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { cn } from "@/lib/cn";
import { Mascot } from "@/components/mascot";
import { useNav } from "@/components/access-provider";
import { isTyping } from "@/lib/nav";
import { paletteExercisesAction, paletteIndexAction, type PaletteEntry } from "@/lib/palette-actions";

/** Fired by the sidebar's search button; the palette listens once, in the layout. */
export const OPEN_PALETTE_EVENT = "incline:open-palette";

const G_WINDOW_MS = 1200;

type Item = PaletteEntry & { id: string; group: string; hint?: string; run?: () => void };
type Index = Awaited<ReturnType<typeof paletteIndexAction>>;

function matches(label: string, query: string): boolean {
  const hay = label.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t));
}

/**
 * Keyboard layer for the whole site, mounted once in the layout:
 * - Ctrl/⌘+K opens the command palette (pages, routines, programs, recent
 *   workouts, exercises, theme).
 * - G then a letter jumps to a page (letters live in lib/nav.ts).
 * - D on its own switches light/dark.
 * Single-key shortcuts are ignored while typing in a field.
 */
export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const { resolvedTheme, setTheme } = useTheme();
  // The theme is only known in the browser; the server renders a neutral label
  // so hydration matches (a mismatch here tore down the page's streamed sections).
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [index, setIndex] = useState<Index | null>(null);
  const [exercises, setExercises] = useState<PaletteEntry[]>([]);
  const [, startTransition] = useTransition();
  const gAt = useRef(0);
  const searchSeq = useRef(0);

  const nav = useNav();
  const signedOut = pathname.startsWith("/sign-in") || pathname.startsWith("/join");

  const toggleTheme = useCallback(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"), [resolvedTheme, setTheme]);

  const show = useCallback(() => {
    setQuery("");
    setActive(0);
    setExercises([]);
    setOpen(true);
    // Names only; cached in memory for this tab, refreshed on every open.
    startTransition(async () => {
      try {
        setIndex(await paletteIndexAction());
      } catch {
        // Offline or signed out: pages and actions still work.
      }
    });
  }, []);

  const close = useCallback(() => setOpen(false), []);

  // Open/close the native modal dialog (focus trap, Esc, inert background).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Global keys.
  useEffect(() => {
    if (signedOut) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialogRef.current?.open) close();
        else show();
        return;
      }
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || dialogRef.current?.open) return;
      const key = e.key.toLowerCase();
      const now = performance.now();
      if (now - gAt.current < G_WINDOW_MS) {
        gAt.current = 0;
        const target = nav.find((n) => n.key === key);
        if (target) {
          e.preventDefault();
          router.push(target.href);
        }
        return;
      }
      if (key === "g") {
        gAt.current = now;
        return;
      }
      if (key === "d") toggleTheme();
    };
    const onOpen = () => show();
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, [signedOut, router, show, close, toggleTheme, nav]);

  // Exercise lookup: debounced, last request wins.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    const seq = ++searchSeq.current;
    if (q.length < 2) {
      const t = setTimeout(() => setExercises([]), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(async () => {
      try {
        const rows = await paletteExercisesAction(q);
        if (seq === searchSeq.current) setExercises(rows);
      } catch {
        if (seq === searchSeq.current) setExercises([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query, open]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim();
    const pages: Item[] = nav.map((n) => ({ id: `page:${n.href}`, group: "Pages", href: n.href, label: n.label, hint: `G ${n.key.toUpperCase()}` }));
    const actions: Item[] = [
      { id: "action:theme", group: "Actions", href: "", label: hydrated ? (resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode") : "Switch theme", hint: "D", run: toggleTheme },
    ];
    const rest: Item[] = [
      ...(index?.routines ?? []).map((r) => ({ ...r, id: `r:${r.href}`, group: "Routines" })),
      ...(index?.programs ?? []).map((p) => ({ ...p, id: `p:${p.href}`, group: "Plans" })),
      ...(index?.workouts ?? []).map((w) => ({ ...w, id: `w:${w.href}`, group: "Recent workouts" })),
    ];
    if (!q) return [...pages, ...actions, ...rest.filter((i) => i.group === "Recent workouts").slice(0, 5)];
    const ex: Item[] = exercises.map((e) => ({ ...e, id: `e:${e.href}`, group: "Exercises" }));
    return [...pages, ...actions, ...rest].filter((i) => matches(i.label, q)).slice(0, 30).concat(ex);
  }, [query, index, exercises, resolvedTheme, toggleTheme, hydrated, nav]);

  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  const choose = (item: Item | undefined) => {
    if (!item) return;
    close();
    if (item.run) item.run();
    else router.push(item.href);
  };

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((activeIndex + 1) % Math.max(1, items.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((activeIndex - 1 + items.length) % Math.max(1, items.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[activeIndex]);
    }
  };

  // Keep the highlighted row in view while arrowing.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, listId]);

  if (signedOut) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={close}
      onClick={(e) => {
        if (e.target === dialogRef.current) close();
      }}
      aria-label="Command palette"
      className="mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] max-w-none overflow-visible rounded-2xl border border-hairline bg-surface-1 p-0 text-foreground backdrop:bg-black/40"
    >
      {/* Tilt looks over the edge at what you type; it searches when nothing matches. Behind the panel, so only the top shows. */}
      {open ? (
        <span className="pointer-events-none absolute -top-[22px] right-6" aria-hidden="true">
          <Mascot mood="idle" {...(items.length === 0 ? { act: "search" as const } : { gaze: "down" as const })} size={24} />
        </span>
      ) : null}
      <div className="flex items-center gap-2 border-b border-hairline px-4">
        <Search size={16} className="shrink-0 text-zinc-500" aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onInputKey}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items.length > 0 ? `${listId}-${activeIndex}` : undefined}
          aria-autocomplete="list"
          placeholder="Jump to a page, routine, workout or exercise…"
          className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-500"
          autoComplete="off"
          spellCheck={false}
        />
        <kbd className="hidden rounded-md border border-hairline px-1.5 py-0.5 text-[11px] text-zinc-500 sm:block">Esc</kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="max-h-[min(24rem,60vh)] overflow-y-auto p-2">
        {items.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-zinc-500">Nothing matches “{query}”</li>
        ) : (
          items.map((item, i) => (
            <li key={item.id} role="presentation">
              {i === 0 || items[i - 1].group !== item.group ? (
                <p className="px-3 pt-2 pb-1 text-xs font-medium text-zinc-500" aria-hidden="true">
                  {item.group}
                </p>
              ) : null}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseMove={() => {
                  if (i !== activeIndex) setActive(i);
                }}
                onClick={() => choose(item)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm",
                  i === activeIndex ? "bg-surface-2" : "",
                )}
              >
                <span className="min-w-0 truncate">{item.label}</span>
                <span className="shrink-0 text-xs text-zinc-500">
                  {item.hint ? <kbd className="font-sans">{item.hint}</kbd> : item.sub}
                </span>
              </div>
            </li>
          ))
        )}
      </ul>
      <p className="border-t border-hairline px-4 py-2 text-[11px] text-zinc-500">
        ↑↓ to move · Enter to open · G then a letter jumps to a page · D switches theme
      </p>
    </dialog>
  );
}

const noop = () => () => {};

/** Sidebar entry point for mouse users; shows the shortcut (⌘K on a Mac). */
export function PaletteButton({ className }: { className?: string }) {
  const mac = useSyncExternalStore(noop, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false);
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
      aria-keyshortcuts="Control+K Meta+K"
      className={cn(
        "flex w-full items-center gap-2 rounded-xl border border-hairline px-3 py-2 text-sm text-zinc-500 transition-colors motion-reduce:transition-none hover:text-foreground",
        className,
      )}
    >
      <Search size={15} aria-hidden="true" />
      <span className="flex-1 text-left">Search</span>
      <kbd className="rounded-md border border-hairline px-1.5 text-[11px]">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}
