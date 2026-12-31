# Flows: what people do, and how we know it works

One page per part of the app. Each flow is a person doing something from start
to end; each line under it is a case that has happened or will. Edit these
files like any note. `pnpm flows` checks them.

| Mark | Means |
|---|---|
| `[test]` | An automatic test plays it. Names the test. |
| `[walk]` | The real screens are tapped through in a browser by `pnpm walk`. Names the walk. |
| `[phone]` | Only a real phone can show it. Says when it was last done, or never. |
| `[gap]` | Not covered, or known to be wrong. |

<!-- summary:start -->
| Part | Flow | Test | Walk | Phone | Gap |
|---|---|---|---|---|---|
| [Starting out](1-start.md) | Install and sign up | 2 | 5 | 1 |  |
| [Starting out](1-start.md) | Signing in on a second phone | 4 |  | 2 |  |
| [Starting out](1-start.md) | Moving from another app | 3 |  |  | 1 |
| [Doing a workout](2-workout.md) | Decide what to train | 2 | 5 | 2 |  |
| [Doing a workout](2-workout.md) | Log sets | 7 | 4 | 1 | 1 |
| [Doing a workout](2-workout.md) | Rest | 3 |  | 1 |  |
| [Doing a workout](2-workout.md) | The gym gets in the way | 3 | 2 |  |  |
| [Doing a workout](2-workout.md) | Interrupted | 4 | 3 | 1 |  |
| [Doing a workout](2-workout.md) | Finish | 3 | 3 |  |  |
| [Afterwards](3-after.md) | Fix or delete an old workout | 4 | 2 |  |  |
| [Afterwards](3-after.md) | See progress | 5 | 1 |  | 2 |
| [Afterwards](3-after.md) | Body | 2 | 1 | 1 | 1 |
| [Routines and plans](4-plan.md) | Make a routine | 3 | 3 |  |  |
| [Routines and plans](4-plan.md) | Follow a plan | 4 | 2 |  |  |
| [Routines and plans](4-plan.md) | What the coach suggests | 4 | 1 |  | 1 |
| [Routines and plans](4-plan.md) | Settings that change a workout | 2 | 1 | 1 |  |
| [Ask and AI](5-ask.md) | Ask a question | 4 |  | 1 |  |
| [Ask and AI](5-ask.md) | Choose what AI may use | 1 | 1 |  |  |
| [Other people, account and sync](6-people.md) | Two phones | 3 |  | 1 |  |
| [Other people, account and sync](6-people.md) | A coach, a friend | 2 | 3 |  | 2 |
| [Other people, account and sync](6-people.md) | Friends | 17 | 14 | 2 | 5 |
| [Other people, account and sync](6-people.md) | Tell us, get told | 2 |  | 1 |  |
| [Other people, account and sync](6-people.md) | Leave | 3 |  | 1 | 1 |
| | **Total: 168 cases** | **87** | **51** | **16** | **14** |
<!-- summary:end -->

## Using it

- **An idea or a complaint:** add a line with `[gap]` to the flow it belongs to. That is enough.
- **Before a change:** read the flow it touches. Its cases are what must still hold.
- **In the PR:** turn the `[gap]` you closed into `[test]` or `[walk]`, and add the cases you met. A new screen has to be listed under a flow, or the check fails.
- **On a phone:** go down the list `pnpm flows phone` prints and write the date behind `last:`.

`pnpm flows` prints the gaps and fails when a named test or walk does not
exist, a screen belongs to no flow, or the table above is old
(`pnpm flows --write` renews it). CI runs the same check with the tests.

## Which kind of check for what

- **Rules and odd cases:** a test. Milliseconds, runs on every push.
  Whole visits to the gym are in `src/features/session/__tests__/gym-stories.integration.test.ts`.
- **Does the next screen follow:** a walk (`scripts/walk/walks.mjs`). About 15 seconds
  each on a development build, so few and whole. Not in CI; run them before a phone update
  and when a flow changes. A browser is not a phone: no native sheets, haptics or alerts.
- **Sync in any order:** `pnpm sim:sync`.
- **What the AI says:** `evals/`.
- **Feel, sound, keyboard, camera:** a hand and a phone.
