"use client";

import { useEffect } from "react";

import { NAV } from "@/lib/nav";

/** Detail pages compile on their own; an id that matches nothing is enough. */
const DETAIL = ["/programs", "/routines", "/workouts", "/exercises"].map((p) => `${p}/00000000-0000-4000-8000-000000000000`);

/**
 * `next dev` only: it compiles a page on its first visit, which is a wait of
 * seconds per click. This visits each sidebar page once in the background, one at a
 * time, so they are compiled by the time you click. Once per run of the server.
 */
export function DevWarm({ server }: { server: number }) {
  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      if (sessionStorage.getItem("incline.dev-warm") === String(server)) return;
      for (const path of [...NAV.filter((n) => n.section && !n.admin).map((n) => n.href), ...DETAIL]) {
        await fetch(path, { signal: stop.signal }).then((r) => r.text()).catch(() => null);
        if (stop.signal.aborted) return;
      }
      sessionStorage.setItem("incline.dev-warm", String(server));
    }, 1000);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [server]);
  return null;
}
