# MCP practice (how Incline's MCP server is built and changed)

Decided 2026-12-01. Applies to `supabase/functions/incline-mcp` and its
contract in `src/contracts/mcp/`. Ask (in-app and web) runs the same read
handlers, so these rules cover it too. Spec followed: MCP 2025-11-25
(tools, structured output, authorization).

## The rules

1. **Contract first.** Tool names, descriptions, input and output schemas,
   annotations and parsing live in `src/contracts/mcp/` (pure, tested,
   synced to Deno by `scripts/sync-contracts.mjs`). The edge function does
   reads and writes only.
2. **Every tool is fully described:**
   - `title` and `description` say when to use it, in the user's words;
   - `inputSchema` with `additionalProperties: false`;
   - `outputSchema` in `output-schemas.ts`. It lists the stable top-level
     keys and allows extra ones, so adding a field never breaks a client;
   - `annotations`: `readOnlyHint`, `destructiveHint`, `idempotentHint`,
     `openWorldHint: false`.
3. **Writes preview, then apply.** A tool that changes existing data
   (`edit_routine`, `edit_program`, `edit_meal`) returns the plain-language `changes` by
   default and writes only with `apply: true`, after the user agrees. A
   tool that only adds something (`create_routine`, `log_meal`) may write directly.
   Nothing deletes a whole routine or program over MCP; a meal can be removed,
   after a preview, and undone.
4. **Every recorded write is logged and undoable.** The write stores a
   snapshot of what it replaced in `mcp_activity` (`incline-mcp/activity.ts`)
   before it writes rows. Settings → Connected AI (app and web) lists it with
   Undo. Undo refuses when anything in the target changed after the AI's
   write (`changedSince`), so a later edit is never silently overwritten.
   A new write tool adds itself to `RECORDED_TOOLS` and `TABLES`.
5. **Suggestions go to the phone, not straight into data.**
   `propose_progression_change` queues a card; the user applies it there.
6. **Least privilege.**
   - Tokens carry scopes: `read`, or `read` + `write`. The user picks at
     connect time.
   - Write tools are hidden from `tools/list` and refused at call time for
     read-only tokens.
   - OAuth tokens must name this server in `aud` and come from Clerk's
     issuer.
   - Tokens are never accepted in a query string.
7. **User data is never instructions.** Exercise names, notes, routine names
   and memory facts are returned as data. The server instructions say so.
   Nothing in a tool result asks the model to act.
8. **Batch, scope, cap.**
   - Every query is scoped to the token's user and skips soft-deleted rows.
   - Lookups are batched (`in (...)`), never per row.
   - Calls share the daily `mcp` quota.
   - The `actor:mcp:*` kill switch stops every client.
9. **Evals move with tools.** Every tool has at least one question in
   `evals/mcp-tools/fixtures.ts`. A unit test fails if one is missing. Run
   the model eval when a description or the instructions change:

   ```
   EVAL_PROVIDER=groq pnpm exec vitest run --config evals/vitest.config.mts evals/mcp-tools
   ```

   It scores the first tool picked (after `get_profile`) and fails any
   edit applied without a preview.
10. **Version on shape change.** Bump `MCP_SERVER_VERSION` when a tool is
    added or removed, or when an output key changes type or goes away.
11. **Surface parity.** A new read lands in Ask too (`CHAT_READ_TOOLS`), with
    the same output from `shape.ts`. A new write lands with its app/web
    equivalent or a named WORK-QUEUE follow-up.

## Connecting

- **Personal token** (works everywhere today). In Settings → Connected AI,
  pick the app and access, copy the setup, and paste it into the client
  (`claude mcp add …` for Claude Code). Only the hash is stored. There is a
  limit of 5 active tokens.
- **One-click (OAuth)**, built and dormant until switched on:
  - Clerk is the authorization server. incline-mcp serves RFC 9728 metadata
    at `/functions/v1/incline-mcp/.well-known/oauth-protected-resource`.
  - Every 401 carries `WWW-Authenticate: … resource_metadata="…"`.
  - A client (claude.ai custom connector, Claude Desktop) signs the user in
    through Clerk with PKCE. It then calls with an access token whose `aud`
    is the server URL.
  - The first call creates an `oauth` row in `mcp_tokens`, so the app shows
    in Connected AI with its activity.
  - Disconnecting it blocks that client until the user picks "Allow again".
- **To switch OAuth on:**
  1. In the Clerk dashboard, open Configure → OAuth applications → Settings.
     Turn on "Dynamic client registration" and/or "Client ID metadata
     documents", and "Include audience". Alternatively, add the server
     under Agents → MCP servers.
  2. Set the function secret `MCP_OAUTH_ISSUER` to the Clerk Frontend API
     origin, then redeploy incline-mcp.
  3. Check that the metadata URL answers 200. Then add
     `https://<project>.supabase.co/functions/v1/incline-mcp` as a custom
     connector in claude.ai.

## Known limits (next escalation)

- Clerk OAuth has no custom scopes, so an OAuth connection gets read and
  write. A read-only one-click connect needs per-client access stored on the
  `oauth` row (the UI can set `scopes` there).
- Undo covers routines, programs and meals. A future write tool for workouts or
  sets needs its own snapshot and conflict rules first.
- The activity log has no retention cap yet. Prune it past 90 days once it
  grows.
