"use client";

import { useMemo } from "react";
import { Plug } from "lucide-react";

import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import { cn } from "@/lib/cn";
import { LANDING_FACT } from "@/lib/landing";
import { everywhereDemo, type EverywhereState } from "@/lib/landing-demos";
import { BrowserFrame } from "./device-frames";
import { DemoControl, useDemo } from "./demo-player";

const SURFACES = ["Phone", "Web app", "Ask", "Claude"] as const;

/**
 * "One log, four places": v1's collage, played as a sequence. The stalled
 * bench reaches the phone, then the web card, then Ask types its answer, then
 * Claude's streams in. The area fills with the story moving, not with more
 * cards (docs/design/LANDING-V3.md §3.4).
 */
export function EverywhereDemo() {
  const f = LANDING_FACT;
  const script = useMemo(() => everywhereDemo(f.ask.a, f.claude.a), [f]);
  const { rootRef, state, canPlay, userPaused, togglePause } = useDemo(script);
  const lit = (n: number) => state.stage >= n;
  const card = (n: number) =>
    cn(
      "transition-[opacity,transform,box-shadow] duration-500",
      lit(n) ? "translate-y-0 opacity-100" : "translate-y-2 opacity-35",
      state.stage === n && "shadow-[0_0_0_2px_rgb(13_148_136/0.55),0_24px_60px_-30px_rgb(13_148_136/0.6)]",
    );

  return (
    <div ref={rootRef}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <ol className="flex flex-wrap gap-2" aria-label="Where the fact shows up, in order">
          {SURFACES.map((s, i) => (
            <li
              key={s}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-300",
                lit(i + 1) ? "border-teal-600/40 bg-teal-600/10 text-teal-800 dark:border-teal-400/40 dark:text-teal-200" : "border-hairline text-muted",
              )}
            >
              {s}
            </li>
          ))}
        </ol>
        {canPlay ? <DemoControl paused={userPaused} onToggle={togglePause} label="the sequence" /> : null}
      </div>

      <div className="relative grid gap-5 sm:grid-cols-6">
        {/* Phone: a notification-sized line, the way it reaches you. */}
        <div className={cn("flex items-center gap-3 self-center rounded-2xl border border-hairline bg-surface-1 p-4 sm:col-span-2 sm:order-2", card(1))}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
            <InclineMark size={22} />
          </span>
          <div className="min-w-0">
            <p className="flex justify-between gap-3 text-xs text-muted">
              <span>Incline</span>
              <span>now</span>
            </p>
            <p className="text-sm font-medium">{f.phone}</p>
          </div>
        </div>

        {/* Web: a card with the flat line that gives it away. */}
        <BrowserFrame className={cn("sm:order-1 sm:col-span-4", card(2))}>
          <div className="p-5">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{f.web.title}</p>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors duration-300",
                  lit(2) ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-surface-2 text-muted",
                )}
              >
                {lit(2) ? f.web.status : "Checking"}
              </span>
            </div>
            <svg viewBox="0 0 240 64" className="mt-4 h-16 w-full" aria-hidden="true">
              <polyline
                points="0,56 30,50 60,44 90,36 120,28 150,22 180,22 210,22 240,22"
                fill="none"
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-teal-600 dark:stroke-teal-400"
              />
              <line
                x1="150"
                y1="22"
                x2="240"
                y2="22"
                strokeWidth="10"
                strokeLinecap="round"
                className={cn("stroke-amber-500/25 transition-opacity duration-500", lit(2) ? "opacity-100" : "opacity-0")}
              />
            </svg>
            <p className="mt-2 text-sm text-muted">{f.web.detail}</p>
          </div>
        </BrowserFrame>

        {/* Ask: a conversation, typed out. */}
        <div className={cn("rounded-3xl border border-hairline bg-surface-1 p-5 sm:order-3 sm:col-span-3", card(3))}>
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">{f.ask.q}</p>
          <div className="mt-3 flex gap-2.5">
            <span className="mt-0.5 shrink-0">
              <Mascot mood={lit(3) && state.ask.length < f.ask.a.length ? "think" : "idle"} size={22} />
            </span>
            <Typed full={f.ask.a} shown={state.ask} />
          </div>
        </div>

        {/* Claude: the connector, answering in its own voice. */}
        <div className={cn("rounded-3xl bg-zinc-900 p-5 text-zinc-50 sm:order-4 sm:col-span-3 dark:bg-zinc-800", card(4))}>
          <p className="flex items-center gap-2 text-xs text-zinc-300">
            <Plug size={13} aria-hidden="true" /> Claude, using Incline
          </p>
          <p className="mt-3 text-sm font-semibold">{f.claude.q}</p>
          <Typed full={f.claude.a} shown={state.claude} className="mt-2 text-zinc-200" />
        </div>
      </div>
    </div>
  );
}

/**
 * Typed text that never moves the layout: the full answer holds the space
 * (and is what screen readers get), the typed part draws over it.
 */
function Typed({ full, shown, className }: { full: string; shown: EverywhereState["ask"]; className?: string }) {
  return (
    <p className={cn("grid text-sm", className)}>
      <span className="invisible col-start-1 row-start-1">{full}</span>
      <span className="col-start-1 row-start-1" aria-hidden="true">
        {shown}
      </span>
      <span className="sr-only">{full}</span>
    </p>
  );
}
