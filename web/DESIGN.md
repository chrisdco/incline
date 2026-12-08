# Incline web design

The web app follows the phone app's system (docs/design/SYSTEM.md). This file
covers what the web adds for the signed-out landing page (docs/design/LANDING.md).
Tokens live in `src/app/globals.css`; pages use the names, not raw values.

## Direction

A gym log's notebook rather than a SaaS page. The product shows itself: real set
rows, real numbers, the real body map. One bold thing per screen, which is
the weight itself, set big in condensed numerals. The character is the one
playful element.

Borrowed patterns (studied live, Dec 2026), rebuilt from Incline's own parts:

- Hevy: one set row lifted out of the phone and enlarged, so the core
  interaction reads at a glance.
- Linear and Raycast: a paragraph that starts in full ink and turns muted,
  used once to say the main idea.
- Things: one product shown on phone and web together, to make "everywhere" concrete.
- Oura: an outcome headline, short and in two beats.

## Color

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--background` | #f5f5f7 | #111113 | Page |
| `--surface-1` | #ffffff | #1a1a1d | Cards, phone screen |
| `--surface-2` | #f0f0f2 | #232327 | Chips, pressed, inputs |
| `--hairline` | #e4e4e7 | #2a2a2f | Borders and dividers |
| `--muted` | #6b6b73 | #a1a1aa | Secondary text (4.6:1 on page) |
| teal-600 / teal-400 | | | The one accent: ticks, body map, links |
| amber-500 | | | Warm-up "W" only, as in the app |
| `--brand-1..3` | | | Ambient gradient behind the hero only |

No second accent. Teal never fills a large area; the gradient stays behind the hero.

## Type

One family: **Geist**, for body and headlines alike. Hierarchy comes from size
and ink (foreground or muted), not weight. That's where Linear, Vercel and
Raycast converge (measured in docs/design/LANDING-V3.md §1); the earlier
Bricolage 800 shouted, so nothing got focus.

`font-display` is Geist 600 with -4.5% tracking and 1.02 leading, for
headlines and big numbers only. Body text is 400 and labels 500. Numbers are
tabular everywhere.

| Step | Size (mobile / desktop) | Use |
|---|---|---|
| Hero | 60 / 88 | The h1, once |
| Section | 36 / 56 | Each section's h2 |
| Numeral | 72 / 96 | Big sample numbers in slides |
| Title | 24 / 30 | Slide and card titles |
| Lede | 18 / 20 | The paragraph under a heading |
| Body | 16 | Everything else |
| Small | 14 / 12 | Secondary, then fine print |

Sentence case. No all-caps labels, no mono labels, no eyebrows.

## Spacing and shape

- 4px base. Sections use `py-20 md:py-28`. Content width is `max-w-6xl`, and prose stays under 70 characters.
- Radius: 12px for controls, 24px for cards, and 40px for phone frames.
- One shadow, for things lifted off the page (the lifted set row and the phone):
  `0 30px 80px -40px rgb(0 0 0 / 0.35)`.

## Components

- Buttons: a primary pill (foreground on background) and a secondary pill
  (surface with hairline). Both are 44px tall with a visible focus ring. Labels
  say what happens ("Open Incline") and carry no arrows.
- Set row: number, previous result as dim text (never a box), weight, reps,
  tick. It mirrors `src/components/workout/set-row.tsx`.
- Frames: a phone (rounded 40px, hairline, surface-1) and a browser (12px
  bar with three dots). They are drawn in HTML, not screenshots, so they
  follow light and dark mode.

## Motion and libraries

- **Scripted demos** (docs/design/LANDING-V3.md §3.5). Every moving screen
  is an HTML replica driven by a script in `src/lib/landing-demos.ts`:
  - the hero (phone and web together);
  - "Everywhere" (the fact travels);
  - each gym-floor slide.

  Change a demo by editing its steps; the components only draw state. The
  player (`demo-player.tsx`):
  - plays only on screen and in a visible tab;
  - loops;
  - has a pause button;
  - shows the final frame, still, with reduced motion.
- **Motion** (motion.dev) for interface transitions: the nav's hover pill,
  the gym tabs' sliding highlight, the mobile menu. It's the runtime that
  Magic UI, Motion Primitives, Animate UI and beUI are built on, so their
  components can be copied in. **Tweens only**: every transition is
  `{ type: "tween" }` with an ease-out curve. No springs, no bounce.
- **Embla** for the gym-floor carousel. It never moves on its own. A
  sideways trackpad scroll moves it (embla-carousel-wheel-gestures);
  vertical scroll stays the page's.
- **UI Stacks** (uistacks.dev, free tier, MIT). Its components are copied
  into `src/components/ui-stacks/`, each with a header saying what changed
  (springs become tweens). They read `--fg`, `--surface`, `--series-1` and
  so on, which a bridge in globals.css points at our tokens: teal for
  series, amber (never red) for a dip. In use:
  - `stats-band`: the landing page's week recap;
  - `stat-card`: the dashboard's 7-day volume, with a scrubbable line
    against the week before;
  - `compare-bars`: Progress, volume by day, this week against last;
  - `donut-chart`: Progress, where the last 30 days' sets went;
  - `copy-prompt-box`: Connected AI, the one-time setup code;
  - `timeline`: Connected AI, changes AI apps made, by day, with Undo;
  - `changelog-entry`: /changelog, one entry per day, tags from each item's
    `kind` (KIND_LABELS in the whats-new contract).

  Waiting on a home:
  - `ring-stats`, for weekly goals, once there are goals to close.

  Read the registry JSON before copying one, and check it uses no springs.
- **CSS** where it's enough: the border beam and the demo fingertip
  (globals.css).

## Content rules

Every claim describes shipped behaviour. Sample numbers are labelled as
examples. Quotes and press stay empty until there are real ones, and their
section stays hidden until then.
