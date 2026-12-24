# Sync: two phones, one row

Decided 24 Dec 2026. Closes the gap in [TECH-DECISIONS §13](./TECH-DECISIONS.md) (#143).

**Problem:** sync kept whole rows, newest phone clock wins. Rename a routine on one phone and write a note on it on another, and one of the two was gone without a word. A phone with a slow clock lost edits it had just made, and never noticed.

## Rules

- **Different things on the same row both stay.** Every edit says which columns it changed and when. The server compares column by column.
- **The same thing on two phones: the later edit wins,** whole. A tie keeps what the server has.
- **An edit made after seeing a value always beats that value,** whatever the clock says.
- **A delete wins over an edit made elsewhere** without knowing about it. Undo on the phone that deleted still works. A finished workout is the exception, below.
- **A finished workout beats a delete that never saw it finished.** It comes back with the sets done, and the phone that notices says so. This holds whichever phone connects first (`src/sync/keep-finished.ts`). A delete made after seeing it finished stands, and so does one of a workout with no set done. Why: a wrong restore costs one tap, a wrong delete costs a session.
- **The server decides, phones follow.** A pulled row replaces the local one, except for columns with a newer edit still waiting to go up.
- **Columns that belong together move together** (`TOGETHER` in `src/sync/merge.ts`, and in the server's trigger for what the web or Claude writes): a rep range, start + end + duration, bar + plates + unit, which exercise, a whole running plan. Half from each phone would be something nobody chose.

## How

| Piece | What it does |
|---|---|
| `sync_base` (phone) | The last version of each row the server gave this phone. |
| `sync_outbox.fields` (phone) | Column → time, for the columns a waiting edit really changed (compared with `sync_base`). Columns it did not change go up as the server last gave them. |
| Edit time | The phone's clock, but at least 1 ms after everything this phone has seen on that row. |
| `changed` in a `sync_push` op | The same map. Each column is written if its time is later than the row's time for it. |
| `field_times` (server) | Column → time, `*` = all others. A trigger fills it for whoever writes a table directly (web, Claude, handles). |
| Refused edit (`stale`) | The phone fetches the server's row by id, so it never goes on showing something nobody else has. |
| Workout total | Added up again after a pull that brought sets: neither phone's own sum counted both edits. Sets this phone can't show yet are counted from `sync_base`. |
| Row whose parent is missing | A set whose exercise, or a workout whose routine, is not on this phone yet waits. Asked for on 5 syncs in a row, then every 10th, never dropped (the exercise list refreshes once a day). |

## Mixed versions

- **Older app, new server:** its uploads have no `changed`, so they are compared and written as whole rows, as before.
- **New app, older server:** the server ignores `changed`. Phones still agree and nothing vanishes; two edits on one row can still lose a side there.
- **Order:** run `supabase/sync-schema.sql` first (safe to run again; adds one empty column per table and rewrites no rows), then ship the app.
- **After the app update** each phone reads its tables once more, to fill `sync_base`. Until then its edits upload whole rows.

## Why not

- **Server time instead of phone time:** a phone that was offline since Monday would beat Wednesday's edit just by connecting last.
- **Merge on the phone only:** two phones uploading together would still overwrite each other. It has to be decided in one place, under one lock.
- **A log of edits or CRDTs:** every reader (web, MCP, SQL) works on plain rows. Column times give the same result for this kind of data.
- **Asking the person:** a conflict screen for a routine name costs more than it saves. Nothing is lost silently unless both changed the same thing.

## The simulator

`src/sync/__tests__/sync-sim.test.ts` makes up histories for 2-3 phones and runs them through the real app code: offline time, lost requests, lost answers, late copies, half batches, an app killed mid-sync, edits during a sync, clocks days off or jumping back. Then everyone reconnects and it checks:

- all phones, the server and a brand new phone show the same;
- nothing is gone that nobody deleted, and nothing deleted comes back;
- no edit is lost unless a later edit changed the same thing;
- workout totals match their sets;
- syncing again changes nothing.

A failure prints the seed and the shortest story that still breaks. `pnpm test` runs a quick set, `pnpm sim:sync` a minute of new ones. It uses a stand-in server, plus the real SQL where Postgres is installed; `server-model.test.ts` checks that both answer alike.

**Not real in it:** sign-in, photo files, settings, the HTTP layer, and SQLite is `better-sqlite3`, not the phone's.

## Limits (named, not built)

- **A delete that reaches the server in the second between this phone's check and its upload** still wins without a word.
- **App settings are still one row.** Theme on one phone and units on another, both offline: the later one wins.
- **The same plan day filled on two offline phones** gives two sessions on that day.
- **Finishing a workout drops its open sets.** A set ticked on another phone at the same moment goes with them.
- **A phone offline for longer than deleted rows are kept** (90 days, if that clean-up is ever turned on) could bring one back.
