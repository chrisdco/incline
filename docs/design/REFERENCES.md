# Design references (what to take, and why)

Each entry: what the reference does, what makes it feel premium, and what
we take. Watch videos frame by frame, not from one still. The agent can do
this itself: open the post in the browser pane, enlarge the video, seek
every 1–2 s and zoom into each panel.

**Before designing a screen, read the index below** and open the entries that
fit it. No screenshots with personal data in the repo; describe them instead.

## Index

Status: `new` (stored, not used) · `planned` (picked for a named pass) ·
`used` (shipped, with the PR) · `no` (looked at, not for us, and why).

| Reference | Kind | Take | Fits | Status |
|---|---|---|---|---|
| Pulso Q4 2026 (below) | competitor, motion | Coach pill that grows into a card, recovery map | Ask, Home | see entry |

Kinds: design, clean UI, competitor, motion, copy, inspiration.

New entry, under its own heading: source link and date, what it does, why it
works, what we take, what we leave, where it fits.

## Pulso: Q4 2026 release ("Rutinas + Coach")

Source: x.com/nachomargulies/status/2130653304006889830 (61 s bento video).

**The agent (Morfeo)**
- A mascot that is only **eyes on a soft blob**, very close to Tilt. It's
  huge in the hero shot and tiny in the UI, as the same mark.
- **Collapsed state:** a frosted pill floating just above the tab bar.
  Eyes on the left, then "Coach typing" plus three dots on the right.
  While it thinks, a soft pink-to-violet glow sits behind it.
- **Opened state:** the pill grows into a frosted card ("Today: Good
  workout, 89% in zone 2…") with close (×) and expand icons. The app
  stays visible behind it.
- **Transitions:** the camera pulls back from the close-up mascot to the
  phone, and the mascot "becomes" the bar. Crossfades plus scale, no
  bounce.

**Recovery body map**
- Pastel fills by state (teal ready, yellow recovering, coral fatigued)
  with a darker outline of the same hue. Muscles light up one group at a
  time, so the eye follows them.

**Voice logging**
- A lilac glow wave behind the eyes pill, with a single dark × button.

**Overall**
- One accent family (indigo to violet) and pale lavender-white surfaces.
  Large radii everywhere, generous padding, and the mascot recurring as
  the brand mark.
- A 0–100 progress gauge with a moving tick and number. Each panel loops
  its own short story.

**What we take**
1. **Ask entry:** not the pill itself. We keep the floating bar, and Tilt's
   eyes live on the Ask button with the thinking breath. Proactive notes
   grow out of that button (ASK-UI.md "Where Ask sits"). Frosted surfaces
   were rejected for legibility in 2026-11, so use solid surfaces with a
   glow.
2. **Body map:** recovery states as three tints with same-hue outlines,
   and a staggered fade-in per muscle group (opacity only, about
   150–250 ms, with no spring per the no-spring rule).
3. **Morph transitions:** Tilt grows from a glyph into a hero size where
   there's room (`tilt-big-empty`). The Ask pill expands into its card
   from the same position, never from offscreen.
4. **Progress score gauge**, built with `progress-score` (SPACES.md §4).

## How we get to "premium" (method, not taste)

- **Motion tokens** in SYSTEM.md: durations (fast 120, base 200, slow 320
  ms) and one ease-out curve. Every animation uses them.
- **Materials:** blur on iOS (expo-blur) and a tinted translucent surface
  on Android, one component for both.
- **Side by side:** each polished surface is captured next to its
  reference (catalogue for web, emulator screenshots for the app) before
  the PR, the same as for the gym loop.
- **Detail checklist per screen:**
  - pressed states;
  - the first frame (no "0" before data);
  - empty states;
  - the long-text case;
  - dark mode;
  - reduced motion;
  - Android and iOS safe areas.
- **Devices:**
  - Android: the `incline_pixel` emulator (a Pixel 7 profile on Android
    15, 1080 × 2400).
  - iOS: there's no Mac here. At iOS checkpoints, run native-sim
    (reactnativefeel.com/sim): the app on a free GitHub macOS runner,
    about 33 min cold and 7 min cached. Warm its cache just before the
    checkpoint. TestFlight on a real iPhone comes before release.
