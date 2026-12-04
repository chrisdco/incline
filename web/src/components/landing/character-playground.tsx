"use client";

import { useState } from "react";

import { Mascot } from "@/components/mascot";
import { cn } from "@/lib/cn";
import {
  MASCOT_MOOD_COPY,
  MASCOT_STYLE_COPY,
  MASCOT_STYLES,
  type MascotMood,
  type MascotStyle,
} from "../../../../src/contracts/visual/mascot";

/** The moods worth showing off; blink and glance are idle beats, not choices. */
const SHOWN: MascotMood[] = ["idle", "happy", "excited", "think", "focused", "surprised", "wink", "concerned", "sleep"];

/**
 * The landing page's one interactive bit: pick a look and a mood and the face
 * swaps on the next frame, the same abrupt change the app uses
 * (docs/decisions/CHARACTER.md). Bigger than in the product on purpose, so
 * the range is visible; inside the app it stays icon-sized.
 */
export function CharacterPlayground() {
  const [look, setLook] = useState<MascotStyle>("eyes");
  const [mood, setMood] = useState<MascotMood>("happy");

  return (
    <div className="grid gap-6 rounded-3xl border border-hairline bg-surface-1 p-5 md:grid-cols-[minmax(0,14rem)_1fr] md:p-8">
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface-2 py-10">
        <Mascot look={look} mood={mood} size={88} />
        <p className="text-sm text-muted" aria-live="polite">
          {MASCOT_STYLE_COPY[look].label}, {MASCOT_MOOD_COPY[mood].toLowerCase()}
        </p>
      </div>
      <div className="flex flex-col gap-5">
        <fieldset>
          <legend className="text-sm font-semibold">Look</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {MASCOT_STYLES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={look === s}
                onClick={() => setLook(s)}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
                  look === s ? "border-foreground bg-surface-2" : "border-hairline hover:bg-surface-2",
                )}
              >
                <Mascot look={s} mood="idle" size={20} />
                {MASCOT_STYLE_COPY[s].label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Mood</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
            {SHOWN.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mood === m}
                aria-label={MASCOT_MOOD_COPY[m]}
                title={MASCOT_MOOD_COPY[m]}
                onClick={() => setMood(m)}
                className={cn(
                  "flex h-14 items-center justify-center rounded-xl border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600",
                  mood === m ? "border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950" : "border-hairline hover:bg-surface-2",
                )}
              >
                <Mascot look={look} mood={m} size={28} />
              </button>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-muted">
          It lives in the corners: next to your name, in Ask while it thinks, asleep on rest days, delighted by a record.
          Pick a look in Settings, or turn it off.
        </p>
      </div>
    </div>
  );
}
