# Afterwards

## Fix or delete an old workout
Screens: /edit-workout/[id], /day/[ms], /calendar
Must hold: every number that came from it moves with it.

- [walk] A wrong weight fixed: volume follows · walk: fix-afterwards · test: a set added, one fixed and one deleted after Finish
- [walk] Deleted: asked first, gone from Home · walk: fix-afterwards
- [test] A number typed over in an old workout keeps its tick · test: never touch the tick of a set already done
- [test] Undo after a delete brings back corrections too · test: a set corrected, then removed, then put back after a sync
- [test] Moved to its real date: today starts lighter · test: a workout moved to its real date
- [test] A typo never noticed does not steer the coach · test: 800 typed for 80 and never noticed

## See progress
Screens: /(tabs)/progress, /records, /milestones, /muscle-distribution, /exercise/[id], /exercises, /progression/[key], /report/week, /report/month, /share/week, /share/month
- [walk] One workout in: no empty comparisons, no broken numbers · walk: first-workout · walk: screens-1 · walk: screens-2 · walk: screens-3
- [test] A half-done week is compared with the same days · test: compares a half-done week with the same days
- [test] The same volume on every screen, warm-ups included · test: with warm-ups in it, the volume is the same number on every screen
- [test] Years of body weight: All time is all of it · test: lists every entry
- [test] A long history on the web: every workout counts, and a failed load says so · test: every workout counts, in the week and for all time · test: a failed load is an error, not an empty account
- [test] Many sessions: the trend chart ends on the newest one · test: puts the newest point at the right edge
- [gap] Number of sets still differs between some screens: ticked, working and helper sets are counted differently
- [gap] Hundreds of workouts: long lists have not been measured on a phone

## Body
Screens: /bodyweight, /measurements, /log-measurement, /progress-photos, /health
- [walk] First body weight, typed with a comma · walk: body-weight
- [test] A photo that keeps failing to upload is kept, not dropped · test: parks a job after the last failed attempt
- [phone] Taking a photo; Health Connect allowed, refused, and taken back · last: never
- [test] A meal told to Claude reaches the phone and Health Connect once, follows an edit, a delete and an undo · test: logs, lists, reaches the phone and the health store, once · test: an edit previews first, then changes the same record and takes the dropped food away · test: removed on the phone, and put back: the server and Claude follow
- [test] Health Connect refuses a meal, or the app is killed half-way: it is tried again, and nothing is left behind · test: a refused write is tried again, and what may already be there is still cleaned up
- [phone] A test meal shows in Samsung Health, changes and goes away, and is there only once · last: never
- [test] Body weight and streaks can be turned off, and stay off on the next phone · test: hides body weight and streaks, and keeps them hidden on the next phone · test: has no streak badges
- [gap] The web still shows streaks and body weight to someone who turned them off in the app
