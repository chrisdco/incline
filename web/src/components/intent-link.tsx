"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, type AnchorHTMLAttributes } from "react";

import { reportPending } from "@/lib/pending-nav";

/** Long enough that sweeping the pointer across a menu doesn't load every page in it. */
const DWELL_MS = 50;
/** The page you are on comes first: its own data and charts get this long before the menu's pages load. */
const SETTLE_MS = 1500;

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  /**
   * Before any intent: "page" loads the whole page once the current one has
   * settled (the sidebar: few links, clicked constantly), "outline" only its
   * loading outline, "none" nothing (long lists).
   */
  idle?: "page" | "outline" | "none";
  /** false: nothing loads before the click, for pages that do something when opened (a conversation marks its reply read). */
  early?: boolean;
};

/**
 * A link whose page is loaded the moment you aim at it (pointer, keyboard
 * focus or finger down), data included, so the click has nothing to wait for.
 * If the click does come first, the sidebar and main area answer at once
 * through lib/pending-nav. Next prefetches in production only; `next dev`
 * gets the second half. See docs/design/WEB-PASS.md "Instant navigation".
 */
export function IntentLink({ idle = "none", early = true, children, onPointerEnter, onPointerLeave, onFocus, onTouchStart, ...rest }: Props) {
  const [pointed, setAimed] = useState(false);
  const aimed = pointed && early;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (idle !== "page" || savesData()) return;
    const t = setTimeout(() => setAimed(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [idle]);
  return (
    <Link
      {...rest}
      prefetch={aimed ? true : idle === "none" ? false : null}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType === "mouse") timer.current = setTimeout(() => setAimed(true), DWELL_MS);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        clearTimeout(timer.current);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        setAimed(true);
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        setAimed(true);
      }}
    >
      {children}
      <Report href={rest.href} />
    </Link>
  );
}

function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** Tells the shell which page was clicked while its answer is on the way. */
function Report({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (pending) return reportPending(href);
  }, [pending, href]);
  return null;
}
