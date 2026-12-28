# Flows (web and app)

The reference for how people move through Incline. Each flow names the
screens it touches by their **catalogue slug** (`web/e2e/catalogue.spec.ts`),
so a flow, its screenshots and its test line up.

**Keeping it current**
- Diagrams are Mermaid: GitHub renders them, and they diff like code. Edit
  them in any editor, or paste into mermaid.live to see it while editing.
- A PR that changes a flow updates its diagram here in the same PR.

## Checks (no keys, no sign-in, no manual clicking)

The web app has a **demo mode** (`web/src/lib/demo`): a fake signed-in
person and an in-memory database seeded with ~10 weeks of training (or an
empty new account). It needs no Clerk or Supabase keys, so every check
below runs on any machine, by anyone or any agent. Production builds refuse
it on Vercel (`next.config.ts`).

| Command (in `web/`) | What it proves |
|---|---|
| `pnpm demo` / `pnpm demo:empty` | Run the app locally, signed in (dev server, port 3130/3131) |
| `node scripts/demo.mjs full 3134 --prod` | Same, as a production build (real speed) |
| `pnpm catalogue` / `pnpm catalogue:empty` | Every page × desktop/phone × light/dark renders with the shell, no page errors, no stuck skeletons; writes shots to `docs/design/screens/web/` (gitignored, regenerated each run) and load timings to `test-results/catalogue-timing.jsonl` |
| `pnpm perf` | Lighthouse (throttled mid-range phone) on the main pages, 3 runs each: fails if LCP > 2.5 s or CLS > 0.1; warns on FCP, TBT and script weight (`lighthouserc.cjs`) |

Production speed from real visitors: Vercel Speed Insights (already on).
Screenshots are for layout; speed is judged on the numbers.

## Shell (WEB-PASS §2)

```mermaid
flowchart LR
  subgraph Sidebar
    T[Today block] --> NEXT[Next routine / plan]
    H[Home] & A[Ask]
    subgraph Train
      P[Plans] --> AP[Active plan]
      R[Routines]
      W[Workouts]
      E[Exercises]
    end
    subgraph Insights
      PR[Progress] --> KL[Key lifts of the active plan]
      B[Body]
      RE[Reports]
    end
    I[Inbox · unread] & S[Settings]
    AC[Account menu] --> PF[Profile] & IM[Import] & EX[Export] & CA[Connected AI]
  end
  K[Ctrl K palette] -.every page.-> Sidebar
```

Phone width: bottom bar **Home · Ask · Workouts · Progress · More**; More
opens every sidebar row as a sheet (with Today and the inbox dot).

## First run (new account)

```mermaid
flowchart TD
  L[Landing] --> SI[Sign in] --> HOME[home: Getting started]
  HOME -->|Log a first workout| APP[Phone app] -->|sync| HOME
  HOME -->|Import from Strong/Hevy| IMP[import] --> WK[workouts]
  HOME -->|Pick a plan or arc| PN[plan-new] --> PL[plans]
  HOME -->|Ask a question| ASK[ask]
  HOME -->|Connect Claude| CAI[connected-ai]
```

Every empty page says what fills it and offers the one action that does
(WEB-PASS §4).

## Plan lifecycle

```mermaid
flowchart TD
  NEW[plan-new: arc preset or blank] --> GOAL[Goal, key lifts, daily walk]
  GOAL --> ACT[Set active on the phone]
  ACT --> TODAY[Today block + Home hero]
  TODAY --> LOG[Log on the phone] --> REV[plans: week, phase, adherence]
  REV --> NUDGE[Plan reminders: session days, phase start, Sunday check-in]
  REV -->|last week passes| DONE[Plan complete] --> AGAIN[Run it again / pick the next arc]
```

## Ask

```mermaid
flowchart TD
  ENTRY{Where from} -->|sidebar / Alt A| PANEL[Ask panel over the page]
  ENTRY -->|"Ask about this" on a card| PANEL
  ENTRY -->|/ask| FULL[ask page with history]
  PANEL --> CTX[Page context chip: exercise / workout / plan]
  CTX --> TURN[Tool reads → streamed answer → sources]
  TURN -->|change proposed| PROP[Preview → Apply → Undo]
  TURN --> SAVE[(Thread saved on this device)]
  SAVE -.opt-in later.-> SYNC[(Synced threads)]
```

## Data (all surfaces)

```mermaid
flowchart LR
  APP[(Phone SQLite)] -->|outbox sync| SB[(Supabase)]
  SB --> WEB[Web pages] & MCP[MCP / Claude] & ASKS[Ask tools]
  CON[src/contracts] -.same rules.-> APP & WEB & MCP & ASKS
```
