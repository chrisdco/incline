"use client";

import { Check, Timer } from "lucide-react";

import { Mascot } from "@/components/mascot";
import { cn } from "@/lib/cn";
import { HERO_DEMO, type HeroState } from "@/lib/landing-demos";
import { AndroidFrame, BrowserFrame } from "./device-frames";
import { DemoControl, DemoFinger, useDemo } from "./demo-player";

/*
 * The hero: the web app behind, the phone in front, one script driving both
 * (HERO_DEMO). You type 82.5 into set 3, tick it, rest starts and the face
 * lights up; a moment later the web chart takes the new point and the stall
 * badge flips. Both screens size their text in em off their own width
 * (container units), so they scale like screenshots instead of reflowing.
 */

const ROW = "grid grid-cols-[1.4em_1fr_3.4em_2.6em_2em] items-center gap-[0.5em]";
const TICK_ON = "bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950";

export function HeroDemo() {
  const { rootRef, state, finger, canPlay, userPaused, togglePause } = useDemo(HERO_DEMO);
  return (
    <div className="relative">
      <div ref={rootRef} className="relative aspect-[4/5] sm:aspect-square">
        <div
          role="img"
          aria-label="Example: logging 82.5 kg for 5 on the phone, and the web app's bench press chart taking the new best a moment later"
          className="absolute inset-0"
        >
          <BrowserFrame className="absolute top-0 right-0 w-[80%] sm:w-[86%]">
            <WebProgress s={state} />
          </BrowserFrame>
          <AndroidFrame className="absolute top-[16%] left-0 w-[58%] drop-shadow-[0_40px_50px_rgb(0_0_0/0.3)] sm:top-[14%] sm:w-[44%]">
            <PhoneSession s={state} />
          </AndroidFrame>
        </div>
        <DemoFinger finger={finger} />
      </div>
      <div className="mt-3 flex items-center justify-end gap-3 text-xs text-muted">
        <span>Sample data.</span>
        {canPlay ? <DemoControl paused={userPaused} onToggle={togglePause} label="the demo" /> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ phone */

function PhoneSession({ s }: { s: HeroState }) {
  return (
    <div className="h-full [container-type:inline-size]">
      <div className="relative h-full px-[1.3em] pt-[0.9em] text-[4.3cqw] leading-snug" aria-hidden="true">
        <div className="flex items-center justify-between pb-[1.2em] text-[0.8em] font-semibold">
          <span>9:41</span>
          <span className="h-[0.7em] w-[1.6em] rounded-sm bg-foreground/70" />
        </div>
        <div className="flex items-center justify-between">
          <p className="text-[1.15em] font-semibold">Push A</p>
          <p className="flex items-center gap-[0.3em] text-muted">
            <Timer className="h-[1em] w-[1em]" aria-hidden="true" /> 24:10
          </p>
        </div>

        <p className="mt-[1.2em] text-[1.1em] font-semibold text-teal-700 dark:text-teal-300">Bench press</p>
        <div className={cn(ROW, "mt-[0.5em] pb-[0.3em] text-[0.85em] text-muted")}>
          <span className="text-center">Set</span>
          <span className="text-center">Previous</span>
          <span className="text-center">kg</span>
          <span className="text-center">Reps</span>
          <span />
        </div>
        {[
          ["W", "40 kg × 8", "40", "8"],
          ["1", "80 kg × 5", "80", "5"],
          ["2", "80 kg × 5", "80", "5"],
        ].map(([n, prev, kg, reps]) => (
          <div key={n} className={cn(ROW, "bg-teal-600/10 py-[0.45em] dark:bg-teal-400/10")}>
            <span className={cn("text-center font-semibold", n === "W" && "text-amber-500")}>{n}</span>
            <span className="text-center text-muted">{prev}</span>
            <span className="text-center font-semibold">{kg}</span>
            <span className="text-center font-semibold">{reps}</span>
            <span className={cn("flex h-[1.9em] w-[1.9em] items-center justify-center justify-self-center rounded-full", TICK_ON)}>
              <Check className="h-[1.05em] w-[1.05em]" strokeWidth={3} />
            </span>
          </div>
        ))}
        {/* Set 3: the one the script works on. */}
        <div className={cn(ROW, "py-[0.45em] transition-colors duration-300", s.done && "bg-teal-600/10 dark:bg-teal-400/10")}>
          <span className="text-center font-semibold">3</span>
          <span className="text-center text-muted">80 kg × 5</span>
          <span
            data-demo="set3-kg"
            className={cn(
              "rounded-[0.5em] py-[0.25em] text-center font-semibold",
              !s.done && "bg-surface-2",
              !s.kg && "text-muted/60",
            )}
          >
            {s.kg || "80"}
          </span>
          <span className={cn("rounded-[0.5em] py-[0.25em] text-center font-semibold", !s.done && "bg-surface-2")}>5</span>
          <span
            data-demo="set3-tick"
            className={cn(
              "flex h-[1.9em] w-[1.9em] items-center justify-center justify-self-center rounded-full",
              s.done ? TICK_ON : "border border-hairline",
            )}
          >
            {s.done ? <Check className="h-[1.05em] w-[1.05em]" strokeWidth={3} /> : null}
          </span>
        </div>

        <div className={cn("mt-[0.8em] flex items-center gap-[0.5em] text-[0.9em]", !s.done && "invisible")}>
          <Mascot mood={s.mood} size={16} />
          <span className="font-semibold text-teal-700 dark:text-teal-300">+2.5 kg on last time</span>
        </div>

        <p className="mt-[1em] text-[1.1em] font-semibold text-teal-700 dark:text-teal-300">Overhead press</p>
        <div className={cn(ROW, "mt-[0.4em] text-muted")}>
          <span className="text-center">1</span>
          <span className="text-center">45 kg × 8</span>
          <span className="rounded-[0.5em] bg-surface-2 py-[0.25em] text-center text-foreground">45</span>
          <span className="rounded-[0.5em] bg-surface-2 py-[0.25em] text-center text-foreground">8</span>
          <span className="h-[1.9em] w-[1.9em] justify-self-center rounded-full border border-hairline" />
        </div>

        {/* Rest bar: slides up on the tick. */}
        <div
          className={cn(
            "absolute inset-x-[0.8em] bottom-[1.6em] rounded-[1em] bg-zinc-900 px-[1em] py-[0.8em] text-zinc-50 transition-[transform,opacity] duration-300 dark:bg-zinc-800",
            s.rest ? "translate-y-0 opacity-100" : "translate-y-[1.5em] opacity-0",
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-[0.9em] text-zinc-300">Rest</span>
            <span className="font-semibold tabular-nums">{s.rest ?? "2:00"}</span>
          </div>
          <div className="mt-[0.5em] h-[0.3em] overflow-hidden rounded-full bg-white/15">
            <div className="h-full w-[96%] rounded-full bg-teal-400" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ web */

function WebProgress({ s }: { s: HeroState }) {
  return (
    <div className="[container-type:inline-size]">
      <div className="p-[1.4em] text-[2.5cqw] leading-snug" aria-hidden="true">
        <div className="flex items-center justify-between">
          <p className="text-[1.6em] font-semibold tracking-tight">Progress</p>
          <span className="flex items-center gap-[0.4em] text-muted">
            <span className={cn("h-[0.5em] w-[0.5em] rounded-full", s.synced ? "bg-teal-500" : "bg-zinc-400")} />
            {s.synced ? "Synced just now" : "Up to date"}
          </span>
        </div>

        <div className="mt-[1em] rounded-[1em] border border-hairline p-[1.1em]">
          <div className="flex items-center justify-between">
            <p className="text-[1.15em] font-semibold">Bench press</p>
            <span
              className={cn(
                "rounded-full px-[0.7em] py-[0.15em] text-[0.85em] font-semibold transition-colors duration-300",
                s.synced
                  ? "bg-teal-500/15 text-teal-700 dark:text-teal-300"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
              )}
            >
              {s.synced ? "Moving again" : "Stalled"}
            </span>
          </div>
          <svg viewBox="0 0 400 120" className="mt-[0.8em] w-full" aria-hidden="true">
            {[24, 60, 96].map((y) => (
              <line key={y} x1="0" x2="400" y1={y} y2={y} strokeWidth="1" className="stroke-hairline" />
            ))}
            <polyline
              points="10,104 60,92 110,80 160,68 210,56 260,48 310,48 350,48"
              fill="none"
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-teal-600 dark:stroke-teal-400"
            />
            {/* The new set: drawn in when the phone's set lands. */}
            <line
              x1="350"
              y1="48"
              x2="392"
              y2="24"
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1"
              strokeDashoffset={s.synced ? 0 : 1}
              className="stroke-teal-600 transition-[stroke-dashoffset] duration-700 dark:stroke-teal-400"
            />
            <circle
              cx="392"
              cy="24"
              r="7"
              className={cn("fill-teal-600 transition-opacity delay-500 duration-200 dark:fill-teal-400", s.synced ? "opacity-100" : "opacity-0")}
            />
          </svg>
          <p className="mt-[0.5em] text-muted">
            Best{" "}
            <span className={cn("font-semibold transition-colors duration-300", s.synced ? "text-teal-700 dark:text-teal-300" : "text-foreground")}>
              {s.synced ? "82.5 kg × 5" : "80 kg × 5"}
            </span>
          </p>
        </div>

        <ul className="mt-[0.8em] divide-y divide-hairline">
          {[
            ["Squat", "Up 5 kg in 4 weeks"],
            ["Overhead press", "Up 2.5 kg"],
            ["Deadlift", "Holding at 140 kg × 3"],
          ].map(([n, t]) => (
            <li key={n} className="flex items-center justify-between py-[0.6em]">
              <span className="font-medium">{n}</span>
              <span className="text-muted">{t}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
