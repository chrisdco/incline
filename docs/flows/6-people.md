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

## Tell us, get told
Screens: /feedback, /notifications, /changelog
- [test] Reminders open the right screen · test: routes reminder and digests to the right screens
- [test] The Sunday and monthly recaps never repeat old numbers to someone who stays away · test: quotes this week's numbers on this Sunday only · test: says those numbers once
- [phone] Notifications refused, then allowed in the phone's settings · last: never

## Leave
Screens: /export
- [test] Everything can be taken along · test: builds a set-level CSV with header
- [test] Signing out empties the phone, and unsent changes are counted first · test: clears every user table, account kv
- [gap] Deleting the account has not been done start to end on a test account
