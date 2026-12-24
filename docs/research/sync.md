# Sync: two phones, no lost workouts

**Answer: Incline's merge rules are already good. The weak spot is what the person is told. A finished workout should come back, with a message, even when another phone deleted it.**

*Built since this was written: see [SYNC-MERGE](../decisions/SYNC-MERGE.md).*

## In short
- Incline merges column by column, handles wrong clocks on edits it has seen, and tests all this with made-up histories. Keep that.
- The same two actions end in opposite ways today, depending only on when the signal came back.
- **Decision to make:** for a finished workout with done sets, let the finish win and offer "Delete it". Keep "delete wins" for everything else.
- No new sync engine is needed.

## What is known

| Claim | Strength | Source |
|---|---|---|
| Local-first means the work lives on the device and the network is optional. It is an ideal, not proof about users. | Essay by its inventors | [1], summary only |
| "Last write wins" drops one side without a word. In one database test, clocks one second apart already lost updates, and bigger gaps lost more. | Strong for the mechanism; servers, not phones | [2], summary only |
| Phone clocks are mostly close: half within about 0.7 s of network time, 75% within about 1.6 s, in 26 days of data from an earthquake app. | One app's users; says little about badly wrong clocks | [3], summary only |
| Hybrid clocks join real time with a counter, so a change made after seeing another sorts after it. | Formal paper | [4], summary only |
| Version vectors count changes per device. They show that two edits did not know about each other; they do not choose the winner. | Well established | [5], summary only |
| Always keeping both sides has a price: in Amazon's Dynamo cart, adds were kept but deleted items could come back. | Known design trade-off | [5], summary only |
| Dropbox tests sync with random runs, each replayable from its seed, tens of millions a night. | Company's own report | [6], summary only |

**Products disagree on delete against edit.** Atlas Device Sync and Siebel let the delete win [7, 8]. Microsoft's replication also does, but logs the losing edit so it can be put back [9]. Syncthing's older rule brought the edited file back; its current guide says a delete can win, and the edited file is then kept as a conflict copy [10, 11]. The useful pattern: whichever side wins, the loser can be recovered.

I found no study on which conflict messages people understand. The wording below is judgment.

## What Incline does today
- **Column merge.** `planEdit`, `mergeOp` and `mergePulled` in `src/sync/merge.ts`; `sync_push` in `supabase/sync-schema.sql`. Two phones changing different things both win. Same thing: the later edit wins, silently.
- **Clocks.** `planEdit` stamps an edit at least 1 ms after everything this phone has seen on that row. That is the useful part of a hybrid clock. Left over: two edits that never saw each other are still ordered by phone clocks, so a fast phone can beat a later edit.
- **Download order** uses the server's time (`synced_at`), not the phone's. Good: late offline uploads are not missed.
- **Deletes** are marks (`deleted_at`), also called tombstones. The 90-day clean-up is only a comment in the SQL.
- **Simulator.** `scripts/sync-sim.mjs` starts `src/sync/__tests__/sync-sim.test.ts`: 2-3 phones, lost replies, clocks days off, replay by seed, shortest failing story. It checks data, not whether the person was told.
- **The odd case.** If the delete has arrived before you finish, `finishWorkout` (`src/db/queries/sessions.ts`) restores the workout and says "It was deleted on another device. Your sets are back." If you finish offline first, it vanishes. `src/sync/__tests__/two-phones.test.ts` tests both. The sets remain on that phone, marked deleted.

## The open decision: finish wins, and say so
**Why:** the person deleting saw an open workout, perhaps one that looked abandoned. They did not see the finished one. A wrong restore costs one tap; a wrong delete costs a session. It also makes both cases above end the same way.

**Rule:** when a pulled delete meets a finish still waiting to upload, restore the workout if:
1. this phone finished it and it has at least one done set;
2. the server's row is **not already finished**. If it is, the other phone may have seen the finish and deleted it on purpose (our upload's reply was just lost). Then the delete stands.

Restore the workout and its done sets as a new edit, as `finishWorkout` does; sets the person removed on purpose stay removed. Cover both routes: the download, and an upload refused as `stale`.

**Say, on the phone that finished:** "Kept your workout. Another phone deleted it before you finished. [Delete it]". Show it once and keep it findable, since sync may run when nobody is looking. If the person deletes it now, that is final.

**The cost:** someone who really meant to discard it must delete twice. If that is unacceptable, second best is delete wins plus "Bring it back". Silence is the only wrong answer.

## Ideas

| Idea | Why | Size | How we would know it worked |
|---|---|---|---|
| **DO FIRST: finish beats an unseen delete, with a message** | Stops a whole session vanishing | M | The `two-phones` test ends restored on both phones; the lost-reply case stays deleted |
| Simulator rule: "nothing finished disappears untold" | Today it proves agreement, not honesty | S | It should fail on today's code (not tried) and pass after the fix |
| Keep the losing value when both phones changed one field | Later-wins is silent | M | Every lost value in a simulator run is in the log |
| "Recently deleted" for workouts | The rows are still there; one recovery place for all cases | M | Delete, sync, restore works on both phones |
| Notice a badly wrong clock (compare with server time) and say so | A fast phone can win wrongly | S | Clock 2 days fast shows one note; normal phones none |
| Before turning on clean-up: a phone away longer than the limit downloads afresh first, keeping its unsent edits | Old phones can revive deleted rows | M | A 100-day-offline story revives nothing |
| Split app settings into fields | Named limit in `docs/decisions/SYNC-MERGE.md` | M | Theme on one phone and units on the other both stay |

**Skip for now:** full version vectors, CRDTs, and a "choose a version" screen. One server already decides, and column times fit this data.

## What would prove this wrong
- People often delete the restored workout again: the delete was meant, so switch to "Bring it back".
- The simulator finds a restore that returns after a second, informed delete.
- Nobody uses two phones on one account: then only the first idea is worth building.

## Connected
logging-ux.md (messages in the gym), coach-trust.md (the coach reads this history), progression.md and volume.md (a lost session skews both), products.md.

## Sources
All were seen as search results only; the pages I tried to open were blocked.
1. Kleppmann, Wiggins, van Hardenberg, McGranaghan, 2019. [Local-first software](https://inkandswitch.com/local-first/)
2. Jepsen, 2020. [Scylla 4.2-rc3](https://jepsen.io/analyses/scylla-4.2-rc3)
3. MyShake paper, 2019. [arXiv 1904.09755](https://arxiv.org/pdf/1904.09755)
4. Kulkarni, Demirbas and others, 2014. [Logical Physical Clocks](https://www.cse.buffalo.edu//~demirbas/publications/hlc.pdf)
5. MIT 6.824 course. [Dynamo FAQ](https://pdos.csail.mit.edu/6.824/papers/dynamo-faq.txt) (about Amazon's 2007 paper)
6. Goldberg, Dropbox, 2020. [Testing sync at Dropbox](https://dropbox.tech/infrastructure/-testing-our-new-sync-engine)
7. MongoDB. [Atlas Device Sync conflict resolution](https://mongodb.com/docs/realm/sync/learn/conflict-resolution)
8. Oracle. [Siebel delete conflict](https://docs.oracle.com/cd/G30561_01/books/RRAdm/c-Delete-Conflict-gy1092680.html)
9. Microsoft. [Update/delete conflict, error 3736](https://msdn.microsoft.com/en-us/library/office/bb210271(v=office.12).aspx)
10. Syncthing forum. [How does conflict resolution work?](https://forum.syncthing.net/t/how-does-conflict-resolution-work/15113) (older rule)
11. Syncthing. [Understanding Synchronization](https://docs.syncthing.net/users/syncing) (current rule)
