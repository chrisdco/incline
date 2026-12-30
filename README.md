<p align="center">
  <img src="assets/brand/incline-icon.svg" width="88" alt="The Incline mark">
</p>

<h1 align="center">Incline</h1>

<p align="center">
  A strength training app that tells you the next weight, and why.<br>
  Log in the gym without a signal. See it all on the web.
</p>

<p align="center">
  <a href="https://incline-web.vercel.app">Website</a> ·
  <a href="https://incline-web.vercel.app/changelog">What's new</a> ·
  <a href="https://incline-web.vercel.app/privacy">Privacy</a>
</p>

![Home with today's workout, a workout with suggested weights, a finished workout with a new record, and the muscles trained](docs/design/readme/app.webp)

## What it does

- **The next weight, with a reason.** Every exercise has a target worked out from your own sets. Tap "Why?" to see how.
- **Made for the gym.** Last time's numbers sit beside each set, one tap copies them, and the rest timer runs on its own.
- **Works offline.** Your log lives on your phone. It syncs when there is a connection, and two phones keep both edits.
- **Plans that bend.** Miss a day or a week, and the plan moves instead of falling apart.
- **Progress you can read.** Records, volume, body map, measurements, and a report for the week and the month.
- **Friends, if you want them.** In beta and off until you turn it on. You choose who sees what.
- **Your data is yours.** No ads. Download everything whenever you like.

## On the web

The same account in a browser: look back, plan ahead, and build routines on a bigger screen.

![The web app's home with the next workout, weekly volume and the muscles trained](docs/design/readme/web.webp)

<sub>Pictures show made-up sample data.</sub>

## Where it stands

Android, in alpha, by invitation for now. Curious? Start at the [website](https://incline-web.vercel.app).

## How it is built

Expo and React Native on the phone, with SQLite as the source of truth. Next.js on the web, Supabase for sync, Clerk for sign-in. The coaching is plain, tested TypeScript, not a model guessing. To look inside: [working on Incline](docs/DEVELOPING.md) and [why things are as they are](docs/decisions/).

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Read it, learn from it, change it and share it, as long as it is not commercial. For anything commercial, [ask first](https://github.com/chrisdco/incline/issues).

The Incline name, logo and character are not covered: a version of your own needs its own name and look. Work by others keeps its own licence, listed in [NOTICE](NOTICE.md).
