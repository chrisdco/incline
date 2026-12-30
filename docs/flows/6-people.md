# Other people, account and sync

## Two phones
Must hold: nothing finished is ever lost, whichever phone was offline.

- [test] Both log at once, one with a wrong clock · test: each logs sets, one with a clock 5 hours slow
- [test] Deleted on one, finished on the other: the finished one wins, and says so · test: finished here offline, before the delete is known
- [test] Any order of events: the simulator, `pnpm sim:sync` · test: closed at any moment of the sync that puts it back
- [phone] "Kept your workout" shown on a real phone · last: never

## A coach, a friend
Screens: /(tabs)/profile, /edit-profile, /privacy, /coach/[id], /inbox, /messages/index, /messages/[id]
- [test] Body data and photos stay private unless changed · test: defaults keep body data and photos to the owner
- [walk] A new account never meets AI: not in setup, settings, search or news, nor by an old link · walk: no-ai · walk: no-ai-links
- [gap] Inviting a coach, being seen and ending it needs two accounts: never walked start to end

## Friends
Screens: /people, /people/[handle], /people/list/[kind]
Must hold: nobody sees more than was shared, and nobody is told about a no, a removal or a block.

- [test] App and server give the same answer to who sees what · test: the server is tested against every answer canSee gives
- [walk] Turn it on, answer a request, find someone, follow and read a workout · walk: friends
- [walk] Opening someone while my own Friends is off says so, and leads to turning it on · walk: friends
- [test] A shared username opens that person; going public says who is let in · test: shares a username with a link that opens that person · test: says who is let in before an account goes public
- [test] The button always says where I stand, and asks before something is lost · test: names where I stand with someone · test: asks before something is lost
- [test] An inbox note opens the person or the requests · test: notes open the person or the requests, and never a made-up route
- [phone] Two people on two phones: ask, accept, block, unblock, offline in between · last: never
- [gap] The server test with four people (`supabase/tests/social-access.sql`) is run by hand, not on every push

## Tell us, get told
Screens: /feedback, /notifications, /changelog
- [test] Reminders open the right screen · test: routes reminder and digests to the right screens
- [test] The Sunday and monthly recaps never repeat old numbers to someone who stays away · test: quotes this week's numbers on this Sunday only · test: says those numbers once
- [phone] Notifications refused, then allowed in the phone's settings · last: never

## Leave
Screens: /export
- [test] Everything can be taken along · test: builds a set-level CSV with header · test: the phone download holds your own routines, plans and Friends, not the built-in or deleted ones · test: the web download has every set, routines and Friends, and only finished workouts of mine
- [phone] Signing out while offline · last: never
- [test] Signing out empties the phone, and unsent changes are counted first · test: clears every user table, account kv
- [test] Signing out while Ask is answering: the answer is not saved for the next person · test: is not saved into the wiped database
- [gap] Deleting the account has not been done start to end on a test account. The wipe itself is checked by hand (`supabase/tests/account-purge.sql`)
