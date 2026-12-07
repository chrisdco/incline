"use client";

import { Check, Plus, X } from "lucide-react";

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
    <div className="group/demo relative">
      <div ref={rootRef} className="relative aspect-[5/8] sm:aspect-square">
        <div
          role="img"
          aria-label="Example: logging 82.5 kg for 5 on the phone, and the web app's bench press chart taking the new best a moment later"
          className="absolute inset-0"
        >
          <BrowserFrame className="absolute top-0 right-0 w-[74%] sm:w-[86%]">
            <WebProgress s={state} />
          </BrowserFrame>
          <AndroidFrame className="absolute top-[8%] left-0 w-[66%] drop-shadow-[0_40px_50px_rgb(0_0_0/0.3)] sm:top-[14%] sm:w-[44%]">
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

const DONE_ROW = "bg-teal-600/10 dark:bg-teal-400/10";
const BOX = "rounded-[0.5em] bg-surface-2 py-[0.25em] text-center text-foreground";

/** The column labels, as the app's exercise block lays them out. */
function SetHeader() {
  return (
    <div className={cn(ROW, "mt-[0.6em] pb-[0.25em] text-[0.75em] font-semibold text-muted")}>
      <span className="text-center">Set</span>
      <span className="text-center">Previous</span>
      <span className="text-center">kg</span>
      <span className="text-center">Reps</span>
      <span className="text-center">Done</span>
    </div>
  );
}

function AddSet() {
  return (
    <div className="mt-[0.5em] flex items-center justify-center gap-[0.3em] rounded-[0.7em] bg-surface-2 py-[0.45em] text-[0.85em] font-medium">
      <Plus className="h-[1em] w-[1em]" /> Add set
    </div>
  );
}

function Stat({ label, value, last }: { label: string; value: string; last: string }) {
  return (
    <div>
      <p className="text-[0.75em] text-muted">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
      <p className="text-[0.7em] text-muted">Last {last}</p>
    </div>
  );
}

/**
 * The active session, laid out like the app's session screen
 * (src/app/session/[id].tsx): discard, name and Finish; duration, volume and
 * sets against last time; then exercise blocks with set rows
 * (set-row.tsx: number, previous as plain text, kg, reps, tick) and Add set.
 */
function PhoneSession({ s }: { s: HeroState }) {
  return (
    <div className="h-full [container-type:inline-size]">
      <div className="relative flex h-full flex-col text-[4.2cqw] leading-snug" aria-hidden="true">
        <div className="flex items-center justify-between px-[1.5em] pt-[0.8em] pb-[0.5em] text-[0.8em] font-semibold">
          <span>9:41</span>
          <span className="flex items-center gap-[0.35em]">
            <span className="flex items-end gap-[0.12em]">
              {[0.45, 0.65, 0.85].map((h) => (
                <span key={h} className="w-[0.22em] rounded-[0.1em] bg-foreground/70" style={{ height: `${h}em` }} />
              ))}
            </span>
            <span className="h-[0.7em] w-[1.5em] rounded-[0.2em] bg-foreground/70" />
          </span>
        </div>

        <div className="flex items-center justify-between px-[1em] pb-[0.6em]">
          <X className="h-[1.3em] w-[1.3em] text-muted" />
          <p className="font-semibold">Push A</p>
          <span className={cn("flex items-center gap-[0.3em] rounded-[0.6em] px-[0.7em] py-[0.3em] text-[0.85em] font-semibold", TICK_ON)}>
            <Check className="h-[1em] w-[1em]" strokeWidth={3} /> Finish
          </span>
        </div>

        <div className="grid grid-cols-3 border-y border-hairline py-[0.55em] text-center">
          <Stat label="Duration" value="24:10" last="52:30" />
          <Stat label="Volume" value={s.done ? "2,253 kg" : "1,840 kg"} last="2,180 kg" />
          <Stat label="Sets" value={s.done ? "9/14" : "8/14"} last="14" />
        </div>

        <div className="flex-1 overflow-hidden px-[1em] pt-[0.8em]">
          <div className="flex items-center justify-between">
            <p className="text-[1.05em] font-semibold">Bench press</p>
            <span className="rounded-full bg-teal-600/10 px-[0.6em] py-[0.1em] text-[0.75em] font-medium text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
              PR pace
            </span>
          </div>
          {s.done ? (
            <p className="mt-[0.15em] flex items-center gap-[0.4em] text-[0.8em] font-semibold text-teal-700 dark:text-teal-300">
              <Mascot mood={s.mood} size={14} /> +2.5 kg on last time
            </p>
          ) : (
            <p className="mt-[0.15em] text-[0.8em] text-muted">Rest timer 2:00</p>
          )}
          <SetHeader />
          {[
            ["W", "40 kg × 8", "40", "8"],
            ["1", "80 kg × 5", "80", "5"],
            ["2", "80 kg × 5", "80", "5"],
          ].map(([n, prev, kg, reps]) => (
            <div key={n} className={cn(ROW, DONE_ROW, "py-[0.4em]")}>
              <span className={cn("text-center font-semibold", n === "W" && "text-amber-500")}>{n}</span>
              <span className="text-center text-muted">{prev}</span>
              <span className="text-center font-semibold">{kg}</span>
              <span className="text-center font-semibold">{reps}</span>
              <span className={cn("flex h-[1.8em] w-[1.8em] items-center justify-center justify-self-center rounded-full", TICK_ON)}>
                <Check className="h-[1em] w-[1em]" strokeWidth={3} />
              </span>
            </div>
          ))}
          {/* Set 3: the one the script works on. */}
          <div className={cn(ROW, "py-[0.4em] transition-colors duration-300", s.done && DONE_ROW)}>
            <span className="text-center font-semibold">3</span>
            <span className="text-center text-muted">80 kg × 5</span>
            <span
              data-demo="set3-kg"
              className={cn("rounded-[0.5em] py-[0.25em] text-center font-semibold", !s.done && "bg-surface-2", !s.kg && "text-muted/60")}
            >
              {s.kg || "80"}
            </span>
            <span className={cn("rounded-[0.5em] py-[0.25em] text-center font-semibold", !s.done && "bg-surface-2")}>5</span>
            <span
              data-demo="set3-tick"
              className={cn(
                "flex h-[1.8em] w-[1.8em] items-center justify-center justify-self-center rounded-full",
                s.done ? TICK_ON : "border border-hairline",
              )}
            >
              {s.done ? <Check className="h-[1em] w-[1em]" strokeWidth={3} /> : null}
            </span>
          </div>
          <AddSet />

          <p className="mt-[1.1em] text-[1.05em] font-semibold">Overhead press</p>
          <p className="mt-[0.15em] text-[0.8em] text-muted">Rest timer 1:30</p>
          <SetHeader />
          {[
            ["1", "45 kg × 8"],
            ["2", "45 kg × 8"],
            ["3", "45 kg × 7"],
          ].map(([n, prev]) => (
            <div key={n} className={cn(ROW, "py-[0.4em]")}>
              <span className="text-center font-semibold">{n}</span>
              <span className="text-center text-muted">{prev}</span>
              <span className={BOX}>45</span>
              <span className={BOX}>8</span>
              <span className="h-[1.8em] w-[1.8em] justify-self-center rounded-full border border-hairline" />
            </div>
          ))}
          <AddSet />

          <p className="mt-[1.1em] text-[1.05em] font-semibold">Triceps pushdown</p>
          <SetHeader />
        </div>

        {/* Rest dock: slides up on the tick, like the app's session dock. */}
        <div
          className={cn(
            "absolute inset-x-[0.8em] bottom-[1.4em] rounded-[1em] bg-zinc-900 px-[1em] py-[0.75em] text-zinc-50 shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)] transition-[transform,opacity] duration-300 dark:bg-zinc-800",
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

        {/* Two columns: the list sits under the phone, the bench card stays in view. */}
        <div className="mt-[1em] grid grid-cols-[0.75fr_1.25fr] gap-[1em]">
        <ul className="divide-y divide-hairline self-start">
          {[
            ["Squat", "+5 kg"],
            ["Overhead press", "+2.5 kg"],
            ["Deadlift", "Holding"],
            ["Row", "+2.5 kg"],
          ].map(([n, t]) => (
            <li key={n} className="flex items-center justify-between gap-[0.5em] py-[0.6em]">
              <span className="truncate font-medium">{n}</span>
              <span className="text-muted">{t}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-[1em] border border-hairline p-[1.1em]">
          <div className="flex items-center justify-between gap-[0.5em]">
            <p className="text-[1.15em] font-semibold">Bench press</p>
            <span
              className={cn(
                "rounded-full px-[0.7em] py-[0.15em] text-[0.85em] font-semibold whitespace-nowrap transition-colors duration-300",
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
        </div>
      </div>
    </div>
  );
}
