/**
 * Scripted demos for the landing page (docs/design/LANDING-V3.md §3.5).
 *
 * Each demo is a replica of a real screen (plain HTML that follows light and
 * dark) driven by one of the scripts below. To change what a demo does, edit
 * its steps here; the components only draw state. A step happens `at` ms
 * after the demo starts:
 *
 *   point  move the finger to the element with data-demo="<to>"
 *   tap    move there and press
 *   hide   lift the finger off the screen
 *   set    merge `state` into the scene's state
 *   type   type `text` into a string field, one character every `every` ms
 *
 * The player loops after `length` ms, plays only while the demo is on screen,
 * and shows `final`, still, when the visitor prefers reduced motion. Numbers
 * are samples, labelled as such on the page.
 */
import type { MascotMood } from "../../../src/contracts/visual/mascot";

export type DemoStep<S> =
  | { at: number; do: "point"; to: string }
  | { at: number; do: "tap"; to: string }
  | { at: number; do: "hide" }
  | { at: number; do: "set"; state: Partial<S> }
  | { at: number; do: "type"; field: { [K in keyof S]: S[K] extends string ? K : never }[keyof S]; text: string; every?: number };

export type DemoScript<S> = {
  /** Shown before the first run and after each loop. */
  initial: S;
  /** Shown, without motion, to visitors who prefer reduced motion. */
  final: S;
  /** One run in ms, including the hold at the end. */
  length: number;
  steps: DemoStep<S>[];
};

/** A rest timer counting down one second per step: countdown("rest", 120, 3250, 4). */
export function countdown<S>(field: keyof S & string, from: number, at: number, ticks: number): DemoStep<S>[] {
  return Array.from({ length: ticks }, (_, i) => {
    const s = from - 1 - i;
    return { at: at + i * 1000, do: "set", state: { [field]: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` } as Partial<S> };
  });
}

/* ------------------------------------------------------------ hero */

export type HeroState = {
  /** What's typed in set 3's kg box. */
  kg: string;
  done: boolean;
  rest: string | null;
  mood: MascotMood;
  /** The web page has the new set. */
  synced: boolean;
};

/** Log 82.5 × 5 on the phone; the web app's chart takes the new point. */
export const HERO_DEMO: DemoScript<HeroState> = {
  initial: { kg: "", done: false, rest: null, mood: "idle", synced: false },
  final: { kg: "82.5", done: true, rest: "1:56", mood: "excited", synced: true },
  length: 9000,
  steps: [
    { at: 700, do: "tap", to: "set3-kg" },
    { at: 1100, do: "type", field: "kg", text: "82.5", every: 140 },
    { at: 1900, do: "point", to: "set3-tick" },
    { at: 2300, do: "tap", to: "set3-tick" },
    { at: 2350, do: "set", state: { done: true, rest: "2:00", mood: "excited" } },
    { at: 2900, do: "hide" },
    { at: 3300, do: "set", state: { synced: true } },
    ...countdown<HeroState>("rest", 120, 3350, 4),
  ],
};

/* ------------------------------------------------------------ everywhere */

export type EverywhereState = {
  /** How many surfaces have the fact so far: 0 none, 1 phone, 2 web, 3 Ask, 4 Claude. */
  stage: number;
  ask: string;
  claude: string;
};

/** Built from LANDING_FACT so the words live in one place. */
export function everywhereDemo(askAnswer: string, claudeAnswer: string): DemoScript<EverywhereState> {
  return {
    initial: { stage: 0, ask: "", claude: "" },
    final: { stage: 4, ask: askAnswer, claude: claudeAnswer },
    length: 13000,
    steps: [
      { at: 500, do: "set", state: { stage: 1 } },
      { at: 1700, do: "set", state: { stage: 2 } },
      { at: 2900, do: "set", state: { stage: 3 } },
      { at: 3200, do: "type", field: "ask", text: askAnswer, every: 18 },
      { at: 5600, do: "set", state: { stage: 4 } },
      { at: 5900, do: "type", field: "claude", text: claudeAnswer, every: 14 },
    ],
  };
}

/* ------------------------------------------------------------ gym floor */

export type SlideState = {
  /** prev: the number being typed. rest: time left. */
  value: string;
  /** rest: bar fill 0..1. */
  fill: number;
  /** rpe: chip picked. warmup: rows shown. offline: 1 offline, 2 saved, 3 synced. */
  step: number;
};

const slide = (initial: SlideState, final: SlideState, length: number, steps: DemoStep<SlideState>[]): DemoScript<SlideState> => ({
  initial,
  final,
  length,
  steps,
});

/** One per carousel slide, keyed like LOG_NOTES' `visual`. Each plays while its slide is in front. */
export const GYM_DEMOS = {
  prev: slide({ value: "", fill: 0, step: 0 }, { value: "82.5", fill: 1, step: 1 }, 6000, [
    { at: 600, do: "tap", to: "prev-kg" },
    { at: 900, do: "type", field: "value", text: "82.5", every: 160 },
    { at: 1800, do: "tap", to: "prev-tick" },
    { at: 1850, do: "set", state: { step: 1 } },
    { at: 2400, do: "hide" },
  ]),
  rest: slide({ value: "2:00", fill: 1, step: 0 }, { value: "1:24", fill: 0.7, step: 1 }, 7000, [
    { at: 500, do: "tap", to: "rest-tick" },
    { at: 550, do: "set", state: { step: 1 } },
    { at: 1000, do: "hide" },
    { at: 1200, do: "set", state: { value: "1:59", fill: 0.99 } },
    { at: 2200, do: "set", state: { value: "1:58", fill: 0.98 } },
    { at: 3200, do: "set", state: { value: "1:57", fill: 0.97 } },
    { at: 4200, do: "set", state: { value: "1:56", fill: 0.96 } },
  ]),
  rpe: slide({ value: "", fill: 0, step: 0 }, { value: "", fill: 0, step: 8 }, 5000, [
    { at: 600, do: "point", to: "rpe-7" },
    { at: 1100, do: "tap", to: "rpe-8" },
    { at: 1150, do: "set", state: { step: 8 } },
    { at: 1700, do: "hide" },
  ]),
  warmup: slide({ value: "", fill: 0, step: 1 }, { value: "", fill: 0, step: 3 }, 5000, [
    { at: 700, do: "set", state: { step: 2 } },
    { at: 1400, do: "set", state: { step: 3 } },
  ]),
  offline: slide({ value: "", fill: 0, step: 0 }, { value: "", fill: 0, step: 3 }, 6000, [
    { at: 500, do: "set", state: { step: 1 } },
    { at: 1400, do: "set", state: { step: 2 } },
    { at: 3200, do: "set", state: { step: 3 } },
  ]),
} as const;
