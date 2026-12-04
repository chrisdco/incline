"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { Mascot } from "@/components/mascot";

/**
 * The page's one motion moment (web/DESIGN.md): the set row lifted out of the
 * phone, Hevy-style, where 80 becomes 82.5 and the face goes from idle to
 * excited. One abrupt swap, no tween, like the app. Reduced motion skips the
 * wait and shows the final state.
 */
export function HeroLift() {
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setLifted(true), reduced ? 0 : 1400);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div
      data-lifted={lifted}
      role="img"
      aria-label="Example set: last time 80 kg for 5 reps, this time 82.5 kg for 5"
      className="rounded-3xl border border-hairline bg-surface-1 px-5 py-4 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.45)] md:px-6 md:py-5"
    >
      <div className="flex items-center justify-between gap-4 text-sm text-muted">
        <span>Set 3</span>
        <span className="grid">
          <span className="lift-before">
            <Mascot mood="idle" size={22} />
          </span>
          <span className="lift-after">
            <Mascot mood="excited" size={22} />
          </span>
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">Last time 80 kg × 5</p>
      <div className="mt-2 flex items-end justify-between gap-4">
        <p className="font-display flex items-baseline gap-2 text-6xl md:text-7xl">
          <span className="grid">
            <span className="lift-before">80</span>
            <span className="lift-after">82.5</span>
          </span>
          <span className="text-3xl text-muted md:text-4xl">kg × 5</span>
        </p>
        <span className="mb-2 grid">
          <span className="lift-before flex h-11 w-11 items-center justify-center rounded-full border-2 border-hairline" />
          <span className="lift-after flex h-11 w-11 items-center justify-center rounded-full bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950">
            <Check size={22} strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
      </div>
    </div>
  );
}
