# The character

A small face that gives Incline some personality without taking up room. It is
inspired by tiny assistant glyphs (dot eyes, a blinking pill) rather than a
cartoon mascot, and it has nothing gym-themed about it.

Code: `src/contracts/visual/mascot.ts` (geometry, moods, idle beats, shared by
app and web), `src/components/common/mascot.tsx` (app),
`web/src/components/mascot.tsx` (web).

Why it looks like this, and what the user ruled out: [decisions/CHARACTER.md](../decisions/CHARACTER.md).

## Rules

- **Icon-sized.** Draw it on a 24 box and show it at 16–28 px inside an
  existing row, header or pill. It never gets a card of its own and never
  pushes layout.
- **Abrupt, not animated.** A mood change swaps the drawing on the next
  frame, with no tween and no spring. The only idle life is a blink (150 ms)
  or a glance (0.9 s) every 3–7 s, and only in resting moods (idle, think).
  Reduced motion stops idle beats entirely.
- **Optional.** Appearance → Character (app) and Settings → Character (web)
  set the `mascot` account pref, which syncs. `off` renders the plain icon
  that was there before (`fallback`), or nothing.
- **Colors are roles.** ink = foreground, body = the person's accent (web:
  teal), onBody = background, spark = amber, muted = muted text. It follows
  light/dark and the accent automatically.
- **Decorative to screen readers**, except where it's tappable (Ask header),
  which announces "Incline, watching" and winks on tap.

## Looks

| Look | What it is |
|---|---|
| Eyes (default) | Two dot eyes, nothing else. The quietest. |
| Pill | A soft block in your accent with eyes; grows on a record, slumps asleep. |
| Notch | A small incline wedge with a face; steeper on a record, flatter asleep. |
| Squiggle | The wavy line with eyes; taller waves when excited, flat asleep. |
| Off | Plain icons. |

## Moods and where they appear

| Mood | Meaning | Used at |
|---|---|---|
| idle | watching | Ask header (app + web); Home greeting (app); web sidebar wordmark; sign-in (app idle, web header); onboarding welcome; Settings → Character row; empty states with nothing yet (app + web) |
| blink, glance | idle beats / "looking" | automatic; empty states for a search or filter with no match (app + web); sign-up while verifying |
| think | working | Ask's "Reading…" line (app + web); sign-in/up while it signs you in; onboarding AI step (falls back to the sparkle) |
| happy | pleased | Home greeting once the weekly goal is met; inbox "All caught up"; onboarding once you type a name; sign-up |
| excited | a record | Summary "N PRs" pill (app); falls back to the medal |
| surprised | something unexpected | Not found (app + web) |
| focused | heads down | not placed yet (live session is off limits for now) |
| wink | tap reaction | any `tappable` placement |
| concerned | something went wrong | Ask error lines, every ErrorState (app), the error page (web), sign-in/up errors |
| sleep | rest | Home rest-day card (app + web dashboard), Ask header on rest days (app) |

The landing page (`web/src/components/landing/`) is the one place it's drawn
big (88 px playground, 36 px beside headings), to show the range to
visitors. Inside the product it stays 16–28 px.

MCP has no visual surface; Claude doesn't see the character.

## Adding a place

Pick the mood by meaning, keep the size within 16–28 px, and pass the old
icon as `fallback` so Off still looks right. **One face per screen**: if a
screen already shows it (Home on a rest day shows it on the Today card), the
other spot stays plain. Empty states opt in with `mood` (app `EmptyState`);
pickers and anything reachable mid-session don't. Don't put it in the live
session's set rows: the gym loop stays plain.

## Checking a change

Run `node --experimental-strip-types scripts/mascot-preview.mts out.html` and
look at the 24 px row in light and dark. Each mood must read differently at
that size; this is how weak glance/think moods and Notch's tiny face were
caught before #471 merged.
