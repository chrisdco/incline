# Routines and plans

## Make a routine
Screens: /template/[id], /(tabs)/workouts
- [walk] No name: says so, keeps the rest · walk: make-routine
- [walk] One exercise added, saved, found in the list · walk: make-routine
- [test] A new routine is marked at the person's own level, not Intermediate · test: starts at the level of the person making it
- [test] Rest changed during a workout is saved to the routine, with Undo · test: saves a rest-only change to the routine without asking
- [walk] Leaving a half-made routine asks first; keep editing keeps it all · walk: leave-routine

## Follow a plan
Screens: /program/[id], /program/edit/[id], /program-adjust, /plan-builder, /deload
Must hold: life gets in the way and the plan bends instead of breaking.

- [test] A missed day, a missed week, two weeks away · test: a whole missed week pauses the plan · test: offers pick up / restart after two weeks away
- [test] Two hard days for the same muscles never end up next to each other · test: never puts a moved session the day after the same muscles
- [test] The plan ends when it says · test: finishes after the last plan week, pauses included
- [walk] Every plan screen opens · walk: screens-1 · walk: screens-2 · walk: screens-3
- [walk] Started, trained for a week, changed halfway: Home follows, what was done still counts · walk: change-plan

## What the coach suggests
- [test] One good set and gone: no extra weight, and why · test: stopped after one good set
- [test] Four weeks away, or tired: lighter · test: starts lighter after four weeks away
- [test] Pounds: steps the plates can make · test: a pound lifter: the weight on the bar is the weight shown
- [test] Light dumbbells go up by 1 kg, on a rack that has them · test: light dumbbells go up by 1 kg, heavier ones by 2.5
- [walk] A step of their own for one exercise · walk: weight-step · test: the person’s own step wins at every weight
- [gap] No "ease off" for a week or more when in pain, ill or pregnant (Tired covers one day; decided with the training research)

## Settings that change a workout
Screens: /settings, /calculator, /calculators, /gyms, /gym/[id], /appearance
- [walk] Switched to pounds: old workouts are shown in pounds, nothing is lost · walk: pounds
- [test] Switched to pounds in the middle of a workout · test: switched to pounds mid-workout
- [test] A gym with its own plates changes the steps · test: increaseLoad steps by the gym increment
- [phone] Dark mode and large text on every screen of a workout · last: never
