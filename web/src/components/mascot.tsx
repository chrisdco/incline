"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import {
  DEFAULT_MASCOT,
  idleBeat,
  isRestingMood,
  mascotLabel,
  mascotPicture,
  mascotShapes,
  TAP_HOLD_MS,
  TAP_MOOD,
  type MascotActName,
  type MascotGaze,
  type MascotMood,
  type MascotProp,
  type MascotPaint,
  type MascotPref,
} from "../../../src/contracts/visual/mascot";

/** Body follows the web accent (teal) via currentColor; the rest are page tokens. */
const PAINT: Record<MascotPaint, string> = {
  ink: "var(--foreground)",
  body: "currentColor",
  onBody: "var(--background)",
  spark: "#F59E0B",
  muted: "var(--muted)",
};

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(on: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
}
function useReducedMotion(): boolean {
  // Server renders as reduced (no beats), so hydration never starts a timer early.
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => true);
}

/** The signed-in person's look, set once by the root layout; signed out it's the default. */
const LookContext = createContext<MascotPref>(DEFAULT_MASCOT);

export function MascotLookProvider({ look, children }: { look: MascotPref; children: ReactNode }) {
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}

/**
 * Incline's little character, same geometry as the app
 * (src/contracts/visual/mascot.ts, docs/design/MASCOT.md). Mood changes swap
 * the drawing outright; resting moods blink or glance unless motion is reduced.
 */
export function Mascot({
  look: lookProp,
  mood,
  size = 24,
  fallback = null,
  tappable = false,
  gaze,
  prop,
  point,
  side,
  act,
}: {
  /** Force a look (Settings previews); otherwise the person's choice. */
  look?: MascotPref;
  mood: MascotMood;
  size?: number;
  fallback?: ReactNode;
  tappable?: boolean;
  /** Look toward what it's about (MASCOT.md → Gaze). */
  gaze?: MascotGaze;
  /** One thing held at the face's edge; widens the drawing to 32/24 of `size`. */
  prop?: MascotProp;
  /** A short arm toward the gaze side: "look here". */
  point?: boolean;
  side?: "left" | "right";
  /** A moving pose (2–3 frames swapped abruptly); reduced motion shows its rest pose. */
  act?: MascotActName;
}) {
  const contextLook = useContext(LookContext);
  const look = lookProp ?? contextLook;
  const reduced = useReducedMotion();
  const [beat, setBeat] = useState<MascotMood | null>(null);
  // Act progress, tagged with its act so a new act starts from frame 0 without an effect.
  const [run, setRun] = useState<{ act: MascotActName | undefined; step: number }>({ act, step: 0 });
  const step = reduced ? Infinity : run.act === act ? run.step : 0;
  const picture = mascotPicture({ mood, pose: { gaze, prop, point, side }, act, step, beat });
  const posed = Boolean(gaze || prop || point || act);
  const idle = look !== "off" && !reduced && isRestingMood(mood) && picture.holdMs === null;

  useEffect(() => {
    if (look === "off" || picture.holdMs === null) return;
    const t = setTimeout(() => setRun({ act, step: step + 1 }), picture.holdMs);
    return () => clearTimeout(t);
  }, [look, act, step, picture.holdMs]);

  useEffect(() => {
    if (!idle) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const b = idleBeat(Math.random, { posed });
      timer = setTimeout(() => {
        setBeat(b.mood);
        timer = setTimeout(() => {
          setBeat(null);
          next();
        }, b.holdMs);
      }, b.waitMs);
    };
    next();
    return () => {
      clearTimeout(timer);
      setBeat(null);
    };
  }, [idle, posed]);

  useEffect(() => {
    if (beat !== TAP_MOOD) return;
    const t = setTimeout(() => setBeat(null), TAP_HOLD_MS);
    return () => clearTimeout(t);
  }, [beat]);

  if (look === "off") return <>{fallback}</>;
  const svg = (
    <svg
      width={(size * picture.width) / 24}
      height={size}
      viewBox={`0 0 ${picture.width} 24`}
      aria-hidden="true"
      focusable="false"
      className="text-teal-600 dark:text-teal-400"
    >
      {mascotShapes(look, picture.mood, picture.pose, picture.width).map((s, i) =>
        s.kind === "rect" ? (
          <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={PAINT[s.fill]} />
        ) : s.kind === "circle" ? (
          <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ? PAINT[s.fill] : "none"} stroke={s.stroke ? PAINT[s.stroke] : undefined} strokeWidth={s.width} />
        ) : (
          <path
            key={i}
            d={s.d}
            fill={s.fill ? PAINT[s.fill] : "none"}
            stroke={s.stroke ? PAINT[s.stroke] : undefined}
            strokeWidth={s.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </svg>
  );

  if (!tappable) return svg;
  return (
    <button
      type="button"
      onClick={() => setBeat(TAP_MOOD)}
      aria-label={mascotLabel(mood, picture.pose.prop)}
      className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
    >
      {svg}
    </button>
  );
}
