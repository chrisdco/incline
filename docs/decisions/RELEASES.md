# Releases and the share link

**Status:** live 2026-11-18. Owner: app.

## The link

`EXPO_PUBLIC_APP_SHARE_URL` (all EAS environments) is
`https://hgzihfjzfwdemjaeledc.supabase.co/functions/v1/app-release`. It never
names a build, so shared workout cards keep working across builds.

`app-release` (Supabase edge function, public):

| Request | Result |
| --- | --- |
| `GET /app-release` | 302 to the newest Android build: GitHub mirror, else the EAS page while its artifact is live, else the GitHub releases page |
| `GET ?format=json` | `{ latest, recent[5], install_url }`, the feed for in-app "What's new" |
| `?platform=ios`, `?profile=beta` | narrow the pick |
| `POST` (EAS webhook) | HMAC-SHA1 `expo-signature`; stores finished builds on alpha/beta/preview/production in `app_releases` |
| `POST {kind:'mirror'}` | same HMAC; the mirror workflow records the permanent URL |

## Why a mirror

EAS internal-distribution artifacts expire (the 2026-11-05 alpha expires
2026-11-19). `.github/workflows/release-mirror.yml` copies the newest
shareable APK to a GitHub Release (`incline.apk`, marked latest) every 3h
or on demand, so the link outlives EAS retention. It needs repo secrets
`EXPO_TOKEN` and `EAS_WEBHOOK_SECRET` and skips without them.

## What's new

One pack, `src/contracts/releases/whats-new.ts`, read by every surface:

- **App:** Home opens a What's new sheet with every unseen item as a swipeable
  card (newest first, max 5), page dots, one primary action that follows the
  card, and Later. Never during a workout. Seen ids share the announcement
  dismiss list.
- **Web:** dashboard "What's new" row (snap carousel on phones, grid on wide
  screens) with the always-latest download link.
- **Feed:** the webhook writes each build's `notes` as the pack items added
  since the previous build, so `?format=json` says what is new in it.

Add an item in the same PR as its feature; never reuse an id.

## Update available

Home shows one compact row, "Update available · tap to install", when the
newest build on the install's channel has a different **runtime** from the
installed one (`src/contracts/releases/update-check.ts`). Same runtime
means OTA already delivers it, so nothing shows. Build numbers aren't
compared because versionCode isn't bumped per build. Sideloaded channels
only (alpha, beta, preview); Play handles production. One feed read per
app open, tap opens the always-latest link, ✕ hides it until the next
build. Web already links the newest APK; MCP and Ask don't install apps.

## Shipping to alpha (on request, since 2026-12-15)

Merging to `main` does **not** reach the phone. Work collects on `main` and
goes out when the owner says so ("send it to my phone"), or with a release.

- **When:** the owner asks; a release; or an urgent fix (crash, lost data,
  can't sign in, can't log a set), which is proposed and sent after a yes.
  Everything else waits.
- **Before sending:** main is green; say in a line or two what is going out.
- **After sending:** check that the run made an update. A run that finds no
  fitting build ends green but sends nothing.
- **Budget:** 60 free EAS workflow minutes a month, about 3.5 per update, so
  about 17. Aim for at most 4 a month and keep the rest for urgent fixes.
  Change these numbers here.
- **Minutes used up:** `eas update` from the dev PC uses none, but needs an LF
  checkout and the installed build's runtime version.
- **Back to automatic:** add the `push` trigger to the workflow again, or
  publish from GitHub Actions (free for this public repo, needs `EXPO_TOKEN`).

`.eas/workflows/deploy-alpha.yml` does the sending:

1. **Fingerprint** on EAS, with the `preview` environment (the alpha profile's).
   A local Windows fingerprint differs from EAS's, so trust this one.
2. **Find alpha build** for that Android fingerprint, waiting on one already
   in progress.
3. Found → **OTA** to channel `alpha` (android). Not found → nothing is
   sent, unless `new_build` is on: then a **new alpha build**, which the webhook and mirror pick up like any other build. The
   update-available row then tells installs to fetch it.

Runs never overlap.

**Build from git, not from this Windows checkout.** Windows working files are
CRLF (`core.autocrlf`) while git and EAS checkouts are LF, so a build or
update uploaded from a Windows tree has a different fingerprint than the
same commit on EAS. Run by hand with `--ref main`, never a local upload,
or the next run won't find a matching build. (Build 2, runtime
`f2a3b842`, was a Windows upload; the first git run on 2026-11-25 rebuilt
as `18fc7f1e`.)
Run it by hand from the Workflows tab on expo.dev, or with
`eas workflow:run deploy-alpha.yml --ref main` (its `workflow_dispatch` trigger).
Manual `eas update` still works for emulator OTAs (they need the dev env
prefix) or when EAS is down. Moving builds from alpha to beta and production
stays manual until it's needed: issue #407 (tag-based promotion).

## Rules

- Only shareable profiles count; emulator/development builds never reach users.
- `hidden = true` pulls a bad build from the link without deleting history.
- The webhook secret lives in Supabase secrets (`EAS_WEBHOOK_SECRET`) and the
  GitHub repo secret of the same name; rotate both together
  (`eas webhook:update`).
