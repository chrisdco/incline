# Design references (what to take, and why)

Each entry: what the reference does, what makes it feel premium, and what
we take. Watch videos frame by frame, not from one still. The agent can do
this itself: open the post in the browser pane, enlarge the video, seek
every 1–2 s and zoom into each panel.

**Before designing a screen, read the index below** and open the entries that
fit it. No screenshots with personal data in the repo; describe them instead.

## Index

Status: `new` (stored, not used) · `planned` (picked for a named pass) ·
`later` (waits for the named work) · `used` (shipped, with the PR) · `no` (looked at, not for us, and why).

| Reference | Kind | Take | Fits | Status |
|---|---|---|---|---|
| Pulso Q4 2026 (below) | competitor, motion | Coach pill that grows into a card, recovery map | Ask, Home | partly used: Tilt on the Ask button and while it thinks. Tilt stays small (owner), so no hero size. Later: recovery tints, and the gauge with `progress-score` |
| Hevy, Strong | competitor | Set row, previous values as plain text, full-width repeated blocks | Logging, exercise page | used: `set-row.tsx` header, SYSTEM.md "Content treatment"; check side by side on every logging PR |
| Claude app | clean UI | Quiet start page, drawer for history, composer at the bottom, hold to talk | Ask | used: ASK-UI.md |
| Zomato AI | design, copy | A headline that knows the time, one main card, then a few more | Ask, Home | used: ASK-UI.md |
| UI Stacks (uistacks.dev) | components | Stat card, timeline, compare bars, ring stats, copy box, changelog entry | Web, landing | used: stat card, stats band, compare bars, donut, timeline, copy box, changelog entry (`web/src/components/ui-stacks/`). Look here first for a new web block |
| Nodge | competitor, clean UI | Routine rows with a muscle picture and play button; "2,760 to go" wording; a square per plan day | Workouts list, steps, plans | used: routine rows (2026-12-22); "to go" wording and plan squares still open (`nodge-steps`) |
| Rilke sticky header | design, motion | Exercise header sticks with a dot per set; done exercises fold to "next session" | Logging | used: with "Set 2 of 3" in words: the dots weren't understood |
| Fold (tobiadonadon_) | clean UI, motion | One sentence built from chips says what is next | Home, coach, widget | used: the sentence on Home, app and web (`workoutSentence`), without chips: title and picture already open the workout |
| arene mascot | motion, inspiration | A small character that peeks over the search box and watches you type | Tilt in web search, Ask | used: `MascotPeek` over web search and Ask's box |
| Transitions.dev | motion | Named transitions, one motion rule set, a motion score | Web, motion tokens | rules used (WEB-PASS §3 Motion); the scoring run waits for the owner's yes |
| Repzy Duo and Crew | competitor | Two rows of days side by side; crew grid and ranking | Friends, Spaces | later: Spaces |
| Rivals gym chat | competitor, design | The group chat is the feed; a workout is a card in it | Spaces, messages | later: Spaces |
| NOOP (Ankur) | competitor | One plain coach line above the numbers; number with its normal range | Home, recovery | later: advice, recovery |
| Gym3D | design, tool | One drawn style for all equipment, from code | Equipment pictures, landing | later: trial |
| MoveKit | competitor, data | Other names and languages for exercises, id mapping | Search, `duplicate-lifts` | data: queued as `exercise-names`; videos: owner decides |
| Caramel-2 | tool, voice | Human-sounding clips made once, not on the phone | Voice cues, landing | later: trial |
| cuddle-1 | inspiration, voice | How a good voice talk behaves: interrupting, "yeah", pauses | `voice-live` | later: as the bar to meet |
| TLA-ts | tool | Tries every order of events in small state code | Sync, logging, rest timer | trial: checks step |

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

## The owner's batch of 2026-12-22

Thirteen links, all kept. Seen: posts, images and most videos frame by
frame. Not seen: the videos of Transitions.dev, arene, Caramel-2, cuddle-1
and TLA-ts (read through their sites and code instead). No voice was
listened to.

### Nodge (nodge.app): workout and habit logger, iPhone, free

- **Does:** tabs Home, Train, Progress, Plans, and a separate "+". Train lists
  routines as rows with a small muscle picture and a round play button, then
  "Start without a routine", then recent workouts. A running workout sits in a
  floating bar with name and time. Steps say what is left and whether today is
  behind usual. Plans show a square per day that darkens per goal met.
- **Why it works:** every number answers "so what?", and starting is one tap
  from the row.
- **Take now:** the routine row (picture, name, last done, play) for the
  Workouts list; "to go" and "vs usual" wording for steps. **Later:** squares
  per day on the plan screen.
- **Leave:** the streak as the first thing on Home; the blue.

### Rilke: sticky exercise header (x.com/Travis_Rilke/status/2134765944497111424)

- **Does:** with four or more sets the exercise header stays on top while you
  tick, with a dot per set. A finished exercise folds under "Done" and shows its
  next session, the target, and "Keep these sets" or "Adjust goal". A record
  sets off particles.
- **Why it works:** you never lose which exercise you are on, and the end of an
  exercise tells you what comes next.
- **Take now:** both, using our own targets per set (TRAINING-RULES.md).
- **Leave:** particles; a record gets one calm highlight (no-spring rule).
- Check against Hevy and Strong before the PR, as for all logging screens.

### Fold (x.com/tobiadonadon_/status/2134335072291729787): "Up next" as a sentence

- **Does:** loose chips (two people, a time, a file) slide into place and become
  one sentence, with the action under it and the rest of the day below.
- **Why it works:** one sentence replaces four labelled fields.
- **Take, as a hybrid:** the sentence with tappable chips, not the flying chips.
  "Next is [Push day], about [55 min], last time [6 days ago]" on Home, then
  Start. Also: the coach's weekly note, the workout summary, an invitation
  ("[Sam] wants to train [Legs] on [Friday]").
- **Leave:** chips that rearrange at each open; at most a short fade, once.

### arene (x.com/rds_agi/status/2134677287119544575, arene.style): the mascot

- **Does:** a React design system whose hexagon with two eyes peeks over the
  search box and looks at what you type. On the home page small ones act as
  cursors that "edit" a table.
- **Why it works:** it is tiny, it reacts to you, and it is never in the way.
- **Take, web pass:** Tilt peeks over our web search box and Ask's input, eyes
  following the text. CHARACTER.md fits already (small, abrupt, optional). The
  cursors idea suits the landing page: Tilt "fixing" a routine.
- **Leave:** the library itself (StyleX; we use Tailwind), and its hexagon.

### Transitions.dev (x.com/Jakubantalik/status/2134676447864459376)

- **Does:** 66 web transitions, a new skill that checks a design system's
  motion, and a local command that scores a codebase without an account. There
  is also a paid plan. The older skill repository is MIT; the main one has its
  own licence, so read that before copying code.
- **Why it works:** motion becomes a few named rules instead of taste.
- **Take, as a hybrid:** the checklist idea for our motion tokens (nothing
  appears without a transition, no loose durations, reduced motion always), and
  one scoring run on `web/` once the owner agrees to run it.
- **Leave:** anything that bounces. It is CSS, so the phone app gets the rules,
  not the code.
- From a reply there: an animation must never swallow the next tap or key.

### Repzy Gym Duo and Crew (x.com/buildwithmahin/status/2134758764712783897)

- **Does:** Duo: split photo, two rows of day pills, who leads, days left, a
  stake. Crew: a grid of members, a ranking, the crew's average, empty places to
  fill.
- **Why it works:** you see at a glance that someone else showed up.
- **Take, tailored (SPACES.md "How it grows"):** compare each person with their
  own plan, never raw weight, so a beginner and a strong lifter can share a crew.
- **Leave:** neon on black (replies call it a cliché), money stakes, shaming a
  missed day.

### Rivals (x.com/0xSphere/status/2134989796653342962): the chat is the feed

- **Does:** a group chat with the weekly goal as a ring in its header, a quiet
  line when someone trains, a photo as proof with its age, and a vote on it.
- **Why it works:** no separate feed to keep alive; talk happens where the
  workouts land.
- **Take, with Spaces:** the ring in the header, the quiet line, the workout as a
  card. Our proof is the logged workout, so nobody has to vote.
- **Leave:** votes on whether someone "really" trained.

### NOOP (x.com/Ankur_Sehrawatt/status/2134598362188202126): own Whoop app

- **Does:** strain, recovery and sleep rings; one coach line ("go for it");
  heart numbers on a bar with their normal range; a day strip with dumbbells;
  gauges for load and gym week.
- **Why it works:** the verdict comes first, the numbers prove it.
- **Take, advice pass and `recovery`:** verdict line first; a value shown inside
  its own usual range, for steps and weekly sets too.
- **Leave:** a strain score we have no heart data for; never invent one.

### Gym3D (x.com/devteamdrew/status/2135068245015314561, github.com/devteamdrew/gym3d)

- **Does:** 66 pieces of gym equipment drawn in code (three.js, MIT), real
  sizes, moving parts, recolouring, and a tool that renders stills.
- **Why it works:** everything looks like one family.
- **Take, as a trial:** stills in our colours for the equipment filter, `gyms`
  and custom exercises without a picture; one live piece on the landing page,
  loaded on view.
- **Leave:** live 3D in phone lists (slow, drains the battery).

### MoveKit (x.com/LetsGymqrpr/status/2134789694462550322, github.com/movekit-dev/exercise-database)

- **Does:** the post says everything is open. The data is (708 exercises, 13
  languages, other names, muscles; CC BY 4.0, credit needed). The clean 3D
  videos are not: one-time packs at US$199 to 399, free only as watermarked
  previews.
- **Why it works:** the same grey figure for every exercise, with the working
  muscles in red.
- **Take now:** other names and the mapping to free-exercise-db, for search and
  `duplicate-lifts`, with a credit line. **Owner decides:** buying videos.
- **Leave:** the watermarked previews.

### Voice: Caramel-2 and cuddle-1

- **Caramel-2** (x.com/naklecha/status/2133038098212684116,
  github.com/naklecha/caramel-2): text to speech, Apache-2.0, commercial use
  allowed, 1.1B parameters, about 2.4 GB, two English voices, six tones. Made
  for Apple Silicon Macs; others have ported it to PyTorch and to one iPhone
  app. Too big to ship in our phone app.
- **cuddle-1** (x.com/aryannstarr/status/2133963046192320515,
  taicu.org/cuddle): a talk model that listens while it speaks. Only an
  application for a research preview; no model or price found.
- **What we have:** hold-to-talk in Ask turns speech into text, on the phone
  where supported. A spoken two-way mode is planned on Gemini Live
  (`voice-live`). What is missing is Incline speaking.
- **Take:** (1) first the phone's own voice for short cues ("Rest over, next 80
  kilos"): free, offline, any language; (2) Caramel-2 as a trial for a small set
  of clips made once and shipped as sound files; (3) cuddle-1's behaviour as the
  bar for `voice-live`: a "yeah" is not an interruption, and a pause between
  sets is not the end of the talk.

### TLA-ts (x.com/aidenybai/status/2133966772025901418, github.com/aidenybai/tla-ts)

- **Does:** turns a small TypeScript file into a formal model and tries every
  order of events until a rule breaks. It is not a faster or stricter type
  checker; we already use TypeScript 7 for that.
- **Why it matters here:** our worst bugs are about order: offline, two devices,
  leaving halfway, an undo during sync.
- **Take, as a trial in "Checks that save time":** one small model of the sync
  queue with the rule "a saved set is never lost", then logging and the rest
  timer if it finds something real.
- **Careful:** a Next.js "bug" it showed was disputed publicly by Vercel's
  Guillermo Rauch, so each finding is checked by hand. MIT plus two extra limits
  (no use in AI training or evaluation, no reselling), fine for checking our code.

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
