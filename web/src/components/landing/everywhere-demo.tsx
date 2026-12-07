"use client";

import { useState } from "react";
import { Plug } from "lucide-react";

import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import { cn } from "@/lib/cn";
import { LANDING_FACT } from "@/lib/landing";
import { EVERYWHERE_DEMO } from "@/lib/landing-demos";
import { BrowserFrame } from "./device-frames";
import { DemoControl, useDemo } from "./demo-player";

const SURFACES = ["Phone", "Web app", "Ask", "Claude"] as const;

/**
 * "One log, four places": v1's collage, played as a sequence. The stalled
 * bench reaches the phone, then the web card, then Ask types its answer, then
 * Claude's streams in. The area fills with the story moving, not with more
 * cards (docs/design/LANDING-V3.md §3.4). Click a surface (or its card) to
 * look at it: the sequence stops there until play.
 */
export function EverywhereDemo() {
  const f = LANDING_FACT;
  const { rootRef, state, canPlay, userPaused, togglePause, pause } = useDemo(EVERYWHERE_DEMO);
  // A surface the visitor picked wins over the script until they press play.
  const [picked, setPicked] = useState<number | null>(null);
  const stage = picked ?? state.stage;
  const pick = (n: number) => {
    setPicked(n);
    pause();
  };
  const onToggle = () => {
    if (userPaused) setPicked(null);
    togglePause();
  };
  // Stage 0 is the rest pose: all four at full strength. Otherwise one is lit
  // and the rest step back a little (never blank).
  const lit = (n: number) => stage === 0 || stage === n;
  const card = (n: number) =>
    cn(
      "cursor-pointer transition-[opacity,box-shadow] duration-500",
      lit(n) ? "opacity-100" : "opacity-60 hover:opacity-90",
      stage === n && "shadow-[0_0_0_2px_rgb(13_148_136/0.55),0_24px_60px_-30px_rgb(13_148_136/0.6)]",
    );

  return (
    <div ref={rootRef} className="group/demo">
      <div className="mb-5 flex items-center justify-between gap-3">
        <ol className="flex flex-wrap gap-2" aria-label="Where the fact shows up, in order">
          {SURFACES.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => pick(i + 1)}
                aria-pressed={stage === i + 1}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs font-semibold transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
                  stage === i + 1
                    ? "border-teal-600/40 bg-teal-600/10 text-teal-800 dark:border-teal-400/40 dark:text-teal-200"
                    : "border-hairline text-muted hover:text-foreground",
                )}
              >
                {s}
              </button>
            </li>
          ))}
        </ol>
        {canPlay ? <DemoControl paused={userPaused} onToggle={onToggle} label="the sequence" /> : null}
      </div>

      <div className="relative grid gap-5 sm:grid-cols-6">
        {/* Phone: a notification-sized line, the way it reaches you. */}
        <div onClick={() => pick(1)} className={cn("flex items-center gap-3 self-center rounded-2xl border border-hairline bg-surface-1 p-4 sm:col-span-6", card(1))}>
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
        <BrowserFrame onClick={() => pick(2)} className={cn("sm:col-span-6", card(2))}>
          <div className="p-5">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{f.web.title}</p>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors duration-300",
                  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                )}
              >
                {f.web.status}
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
                className="stroke-amber-500/25"
              />
            </svg>
            <p className="mt-2 text-sm text-muted">{f.web.detail}</p>
          </div>
        </BrowserFrame>

        {/* Ask: a conversation, typed out. */}
        <div onClick={() => pick(3)} className={cn("rounded-3xl border border-hairline bg-surface-1 p-5 sm:col-span-3", card(3))}>
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">{f.ask.q}</p>
          <div className="mt-3 flex gap-2.5">
            <span className="mt-0.5 shrink-0">
              <Mascot mood={stage === 3 ? "think" : "idle"} size={22} />
            </span>
            <p className="text-sm">{f.ask.a}</p>
          </div>
        </div>

        {/* Claude: the connector, answering in its own voice. */}
        <div onClick={() => pick(4)} className={cn("rounded-3xl bg-zinc-900 p-5 text-zinc-50 sm:col-span-3 dark:bg-zinc-800", card(4))}>
          <p className="flex items-center gap-2 text-xs text-zinc-300">
            <Plug size={13} aria-hidden="true" /> Claude, using Incline
          </p>
          <p className="mt-3 text-sm font-semibold">{f.claude.q}</p>
          <p className="mt-2 text-sm text-zinc-200">{f.claude.a}</p>
        </div>
      </div>
      <p className="mt-3 text-right text-xs text-muted">Sample data</p>
    </div>
  );
}
