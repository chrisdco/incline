# Landing v3: research, rebuttal, proposal

Status: proposal, nothing built yet. Written 2026-12-07 after v2 feedback
(PR #473). Every site claim below was measured live in the browser
(computed styles, element counts), not recalled.

## 1. What good sites converge on (measured)

### Type

| Site | Headline face | Weight | Tracking | Body |
|---|---|---|---|---|
| Linear | Inter Variable 56px | **510** | -2.2% | Inter 15px |
| Vercel | Geist 64px | **400** | -6% | Geist / Geist Mono |
| Raycast | Inter 64px | 600 | -2% | Inter |
| Stripe | Söhne 46px | **300** | -2% | Söhne |
| Hevy | Inter 64px | 600 | +1px | Inter |
| Framer | GT Walsheim 42px | 500 | -4% | Inter |
| Whoop | Proxima Nova 96px | 400 | -3.75% | Proxima Nova |
| Oura | Editorial New (serif) 80px | **300** | -5% | Akkurat |
| Resend | Domaine (serif) 96px | 400 | -1% | Inter |
| Fitbod | Roobert 48px | 700 | 0 | Akkurat |

Two camps, one rule:

- **Product/tool sites** (Linear, Vercel, Raycast, Stripe, Hevy): one
  neo-grotesk family for everything. Hierarchy comes from **size and ink
  colour**, not weight.
- **Brand/lifestyle sites** (Oura, Resend, Framer, Whoop): a characterful
  display face for headlines only, plain grotesk for everything else.
- **The rule both share:** big, *light-to-medium* weight (300–600), tight
  negative tracking. Nobody uses 800. Only Fitbod goes to 700, and it reads
  the least premium of the set.

### Nav

- **Linear:** fixed full-width bar with `blur(20px)`, a transparent
  background and a 8%-white hairline, 73px tall. Product and Resources open
  mega-menus.
- **Raycast:** a floating island. The rounded bar is set in from the edges,
  dark and translucent, with links centred and one button on the right.
- **Vercel:** sticky and transparent, 64px.
- What reads as premium: a compact height, an **inset rounded island or a
  hairline-only bar**, a hover highlight that slides between links, the
  current section marked, and a real mobile menu.

### Hero demos

- Linear has **0 `<video>` and 0 `<canvas>`**. Its hero is a live HTML
  replica of the app (the accessibility tree shows real buttons like
  "Search workspace" and "New issue").
- Raycast uses one canvas. Resend runs 4 videos and Whoop 2; they are
  brand sites.
- The product sites people screenshot all script **HTML replicas** of
  their UI: crisp at any size, follow light/dark, nearly free to load, and
  editable as text.

## 2. Rebuttal of my own v1/v2 choices

| Decision | Why I made it | Rebuttal | Verdict |
|---|---|---|---|
| Bricolage Grotesque 800, 88% width | You asked for something more visible; it has character | It sits in neither camp: a quirky face at a weight nobody premium uses. It reads loud, not confident, and it makes "focus" hard because everything shouts. | **Reverse.** See §3.1. |
| No Motion runtime, re-implement effects in CSS | Bundle size; no springs | This walled us off from the whole ecosystem you're pointing at. Magic UI, Aceternity, Animate UI, Motion Primitives and beUI are all built on Motion. Springs are a per-transition setting, not a library property, so tween-only is enforceable. The cost is ~15–20 kB, landing route only. | **Reverse.** Adopt Motion, scoped. |
| Everywhere: big 7/5 grid with a full Progress page | You said "fill more area" | Filled with *content* (lifts list, chart grid) instead of *meaning*. The v1 collage (heading left, four small surfaces right) said "same fact, four places" in one glance; v2 says "here is a dashboard". You're right that v1 was better. | **Reverse**, and fill with motion instead of mass (§3.4). |
| Full-width frosted bar nav | Fix link visibility over the dots | Fixed the bug but stayed generic. It has no hover motion and no active section, it looks muddy over busy sections at 72% opacity, and **phones get no links at all** (they're `hidden md:inline` with no menu). | **Replace** (§3.2). |
| Phone-only hero mockup | It's an Android app | We also ship a web app, and the page's whole argument is "same data everywhere". A phone alone hides half the product. | **Replace** with phone + browser (§3.3). |
| Embla carousel for the gym floor | Light, accessible, drag | Holds up. The carousel was a good call; its slides are static pictures though, and should play. | **Keep**, make slides scripted. |
| CSS border beam, scroll tilt | Premium feel at zero JS | Fine, but one-offs. With Motion adopted they become ordinary components. | Keep or port, low priority. |
| Pure-CSS device frames (Magic UI geometry) | No dependency | Holds up. | **Keep.** |

## 3. Proposal

### 3.1 Type: pick one (recommendation first)

1. **Geist, one family (recommended).** It's already loaded, so it costs 0
   kB.
   - Headlines are 500–600 at -4%. Hierarchy comes from size (72 / 48 / 32 /
     20) and ink (foreground vs muted).
   - Lands in the Linear and Vercel camp.
2. **Inter Display + Inter.** This is the most-converged choice (Linear,
   Raycast, Hevy, Framer body). It is safe but anonymous.
3. **Brand camp:** a light display face for headlines only, with Geist for
   body. Examples are a light serif (as Oura and Resend do) or Bricolage at
   300–400 instead of 800. It is more distinct, with more risk of looking
   "lifestyle", not "tool".

Whichever wins, I'll write a fixed 6-step scale into DESIGN.md (size,
weight, tracking and leading per step), so every section uses the same
steps.

### 3.2 Nav

- **Island:** centred and inset 12px from the top. It's rounded-full and at
  most about 880px wide, compact at 52px.
  - At the top it's transparent with no border.
  - After 8px of scroll it gains a surface fill, a hairline and a soft
    shadow, over a 200ms tween.
- **Inside:**
  - The mark on the left.
  - Links in the middle, with a highlight that slides between them on hover
    (Motion `layoutId`, tween).
  - The current section is marked by scroll position.
  - "Get the app" on the right.
- **Mobile:** a menu button opens a sheet with the links and both install
  buttons. Today phones get no links.
- **Later, once there are pages to list:** a mega-menu like Linear's
  (Features, Changelog, Help).

### 3.3 Hero: phone and web together

- A browser window shows the web Progress page, with the phone in front of
  it, overlapping its lower corner.
- One script drives both. You log 82.5 × 5 on the phone, the tick lands,
  the rest timer starts, and the mascot reacts. Then the web chart's last
  point steps up to match.
- That is the product's thesis, shown in about 4 seconds.

### 3.4 "One log, four places": back to v1, filled with motion

- Restore the v1 layout: heading and copy on the left, and on the right
  the compact collage of four surfaces.
- Play it as a sequence. The stalled-bench fact appears on the phone as a
  notification, then the web card's badge flips to "Stalled", then Ask
  types its answer, then Claude's reply streams in. A thin line draws
  between them as each lights up.
- The area is filled by the story moving through it, not by more cards.

### 3.5 Scripted demos: the engine

This is the part you asked to be rigorous and easy to change.

- **Replicas, not video.** Each demo is built from the same presentational
  pieces as the mockups: SessionScreen, the set row and the web cards. Each
  piece a script can act on carries a `data-demo="set-3-kg"` attribute.
- **Scripts are data.** They live in `web/src/lib/landing-demos.ts`, one
  array per scene:

  ```ts
  export const HERO_DEMO: DemoStep[] = [
    { at: 600,  do: "cursor", to: "set-3-kg" },
    { at: 900,  do: "type",   to: "set-3-kg", text: "82.5" },
    { at: 1500, do: "tap",    to: "set-3-tick" },
    { at: 1600, do: "state",  set: { tick: true, rest: "2:00", mood: "excited" } },
    { at: 2400, do: "state",  set: { webLastPoint: 82.5 } },
    { at: 6000, do: "reset" },
  ];
  ```

  Changing a demo means editing that array, not a component.
- **The player** is one small client component, `<DemoPlayer script={…}>`.
  - It runs on Motion's `animate()` sequences, with tween easing only.
  - It renders a fake touch dot or cursor, types character by character,
    and sets state on the replica.
- **Rules it enforces:**
  - It plays only while on screen (IntersectionObserver) and pauses in a
    background tab.
  - It loops with a rest between runs.
  - With reduced motion it shows the final state, still.
  - It has a visible pause/replay control (WCAG 2.2.2 for anything that
    moves past 5 seconds).
  - It's `aria-hidden`, with a one-line text alternative.
- **Scenes:**
  1. Hero: log a set, web updates.
  2. Gym floor: each carousel slide plays its detail (prev, rest, RPE,
     warm-up, offline).
  3. Everywhere: the fact travels.
  4. Ask: a typed question, then a streamed answer.
  5. Import from Hevy/Strong: a file drops in and records fill.
- **Considered and rejected:**
  - **Video.** It's heavy, can't follow dark mode, every copy change means
    re-recording, and it blurs on retina unless huge.
  - **Rive.** It's great for the mascot one day, but needs an animator
    tool for every edit and isn't text-editable.
  - **Lottie.** Same objection as Rive, and older.
  - **Real screenshots.** Still useful as static frames (Play listing,
    social), not for motion.

### 3.6 Libraries: what to actually take

Stars checked on GitHub today (2026-12-07):

| Library | Stars | Built on | Take from it |
|---|---|---|---|
| shadcn/ui | 130k | Radix | The base primitives, used to copy blocks in |
| React Bits | 53.6k | Motion / GSAP / OGL | Text reveals, a subtle background (we drop the dots) |
| Motion | 36.2k | (runtime) | **Adopt.** Used by everything below |
| Magic UI | 24.0k | Motion | Already used: frames. Next: Marquee, NumberTicker, AnimatedList for the notifications |
| Radix primitives | 19.8k | (no) | NavigationMenu for the island nav, Dialog for the mobile sheet |
| coss ui (was Origin UI) | 11.3k | Base UI | Form and input polish for the web app, not the landing |
| Vaul | 8.8k | (no) | The mobile nav sheet (a drawer that feels like an app) |
| Embla | 8.5k | (no) | Already used: carousel |
| Cult UI | 7.9k | Motion | Dynamic-island and expandable patterns |
| Motion Primitives | 7.1k | Motion | TextEffect, AnimatedGroup, TransitionPanel for the Everywhere sequence |
| Animate UI | 5.3k | Motion | Tabs, counters |
| beUI (starc007/ui-components) | 2.1k | Motion | Expandable tabs, dynamic island |
| Kokonut UI | 2.5k | Motion | Card and button polish |

- **Aceternity** isn't an open repo, so its stars can't be checked. Its
  ContainerScroll and spotlight patterns are copy-in.
- **The approach:** components are copied in, then retuned. Springs become
  tweens and colours become our tokens, so nothing reads as a stock
  template. Motion loads only on the landing route.

## 4. What else the site needs

- **Must:**
  - **Privacy policy and terms pages.** None exist in `web/`. The Play
    Store and Health Connect both require a privacy policy URL.
  - **A mobile nav.** None exists.
  - **An OG/social image and full metadata.**
  - **A "scan to install" QR next to the Android button.** A desktop
    visitor can't install an APK on the computer they're reading on.
- **Should:**
  - **A changelog page.** It's fed by the same source as `get_changelog`,
    so it's surface parity for free.
  - **An FAQ.** Cover what's free, where data lives, offline use, deleting
    the account, and importing. Answer only what's true today, with no
    roadmap promises.
  - **A footer with the real links.**
- **Later:**
  - Help/docs pages. The help-miss log in PR #476 will show which
    questions to answer first.
  - Privacy-friendly page analytics.
  - Testimonials, but only real ones; the section stays hidden until then.
- **Open question for you:** pricing. Is it free during alpha, and what
  should the page say?

## 5. Build order (once directions are picked)

1. Type scale and the nav, including the mobile sheet. They touch every
   section, so they go first.
2. The DemoPlayer engine plus the hero scene (phone + web).
3. The Everywhere scene, back on the v1 layout.
4. Gym-floor slides as scenes.
5. The Ask and Import scenes.
6. The privacy and terms pages, OG image and QR code.
7. The full pass at phone, tablet and desktop, keyboard only, in light and
   dark, and with reduced motion.
