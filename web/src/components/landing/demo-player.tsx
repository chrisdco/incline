"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

import { cn } from "@/lib/cn";
import type { DemoScript, DemoStep } from "@/lib/landing-demos";

/** One timed thing the player does; `type` steps expand into one per character. */
type DemoEvent<S> =
  | { at: number; kind: "state"; state: Partial<S> }
  | { at: number; kind: "point"; to: string; press: boolean }
  | { at: number; kind: "hide" };

function compile<S>(steps: DemoStep<S>[]): DemoEvent<S>[] {
  const out: DemoEvent<S>[] = [];
  for (const s of steps) {
    if (s.do === "set") out.push({ at: s.at, kind: "state", state: s.state });
    else if (s.do === "point") out.push({ at: s.at, kind: "point", to: s.to, press: false });
    else if (s.do === "tap") out.push({ at: s.at, kind: "point", to: s.to, press: true });
    else if (s.do === "hide") out.push({ at: s.at, kind: "hide" });
    else {
      const every = s.every ?? 120;
      for (let i = 1; i <= s.text.length; i++) {
        out.push({ at: s.at + (i - 1) * every, kind: "state", state: { [s.field]: s.text.slice(0, i) } as Partial<S> });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export type Finger = { x: number; y: number; visible: boolean; press: number };

/**
 * Plays a DemoScript (src/lib/landing-demos.ts) against a replica. Runs only
 * while the root is on screen and the tab is visible; `paused` (say, a
 * carousel slide that isn't in front) stops it and rewinds. The visitor's
 * own pause keeps the place. Reduced motion shows the final state, still.
 */
export function useDemo<S>(script: DemoScript<S>, { paused = false }: { paused?: boolean } = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<S>(script.initial);
  const [finger, setFinger] = useState<Finger>({ x: 0, y: 0, visible: false, press: 0 });
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [cycle, setCycle] = useState(0);
  const elapsed = useRef(0);
  const events = useMemo(() => compile(script.steps), [script]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const rewind = useCallback(() => {
    elapsed.current = 0;
    setState(script.initial);
    setFinger((f) => ({ ...f, visible: false }));
  }, [script]);

  // An outside pause (slide left the front) rewinds, so it starts over next
  // time: state now, during render (React's "adjust state on prop change")...
  const [wasPaused, setWasPaused] = useState(paused);
  if (paused !== wasPaused) {
    setWasPaused(paused);
    if (paused) {
      setState(script.initial);
      setFinger((f) => ({ ...f, visible: false }));
    }
  }
  // ...and the clock after the timeline's cleanup has recorded it.
  useEffect(() => {
    if (paused) elapsed.current = 0;
  }, [paused]);

  const running = inView && tabVisible && !userPaused && !paused && !reduced;

  useEffect(() => {
    if (!running) return;
    const root = rootRef.current;
    const started = performance.now() - elapsed.current;
    const timers: number[] = [];

    const apply = (ev: DemoEvent<S>) => {
      if (ev.kind === "state") setState((s) => ({ ...s, ...ev.state }));
      else if (ev.kind === "hide") setFinger((f) => ({ ...f, visible: false }));
      else if (root) {
        const target = root.querySelector<HTMLElement>(`[data-demo="${ev.to}"]`);
        if (!target) return;
        const r = target.getBoundingClientRect();
        const o = root.getBoundingClientRect();
        setFinger((f) => ({
          x: r.left - o.left + r.width / 2,
          y: r.top - o.top + r.height / 2,
          visible: true,
          press: ev.press ? f.press + 1 : f.press,
        }));
      }
    };

    for (const ev of events) {
      if (ev.at < elapsed.current) continue;
      timers.push(window.setTimeout(() => apply(ev), ev.at - elapsed.current));
    }
    let finished = false;
    timers.push(
      window.setTimeout(() => {
        finished = true;
        rewind();
        setCycle((c) => c + 1);
      }, script.length - elapsed.current),
    );

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      // Keep the place for a resume; a finished run already rewound to 0.
      if (!finished) elapsed.current = Math.min(performance.now() - started, script.length);
    };
  }, [running, cycle, events, script, rewind]);

  return {
    rootRef,
    // Reduced motion: the end state, still, with no finger.
    state: reduced ? script.final : state,
    finger: reduced ? { ...finger, visible: false } : finger,
    /** Whether to show the pause control at all (not when it can't move). */
    canPlay: !reduced,
    userPaused,
    togglePause: () => setUserPaused((p) => !p),
    /** Stop where it is, say because the visitor took over. */
    pause: () => setUserPaused(true),
  };
}

/** A fingertip: a soft disc that glides between targets and rings on a tap. */
export function DemoFinger({ finger }: { finger: Finger }) {
  return (
    <span
      aria-hidden="true"
      className="demo-finger pointer-events-none absolute top-0 left-0 z-30"
      style={{
        transform: `translate(${finger.x - 14}px, ${finger.y - 14}px)`,
        opacity: finger.visible ? 1 : 0,
      }}
    >
      <span key={finger.press} className={cn("demo-finger-dot", finger.press > 0 && "demo-finger-press")} />
    </span>
  );
}

/**
 * Pause and play for anything that moves for more than five seconds (WCAG
 * 2.2.2). With a mouse it stays out of the way until the pointer is over the
 * demo (a `group/demo` parent) or it has focus; on touch screens it shows.
 */
export function DemoControl({
  paused,
  onToggle,
  label,
  className,
}: {
  paused: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={paused ? `Play ${label}` : `Pause ${label}`}
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface-1/90 text-muted backdrop-blur transition-opacity duration-200 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
        // Paused stays visible, so the way back to play is never hidden.
        !paused &&
          "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/demo:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100",
        className,
      )}
    >
      {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
    </button>
  );
}
