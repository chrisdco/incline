# Testing on a phone without a person

31 December 2026. How Buds does it, and what of that fits Incline. Nothing is
built here yet. Not before Build 4: it adds a workflow and test files.

## What works in Buds

GitHub Actions builds the real release app, starts a virtual Pixel 6 and a
throwaway server, and taps through whole visits. Free for public repos, about
20 minutes, and an agent can start it and read it alone. A **scripted second
person** talks to the same server as the app does, so two-person cases need
one phone. To copy from: [workflow](https://github.com/chrisdco/buds/blob/0c51fb7fe223804e5a417007f354642182bb0ca4/.github/workflows/e2e.yml),
[the test](https://github.com/chrisdco/buds/blob/0c51fb7fe223804e5a417007f354642182bb0ca4/e2e/drive/drive.e2e.ts),
[the second person](https://github.com/chrisdco/buds/blob/0c51fb7fe223804e5a417007f354642182bb0ca4/e2e/drive/bud.ts),
[what it taught us](https://github.com/chrisdco/buds/blob/0c51fb7fe223804e5a417007f354642182bb0ca4/docs/HANDOFF.md).

## Where it fits here

`pnpm walk` stays the first choice: faster, and it covers most flows. The
virtual phone is for what a browser can't show, the `[phone]` lines in
[flows](../flows/README.md).

| Case | How |
|---|---|
| The app opens at all | `smoke:android` on the built APK, on every run. The cheapest first step |
| Kill the app in the middle of a workout, reopen | Force stop, start, check the sets |
| A whole workout in airplane mode, then online | Airplane mode on and off; each set arrives once |
| Two phones, one account ([#143](https://github.com/chrisdco/incline/issues/143)) | A script as the second phone: it writes to the server, the app must show it, and the other way round |
| Friends: follow, accept, block | The same script as the other person |
| Native sheets, the back button, the keyboard over a row | Tap through, with a picture at each step |

## To solve first

- **Signing in.** Buds has no accounts; here it is Clerk. Options: the
  sign-in bypass (only for what needs no server), or a Clerk test user. Not
  tried. Never a real account, and never the live database.
- **A server to test against.** Buds starts its whole Supabase on the runner.
  Here Clerk's tokens have to be accepted by it too. Not tried.

## Still a real phone

The Samsung A33 speed numbers, the rest timer on the lock screen, music
controls, haptics, notifications, battery, and an iPhone. A virtual phone has
no graphics chip: use its speed only to compare two versions.

## Learned the hard way

- When a step fails, write down what was on the screen. One open menu looked
  like four broken features.
- Close what a failed step left open, and carry on with the next.
- Keep animations on, or the app thinks someone asked for reduced motion.
- Answer the app's own questions beforehand; they pop up over a step.
- The virtual phone crashes by itself now and then. Run it again, and run
  `main` too, before calling something broken or fixed.
- Pictures need a cloud environment that may open GitHub's download site. The
  results of each step can be read without.
