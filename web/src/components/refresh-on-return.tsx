"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const AWAY_MS = 30_000;

/**
 * Pages stay in the browser's cache for minutes so moving around is instant.
 * Data changes on the phone, so coming back to this tab after a while loads
 * the page again behind what is on screen, and drops the older copies.
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let left: number | null = null;
    const leave = () => {
      left ??= Date.now();
    };
    const back = () => {
      if (document.visibilityState !== "visible") return;
      if (left !== null && Date.now() - left > AWAY_MS) router.refresh();
      left = null;
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? leave() : back());
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);
  return null;
}
