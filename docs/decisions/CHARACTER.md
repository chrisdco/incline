# The character (mascot)

Decided Dec 2026 (#471). How-to and placement table: [design/MASCOT.md](../design/MASCOT.md).

## Name: Tilt

The user named it **Tilt** (Dec 2026), "for now": it may change. The name
lives in one constant, `MASCOT_NAME` in `src/contracts/visual/mascot.ts`;
every surface reads it from there (screen-reader labels, the Appearance and
web Settings picker copy, the few lines where the app speaks as the
character). Renaming is a one-line change plus these docs.

Use the name sparingly: where the character is the one noticing something
("Tilt noticed several hard weeks in a row" on the deload screen), in the
picker, and in labels. Ask is still called Ask; Tilt is its face, not a
second assistant.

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

- **More presence, same rules (Dec 2026).** The user called it "nice but
  plain" and listed where it should live. Now: Home greeting at 28 px beside
  the heading (excited on a streak milestone, happy at the weekly goal), the
  Progress headline (Tilt says the period summary; excited with records,
  happy when volume is up), milestones (happy, excited when all unlocked),
  deload (concerned), the inbox digest line (concerned for an AI limit
  warning), Ask's empty chat as its avatar, and more empty states. Web
  mirrors the greeting, Progress line and inbox. Moods are picked by shared
  contract helpers (`greetingMood`, `periodMood`, `milestonesMood`,
  `inboxDigest`) so app and web agree.

- **Looks at things, points, holds props (Dec 2026).** The user wanted it
  "in between these pages pointing at something, looking at something",
  with tools "static ones/active ones", and said not to be afraid to
  innovate. Decided:
  - **Gaze** is part of the pose, not a mood: nine directions (center and
    the eight around it). Sideways the eyes close up toward the look and the
    leading eye stays taller; a plain shift read as "placed off-centre" on
    the bare Eyes look at 24 px. Sleep ignores gaze.
  - **Props, one at a time**, held at the face's edge: magnifier, pencil,
    bulb, flag, envelope, camera, wrench, ruler, mug. Tools for what the
    screen is doing, never gym equipment (constraint 1 still holds).
  - **Pointing** is a short arm with a pointed tip (a round "hand" read as a
    lollipop), only where gaze alone isn't enough: today, the inbox line
    when an AI-limit warning is unread. A pose has a prop or an arm, never
    both.
  - **Wider box, same height.** A hand widens the box from 24 to 32 units on
    its side; the face never shrinks (shrinking it to fit a prop failed the
    24 px read). Side defaults to where the eyes look.
  - **Shape budget:** face ≤ 5 shapes, hand ≤ 3, ≤ 8 in all (unit-tested).
  - **Still and moving poses.** Still poses (prop + gaze) for empty states
    and asides. Moving poses are *acts*: 1–3 drawings swapped abruptly, each
    held 150 ms–1 s, played at most 3 times (or looped only while a state
    lasts, like Ask drafting), then a rest pose. Never tweened; the box and
    the hand's side stay fixed through an act so layout never moves.
    Reduced motion shows the rest pose at once. A posed face only blinks
    (a glance would undo the gaze).
  - Same rules as before: one face per screen, never in the gym loop, Off
    restores the plain icon. The one stretch: Settings shows the Character
    row's preview face and, only on a sync error, a wrench face on the
    Backup row (the preview is the setting itself, not a comment).

- **Big where there's room (owner, 2026-12-10).** Revises "Not big" for a few
  places that are otherwise empty. Same glyph, scaled (it's vector): no
  extra detail at large sizes, still one face per screen, still optional.
  - *Splash* (~96 px, static): needs a native build (the splash image is a
    native asset), so it rides the next build; the eyes-only look in the
    accent on the dark and light backgrounds.
  - *Empty states* (64 px instead of 28): the screen is empty anyway.
  - *Quiet gaps in lists*: the end of a long list ("That's everything"),
    a Home with few cards, between sections of a sparse plan screen. 40–56
    px, beside a short line, never between rows of real content.
  - Not in the gym loop, not on dense screens, never as decoration in a card.
  - Check: render the preview at 64 and 96 px as well as 24 before shipping.
  - Rendered 2026-12-14 ([tilt-bigger.png](../design/img/tilt-bigger.png),
    source `docs/design/tilt-bigger.html`): the eyes fill under half of the
    24-unit box, so 64 px reads like a ~28 px face and 44–52 px beside text
    reads like a glyph. Proposed sizes: empty states 88 px, end of list 60
    px, sparse Home 64 px, splash 140 px with the eyes in the accent.
  - **Decided 2026-12-15 (owner): keep Tilt small.** Bigger loses the
    cuteness, so the 88/60/64/140 proposal is dropped. Empty states keep Tilt
    at 32 px and fill the room instead with a faint brand dot field behind it
    (`AmbientDots`, gone when the character is Off) and, on first-run screens,
    2–3 real ways to start as rows (`EmptyState steps`). Mockup:
    [tilt-v2.png](../design/img/tilt-v2.png) option B + C.
  - **Splash:** no big static face. `SplashMorph` (src/components/brand)
    continues the native splash: the logo's dot and stem slide into Tilt's
    two eyes (200 ms ease-out, then abrupt swaps), one blink, fade out.
    Reduced motion or character Off: a plain fade. Iterate if it stutters on
    low-end phones.

## Evaluation (keep doing this)

The first draft looked fine at 48 px and failed at 24 px. `glance` and
`think` were indistinguishable from `idle`, and Notch's face vanished. Found by
rendering the full grid, not by reading code. Before merging any geometry
change:

1. `node --experimental-strip-types scripts/mascot-preview.mts out.html`, open
   it, and check the **24 px row** in light and dark. It renders moods,
   every gaze, every prop and its second drawing, pointing, and every act
   frame by frame.
2. Every mood, gaze, prop and act frame must read differently from its
   neighbours at 24 px (the unit test only checks the drawings differ, not
   that they *read* differently).
3. Check on a phone once per batch (phone updates go out on request).

## Open questions

- Squiggle range: per-mood wave shapes (dip, spike, wobble), possibly a mouth.
- More places (`mascot-more-places`): done. Deload (concerned), streak
  milestones and Milestones (happy/excited), inbox digest, Progress
  headline, Ask's avatar, a stronger Home greeting and the remaining empty
  states landed with the name (Dec 2026). The workout summary and the Home
  feed card are the workout-page work; the Profile header is the Profile
  redesign's. Still open: web Progress line can't count records or the top
  muscle yet (same sentence, fewer facts); a weekly goal on web falls back to
  none when the pref is unset.
- Whether `surprised` and `focused` earn a place or get cut.
- Props still to place: the pencil on AI plan drafting outside Ask (the
  Plans flow was being rebuilt in parallel), the flag on program
  completion, the bulb on the exercise detail Progress tab (rebuilt in
  parallel; see WORK-QUEUE `tilt-exercise-progress`), and web parity for the
  places that have no web screen yet (photos, milestones, deload,
  progression detail).
- Squiggle could point with its own tail instead of an arm.
