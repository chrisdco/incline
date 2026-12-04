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

- **Archivo** (variable, condensed at `font-stretch: 78%`, weight 800):
  `font-display`. Use it for headlines and big numbers only, never for body text.
- **Geist** for everything else. Tabular numbers everywhere.

Scale for the landing page: display 64/56 (hero), 48 (big numerals), 40 (section
headings), 20 (lede), 16 (body), 14 (secondary), 12 (fine print). Sentence
case. No all-caps labels, no mono labels, no eyebrows.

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

## Motion

There is one moment on the page: the hero weight changes from 80 to 82.5 and
the character's face changes once, with no tween, the same abrupt change the
app uses. No springs, no scroll reveals. With reduced motion the final state
shows at once.

## Content rules

Every claim describes shipped behaviour. Sample numbers are labelled as
examples. Quotes and press stay empty until there are real ones, and their
section stays hidden until then.
