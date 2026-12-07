import Link from "next/link";
import { Download } from "lucide-react";

import { BrandAmbient } from "@/components/brand-ambient";
import { BodyHeatMap } from "@/components/body-heat-map";
import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import {
  LANDING_HERO,
  LANDING_IDEA,
  LANDING_QUOTES,
  LANDING_YOURS,
  ANDROID_URL,
  LANDING_NAV,
} from "@/lib/landing";
import { weekKey } from "../../../../src/contracts/visual/ask-scenes";
import { CharacterPlayground } from "./character-playground";
import { GymFloor } from "./gym-floor";
import { EverywhereDemo } from "./everywhere-demo";
import { HeroDemo } from "./hero-demo";
import { InstallQr } from "./install-qr";
import { LandingNav } from "./landing-nav";

const WRAP = "mx-auto w-full max-w-6xl px-5 md:px-8";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
const PRIMARY = `inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background hover:opacity-85 ${FOCUS}`;
const SECONDARY = `inline-flex h-11 items-center rounded-full border border-hairline bg-surface-1 px-5 text-sm font-semibold hover:bg-surface-2 ${FOCUS}`;
const H2 = "font-display text-4xl md:text-[3.5rem]";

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

      <LandingNav />

      <Hero />
      <Idea />
      <LogSection />
      <Everywhere />
      <Understand />
      <AskSection />
      <Quotes />
      <Yours />

      <section id="character" className={`${WRAP} scroll-mt-24 py-16 md:py-28`} aria-labelledby="character-title">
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

      <section className={`${WRAP} py-16 text-center md:py-32`} aria-labelledby="cta-title">
        <span className="flex justify-center">
          <Mascot mood="excited" size={44} />
        </span>
        <h2 id="cta-title" className="font-display mx-auto mt-5 max-w-3xl text-5xl md:text-6xl">
          Your next set is waiting.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-muted">The Android app is in alpha. One account works on your phone and on the web.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href={ANDROID_URL} className={`${PRIMARY} gap-2`}>
            <Download size={16} aria-hidden="true" /> Get it for Android
          </a>
          <Link href="/sign-in" className={SECONDARY}>Open the web app</Link>
        </div>
        <InstallQr className="mt-10 hidden justify-center lg:flex" />
      </section>

      <footer className="border-t border-hairline">
        <div className={`${WRAP} grid gap-10 py-12 text-sm sm:grid-cols-[1fr_auto_auto] sm:gap-16`}>
          <div>
            <span className="flex items-center gap-2 font-semibold">
              <InclineMark size={18} /> Incline
            </span>
            <p className="mt-3 max-w-xs text-muted">A strength log that explains itself. Made for lifters who like knowing why.</p>
          </div>
          <nav aria-label="Footer, sections">
            <p className="font-semibold">On this page</p>
            <ul className="mt-3 grid gap-2 text-muted">
              {LANDING_NAV.map((l) => (
                <li key={l.id}>
                  <a href={`#${l.id}`} className={`rounded hover:text-foreground ${FOCUS}`}>{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Footer, get started">
            <p className="font-semibold">Get started</p>
            <ul className="mt-3 grid gap-2 text-muted">
              <li>
                <a href={ANDROID_URL} className={`rounded hover:text-foreground ${FOCUS}`}>Get it for Android</a>
              </li>
              <li>
                <Link href="/sign-in" className={`rounded hover:text-foreground ${FOCUS}`}>Open the web app</Link>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- hero */

function Hero() {
  return (
    <section className={`${WRAP} relative grid items-center gap-12 pt-8 pb-12 md:pt-16 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10 lg:pb-28`}>
      <div>
        <h1 className="font-display text-6xl sm:text-7xl lg:text-[5.5rem]">{LANDING_HERO.title}</h1>
        <p className="mt-6 max-w-xl text-lg text-muted md:text-xl">{LANDING_HERO.lede}</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href={ANDROID_URL} className={`${PRIMARY} gap-2`}>
            <Download size={16} aria-hidden="true" /> Get it for Android
          </a>
          <Link href="/sign-in" className={SECONDARY}>Open the web app</Link>
        </div>
        <p className="mt-4 text-xs text-muted">{LANDING_HERO.note}</p>
        <InstallQr className="mt-10 hidden lg:flex" />
      </div>

      {/* Phone in front, web behind, one script driving both (hero-demo.tsx). */}
      <HeroDemo />
    </section>
  );
}

/* ---------------------------------------------------------------- idea */

function Idea() {
  return (
    <section className={`${WRAP} py-12 md:py-28`} aria-label="What Incline is">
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
    <section id="log" className="scroll-mt-24 border-y border-hairline bg-surface-1 py-16 md:py-28" aria-labelledby="log-title">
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

/** One fact, four surfaces: the parity promise made concrete, played in order (everywhere-demo.tsx). */
function Everywhere() {
  return (
    <section id="everywhere" className={`${WRAP} scroll-mt-24 py-16 md:py-28`} aria-labelledby="everywhere-title">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,24rem)_1fr] lg:gap-16">
        <div className="lg:pt-12">
          <h2 id="everywhere-title" className={H2}>One log. Four places that agree.</h2>
          <p className="mt-4 text-lg text-muted">
            Your phone, the web app, Ask and Claude read the same log, so they tell you the same thing. Here&apos;s one
            stalled lift, as each of them puts it.
          </p>
          <p className="mt-3 text-xs text-muted">Sample data.</p>
        </div>
        <EverywhereDemo />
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
    <section className="border-y border-hairline bg-surface-1 py-16 md:py-28" aria-labelledby="understand-title">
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
    <section id="ask" className={`${WRAP} scroll-mt-24 py-16 md:py-28`} aria-labelledby="ask-title">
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
    <section className={`${WRAP} py-16 md:py-28`} aria-label="What lifters say">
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
    <section className="border-y border-hairline bg-surface-1 py-16 md:py-28" aria-labelledby="yours-title">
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
