# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.

**Project context:** See [docs/HANDOFF.md](docs/HANDOFF.md) (current state — refresh via `node scripts/refresh-handoff.mjs`) and [docs/WORK-QUEUE.md](docs/WORK-QUEUE.md) (the only pickup list). Standing decisions live in `docs/decisions/`; shipped history in `docs/archive/` (read-only).

## Before you push

- **`pnpm verify`** (or `node scripts/verify.mjs`, which also works in worktrees) runs CI's quality job locally and stops at the first failure. Every red CI run so far was a real error it would have caught (oxlint impure-render, compiler bailouts, contracts out of sync).
- **PR or straight to main** (owner, 2026-12-10):
  - **Straight to main:** docs-only changes (`docs/**`, `*.md`) and typo-level copy fixes. Stage only those files; main's docs check is a placeholder, so there's nothing to wait for.
  - **PR, always:** anything that runs (app, web, edge functions, migrations, contracts, workflows). Main ships: the web production deploy comes from it, and so does every phone update, so CI, the preview and the budgets must pass first.
- **Phone updates go out only when the owner asks** (or says yes to an urgent fix), never per merge. See [RELEASES.md](docs/decisions/RELEASES.md) "Shipping to alpha".
- **Merge only on green.** `gh pr checks <n> --watch`, then merge. A red PR merged makes main red and every later PR inherits it.

## Work folders (keep Projects clean)

- Extra checkouts (git worktrees) go in `.claude/worktrees/` inside this repo, never next to it in `Projects/`.
- Screenshots, logs and unpacked packages go in the session's scratch folder, not in `Projects/`.
- When the branch is merged, remove its folder in the same turn: check for unsaved changes first, then `git worktree remove`.

## Data-loading rules (non-negotiable)

- **Never query per row in a loop.** Batch with `WHERE id IN (...)` + assemble maps (see `mapExerciseRows`). One list screen once cost 1200+ queries; don't regress it.
- **Pickers render cached, revalidate behind.** TanStack Query (`src/lib/query-keys.ts`): keys start with the tables read; writes go through `mutate()` (`src/db/write.ts`) and the table-change event invalidates — never call refetch on focus, never a timer. See TECH-DECISIONS §11.
- **SQLite is source of truth; memory is disposable.** Never write through a cache. Writes + their outbox enqueues go in one `mutate()` transaction. Worst acceptable failure is one stale open.
- **Lists render virtualized** (FlashList), rows stay presentational, no per-row async work.
- **List projections stay light.** Browse/search rows need name/muscle/equipment only — don't drag instructions/images into list queries (next escalation when catalog passes low thousands).
- **No new SWR hand-rolls** — reads are TanStack Query (adopted, #228). Zustand stays for UI/session state only.

## Surface parity (app, MCP, web, Ask)

- **Every data feature or insight lands on all surfaces, or the PR says why not.** The app, the MCP server (`supabase/functions/incline-mcp`), the web app (`web/`) and in-app Ask read the same data; they must say the same thing about it.
- **Shared logic lives in `src/contracts/`** (pure TS, synced to Deno by `scripts/sync-contracts.mjs`; web imports it by relative path, see `web/src/lib/muscle-review.ts`). Put rules, thresholds and output shapes there, never inside a screen.
- **MCP/Ask tool output comes from `src/contracts/mcp/shape.ts`**, so a new insight added there reaches Claude (MCP) and Ask at once.
- **Flows:** [docs/flows/](docs/flows/README.md) lists what people do and how each case is checked. Read the flow you touch before changing it; in the PR turn the gap you closed into `[test]` or `[walk]` and add the cases you met. A complaint or idea from the owner goes in as a `[gap]` line. `pnpm flows` checks it, `pnpm walk` taps through the real screens.
- **PR checklist line:** app / MCP / web / Ask: done, or a named follow-up in docs/WORK-QUEUE.md.
- **MCP tools follow [docs/decisions/MCP-PRACTICE.md](docs/decisions/MCP-PRACTICE.md):** output schema + annotations on every tool, edits preview then apply, every write logged with Undo (`mcp_activity`), user data never instructions, an eval fixture per tool, version bump on shape change.

## Web speed (budgets, not bans)

- **Ambitious UI is welcome; it just loads smart.** Heavy or playful pieces (charts, animation, 3D, big media) load on view or on interaction (`next/dynamic`, `import()`), never in the first paint of every page.
- **What loads later arrives calmly.**
  - Its space is reserved up front: a skeleton of the same size, so nothing jumps.
  - It appears with a short opacity fade (about 150 ms, no slide, no bounce), and none if it arrives within about 100 ms or reduced motion is on.
  - Anything the server can render is in the first HTML already (real numbers, not "0" waiting for JS), so loading it later changes nothing visible.
- **CI guards it.** `pnpm catalogue` + `pnpm perf` (Lighthouse budgets in `web/lighthouserc.cjs`) run on every web PR. Over budget? Make it lazy, or raise the budget in the PR and say why. Don't silently loosen it.
- **A click answers at once** (docs/design/WEB-PASS.md "Instant navigation"):
  - links people click to move around are `IntentLink`, not `Link`: the page loads when they aim at it;
  - a new page gets its outline in `route-skeleton.tsx`, used by its `loading.tsx`;
  - a page's first data loads in one or two round trips: `INCLINE_DEMO_LATENCY=100 pnpm demo` makes calls that wait on each other visible.
- **Known traps** (each one cost real KB):
  - big SVG/path data inline: use a cached sprite (`web/public/sprites`);
  - hundreds of identical elements with long class lists: put the shared styles on the parent;
  - long link lists: `prefetch={false}`;
  - signed-out-only code imported on signed-in pages;
  - count-ups that render "0" before JS runs.
- **Review with the skills:** `vercel-react-best-practices` while writing; the `vercel:performance-optimizer` agent when a budget fails.

## UI changes (screenshots beat memory)

- **Tokens and layout primitives first:** [docs/design/SYSTEM.md](docs/design/SYSTEM.md) (type scale, spacing, radius, `Section` / `ListRow` / `StatBlock`). Lint rejects arbitrary style values.

- **Every design pass is kept, and can be compared or undone:** [docs/design/history/](docs/design/history/README.md).
  - Before and after pictures (`scripts/design-shots.py` for the app, `pnpm catalogue` for the web), one commit per idea.
  - Anything a screen stops showing gets a line saying where it lives now, or why it is gone.
  - Read [REFERENCES.md](docs/design/REFERENCES.md) before designing, and update the status of what you used.
- **Gym-loop surfaces (session rows, cards, pickers) need a side-by-side check** against the Hevy/Strong reference screenshots before PR. Misses so far: prev treatment (text, never a box), tick placement, press feedback — all caught by the user, none by code review.
- **The character (mascot)** follows [docs/decisions/CHARACTER.md](docs/decisions/CHARACTER.md): glyph-sized, abrupt, optional, eyes by default. Render `scripts/mascot-preview.mts` before changing its geometry.
- **Reference anatomy lives in code comments** (see `set-row.tsx` header). Update the comment when the reference changes; don't restyle from memory.

## Finish like a user would (completeness)

- **Walk the whole flow as the user, not just the changed screen.** Before PR, run the feature end to end:
  - back and swipe-back after it, so leftover screens don't come back;
  - leaving mid-way and reopening;
  - offline, and an empty account;
  - every edge the feature touches (a dismissed drawer, a stale stack, an unsaved edit).
- **No silent loss.** Every user change is saved or explicitly asked about. A change that's dropped without a word is a bug, however small.
- **Nitpicks are bugs.** A leftover pixel strip, a missing gesture or a stale screen erodes trust like a crash. Fix them in the same PR when you find them, or log them in docs/WORK-QUEUE.md.
