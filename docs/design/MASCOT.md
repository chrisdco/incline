# The character: Tilt

**Tilt** is its name (Dec 2026, may change; read it from `MASCOT_NAME`,
never type it). A small face that gives Incline some personality without taking up room. It is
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
- **Decorative to screen readers**, except where it's tappable (Home
  greeting, Ask header, Ask's empty chat), which announces "Tilt, watching"
  (`mascotLabel`) and winks on tap.
- **Speaks rarely by name.** "Tilt noticed…" only where the character is
  the one noticing (deload). Elsewhere the face beside a sentence is enough.

## Gaze, pointing and props

Tilt can look toward what it's about, point at it, and hold one prop. Pass
them to `Mascot` (app and web take the same props):

- `gaze`: `up`, `down`, `left`, `right` or a diagonal. Beside a sentence it
  looks at the sentence (`right`); above a button, `down`.
- `prop`: one of the tools below, held at the face's edge. The drawing gets
  wider (32 by 24 units), never smaller; plan for `size × 4/3` of width.
- `point`: a short arm toward the gaze side. Only where looking isn't enough.
- `act`: a moving pose, 1–3 frames swapped abruptly, then a rest pose.
  Reduced motion shows the rest pose straight away.

| Prop / act | Means | Used at |
|---|---|---|
| magnifier · `search` (eyes dart, lens hops, twice) | looking for it | every "no match" empty state (app: exercises, routines, records, inbox filter; web: exercises, inbox filter); Ask while it searches (app + web) |
| pencil · `draft` (taps while drafting, loops) | writing something for you | Ask while it drafts a routine/program change or saves a memory (app + web) |
| bulb · `idea` (off while thinking, then on) | a tip or a fix | progression detail headline (app) |
| flag · `cheer` (goes up once) | done | Milestones count (holds it once any is unlocked, raises it when all are) |
| envelope · `mail` (the "new" dot appears) | a note is waiting | inbox digest line (app + web); sign-up while waiting for the emailed code |
| camera · `snap` (blinks at the flash) | photos | progress photos empty state |
| wrench · `fix` | fixing | sync error on Settings → Backup (still) |
| ruler | measuring | Measurements empty state (app), "No tape measurements yet" (web) |
| mug | take it easy | deload screen, with `concerned` |
| point (arm) | look here | inbox digest line when an AI-limit warning is unread (app + web) |

Shared choices live in the contract: `askWorkingAct(tool)` (Ask's working
line), `inboxDigest(...).act`. Add new ones there, not in a screen.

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
| idle | watching | Ask header (app + web); Ask's empty chat, as its avatar (app); Home greeting at 28 px beside the heading (app + web dashboard); Progress headline when nothing stands out (app + web); inbox digest line (app + web); web sidebar wordmark; sign-in (app idle, web header); onboarding welcome; Settings → Character row; empty states with nothing yet (app + web: programs, gyms, measurements, progress photos, signed-out inbox) |
| blink, glance | idle beats / "looking" | automatic; empty states for a search or filter with no match (app + web: exercises, inbox filter); sign-up while verifying |
| think | working | Ask's "Reading…" line (app + web); sign-in/up while it signs you in; onboarding AI step (falls back to the sparkle) |
| happy | pleased | Home greeting once the weekly goal is met (app + web); Progress headline when volume is up 5%+; Milestones once any is unlocked; inbox "All caught up" (app + web); one progress photo of two; onboarding once you type a name; sign-up |
| excited | a record | Summary "N PRs" pill (app); Home greeting on a streak milestone (every 4th week, app + web); Progress headline when the period has records; Milestones when all are unlocked |
| surprised | something unexpected | Not found (app + web) |
| focused | heads down | not placed yet (live session is off limits for now) |
| wink | tap reaction | any `tappable` placement |
| concerned | something went wrong, or needs care | Ask error lines, every ErrorState (app), the error page (web), sign-in/up errors; deload screen ("Tilt noticed several hard weeks"); inbox digest when an AI limit warning is unread (app + web); Health Connect unavailable |
| sleep | rest | Home rest-day card (app + web dashboard), Ask header on rest days (app); a weekly or monthly report with no workouts (app) |

![Tilt in context: Home greeting, Progress headline, Milestones, deload, inbox, Ask (Eyes and Pill, light and dark)](img/tilt-in-context.png)

The landing page (`web/src/components/landing/`) is the one place it's drawn
big (88 px playground, 36 px beside headings), to show the range to
visitors. Inside the product it stays 16–28 px.

MCP has no visual surface; Claude doesn't see the character.

## The 2026-12-22 pass: where it was added, and where it stays out

Every app screen was checked for one question: does the face say something the
words don't? Added:

- **Exercise → Progress**: beside the sentence about the lift, looking down at
  the numbers. Bulb when a fix waits, excited on a new record, happy when up.
- **Weekly and monthly report**: beside the title, with the period's mood.
- **Drafting a plan or routine with AI**: the pencil taps while it writes.
- **A finished plan on Home**: raises the flag.
- **What Incline knows**, empty: holds the pencil.

Left out on purpose: logging and pickers (gym loop), settings lists, export,
import, calendar, calculators, records, the routine and plan pages (dense, and
their own first line already says it).

## Adding a place

Pick the mood by meaning, then a pose if it adds something (a prop for
what the screen is about, a gaze toward the thing it comments on). Shared mood helpers in the contract: `greetingMood`,
`periodMood`, `reportMood`, `liftFace`, `milestonesMood`; `inboxDigest` in `contracts/inbox/items.ts`. Keep the size within 16–28 px, and pass the old
icon as `fallback` so Off still looks right. **One face per screen**: if a
screen already shows it (Home on a rest day shows it on the Today card), the
other spot stays plain. Progress carries it on the headline, so its records
and history empty states stay plain; the inbox digest hides when a filter's
empty state shows its own face. Empty states opt in with `mood` (app `EmptyState`);
pickers and anything reachable mid-session don't. Don't put it in the live
session's set rows: the gym loop stays plain.

## Checking a change

Run `node --experimental-strip-types scripts/mascot-preview.mts out.html` and
look at the 24 px rows in light and dark. Each mood, gaze, prop and act frame
must read differently at that size; this is how weak glance/think moods and Notch's tiny face were
caught before #471 merged.
