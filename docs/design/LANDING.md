# Landing page (web `/`, signed out)

Signed out, `/` is the landing page; signed in it's the dashboard
(`web/src/app/page.tsx` checks `auth()`). The layout drops the sidebar and the
content column for signed-out visitors so the landing and sign-in own the
full width.

## Structure

Design tokens and rules: `web/DESIGN.md`.

1. **Hero**: "Beat last time." on the left. On the right, a phone drawn in HTML
   showing a sample session, with the current set lifted out and enlarged.
   That lifted row holds the page's one motion moment: 80 becomes 82.5 and the
   character turns excited (`hero-lift.tsx`).
2. **Idea**: one paragraph that starts in full ink and continues muted.
3. **Log**: one set row blown up, with four notes about what each part does.
4. **Everywhere**: one stalled lift as the web card, the phone, Ask and Claude
   each show it. This is the surface-parity rule, told to visitors.
5. **Understand**: the body map, the stalled sentence and example recap numbers.
6. **Ask**: Claude and Ask, built around the approval step.
7. **Quotes**: hidden while `LANDING_QUOTES` is empty. Add only real quotes.
8. **Yours**: a plain list (import, export, offline, Health Connect, undo).
9. **Character** playground, then the call to action and the footer.

## Adding to it

All copy and sample data live in `web/src/lib/landing.ts`. Every line must be
true of what has shipped (no roadmap). Sample numbers are labelled as
examples on the page. Layouts vary per section on purpose; don't fold them into
a grid of identical cards.

## Where the look comes from

Studied live in December 2026, then rebuilt from Incline's own parts:

- **Hevy**: a phone with one set row lifted out and enlarged, and a short
  stacked headline. We use it for the hero.
- **Linear**: the real product fills the first screen. One big paragraph,
  bold then grey. Sections are a heading, a short paragraph and the product.
- **Raycast**: a short centred line, real app windows, one glow.
- **Things**: a calm, light page, and the same app on phone and Mac side by side.
- **Oura**: a two-beat outcome headline, and a single stat with its footnote.

## Fonts

Geist for everything, the same as the app, plus **Bricolage Grotesque** (heavy,
slightly condensed) for landing headlines and big numbers only
(`font-display`). Archivo was tried first and read too plain.

## Screenshots

The hero phone and the frames take either live HTML or a real screenshot
(`AndroidFrame src=`). Real screenshots go in `web/public/landing/`, taken from
an account with real history, never from the test account.
