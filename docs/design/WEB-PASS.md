# Web pass: navigation, design language, empty states, Ask (proposal, 2026-12-10)

Status: **agreed 2026-12-10**, shipping in slices (§8). Flows and the
screen catalogue: FLOWS.md. Builds on SYSTEM.md
(shared tokens), ASK-UI.md and AI-CHAT.md. Nothing here changes mobile.

## 1. What's wrong today (from the code)

- **Sidebar is a flat link list.** 13 items in three groups, an icon and a
  label each, plus a "WEB" pill. It tells you where pages are, not what's
  going on. Nothing nests, nothing shows state (active plan, unread inbox).
- **Phone-width web** shows a horizontal strip of 9 links under the header:
  hard to scan, and half of it is off-screen.
- **Every section looks the same.** `SectionTitle` is an all-caps grey
  eyebrow everywhere, every block is the same rounded `Card`. Pages read as
  stacks of equal boxes, so nothing leads.
- **Empty and first-run states are thin.** `EmptyState` is a dashed box,
  a 28 px Tilt and one sentence. 22 of 30 pages have no empty or loading
  state of their own. A new account sees mostly blank boxes and "log it in
  the app".
- **Ask on web is one thread in localStorage.** No history, no way to ask
  about the thing you're looking at, no voice, and nothing connects it to
  the rest of the page.

## 2. Navigation: keep a left sidebar, make it do work

**Recommendation: keep the sidebar** (the standard for data-heavy web apps:
Linear, Vercel, GitHub, Hevy's web log). A top bar can't hold 10+
destinations, and a search-only app hides things from new people. What
changes is what the sidebar carries.

```
┌───────────────────────┐
│ ◐ Incline   ⌘K  [«]   │  brand, search, collapse to an icon rail (Ctrl+B)
│                       │
│ TODAY                 │  a live block, not a link:
│  Push Day · 45 min    │   next session from the active plan
│  Winter arc · wk 3/12 │   plan + phase, tap = plan page
│  ▸ Start in the app   │
│                       │
│ ⌂ Home                │
│ ✦ Ask            ⌥A   │  opens the Ask panel from anywhere (see §5)
│                       │
│ Train                 │  collapsible groups, remember open/closed
│  ▾ Plans              │   nested: the active plan, then "All plans"
│     Winter arc        │
│  ▸ Routines           │   nested: pinned routines
│    Workouts           │
│    Exercises          │
│ Insights              │
│  ▾ Progress           │   nested: pinned lifts
│     Bench press       │
│    Body               │   measurements + bodyweight, one page
│    Reports            │
│                       │
│ ── bottom ──          │
│ ✉ Inbox          (3)  │  unread count
│ ⚙ Settings            │
│ (avatar) Chris  ⋯     │  menu: Profile, Import, Export, Connected AI, theme
└───────────────────────┘
```

Rules:
- **One list** still feeds the sidebar, Ctrl+K and the G-shortcuts
  (`lib/nav.ts`); nested children are data (active plan, pinned routines,
  pinned lifts), never hand-written.
- **At most two levels.** Children appear under their parent only when
  there's something worth reaching in one click; everything else is one
  search away.
- **The Today block earns its space**: it's the dashboard's first card in
  miniature, so every page answers "what's next" without going home.
- **Collapsed rail** (icons + tooltips) for wide data pages (progress,
  reports); state remembered per browser.
- **Phone-width web: bottom bar like the app** (Home, Workouts, Progress,
  Ask button, More sheet) instead of the scrolling strip.

Alternatives looked at: top navigation (too many destinations, no room for
state); command palette only (fast for regulars, lost for new people); a
dashboard of tiles as home navigation (one more click every time).

## 3. Design language (web)

Shared tokens stay in SYSTEM.md; these are the web-specific rules.

- **Page header**: title, one line of context in plain words ("Week 3 of
  12 · 2 of 4 done"), primary action on the right. Same on every page.
- **Section headings in sentence case**, normal weight, no all-caps
  eyebrows; the heading names the content, a trailing link says where it
  goes ("All workouts").
- **Content treatment per element** (same rule as mobile): stats and charts
  in cards; lists, tables and bars plain on the page with hairline rows;
  media full width. Not every block is a card.
- **Hierarchy**: one hero per page (the thing you came for), then
  supporting sections at a lower weight. Two card levels at most: `surface-1`
  for blocks, `surface-2` for nested detail.
- **Density**: 14 px body on data pages, 44 px rows, tabular numbers,
  units always shown, ranges always spelled out ("target 10–20 sets").
- **Motion**: fades and height changes only, 150–200 ms, no springs,
  respects reduced motion. One entrance moment per page at most.
- **Tilt**: glyph-size in chrome, 64 px in empty states, eyes by default
  (CHARACTER.md).

## 4. Empty, first-run and loading states

Three different situations, three treatments:

| State | What it shows |
|---|---|
| **First run** (no data yet) | What the page will look like, as a faded preview with sample shapes (not fake numbers), Tilt at 64 px, one sentence on what fills it, one action ("Log your first workout in the app", "Import from Strong", "Build a plan") |
| **Filtered empty** | Tilt's search act, "Nothing matches 'xyz'", a Clear filters button |
| **Error** | What failed, Retry; never a blank box |
| **Loading** | Every route gets a skeleton that mirrors its layout (16 have one; the other 14 get one) |

Plus a **Getting started** card on Home for new accounts, gone once done:
install the app and sign in · log a first workout · pick a plan or arc ·
try Ask · connect Claude (MCP). Each step ticks itself from real data.

## 5. Ask on web

- **Panel, not just a page.** Ask opens as a right-side panel over any page
  (Ctrl/⌥A or the sidebar). It knows the page: on an exercise it offers
  "Ask about Bench press", on a plan "How is this plan going?". The `/ask`
  page stays for long conversations and history.
- **History**: a thread list (recent first, search, rename, delete) in the
  panel and on `/ask`.
- **Where threads live**: per device by default, like the app (AI-CHAT §4:
  privacy first, nothing uploaded that a tool didn't read). Web moves from
  one localStorage thread to IndexedDB with many threads. **Cross-device
  history** (start on phone, continue on web) is an opt-in later step: a
  `chat_threads` / `chat_messages` table with RLS, the same shape the app
  uses locally, behind "Sync my chats".
- **Shared context**: memory facts (`coach_memory`) already reach every
  surface; "Ask about this" attaches the object (exercise, workout, plan) as
  a context chip, the same contract the app uses.
- **Voice**: dictation first (browser speech recognition, push to talk in
  the composer; text appears before sending, nothing is sent silently).
  Read-aloud later. Behind a check for browser support.
- **States**: empty thread shows the brief's starters; streaming shows
  "Looking at your workouts…" with Tilt's working act; quota and errors say
  what to do next.

## 6. Screen-by-screen

| Screen | Change |
|---|---|
| Home | Page header with the day's line; Getting started for new accounts; Today hero; week stats in one card; muscles and stalled lifts plain sections |
| Workouts | Month-grouped list, filters (routine, exercise) in the header, a calendar heat strip at the top; first-run state |
| Workout detail | Exercises as plain sets tables, PRs called out inline, "Ask about this workout" |
| Routines / Plans | Pinned first, active plan highlighted with phase and progress; arc picker on New plan; goal and key lifts in the editor (parity follow-up) |
| Exercises | Search-first; filters as chips; your history column; first-run vs filtered-empty |
| Progress | Collapsible rail on by default; pinned lifts as tabs; charts in cards, records plain |
| Body | Measurements + bodyweight on one page with the plan's trend |
| Reports | Week/month picker in the header; empty until the first full week, saying so |
| Inbox | Grouped by day, unread dot, actions inline |
| Settings | Grouped list like the app (Account, Units, Notifications, Data, AI), with Import/Export/Connected AI moved here from the top level |

## 7. References (adapt, don't copy)

- **shadcn/ui Sidebar** (github.com/shadcn-ui/ui, `components/ui/sidebar`):
  collapsible groups, nested `SidebarMenuSub`, icon rail, keyboard toggle.
  Fits our Tailwind 4 stack; we'd take the structure, not the look.
- **Vercel AI Chatbot** (github.com/vercel/ai-chatbot): thread history in a
  sidebar, streaming states, attachments.
- **assistant-ui** (github.com/assistant-ui/assistant-ui): thread list,
  composer with attachments and dictation, accessible message parts.
- **UI Stacks** (uistacks.dev, already used for stat cards and compare bars).
- Linear and Vercel dashboards for page headers and density; Hevy's web log
  for workout lists.

## 8. Rollout (one PR each)

1. ✅ `web-shell`: sidebar with Today block, nested groups (active plan,
   key lifts), rail (Ctrl+B), inbox count, account menu; bottom bar + More
   sheet at phone width; screen catalogue spec.
2. `web-language`: page header, sentence-case sections, content treatment,
   Card/section primitives; apply to Home first.
3. `web-states`: first-run / filtered / error / loading for every route;
   Getting started card.
4. `web-ask-panel`: panel with page context, IndexedDB threads and history,
   dictation.
5. Screen passes in the table order.
6. Later, opt-in: synced chat threads.

## Instant navigation (2026-12-16)

Moving between pages should feel like switching tabs. What happens, in order:

1. **The page settles** (1.5 s): the sidebar's pages load quietly behind it, data included, so even a fast click finds them ready. Not on data saver.
2. **You aim at any other link** in a list or menu (pointer resting 50 ms, keyboard focus, finger down): the whole page loads, data included (`intent-link.tsx`). Most clicks land on a page that is already there.
3. **You click before it arrived:** the sidebar highlight moves on the click, and after 80 ms the main area shows that page's outline (`pending-nav.ts`, `pending-main.tsx`). A page that is ready never flashes an outline.
4. **You go back:** pages stay in the browser for 5 minutes. Coming back to the tab after 30 s away refreshes behind what is on screen, because the phone may have synced (`refresh-on-return.tsx`).

Cost: about ten page renders per visit, repeated after something is saved. Fine for invited accounts; with many users, change the sidebar's links from `idle="page"` to `"outline"` first.

Why the outline is the fallback and not the plan: once React has shown one, it holds the real content back for about 300 ms.

**On localhost** `next dev` never loads pages ahead and compiles each page on its first visit. `dev-warm.tsx` visits every page once in the background after the server starts, so only steps 3 and 4 apply there. To feel the real speed locally: `node scripts/demo.mjs full 3130 --prod`. Building the phone app at the same time takes the whole CPU: run Gradle with `--priority low`.
