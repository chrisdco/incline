import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Camera,
  Cloud,
  CloudOff,
  FileDown,
  HeartPulse,
  History,
  MessageCircle,
  Monitor,
  Plug,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";

import { BrandAmbient } from "@/components/brand-ambient";
import { BodyHeatMap } from "@/components/body-heat-map";
import { InclineMark } from "@/components/incline-mark";
import { Mascot } from "@/components/mascot";
import { ThemeToggle } from "@/components/theme-toggle";
import { LANDING_CHAPTERS, LANDING_HERO, LANDING_SURFACES, type LandingIcon } from "@/lib/landing";
import { weekKey } from "../../../../src/contracts/visual/ask-scenes";
import { CharacterPlayground } from "./character-playground";

const ICONS: Record<LandingIcon, LucideIcon> = {
  log: History,
  plan: CalendarDays,
  progress: BarChart3,
  stall: TrendingDown,
  ask: MessageCircle,
  claude: Plug,
  health: HeartPulse,
  web: Monitor,
  import: FileDown,
  offline: CloudOff,
  photos: Camera,
  reports: Cloud,
};

const WRAP = "mx-auto w-full max-w-6xl px-5 md:px-8";
const PRIMARY =
  "inline-flex h-11 items-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-85 motion-reduce:transition-none";
const SECONDARY =
  "inline-flex h-11 items-center rounded-full border border-hairline bg-surface-1 px-5 text-sm font-semibold hover:bg-surface-2";

/**
 * The signed-out front door (docs/design/LANDING.md). Type-led and calm like
 * the rest of Incline: the product itself is the picture, the character is
 * the one playful thing, and every claim comes from src/lib/landing.ts.
 */
export function Landing() {
  return (
    <div className="relative">
      <BrandAmbient scene="mark" week={weekKey()} />

      <header className={`${WRAP} relative flex items-center justify-between py-5`}>
        <Link href="/" className="flex items-center gap-2.5 rounded-xl" aria-label="Incline home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-50 dark:bg-surface-2">
            <InclineMark size={34} />
          </span>
          <span className="text-lg font-extrabold tracking-tight">Incline</span>
        </Link>
        <nav aria-label="Landing" className="flex items-center gap-1 sm:gap-2">
          <a href="#log" className="hidden rounded-full px-3 py-2 text-sm text-muted hover:text-foreground sm:inline">Features</a>
          <a href="#character" className="hidden rounded-full px-3 py-2 text-sm text-muted hover:text-foreground sm:inline">Character</a>
          <ThemeToggle />
          <Link href="/sign-in" className="rounded-full px-3 py-2 text-sm font-semibold">Sign in</Link>
        </nav>
      </header>

      {/* Hero: the promise on the left, the product (not a screenshot) on the right. */}
      <section className={`${WRAP} relative grid items-center gap-12 pt-10 pb-20 md:pt-16 lg:grid-cols-[1.05fr_1fr]`}>
        <div>
          <p className="font-mono text-xs tracking-wide text-muted uppercase">{LANDING_HERO.eyebrow}</p>
          <h1 className="mt-3 text-4xl leading-[1.05] font-extrabold tracking-tighter md:text-6xl">{LANDING_HERO.title}</h1>
          <p className="mt-5 max-w-xl text-lg text-muted">{LANDING_HERO.lede}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/sign-in" className={PRIMARY}>
              Open Incline <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a href="#log" className={SECONDARY}>See what&apos;s inside</a>
          </div>
          <p className="mt-4 text-xs text-muted">The phone app is in private alpha. The web app uses the same account.</p>
        </div>
        <HeroProduct />
      </section>

      <SurfacesStrip />

      {LANDING_CHAPTERS.map((c) => (
        <section key={c.id} id={c.id} className={`${WRAP} scroll-mt-6 py-16 md:py-24`} aria-labelledby={`${c.id}-title`}>
          <div className="grid gap-10 md:grid-cols-[minmax(0,22rem)_1fr] md:gap-16">
            <div>
              <p className="font-mono text-xs tracking-wide text-teal-700 uppercase dark:text-teal-300">{c.eyebrow}</p>
              <h2 id={`${c.id}-title`} className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">{c.title}</h2>
              <p className="mt-3 text-muted">{c.lede}</p>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-3">
              {c.features.map((f) => {
                const Icon = ICONS[f.icon];
                return (
                  <li key={f.title} className="flex flex-col gap-2 bg-surface-1 p-5">
                    <Icon size={18} className="text-teal-700 dark:text-teal-300" aria-hidden="true" />
                    <p className="mt-2 font-semibold">{f.title}</p>
                    <p className="text-sm text-muted">{f.body}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ))}

      <section id="character" className={`${WRAP} scroll-mt-6 py-16 md:py-24`} aria-labelledby="character-title">
        <div className="max-w-2xl">
          <p className="font-mono text-xs tracking-wide text-teal-700 uppercase dark:text-teal-300">Meet the face</p>
          <h2 id="character-title" className="mt-3 flex items-center gap-3 text-3xl font-extrabold tracking-tight md:text-4xl">
            A little company. <Mascot mood="wink" size={36} />
          </h2>
          <p className="mt-3 text-muted">
            Incline has a tiny character instead of confetti. A few strokes, four looks, a lot of moods. It changes face
            in an instant and never gets in the way of a set.
          </p>
        </div>
        <div className="mt-10">
          <CharacterPlayground />
        </div>
      </section>

      <section className={`${WRAP} py-20 md:py-28`}>
        <div className="flex flex-col items-start gap-6 rounded-3xl border border-hairline bg-surface-1 p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div>
            <h2 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight md:text-4xl">
              Ready when you are. <Mascot mood="excited" size={36} />
            </h2>
            <p className="mt-2 text-muted">Sign in with your Incline account to see your training on the web.</p>
          </div>
          <Link href="/sign-in" className={PRIMARY}>
            Open Incline <ArrowRight size={16} aria-hidden="true" />
          </Link>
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

/** One log, four places: the surface-parity promise as a strip. */
function SurfacesStrip() {
  return (
    <section aria-label="Where Incline works" className="border-y border-hairline bg-surface-1">
      <ul className={`${WRAP} grid grid-cols-2 divide-hairline md:grid-cols-4 md:divide-x`}>
        {LANDING_SURFACES.map((s) => (
          <li key={s.name} className="px-1 py-6 md:px-6">
            <p className="font-semibold">{s.name}</p>
            <p className="mt-1 text-sm text-muted">{s.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A composed glimpse of the product from real components with sample data:
 * today's plan with the body map, and Ask answering from the log.
 */
function HeroProduct() {
  const plan = [
    { sets: 4, reps: "5", name: "Bench press", prev: "80 kg × 5" },
    { sets: 3, reps: "8", name: "Overhead press", prev: "45 kg × 8" },
    { sets: 3, reps: "10", name: "Incline dumbbell press", prev: "24 kg × 10" },
    { sets: 3, reps: "12", name: "Triceps pushdown", prev: "30 kg × 12" },
  ];
  return (
    <div className="relative" aria-label="Example: a planned push day and an Ask answer" role="img">
      <div className="rounded-3xl border border-hairline bg-surface-1 p-5 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.35)] md:p-6">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] tracking-wide text-muted uppercase">Today · Push A</p>
          <p className="font-mono text-[11px] text-muted">~55 min</p>
        </div>
        <div className="mt-3 flex gap-4">
          <ul className="min-w-0 flex-1 divide-y divide-hairline">
            {plan.map((e) => (
              <li key={e.name} className="flex items-baseline gap-3 py-2.5">
                <span className="w-10 shrink-0 font-mono text-xs text-muted">{e.sets}×{e.reps}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{e.name}</span>
                <span className="hidden shrink-0 text-xs text-muted sm:inline">{e.prev}</span>
              </li>
            ))}
          </ul>
          <BodyHeatMap
            counts={{ chest: 7, shoulders: 5, triceps: 5 }}
            size="sm"
            label="Trains chest, shoulders and triceps"
            className="hidden shrink-0 sm:flex"
          />
        </div>
      </div>

      <div className="relative -mt-6 ml-6 rounded-3xl border border-hairline bg-surface-1 p-5 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.35)] md:ml-14">
        <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">Why has my bench stalled?</p>
        <div className="mt-3 flex gap-2.5">
          <span className="mt-0.5 shrink-0">
            <Mascot mood="think" size={22} />
          </span>
          <p className="text-sm">
            Three sessions at <span className="font-semibold">80 kg × 5</span>, and your chest sets fell from 14 to 9 a
            week. Add a set on Thursday, then try <span className="font-semibold">82.5 kg</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
