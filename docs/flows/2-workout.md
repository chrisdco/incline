# Doing a workout

The heart of the app. The person is tired, one-handed, in a hurry and often offline.

## Decide what to train
Screens: /(tabs)/index, /workout/[id], /start
Must hold: the first thing offered is what they would pick themselves.

- [walk] Without a plan, their own order: A, B, then A again · walk: next-workout · test: follows the order they train in
- [test] Back after months: the last one; a deleted routine never · test: back after months: the last one
- [walk] Tired: the card shows the old and the new weight, the workout starts with the new one, Undo takes it back · walk: go-lighter · test: the workout starts with the weights Home showed
- [walk] Tired inside a plan, with or without half the sets · walk: change-plan
- [phone] A bad night in Health offers it by itself · last: never
- [walk] The app left open overnight shows the new day · walk: overnight · test: says so once when the day changes
- [test] The plan's session for today, moved when a day was missed · test: moves a missed session to today and pushes the rest in order
- [walk] Started from a home screen widget with the app closed: Done leads Home · walk: from-widget
- [phone] The widget itself: right routine, right after midnight · last: never

## Log sets
Screens: /session/[id], /pick-exercise, /session/reorder/[id]
Must hold: a tick is never lost, never blocked, and says when something is missing.

- [walk] First set ever, weight typed, ticked · walk: first-workout
- [walk] Ticked without a weight or reps: counted, and said once · walk: first-workout · walk: add-exercise · test: ticked without its numbers
- [walk] A comma as the decimal sign · walk: killed-halfway
- [test] Double tap on the tick logs once · test: a double tap on the tick logs the set once
- [test] 800 typed for 80, then fixed · test: 800 typed for 80, ticked, then fixed
- [test] Typing on a slow phone while it loads is kept · test: a slow phone: a tick made while the workout is still loading stays ticked
- [test] A set removed by mistake comes back · test: keeps every removal undoable
- [test] Warm-ups, drop sets and failed sets land where they belong · test: a drop set shows right under the set it belongs to
- [test] A number typed and then a button tapped: the number is saved first · test: saves the typed number once, before the action that follows
- [phone] Keyboard over the row being typed in, on a small phone · last: never
- [walk] A finished exercise opened again, then closed · walk: finished-exercise
- [test] Open so long that the comeback line passes: targets stay as they started · test: a workout left open past the comeback line
- [gap] The app crashes while a number is being typed: that one number is lost (going Home or locking the phone keeps it)

## Rest
- [test] Header, timer and routine say the same · test: Off picked while its rest runs
- [test] Two sets ticked quickly: the alert is for the second · test: two sets ticked quickly
- [test] Killed during a rest: the right time is left · test: killed during a 2 minute rest
- [phone] The alert sounds with the phone locked, in silent mode and with music · last: never

## The gym gets in the way
- [test] The bench is taken: swapped, sets done are kept · test: the bench is taken
- [test] Supersets made in a new routine are backed up, also ones from before the fix · test: gives supersets with a number too big for the server a smaller one, and sends them again
- [test] A superset, with its partner skipped today · test: the partner lift is skipped for today
- [walk] An exercise added by a misspelled name · walk: add-exercise
- [walk] An exercise that does not exist yet: what they searched becomes its name, and it goes straight in · walk: new-exercise

## Interrupted
Must hold: whatever happens to the phone, every ticked set is there.

- [walk] Killed halfway, reopened: asked to resume, numbers and rest intact · walk: killed-halfway · test: locked during rest and the OS kills the app
- [test] The battery dies at any moment of Finish · test: the battery dies at any moment of Finish
- [test] Left open overnight, finished next morning · test: left open overnight, finished next morning
- [walk] Left open for hours: asked "Still training?", finished at the last set, never closed by itself · walk: left-open · test: a workout is forgotten after three quiet hours
- [walk] Another workout started while one is open: offers to save the open one first · walk: start-over-open
- [test] The phone's clock jumps · test: the phone clock jumps back an hour mid-workout
- [test] Another workout started by accident · test: starting another workout by accident does not touch the first
- [phone] A phone call during a set; the phone in battery saver · last: never

## Finish
Screens: /summary/[id], /share/[id]
- [walk] Finished early: says what is still open, saves what is done · walk: first-workout
- [walk] Nothing logged: cannot be saved, can be thrown away · walk: nothing-logged
- [test] Double tap on Finish saves one workout · test: a double tap on Finish saves one workout
- [test] A changed routine: kept, updated or saved as a copy, as asked · test: saves a structural change as a copy when asked
- [walk] The summary: first record, next time, back Home with the week counted · walk: first-workout
- [test] A set ticked without a weight still counts in "Next time" · test: counts every ticked set, and says which part has no weight
