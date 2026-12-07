"use client";

import { useEffect, useRef, useState } from "react";

import { BodyHeatMap } from "@/components/body-heat-map";
import { cn } from "@/lib/cn";
import { BrowserFrame } from "./device-frames";

/** Sample week (labelled on the page). Chest is the drop the copy talks about. */
const WEEK = [
  { muscle: "Chest", now: 9, last: 14 },
  { muscle: "Back", now: 10, last: 10 },
  { muscle: "Quads", now: 12, last: 11 },
  { muscle: "Shoulders", now: 8, last: 7 },
  { muscle: "Hamstrings", now: 6, last: 6 },
] as const;
const MAX = 14;

/**
 * "Progress you can read", drawn: the web app's week view with the body map,
 * sets per muscle against last week (chest's drop called out in amber, the
 * way the app flags it), and the stalled lift with its one fix. Bars fill in
 * once when the panel comes on screen; reduced motion shows them full.
 */
export function ProgressPanel() {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref}>
      <BrowserFrame>
        <div className="grid gap-5 p-5 sm:grid-cols-[auto_1fr] sm:gap-6">
          <BodyHeatMap
            size="sm"
            counts={{ chest: 9, shoulders: 8, triceps: 6, quads: 12, hamstrings: 6, back: 10, biceps: 4 }}
            label="Example body map: legs and back most worked, chest lighter"
            className="self-center lg:[&_svg]:h-40"
          />
          <div>
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">This week</p>
              <p className="text-xs text-muted">sets, against last week</p>
            </div>
            <ul className="mt-3 space-y-2.5">
              {WEEK.map((w) => {
                const down = w.now < w.last;
                return (
                  <li key={w.muscle} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-3 text-sm">
                    <span className={cn(down && "font-semibold")}>{w.muscle}</span>
                    <span className="relative h-2.5 rounded-full bg-surface-2" aria-hidden="true">
                      {/* last week: the ghost behind */}
                      <span className="absolute inset-y-0 left-0 rounded-full bg-foreground/10" style={{ width: `${(w.last / MAX) * 100}%` }} />
                      <span
                        className={cn(
                          "absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-[cubic-bezier(.2,0,0,1)] motion-reduce:transition-none",
                          down ? "bg-amber-500" : "bg-teal-600 dark:bg-teal-400",
                        )}
                        style={{ width: shown ? `${(w.now / MAX) * 100}%` : "0%" }}
                      />
                    </span>
                    <span className={cn("text-right tabular-nums", down ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted")}>
                      {w.now}
                      {down ? <span className="font-normal"> / {w.last}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <span className="sr-only">
              {WEEK.map((w) => `${w.muscle} ${w.now} sets, last week ${w.last}`).join(". ")}
            </span>
          </div>
        </div>

        <div className="border-t border-hairline p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">Bench press</p>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">Stalled</span>
          </div>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">What</dt>
              <dd>80 kg × 5, three sessions</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Likely why</dt>
              <dd>Chest sets fell 14 → 9</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">One fix</dt>
              <dd className="font-semibold text-teal-700 dark:text-teal-300">Add a set Thursday, then 82.5 kg</dd>
            </div>
          </dl>
        </div>
      </BrowserFrame>
    </div>
  );
}
