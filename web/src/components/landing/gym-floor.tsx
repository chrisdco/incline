"use client";

import { useCallback, useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { Check, ChevronLeft, ChevronRight, CloudOff } from "lucide-react";

import { cn } from "@/lib/cn";
import { LOG_NOTES } from "@/lib/landing";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";

/**
 * "Built for the gym floor" as a spotlight carousel (Embla, ~7 kB): one
 * logging detail per slide, drawn big. The active slide lights up, the rest
 * dim. Drag, swipe, arrow buttons or the named tabs; no autoplay, so nothing
 * moves unless you move it.
 */
export function GymFloor() {
  const [ref, api] = useEmblaCarousel({ align: "center", containScroll: false, loop: false });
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
      <div role="tablist" aria-label="Logging details" className="flex flex-wrap gap-2">
        {LOG_NOTES.map((n, i) => (
          <button
            key={n.title}
            type="button"
            role="tab"
            aria-selected={index === i}
            aria-controls={`gym-slide-${i}`}
            onClick={() => api?.scrollTo(i)}
            className={cn(
              "h-10 rounded-full border px-4 text-sm font-semibold",
              FOCUS,
              index === i ? "border-foreground bg-foreground text-background" : "border-hairline text-muted hover:text-foreground",
            )}
          >
            {n.title}
          </button>
        ))}
      </div>

      <div className="mt-8 overflow-hidden" ref={ref}>
        <div className="flex touch-pan-y">
          {LOG_NOTES.map((n, i) => (
            <div
              key={n.title}
              id={`gym-slide-${i}`}
              role="tabpanel"
              aria-label={n.title}
              className="min-w-0 shrink-0 grow-0 basis-[88%] pr-4 md:basis-[72%] md:pr-6"
            >
              <article
                className={cn(
                  "relative flex h-full flex-col justify-between gap-8 overflow-hidden rounded-[2rem] border p-6 md:p-10",
                  index === i
                    ? "border-teal-600/40 bg-surface-1 shadow-[0_0_0_1px_rgb(13_148_136/0.15),0_40px_100px_-40px_rgb(13_148_136/0.55)] dark:border-teal-400/40"
                    : "border-hairline bg-surface-1 opacity-45",
                )}
              >
                {index === i ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-24 left-1/2 h-48 w-2/3 -translate-x-1/2 rounded-full bg-teal-500/25 blur-3xl"
                    />
                    <span aria-hidden="true" className="border-beam" />
                  </>
                ) : null}
                <div className="relative min-h-44 md:min-h-56">{VISUALS[n.visual]}</div>
                <div className="relative max-w-lg">
                  <h3 className="font-display text-3xl md:text-4xl">{n.title}</h3>
                  <p className="mt-2 text-muted md:text-lg">{n.body}</p>
                </div>
              </article>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <p className="text-sm text-muted" aria-live="polite">
          {index + 1} of {LOG_NOTES.length}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Previous"
            onClick={() => api?.scrollPrev()}
            disabled={index === 0}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-hairline hover:bg-surface-2 disabled:opacity-35", FOCUS)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next"
            onClick={() => api?.scrollNext()}
            disabled={index === LOG_NOTES.length - 1}
            className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-hairline hover:bg-surface-2 disabled:opacity-35", FOCUS)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

const TICK = (
  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white md:h-14 md:w-14 dark:bg-teal-400 dark:text-zinc-950">
    <Check size={26} strokeWidth={3} aria-hidden="true" />
  </span>
);

/** One big drawing per slide; sample numbers only. */
const VISUALS: Record<(typeof LOG_NOTES)[number]["visual"], React.ReactNode> = {
  prev: (
    <div role="img" aria-label="Last time 80 kg for 5, this time 82.5 kg for 5" className="flex flex-wrap items-end gap-x-6 gap-y-2">
      <div>
        <p className="text-sm text-muted">Last time</p>
        <p className="font-display text-4xl text-muted md:text-5xl">80 × 5</p>
      </div>
      <p className="font-display text-7xl md:text-8xl">82.5 × 5</p>
    </div>
  ),
  warmup: (
    <div role="img" aria-label="Two warm-up sets marked W, then a working set" className="space-y-2 text-lg md:text-xl">
      {[
        ["W", "40 kg × 8", true],
        ["W", "60 kg × 5", true],
        ["1", "80 kg × 5", false],
      ].map(([n, v, w], i) => (
        <div key={i} className="flex items-center gap-5">
          <span className={cn("font-display w-8 text-3xl", w ? "text-amber-500" : "")}>{n as string}</span>
          <span className={w ? "text-muted" : "font-semibold"}>{v as string}</span>
          {w ? <span className="text-sm text-muted">not counted</span> : null}
        </div>
      ))}
    </div>
  ),
  rpe: (
    <div role="img" aria-label="Effort picker with 8 selected" className="flex flex-col gap-4">
      <p className="text-sm text-muted">How hard was that?</p>
      <div className="flex gap-2">
        {[6, 7, 8, 9, 10].map((r) => (
          <span
            key={r}
            className={cn(
              "font-display flex h-14 w-14 items-center justify-center rounded-2xl text-2xl md:h-16 md:w-16 md:text-3xl",
              r === 8 ? "bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950" : "bg-surface-2 text-muted",
            )}
          >
            {r}
          </span>
        ))}
      </div>
    </div>
  ),
  rest: (
    <div role="img" aria-label="Rest timer at 1 minute 24 seconds of 2 minutes" className="flex items-center gap-6">
      {TICK}
      <div className="flex-1">
        <p className="font-display text-7xl md:text-8xl">1:24</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full w-[70%] rounded-full bg-teal-600 dark:bg-teal-400" />
        </div>
      </div>
    </div>
  ),
  offline: (
    <div role="img" aria-label="No signal, set still saved" className="flex items-center gap-5">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-2">
        <CloudOff size={30} aria-hidden="true" />
      </span>
      <div>
        <p className="font-display text-5xl md:text-6xl">No signal.</p>
        <p className="font-display text-5xl text-teal-700 md:text-6xl dark:text-teal-300">Still saved.</p>
      </div>
    </div>
  ),
};
