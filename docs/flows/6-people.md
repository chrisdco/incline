# Other people, account and sync

## Two phones
Must hold: nothing finished is ever lost, whichever phone was offline.

- [test] Both log at once, one with a wrong clock · test: each logs sets, one with a clock 5 hours slow
- [test] Deleted on one, finished on the other: the finished one wins, and says so · test: finished here offline, before the delete is known
- [test] Any order of events: the simulator, `pnpm sim:sync` · test: closed at any moment of the sync that puts it back
- [phone] "Kept your workout" shown on a real phone · last: never

## A coach, a friend
Screens: /(tabs)/profile, /edit-profile, /privacy, /coach/[id], /coach/suggestion/[id], /inbox, /messages/index, /messages/[id]
- [test] Body data and photos stay private unless changed · test: defaults keep body data and photos to the owner
- [walk] A new account never meets AI: not in setup, settings, search or news, nor by an old link · walk: no-ai · walk: no-ai-links
- [walk] Answer a coach's invite, choose what they can do, change one switch later · walk: coach
- [walk] A second coach can ask, but only one can coach at a time · walk: coach
- [test] The coach sees who needs something first, and when a phone last synced · test: puts whoever needs something first, then the last to train
- [walk] A suggestion on today's card: look, leave a line out, apply offline, undo, apply again; the coach hears later · walk: coach-suggestion
- [walk] The coach's weight is in the next workout, and "Why?" says whose it is · walk: coach-suggestion
- [walk] The routine is gone by the time I look: offered as a new one; Your coach lists what became of each · walk: coach-suggestion
- [test] Applied once however often it is tapped, and only the rows that change are touched · test: applies it in one write, and only touches the rows that change
- [test] The coach's weight counts for one workout, and a tired day is still lighter · test: uses the coach’s weight once, and says whose it is
- [test] Incline's weight instead, and it stays that way · test: goes back to Incline’s weight when I say so
- [test] What I decided offline is never undone by the server's older copy · test: never lets the server’s older copy undo what I did offline
- [test] Taken back and then kept as it was, offline: the coach hears the last of it, and an older phone can't undo what I applied · test: says so when I undid it here before keeping mine, and only then
- [test] Answered on my other phone: the weights count here too · test: takes over an answer from my other phone, weights included
- [gap] The server rules (one coach, one switch at a time, only the person coached changes one) are tested by hand with `supabase/tests/coach-access.sql` and `coach-suggestions-access.sql`, not on every push
- [gap] Inviting, being seen and ending it with two real accounts: never walked start to end

## Friends
Screens: /people, /people/[handle], /people/list/[kind], /people/workout/[id], /people/save/[id], /comments/[id]
Must hold: nobody sees more than was shared, and nobody is told about a no, a removal or a block.

- [test] App and server give the same answer to who sees what · test: the server is tested against every answer canSee gives
- [walk] Turn it on, answer a request, find someone, follow and read a workout · walk: friends
- [walk] Opening someone while my own Friends is off says so, and leads to turning it on · walk: friends
- [test] A shared username opens that person; going public says who is let in · test: shares a username with a link that opens that person · test: says who is let in before an account goes public
- [test] The button always says where I stand, and asks before something is lost · test: names where I stand with someone · test: asks before something is lost
- [test] An inbox note opens the person or the requests · test: notes open the person or the requests, and never a made-up route
- [walk] Friends' workouts on Home beside mine: all, only theirs, only mine; open one and read every set · walk: friends-feed
- [walk] Offline the last cards stay, with how old they are; a workout shows its best sets · walk: friends-feed
- [walk] After a workout: who can see it, and hiding just that one · walk: friends-feed
- [test] Scrolling never puts a workout above where you were · test: stops where the list with more to load stops, so nothing appears above where you scrolled
- [test] Hiding a workout before it was sent never leaves it visible in between · test: hiding one workout goes out with the workout itself, and survives an edit
- [test] Unfollowed is gone at once, and another account never gets the last one's cards · test: an unfollowed person’s cards go at once · test: another account never gets the cards of the last one, not even from a late answer
- [test] Hidden on one phone stays hidden when an older second phone updates · test: an update keeps a workout hidden that another phone hid
- [test] My own older workouts still show when friends' older ones can't be read · test: shows all of mine when their older ones cannot be read
- [walk] Like a friend's workout on the card or its page, take it back, and see who liked mine · walk: friends-feed
- [test] A like made offline shows at once, stays after closing the app and is sent later, last state only · test: keeps a like made offline and sends it later · test: a change of mind while it is being sent goes after it
- [test] A note about likes opens my own workout · test: the note about likes opens my own workout, on the phone and on the web
- [walk] Read, like, answer and write comments under a friend's workout; half-written text is still there after closing the app · walk: comments
- [walk] A comment written offline waits and is sent once; if the workout is gone by then, Home says so and the words can be sent again or copied · walk: comments
- [walk] Report a comment: it goes for me, and answers under it stay · walk: comments
- [walk] Turn comments off for one workout, and on again with everything that was written · walk: friends-feed
- [test] A refused comment stays with its words and never goes out as someone else · test: a refused one stays with its words, and doesn’t hold back the next · test: never goes out as someone else
- [walk] Save a friend's workout as a routine: see first what comes along and what is new, then it sits with mine, "from @them" · walk: save-workout
- [walk] Saved before: "You have this already", open it or save another under its own name · walk: save-workout · test: never takes a name I already use
- [walk] They stop sharing it, or one of us blocks the other: nothing half saved, mine stays, the name goes · walk: save-workout · test: saves all of it or nothing
- [test] An exercise they made themselves becomes mine, unless I have one by that name · test: finds the same exercise here, adds the ones I don’t have once, and says so first
- [test] Their weights, notes and effort never come along; supersets and warm-ups do · test: takes sets, usual reps, rest, warm-ups and supersets, and leaves out drops and weights
- [gap] Saving a routine someone shares, not only a workout; and from the website
- [walk] Someone's photo and banner show with their name; a photo that won't load leaves the initials · walk: friends
- [test] A photo picked offline waits and goes later; changed twice, only the last stays online; removed is gone online too · test: waits offline, then goes, and the one it replaces is removed · test: changed while the first one uploads: only the last stays online · test: removed is gone online too
- [test] A photo taken down is not put back by the phone · test: a photo from before this goes online once, and never over one that is there or was taken down
- [test] A photo from before this is shown to others only when they can't see me yet, or I say so · test: already seen by others: a photo from before this stays mine alone until I say so
- [phone] Pick, crop and remove a photo and a banner; see it on a second phone · last: never
- [gap] The website shows names without photos
- [gap] The website shows no comments yet; its note opens nowhere
- [gap] The website doesn't show friends' workouts together yet, or let you hide one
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
