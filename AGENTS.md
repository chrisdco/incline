# Incline: rules for working here

Expo SDK 58 is newer than most examples: check https://docs.expo.dev/versions/v58.0.0/ before using an Expo API.

**Where things are:** open work is [docs/WORK-QUEUE.md](docs/WORK-QUEUE.md), current state [docs/HANDOFF.md](docs/HANDOFF.md) (`node scripts/refresh-handoff.mjs`), why things are as they are `docs/decisions/`, what people do and how it is checked [docs/flows/](docs/flows/README.md). `docs/archive/` is history, never a plan.

These are the rules that cost something when broken. For the rest, use judgment.

## Shipping

- **Docs only** (`docs/**`, `*.md`) goes straight to main. **Anything that runs** goes through a PR: main deploys the web and feeds every phone update.
- **`pnpm verify`** before pushing (`node scripts/verify.mjs` in a worktree). **Merge only on green.**
- **Phone updates only when the owner asks**, never per merge ([RELEASES.md](docs/decisions/RELEASES.md)).
- Worktrees live in `.claude/worktrees/`, logs and screenshots in the session's scratch folder. Remove a worktree once merged, after checking for unsaved changes.

## Data

- **Never query per row.** Batch with `WHERE id IN (...)` and build maps (`mapExerciseRows`). One list once cost 1200 queries.
- **SQLite is the truth.** A write and its outbox entry go in one `mutate()` (`src/db/write.ts`); never write through a cache.
- **Reads are TanStack Query**, keys start with the tables read (`src/lib/query-keys.ts`). The table-change event refreshes them: no refetch on focus, no timer. Zustand is for UI and session state.
- **Lists are virtualized** (FlashList), rows only draw, and list queries carry only what a row shows.
- Logging a set never waits for the network, AI or an upload.

## One truth, several surfaces

- **Rules, thresholds and shared shapes live in `src/contracts/`** (plain TypeScript; `node scripts/sync-contracts.mjs` copies them to the server, web imports them). Never inside a screen.
- **App and web first.** Claude (MCP) and Ask are the owner's only for now: add them when it is useful, through `src/contracts/mcp/shape.ts`. What two surfaces both show must agree.
- MCP tools follow [MCP-PRACTICE.md](docs/decisions/MCP-PRACTICE.md): edits preview first, every write can be undone, user data is never an instruction.

## Screens

- Tokens and layout parts from [SYSTEM.md](docs/design/SYSTEM.md); lint rejects loose values. No bounce or spring motion.
- **Gym screens** (set rows, cards, pickers) are compared with the Hevy and Strong references before a PR; the anatomy is in the comments (`set-row.tsx`).
- **A design pass** keeps before and after pictures, and says where anything removed now lives: [history](docs/design/history/README.md). Look at [REFERENCES.md](docs/design/REFERENCES.md) first.
- **Tilt**, the character: small, abrupt, optional ([CHARACTER.md](docs/decisions/CHARACTER.md)).

## Web speed

- `pnpm catalogue` and `pnpm perf` run on every web PR. Over budget: load it later, or raise the budget and say why.
- Heavy pieces load on view or on a tap, in space kept free for them, with a short fade. What the server can render is in the first HTML: real numbers, never "0" first.
- Links people move around with are `IntentLink`; a new page gets its outline in `route-skeleton.tsx`; first data in one or two round trips.
- Known traps: big inline SVG (use a sprite), long class lists on hundreds of elements, prefetch on long link lists, signed-out code on signed-in pages.

## Done means

- **Walk it as the person using it:** back, leaving halfway and reopening, offline, an empty account. `pnpm walk` taps through the real screens.
- **Nothing is lost in silence.** Every change is saved, or asked about.
- Small flaws are bugs: fix them in the same PR, or add a line to the work list.
- Update the flow you touched: a closed `[gap]` becomes `[test]` or `[walk]`.
