# Flows (web and app)

The reference for how people move through Incline. Each flow names the
screens it touches by their **catalogue slug** (`web/e2e/catalogue.spec.ts`),
so a flow, its screenshots and its test line up.

**Keeping it current**
- Diagrams are Mermaid: GitHub renders them, and they diff like code. Edit
  them in any editor, or paste into mermaid.live to see it while editing.
- Screenshots: `CATALOGUE=1 E2E_BASE_URL=<preview url> pnpm --dir web exec playwright test catalogue`
  writes `docs/design/screens/web/<slug>-<desktop|phone>-<light|dark>.png`.
  Run it before and after a UI change and put both in the PR.
- A PR that changes a flow updates its diagram here in the same PR.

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
