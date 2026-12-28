"use client";

import { useEffect, useState, type ReactNode } from "react";

import { RouteSkeleton } from "@/components/route-skeleton";
import { usePendingHref } from "@/lib/pending-nav";

/** A page that is already loaded lands well inside this, so no outline flashes. */
const GRACE_MS = 80;

/** The page, or the clicked page's outline while the server hasn't answered. */
export function PendingMain({ children }: { children: ReactNode }) {
  const href = usePendingHref();
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!href) return;
    const t = setTimeout(() => setLate(href), GRACE_MS);
    return () => {
      clearTimeout(t);
      setLate(null);
    };
  }, [href]);
  const show = href !== null && late === href;
  return (
    <>
      {/* Hidden, not removed: a click that goes nowhere gives the page back as it was. */}
      <div hidden={show}>{children}</div>
      {show ? <RouteSkeleton path={href.split(/[?#]/)[0]!} /> : null}
    </>
  );
}
