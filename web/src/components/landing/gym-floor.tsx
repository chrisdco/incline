"use client";

import { useCallback, useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { WheelGesturesPlugin } from "embla-carousel-wheel-gestures";
import { motion } from "motion/react";
import { Check, ChevronLeft, ChevronRight, Cloud, CloudOff } from "lucide-react";

import { cn } from "@/lib/cn";
import { LOG_NOTES } from "@/lib/landing";
import { GYM_DEMOS, type SlideState } from "@/lib/landing-demos";
import { DemoControl, DemoFinger, useDemo } from "./demo-player";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
const TWEEN = { type: "tween", ease: [0.2, 0, 0, 1], duration: 0.25 } as const;
type Visual = (typeof LOG_NOTES)[number]["visual"];

/**
 * "Built for the gym floor" as a spotlight carousel (Embla): one logging
 * detail per slide. The slide in front lights up and plays its detail
 * (GYM_DEMOS in src/lib/landing-demos.ts); the rest dim and rewind. Drag,
 * swipe, a trackpad's sideways scroll, arrows or the named tabs; the carousel
 * itself never moves on its own.
 */
export function GymFloor() {
  const [ref, api] = useEmblaCarousel({ align: "center", containScroll: false, loop: false }, [
    // Sideways trackpad scroll moves it; vertical scroll stays the page's.
    WheelGesturesPlugin(),
  ]);
  const [index, setIndex] = useState(0);

  const onSelect = useCallback(() => {
    if (api) setIndex(api.selectedScrollSnap());
  }, [api]);

  useEffect(() => {
    if (!api) return;
    api.on("select", onSelect).on("reInit", onSelect);
    return () => {
      api.off("select", onSelect).off("reInit", onSelect);
    };
  }, [api, onSelect]);

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
      <div
        role="tablist"
        aria-label="Logging details"
        className="no-scrollbar -mx-5 flex min-w-0 gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {LOG_NOTES.map((n, i) => (
          <button
            key={n.title}
            type="button"
            role="tab"
            aria-selected={index === i}
            aria-controls={`gym-slide-${i}`}
            onClick={(e) => {
              api?.scrollTo(i);
              e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
            }}
            className={cn(
              "relative h-10 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors",
              FOCUS,
              index === i ? "text-background" : "text-muted hover:text-foreground",
            )}
          >
            {index === i ? (
              <motion.span layoutId="gym-tab" transition={TWEEN} className="absolute inset-0 rounded-full bg-foreground" aria-hidden="true" />
            ) : null}
            <span className="relative">{n.title}</span>
          </button>
        ))}
      </div>
        <div className="hidden shrink-0 gap-2 sm:flex">
          <button
            type="button"
            aria-label="Previous"
            onClick={() => api?.scrollPrev()}
            disabled={!api || index === 0}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-hairline hover:bg-surface-2 disabled:opacity-35", FOCUS)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next"
            onClick={() => api?.scrollNext()}
            disabled={!api || index === LOG_NOTES.length - 1}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-hairline hover:bg-surface-2 disabled:opacity-35", FOCUS)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {index + 1} of {LOG_NOTES.length}
      </p>

      <div className="mt-6 overflow-hidden" ref={ref}>
        <div className="flex touch-pan-y">
          {LOG_NOTES.map((n, i) => (
            <div
              key={n.title}
              id={`gym-slide-${i}`}
              role="tabpanel"
              aria-label={n.title}
              className="min-w-0 shrink-0 grow-0 basis-[90%] pr-3 md:basis-[78%] md:pr-5"
            >
              <Slide visual={n.visual} title={n.title} body={n.body} active={index === i} />
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

function Slide({ visual, title, body, active }: { visual: Visual; title: string; body: string; active: boolean }) {
  const { rootRef, state, finger, canPlay, userPaused, togglePause } = useDemo(GYM_DEMOS[visual], { paused: !active });
  const Draw = VISUALS[visual];
  return (
    <article
      className={cn(
        "group/demo relative flex h-full flex-col justify-between gap-6 overflow-hidden rounded-[2rem] border bg-surface-1 p-5 transition-[opacity,border-color,box-shadow] duration-300 md:gap-6 md:p-8",
        active
          ? "border-teal-600/40 shadow-[0_0_0_1px_rgb(13_148_136/0.15),0_40px_100px_-40px_rgb(13_148_136/0.55)] dark:border-teal-400/40"
          : "border-hairline opacity-45",
      )}
    >
      {active ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-48 w-2/3 -translate-x-1/2 rounded-full bg-teal-500/25 blur-3xl"
          />
          <span aria-hidden="true" className="border-beam" />
        </>
      ) : null}
      <div ref={rootRef} className="relative min-h-36 md:min-h-44">
        <Draw s={state} />
        <DemoFinger finger={finger} />
      </div>
      <div className="relative flex items-end justify-between gap-4">
        <div className="max-w-lg">
          <h3 className="font-display text-2xl md:text-3xl">{title}</h3>
          <p className="mt-2 text-muted md:text-lg">{body}</p>
        </div>
        {active && canPlay ? <DemoControl paused={userPaused} onToggle={togglePause} label={title} className="shrink-0" /> : null}
      </div>
    </article>
  );
}

const TICK_ON = "bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950";

function Tick({ on, demo }: { on: boolean; demo?: string }) {
  return (
    <span
      data-demo={demo}
      className={cn(
        "flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-200 md:h-14 md:w-14",
        on ? TICK_ON : "border-2 border-hairline",
      )}
    >
      {on ? <Check size={26} strokeWidth={3} aria-hidden="true" /> : null}
    </span>
  );
}

/** One drawing per slide, drawn from its script's state; sample numbers only. */
const VISUALS: Record<Visual, (p: { s: SlideState }) => React.ReactNode> = {
  prev: ({ s }) => (
    <div role="img" aria-label="Last time 80 kg for 5, this time 82.5 kg for 5" className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <div>
        <p className="text-sm text-muted">Last time</p>
        <p className="font-display text-4xl text-muted md:text-5xl">80 × 5</p>
      </div>
      <p className="font-display text-7xl md:text-8xl">
        <span data-demo="prev-kg" className={cn("inline-block min-w-[2ch]", !s.value && "text-muted/50")}>
          {s.value || "80"}
        </span>{" "}
        × 5
      </p>
      <div className="mb-2 flex items-center gap-3">
        <Tick on={s.step > 0} demo="prev-tick" />
        <span className={cn("text-sm font-semibold text-teal-700 transition-opacity dark:text-teal-300", s.step > 0 ? "opacity-100" : "opacity-0")}>
          +2.5 kg
        </span>
      </div>
    </div>
  ),
  rest: ({ s }) => (
    <div role="img" aria-label="Ticking the set starts a two-minute rest timer" className="flex items-center gap-6">
      <Tick on={s.step > 0} demo="rest-tick" />
      <div className="flex-1">
        <p className={cn("font-display text-7xl tabular-nums transition-colors md:text-8xl", s.step === 0 && "text-muted/50")}>{s.value}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-teal-600 transition-[width] duration-1000 ease-linear dark:bg-teal-400"
            style={{ width: `${Math.round(s.fill * 100)}%` }}
          />
        </div>
      </div>
    </div>
  ),
  rpe: ({ s }) => (
    <div role="img" aria-label="Effort picker with 8 selected" className="flex flex-col gap-4">
      <p className="text-sm text-muted">How hard was that?</p>
      <div className="flex gap-2">
        {[6, 7, 8, 9, 10].map((r) => (
          <span
            key={r}
            data-demo={`rpe-${r}`}
            className={cn(
              "font-display flex h-14 w-14 items-center justify-center rounded-2xl text-2xl transition-colors duration-200 md:h-16 md:w-16 md:text-3xl",
              s.step === r ? "bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950" : "bg-surface-2 text-muted",
            )}
          >
            {r}
          </span>
        ))}
      </div>
      <p className={cn("text-sm font-semibold transition-opacity", s.step ? "opacity-100" : "opacity-0")}>Saved as @{s.step || 8}</p>
    </div>
  ),
  warmup: ({ s }) => (
    <div role="img" aria-label="Two warm-up sets marked W, then a working set" className="space-y-2 text-lg md:text-xl">
      {[
        ["W", "40 kg × 8", true],
        ["W", "60 kg × 5", true],
        ["1", "80 kg × 5", false],
      ].map(([n, v, w], i) => (
        <div
          key={i}
          className={cn(
            "flex items-center gap-5 transition-[opacity,transform] duration-300",
            i < s.step ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
          )}
        >
          <span className={cn("font-display w-8 text-3xl", w ? "text-amber-500" : "")}>{n as string}</span>
          <span className={w ? "text-muted" : "font-semibold"}>{v as string}</span>
          {w ? <span className="text-sm text-muted">not counted</span> : <span className="text-sm text-teal-700 dark:text-teal-300">counts</span>}
        </div>
      ))}
    </div>
  ),
  offline: ({ s }) => (
    <div role="img" aria-label="No signal, the set is still saved, and it syncs when you're back" className="flex items-center gap-5">
      <span
        className={cn(
          "flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl transition-colors",
          s.step === 3 ? "bg-teal-600/15 text-teal-700 dark:text-teal-300" : "bg-surface-2",
        )}
      >
        {s.step === 3 ? <Cloud size={30} aria-hidden="true" /> : <CloudOff size={30} aria-hidden="true" />}
      </span>
      <div>
        <p className={cn("font-display text-5xl transition-opacity md:text-6xl", s.step >= 1 ? "opacity-100" : "opacity-25")}>No signal.</p>
        <p
          className={cn(
            "font-display text-5xl text-teal-700 transition-opacity md:text-6xl dark:text-teal-300",
            s.step >= 2 ? "opacity-100" : "opacity-0",
          )}
        >
          Still saved.
        </p>
        <p className={cn("mt-2 text-sm text-muted transition-opacity", s.step === 3 ? "opacity-100" : "opacity-0")}>Synced when you&apos;re back.</p>
      </div>
    </div>
  ),
};
