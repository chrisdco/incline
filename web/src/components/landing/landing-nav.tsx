"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Download, Menu, X } from "lucide-react";

import { InclineMark } from "@/components/incline-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";
import { ANDROID_URL, LANDING_NAV } from "@/lib/landing";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
/** Plain timing everywhere (no springs, AGENTS.md). */
const TWEEN = { type: "tween", ease: [0.2, 0, 0, 1], duration: 0.2 } as const;

/**
 * The landing nav as a floating island (Raycast's shape, Linear's restraint;
 * docs/design/LANDING-V3.md §3.2). A soft surface from the start (the hero's
 * dots run under it), plus a hairline and a shadow once the page moves. A pill slides between links on
 * hover, the section in view stays marked, and phones get a real menu.
 */
export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The section in view: whichever crosses a line a third of the way down.
  useEffect(() => {
    const els = LANDING_NAV.map((l) => document.getElementById(l.id)).filter((e): e is HTMLElement => !!e);
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        setActive(LANDING_NAV.find((l) => seen.get(l.id))?.id ?? null);
      },
      { rootMargin: "-33% 0px -66% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  // Menu: Escape and outside taps close it; focus goes in, then back to the button.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const raised = scrolled || open;

  return (
    <header className="sticky top-3 z-40 px-3">
      <div
        className={cn(
          "mx-auto flex h-14 max-w-5xl items-center justify-between rounded-full border pr-2 pl-4 transition-[background-color,border-color,box-shadow] duration-200",
          // Always a surface: the hero's dot field runs under it, and bare
          // links over dots don't read. Scrolling adds the edge and the lift.
          "landing-island",
          raised ? "border-hairline shadow-[0_12px_40px_-18px_rgb(0_0_0/0.35)]" : "border-transparent",
        )}
      >
        <Link href="/" className={`flex items-end gap-1.5 rounded-full px-1 py-1 ${FOCUS}`} aria-label="Incline home">
          {/* Mark sits on the word's baseline at its ascender height, not taller. */}
          <InclineMark size={17} className="mb-[3px]" />
          <span className="text-base leading-none font-semibold tracking-tight">Incline</span>
        </Link>

        <nav aria-label="Sections" className="hidden lg:block" onMouseLeave={() => setHover(null)}>
          <ul className="flex items-center">
            {LANDING_NAV.map((l) => {
              const on = active === l.id;
              return (
                <li key={l.id} className="relative">
                  {hover === l.id ? (
                    <motion.span
                      layoutId="nav-hover"
                      transition={TWEEN}
                      className="absolute inset-0 rounded-full bg-surface-2"
                      aria-hidden="true"
                    />
                  ) : null}
                  <a
                    href={`#${l.id}`}
                    onMouseEnter={() => setHover(l.id)}
                    onFocus={() => setHover(l.id)}
                    aria-current={on ? "location" : undefined}
                    className={cn(
                      "relative flex h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors",
                      on ? "text-foreground" : "text-foreground/65 hover:text-foreground",
                      FOCUS,
                    )}
                  >
                    {l.label}
                    {on ? (
                      <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-teal-600 dark:bg-teal-400" aria-hidden="true" />
                    ) : null}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link href="/sign-in" className={`hidden h-9 items-center rounded-full px-3 text-sm font-medium hover:bg-surface-2 sm:flex ${FOCUS}`}>
            Sign in
          </Link>
          <a
            href={ANDROID_URL}
            className={`hidden h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 sm:inline-flex ${FOCUS}`}
          >
            <Download size={15} aria-hidden="true" /> Get it for Android
          </a>
          <button
            ref={buttonRef}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? "Close menu" : "Open menu"}
            className={`flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface-2 lg:hidden ${FOCUS}`}
          >
            {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            ref={menuRef}
            id={menuId}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={TWEEN}
            className="landing-island mx-auto mt-2 max-w-5xl rounded-3xl border border-hairline p-2 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.4)] lg:hidden"
          >
            <nav aria-label="Sections">
              <ul>
                {LANDING_NAV.map((l) => (
                  <li key={l.id}>
                    <a
                      href={`#${l.id}`}
                      onClick={() => setOpen(false)}
                      className={`flex h-12 items-center rounded-2xl px-4 text-base font-medium hover:bg-surface-2 ${FOCUS}`}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-2 grid gap-2 border-t border-hairline p-2 pt-4">
              <a
                href={ANDROID_URL}
                className={`flex h-12 items-center justify-center gap-2 rounded-full bg-foreground text-sm font-semibold text-background ${FOCUS}`}
              >
                <Download size={16} aria-hidden="true" /> Get it for Android
              </a>
              <Link
                href="/sign-in"
                className={`flex h-12 items-center justify-center rounded-full border border-hairline text-sm font-semibold ${FOCUS}`}
              >
                Sign in to the web app
              </Link>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
