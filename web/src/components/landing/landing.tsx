import Link from "next/link";
import { Check, Download, Plug, Timer } from "lucide-react";

import { BrandAmbient } from "@/components/brand-ambient";
import { BodyHeatMap } from "@/components/body-heat-map";
import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";
import {
  LANDING_FACT,
  LANDING_HERO,
  LANDING_IDEA,
  LANDING_QUOTES,
  LANDING_YOURS,
  ANDROID_URL,
  SAMPLE_SETS,
} from "@/lib/landing";
import { weekKey } from "../../../../src/contracts/visual/ask-scenes";
import { CharacterPlayground } from "./character-playground";
import { AndroidFrame, BrowserFrame } from "./device-frames";
import { GymFloor } from "./gym-floor";
import { HeroLift } from "./hero-lift";

const WRAP = "mx-auto w-full max-w-6xl px-5 md:px-8";
const WIDE = "mx-auto w-full max-w-7xl px-5 md:px-8";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
const PRIMARY = `inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background hover:opacity-85 ${FOCUS}`;
const SECONDARY = `inline-flex h-11 items-center rounded-full border border-hairline bg-surface-1 px-5 text-sm font-semibold hover:bg-surface-2 ${FOCUS}`;
const H2 = "font-display text-5xl md:text-6xl";
const NAV_LINK = `hidden rounded-full px-3 py-2 text-sm font-medium text-foreground/80 hover:bg-surface-2 hover:text-foreground md:inline ${FOCUS}`;

/**
 * The signed-out front door (docs/design/LANDING.md, web/DESIGN.md). The
 * product shows itself: a real set row, the real body map, the same fact on
 * every surface. The weight is the one bold thing; the character is the one
 * playful thing. Every claim and sample lives in src/lib/landing.ts.
 */
export function Landing() {
  return (
    <div className="relative overflow-x-clip">
      <BrandAmbient scene="mark" week={weekKey()} />

      {/* Sticky and frosted, so the links stay readable over the dot ambient. */}
      <header className="landing-nav sticky top-0 z-40 border-b border-hairline/70">
        <div className={`${WRAP} flex h-16 items-center justify-between`}>
          <Link href="/" className={`flex items-center gap-2 rounded-xl ${FOCUS}`} aria-label="Incline home">
            <InclineMark size={26} />
            <span className="text-lg font-extrabold tracking-tight">Incline</span>
          </Link>
          <nav aria-label="Landing" className="flex items-center gap-1">
            <a href="#log" className={NAV_LINK}>How it works</a>
            <a href="#everywhere" className={NAV_LINK}>Everywhere</a>
            <a href="#character" className={NAV_LINK}>The character</a>
            <ThemeToggle />
            <Link href="/sign-in" className={`rounded-full px-3 py-2 text-sm font-semibold hover:bg-surface-2 ${FOCUS}`}>Sign in</Link>
            <a href={ANDROID_URL} className={`ml-1 hidden h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-semibold text-background hover:opacity-85 sm:inline-flex ${FOCUS}`}>
              <Download size={15} aria-hidden="true" /> Get the app
            </a>
          </nav>
        </div>
      </header>

      <Hero />
      <Idea />
      <LogSection />
      <Everywhere />
      <Understand />
      <AskSection />
      <Quotes />
      <Yours />

      <section id="character" className={`${WRAP} scroll-mt-20 py-20 md:py-28`} aria-labelledby="character-title">
        <div className="max-w-2xl">
          <h2 id="character-title" className={`${H2} flex items-center gap-4`}>
            A little company. <Mascot mood="wink" size={40} />
          </h2>
          <p className="mt-4 text-lg text-muted">
            Incline has a tiny character instead of confetti. A few strokes, four looks, a lot of moods. It changes face in an
            instant and never gets in the way of a set. Try it.
          </p>
        </div>
        <div className="mt-10">
          <CharacterPlayground />
        </div>
      </section>

      <section className={`${WRAP} py-20 text-center md:py-32`} aria-labelledby="cta-title">
        <span className="flex justify-center">
          <Mascot mood="excited" size={44} />
        </span>
        <h2 id="cta-title" className="font-display mx-auto mt-5 max-w-3xl text-5xl md:text-7xl">
          Your next set is waiting.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-muted">The Android app is in alpha. One account works on your phone and on the web.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href={ANDROID_URL} className={`${PRIMARY} gap-2`}>
            <Download size={16} aria-hidden="true" /> Get it for Android
          </a>
          <Link href="/sign-in" className={SECONDARY}>Open the web app</Link>
        </div>
      </section>

      <footer className={`${WRAP} flex flex-wrap items-center justify-between gap-4 border-t border-hairline py-8 text-sm text-muted`}>
        <span className="flex items-center gap-2">
          <InclineMark size={18} /> Incline
        </span>
        <span>Made for lifters who like knowing why.</span>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- hero */

function Hero() {
  return (
    <section className={`${WRAP} relative grid items-center gap-14 pt-8 pb-20 md:pt-14 lg:grid-cols-[1fr_1fr] lg:pb-28`}>
      <div>
        <h1 className="font-display text-7xl sm:text-8xl lg:text-[7.5rem]">{LANDING_HERO.title}</h1>
        <p className="mt-6 max-w-xl text-lg text-muted md:text-xl">{LANDING_HERO.lede}</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href={ANDROID_URL} className={`${PRIMARY} gap-2`}>
            <Download size={16} aria-hidden="true" /> Get it for Android
          </a>
          <Link href="/sign-in" className={SECONDARY}>Open the web app</Link>
        </div>
        <p className="mt-4 text-xs text-muted">{LANDING_HERO.note}</p>
      </div>

      {/* The phone, with its current set lifted out and enlarged (Hevy's move). */}
      <div className="relative mx-auto w-full max-w-[26rem] lg:mr-0">
        <AndroidFrame className="ml-auto w-[17.5rem] drop-shadow-[0_40px_60px_rgb(0_0_0/0.25)] sm:w-[19rem]">
          <SessionScreen />
        </AndroidFrame>
        <div className="absolute right-6 -bottom-10 left-0 sm:right-16 sm:-left-6 lg:-left-16">
          <HeroLift />
        </div>
      </div>
    </section>
  );
}

/** A sample session screen, laid out like set-row.tsx (number, prev as text, kg, reps, tick). */
function SessionScreen() {
  return (
    <div role="img" aria-label="Example session: bench press, a warm-up and two working sets done, the third set next" className="px-4 pt-3 pb-24">
      <div className="flex items-center justify-between pb-4 text-[10px] font-semibold" aria-hidden="true">
        <span>9:41</span>
        <span className="h-2 w-5 rounded-sm bg-foreground/70" />
      </div>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Push A</p>
        <p className="flex items-center gap-1 text-xs text-muted">
          <Timer size={12} aria-hidden="true" /> 24:10
        </p>
      </div>
      <p className="mt-4 font-semibold text-teal-700 dark:text-teal-300">Bench press</p>
      <SetTable />
      <p className="mt-5 font-semibold text-teal-700 dark:text-teal-300">Overhead press</p>
      <div className="mt-2 grid grid-cols-[1.5rem_1fr_2.5rem_2rem_1.75rem] items-center gap-2 text-xs text-muted">
        <span className="text-center">1</span>
        <span className="text-center">45 kg × 8</span>
        <span className="rounded-md bg-surface-2 py-1 text-center text-foreground">45</span>
        <span className="rounded-md bg-surface-2 py-1 text-center text-foreground">8</span>
        <span className="h-6 w-6 justify-self-center rounded-full border border-hairline" />
      </div>
    </div>
  );
}

function SetTable() {
  return (
    <div className="mt-2 text-xs">
      <div className="grid grid-cols-[1.5rem_1fr_2.5rem_2rem_1.75rem] gap-2 pb-1 text-muted">
        <span className="text-center">Set</span>
        <span className="text-center">Previous</span>
        <span className="text-center">kg</span>
        <span className="text-center">Reps</span>
        <span />
      </div>
      {SAMPLE_SETS.map((s) => (
        <div
          key={s.n}
          className={cn(
            "grid grid-cols-[1.5rem_1fr_2.5rem_2rem_1.75rem] items-center gap-2 py-1.5",
            s.done && "bg-teal-600/10 dark:bg-teal-400/10",
          )}
        >
          <span className={cn("flex flex-col items-center leading-tight font-semibold", s.n === "W" && "text-amber-500")}>
            {s.n}
            {"rpe" in s ? <span className="text-[9px] font-normal text-muted">{s.rpe}</span> : null}
          </span>
          <span className="text-center text-muted">{s.prev}</span>
          <span className={cn("rounded-md py-1 text-center font-semibold", !s.done && "bg-surface-2")}>{s.kg}</span>
          <span className={cn("rounded-md py-1 text-center font-semibold", !s.done && "bg-surface-2")}>{s.reps}</span>
          {s.done ? (
            <span className="flex h-6 w-6 items-center justify-center justify-self-center rounded-full bg-teal-600 text-white dark:bg-teal-400 dark:text-zinc-950">
              <Check size={13} strokeWidth={3} aria-hidden="true" />
            </span>
          ) : (
            <span className="h-6 w-6 justify-self-center rounded-full border border-hairline" />
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- idea */

function Idea() {
  return (
    <section className={`${WRAP} py-20 md:py-28`} aria-label="What Incline is">
      <p className="max-w-4xl text-2xl leading-snug font-semibold tracking-tight md:text-4xl md:leading-tight">
        {LANDING_IDEA.lead}
        <span className="text-muted">{LANDING_IDEA.rest}</span>
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- log */

function LogSection() {
  return (
    <section id="log" className="scroll-mt-20 border-y border-hairline bg-surface-1 py-20 md:py-28" aria-labelledby="log-title">
      <div className={WRAP}>
        <h2 id="log-title" className={`${H2} max-w-2xl`}>Built for the gym floor.</h2>
        <p className="mt-4 max-w-xl text-lg text-muted">
          Big targets, last time in line, nothing to wait for. Your phone holds the log, so a basement with no signal
          doesn&apos;t cost you a set.
        </p>

        <div className="mt-12">
          <GymFloor />
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- everywhere */

/** One fact, four surfaces: the parity promise made concrete, each in its own form. */
function Everywhere() {
  const f = LANDING_FACT;
  const lifts = [
    { name: "Squat", trend: "Up 5 kg in 4 weeks", tone: "up" },
    { name: "Overhead press", trend: "Up 2.5 kg", tone: "up" },
    { name: f.web.title, trend: f.web.detail, tone: "stalled" },
    { name: "Deadlift", trend: "Holding at 140 kg × 3", tone: "flat" },
  ] as const;
  return (
    <section id="everywhere" className={`${WIDE} scroll-mt-20 py-20 md:py-28`} aria-labelledby="everywhere-title">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h2 id="everywhere-title" className={`${H2} max-w-3xl`}>One log. Four places that agree.</h2>
        <p className="max-w-md text-lg text-muted">
          Your phone, the web app, Ask and Claude read the same log, so they say the same thing. Here&apos;s one stalled
          lift, as each of them puts it. <span className="text-sm">(Sample data.)</span>
        </p>
      </div>

      <div className="mt-12 grid gap-5 lg:grid-cols-12">
        {/* Web: the progress page, where the flat line gives it away. Tilts flat as it scrolls in. */}
        <BrowserFrame className="scroll-tilt lg:col-span-7 lg:row-span-3">
          <div className="grid gap-6 p-5 md:p-7">
            <div className="flex items-center justify-between">
              <p className="font-display text-2xl md:text-3xl">Progress</p>
              <span className="text-sm text-muted">Last 8 weeks</span>
            </div>
            <div className="rounded-2xl border border-hairline p-5">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{f.web.title}</p>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {f.web.status}
                </span>
              </div>
              <svg viewBox="0 0 400 110" className="mt-4 h-28 w-full md:h-36" aria-hidden="true">
                {[20, 55, 90].map((y) => (
                  <line key={y} x1="0" x2="400" y1={y} y2={y} strokeWidth="1" className="stroke-hairline" />
                ))}
                <polyline
                  points="0,96 50,86 100,74 150,62 200,50 250,40 300,40 350,40 400,40"
                  fill="none"
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className="stroke-teal-600 dark:stroke-teal-400"
                />
                <line x1="250" y1="40" x2="400" y2="40" strokeWidth="14" strokeLinecap="round" className="stroke-amber-500/25" />
              </svg>
              <p className="mt-2 text-sm text-muted">{f.web.detail}</p>
            </div>
            <ul className="divide-y divide-hairline">
              {lifts.map((l) => (
                <li key={l.name} className="flex items-center justify-between py-3 text-sm">
                  <span className="font-medium">{l.name}</span>
                  <span
                    className={cn(
                      l.tone === "up" && "text-teal-700 dark:text-teal-300",
                      l.tone === "stalled" && "font-semibold text-amber-700 dark:text-amber-300",
                      l.tone === "flat" && "text-muted",
                    )}
                  >
                    {l.trend}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </BrowserFrame>

        {/* Phone: a notification, the way it reaches you. */}
        <div className="flex items-center gap-3 rounded-3xl border border-hairline bg-surface-1 p-4 lg:col-span-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
            <InclineMark size={44} />
          </span>
          <div className="min-w-0">
            <p className="flex justify-between gap-3 text-xs text-muted">
              <span>Incline</span>
              <span>now</span>
            </p>
            <p className="text-sm font-semibold">{f.phone}</p>
          </div>
        </div>

        {/* Ask: a conversation in the app. */}
        <div className="rounded-3xl border border-hairline bg-surface-1 p-5 lg:col-span-5">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">{f.ask.q}</p>
          <div className="mt-3 flex gap-2.5">
            <span className="mt-0.5 shrink-0">
              <Mascot mood="think" size={22} />
            </span>
            <p className="text-sm">{f.ask.a}</p>
          </div>
        </div>

        {/* Claude: the connector, answering in its own voice. */}
        <div className="rounded-3xl bg-zinc-900 p-5 text-zinc-50 lg:col-span-5 dark:bg-zinc-800">
          <p className="flex items-center gap-2 text-xs text-zinc-300">
            <Plug size={13} aria-hidden="true" /> Claude, using Incline
          </p>
          <p className="mt-3 text-sm font-semibold">{f.claude.q}</p>
          <p className="mt-2 text-sm text-zinc-200">{f.claude.a}</p>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- understand */

function Understand() {
  const recap = [
    { n: "4", label: "sessions" },
    { n: "62", label: "working sets" },
    { n: "2", label: "records" },
  ];
  return (
    <section className="border-y border-hairline bg-surface-1 py-20 md:py-28" aria-labelledby="understand-title">
      <div className={`${WRAP} grid items-center gap-14 lg:grid-cols-[1fr_auto]`}>
        <div>
          <h2 id="understand-title" className={H2}>Progress you can read.</h2>
          <p className="mt-6 max-w-2xl text-xl leading-relaxed md:text-2xl">
            This week chest got <strong className="font-semibold">9 sets</strong>, down from 14.{" "}
            <span className="text-muted">
              Bench has stalled for three sessions. Add a set on Thursday, then try 82.5 kg.
            </span>
          </p>
          <p className="mt-4 max-w-xl text-muted">
            Not just charts. A body map of where the work went, stalled lifts with a likely cause and one fix, and a recap
            when the week is done.
          </p>
          <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-6" aria-label="Example week recap">
            {recap.map((r) => (
              <div key={r.label} className="flex flex-col-reverse">
                <dt className="mt-1 text-sm text-muted">{r.label}</dt>
                <dd className="font-display text-6xl md:text-7xl">{r.n}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">An example week.</p>
        </div>
        <BodyHeatMap
          counts={{ chest: 9, shoulders: 8, triceps: 6, quads: 12, hamstrings: 6, back: 10, biceps: 4 }}
          label="Example body map: legs and back most worked, chest lighter"
        />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- ask */

function AskSection() {
  return (
    <section className={`${WRAP} py-20 md:py-28`} aria-labelledby="ask-title">
      <div className="grid items-start gap-12 lg:grid-cols-2 lg:gap-16">
        <div className="lg:sticky lg:top-10">
          <h2 id="ask-title" className={H2}>Ask about your own training.</h2>
          <p className="mt-4 text-lg text-muted">
            Ask reads your log, not the internet&apos;s average lifter, and shows its working. Send a photo of a machine or a
            whiteboard program and ask about that too.
          </p>
          <p className="mt-4 text-lg text-muted">
            Prefer Claude? Connect Incline and Claude can read your training and draft changes to your routines. Nothing
            changes until you approve it, and every change can be undone.
          </p>
        </div>

        {/* A proposed change, waiting on you: the approval step is the point. */}
        <div className="rounded-3xl border border-hairline bg-surface-1 p-5 md:p-6">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">
            Add a set of bench to Thursday?
          </p>
          <div className="mt-4 flex gap-2.5">
            <span className="mt-0.5 shrink-0">
              <Mascot mood="focused" size={22} />
            </span>
            <p className="text-sm">Here&apos;s the change. It won&apos;t happen until you say so.</p>
          </div>
          <div className="mt-4 rounded-2xl border border-hairline p-4" role="img" aria-label="Example proposed change: bench press on Thursday goes from 3 sets to 4">
            <p className="text-sm font-semibold">Thursday: Push B</p>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span>Bench press</span>
              <span>
                <span className="text-muted line-through">3 sets</span>
                <span className="ml-2 font-semibold text-teal-700 dark:text-teal-300">4 sets</span>
              </span>
            </div>
            <div className="mt-4 flex gap-2" aria-hidden="true">
              <span className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background">Apply</span>
              <span className="inline-flex h-9 items-center rounded-full border border-hairline px-4 text-sm font-semibold">Not now</span>
            </div>
          </div>
          <p className="mt-3 text-xs text-muted">Changes are listed in Settings, Connected AI, with undo.</p>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- quotes */

/** Hidden until LANDING_QUOTES has real entries. Never invent one. */
function Quotes() {
  if (LANDING_QUOTES.length === 0) return null;
  return (
    <section className={`${WRAP} py-20 md:py-28`} aria-label="What lifters say">
      <ul className="grid gap-10 md:grid-cols-2">
        {LANDING_QUOTES.map((q) => (
          <li key={q.name}>
            <blockquote className="text-xl leading-snug md:text-2xl">&ldquo;{q.quote}&rdquo;</blockquote>
            <p className="mt-3 text-sm text-muted">
              {q.name}
              {q.detail ? `, ${q.detail}` : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------- yours */

function Yours() {
  return (
    <section className="border-y border-hairline bg-surface-1 py-20 md:py-28" aria-labelledby="yours-title">
      <div className={`${WRAP} grid gap-12 lg:grid-cols-[minmax(0,24rem)_1fr]`}>
        <div>
          <h2 id="yours-title" className={H2}>Your data stays yours.</h2>
          <p className="mt-4 text-lg text-muted">One log behind every screen, and you can take it with you.</p>
        </div>
        <ul className="divide-y divide-hairline border-y border-hairline">
          {LANDING_YOURS.map((y) => (
            <li key={y.title} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
              <span className="font-semibold">{y.title}</span>
              <span className="text-muted">{y.body}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
