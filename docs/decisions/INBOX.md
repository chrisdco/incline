# Inbox and notifications

Decided 2026-12-02. One in-app inbox for everything the server needs to tell a
person: AI limit notes and request updates now, friends and following later.

## Decision

- **One table, server-written:** `inbox_items` (`supabase/inbox.sql`).
  - Written only by SQL functions with the service role (`inbox_notify`,
    `inbox_notify_admins`).
  - Clients read their own rows (RLS on the Clerk `sub`). Column grants let
    them change only `read_at` and `deleted_at`, so a client can mark read or
    delete but never rewrite an item.
- **Not synced to SQLite:** the inbox is server data, like AI limits. The app
  reads it with the person's token into the query cache (`src/lib/inbox.ts`,
  key `['inbox_items']`) when a screen that shows it opens. Nothing polls.
  - **Why:** the sync engine is for data the person creates offline. An inbox
    item only exists once the server writes it, so syncing it adds a
    migration, a mapper and a push path for nothing offline can use.
- **Contract:** `src/contracts/inbox/items.ts` owns kinds, groups, filter
  labels, links and ages. App and web both use it.
  - The server stores the title and body.
  - A kind the client doesn't know still shows, under "Incline", so an older
    app never hides an item.
- **Links are keys, not URLs:** `ai_limits`, `admin_usage`, `thread`,
  `admin_thread`, `coach` or `admin_person` (the last four with an id). Each surface
  maps a key to its own route (`inboxAppHref`, `inboxWebHref`).
  - An item whose page lives only on the web (the admin dashboard) opens
    nowhere in the app.
- **Delete is soft:** `deleted_at`, with Undo on both surfaces.
  - `inbox_prune()` (pg_cron, daily) removes deleted rows after 30 days and
    every row after 180 days.
- **Dedupe:** `dedupe_key` is unique per person. A notice that could repeat
  (the 80% heads-up per meter per window, a boost ending) is written once.
- **`actor_id`:** who caused the item (a requester; later a friend). It is
  stored now so filters and mutes by person need no migration later.

## What sends today

| Kind | To | When | Written by |
| --- | --- | --- | --- |
| `ai_limit_warning` | the person | a meter crosses 80% of its daily limit (once per window) | `ai_task_consume` |
| `ai_limit_update` | the person | a request is approved or not; a boost is given; a boost ends | `ai_limit_resolve`, `ai_boost_give`, `ai_boost_expire` (hourly) |
| `ai_limit_request` | owner and staff | someone asks for more AI | trigger on `ai_limit_requests` |
| `message_reply` | the person | Incline answers their message | `thread_reply` |
| `message_new` | owner and staff | someone writes (one unread note per thread) | `thread_add` |
| `announcement` | anyone | reserved: a note from Incline | (manual SQL for now) |

All of these come from SQL, so the app, the web and MCP calls produce the
same items with no client involved.

## Surfaces

- **App:**
  - `/(app)/inbox`: a FlashList with filter chips (only groups that have
    items), tap to open and mark read, a bin with Undo, and "mark all read"
    in the header.
  - Entry points: a bell on Profile (dot when unread) and Inbox in the Ask
    drawer (with an "N new" count).
- **Web:** `/inbox` (sidebar footer, `G N`), the same features.
- **MCP / Ask:** not exposed. Inbox items are account notes, not training
  data. If Claude should read them later, add a `get_inbox` tool through
  `src/contracts/mcp/shape.ts`.

## Later (planned, not built)

Each item is also logged in [WORK-QUEUE.md](../WORK-QUEUE.md) under "Inbox and
notifications".

- **Push:**
  - Expo push tokens per device, plus a `send-push` edge function fed by an
    insert trigger or a queue on `inbox_items`.
  - Per-kind preferences on the existing Notifications screen.
  - Push is a delivery channel for the same rows, never a second source.
- **Per-person and per-kind mutes:** an `inbox_mutes (user_id, kind,
  actor_id)` table, checked in `inbox_notify`. For example, the owner gets
  requests only from chosen people.
- **Friends and following:** `social.*` kinds (follow, kudos, comment) under
  a new "Friends" group, with `actor_id` set. Gated by the `social` features
  in `src/contracts/access/features.ts`.
- **Email digest** for owner requests, if the inbox alone proves too quiet.
- **Realtime badge:** a Supabase Realtime subscription on own rows, if
  "reads when a screen opens" ever feels stale. Not needed yet.
