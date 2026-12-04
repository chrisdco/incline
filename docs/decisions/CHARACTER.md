# The character (mascot)

Decided Dec 2026 (#471). How-to and placement table: [design/MASCOT.md](../design/MASCOT.md).

## What the user asked for, in order

These are the constraints. Each one came from rejecting an earlier draft, so
keep them when changing the design.

1. **Not gym-themed.** Dumbbell, kettlebell and plate characters were rejected:
   "doesn't have to be so much in relation to gym items".
2. **Not big.** Illustrated characters with their own cards took too much room.
   Wanted "neat ones but bringing subtly and character and abrupt at the same
   time", in the spirit of tiny assistant glyphs (Grok's bot, dot-eye
   assistants, Duet-style faces): a couple of strokes that still feel alive.
3. **Choice of looks, eyes by default.** Keep all four drafted looks as an
   option, default to eyes only. Squiggle is the one to grow: "I'll need
   better range" (WORK-QUEUE `mascot-squiggle-range`).
4. **Lots of emotions.** The value is in the range of moods, not in detail.

## Decisions

- **Glyph, not illustration.** A 24-unit box, at most a few shapes, drawn at
  16–28 px inline. If a change needs more than about 6 shapes or a bigger
  size to read, it's the wrong direction.
- **Abrupt, never tweened.** A mood is a whole new drawing on the next frame.
  This is the "abrupt" the user asked for, and it also follows the standing
  no-spring rule. Idle life is limited to blinks and glances.
- **Geometry lives in a contract** (`src/contracts/visual/mascot.ts`) so app
  and web draw the same face; surfaces only map color roles to tokens.
- **Colors are roles** (ink, body, onBody, spark, muted). Body = accent, so it
  matches whatever theme the person picked.
- **Synced pref, Off always available**, and Off restores the exact icon the
  place used before (`fallback`). It is never the only carrier of meaning.
- **Moods are picked by meaning at the call site** (`think` while working,
  `concerned` on errors, `excited` on records, `sleep` on rest days), never
  randomly. Randomness is only for idle beat timing.
- **Not in the gym loop.** Session rows, set rows and pickers stay plain.
- **Present, not loud (Dec 2026, #473).** The user asked for it in "a lot of
  places" so the product feels unique: it now greets you on Home and sign-in,
  reacts during sign-in, sits in the web sidebar, and fills empty, error and
  not-found screens. Still one face per screen, still icon-sized; the landing
  page is the only place it's drawn big, as a showcase.

## Evaluation (keep doing this)

The first draft looked fine at 48 px and failed at 24 px. `glance` and
`think` were indistinguishable from `idle`, and Notch's face vanished. Found by
rendering the full grid, not by reading code. Before merging any geometry
change:

1. `node --experimental-strip-types scripts/mascot-preview.mts out.html`, open
   it, and check the **24 px row** in light and dark.
2. Every mood must read differently from its neighbours at 24 px (the unit
   test only checks the drawings differ, not that they *read* differently).
3. Check on a phone once per batch (alpha OTA ships on merge).

## Open questions

- Squiggle range: per-mood wave shapes (dip, spike, wobble), possibly a mouth.
- More places (`mascot-more-places`): deload screen (concerned), streak
  milestones (happy), inbox nudges. Empty states, sign-in, Home, Not found
  and errors are done (#473).
- Whether `surprised` and `focused` earn a place or get cut.
