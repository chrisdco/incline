# Starting out

## Install and sign up
Who: someone who just installed Incline. Screens: /, /sign-in, /sign-up, /(onboarding), /access-paused, /(tabs)/index
Must hold: nothing on screen they did not do themselves; they reach Home without a dead end.

- [walk] Name, units, goal, experience, AI: skipping what can be skipped ends on Home · walk: first-workout
- [walk] No made-up workouts, streaks or records on day one · walk: first-workout · test: has exercises and routines, and no workouts
- [test] Phones that were given made-up workouts lose them once, real ones stay · test: loses them once, and keeps every workout the person did
- [walk] "What's new" stays closed for someone who joined today · walk: first-workout
- [walk] "What's new" waits until Home is in front, also when a link or notification opens another screen first · walk: friends
- [test] Sign-up is by invitation and says so · test: explains invite-only sign-up
- [phone] Google sign-in, and coming back from the browser · last: never
- [walk] The goal is theirs to pick: none is chosen before they answer · walk: first-workout

## Signing in on a second phone
Who: someone with history who gets a new phone.
Must hold: their history arrives; they are not asked to sign up again.

- [test] The same owner signing in again keeps everything · test: reports no switch for the same owner
- [test] The first download fails or never finishes: it says so with Try again, and never shows setup · test: shows an error when the download did not finish
- [phone] Signing in with a code by email · last: never
- [test] Another account on this phone starts clean, and unsent changes are counted first · test: counts pending outbox rows on switch
- [phone] Old history appears on a fresh install · last: never
- [test] A returning person on a new phone sees no old "What's new" cards · test: shows no old news to someone who used the app before

## Moving from another app
Who: someone leaving Strong or Hevy. Screens: /import
- [test] Both files are recognised, with set types and effort · test: detects Strong and Hevy from headers
- [test] Pounds stay pounds · test: Hevy imperial file is detected as lb
- [test] The same file twice adds nothing · test: re-importing the same file skips everything
- [gap] A file with years of workouts has not been timed on a phone
