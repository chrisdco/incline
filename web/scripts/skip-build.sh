#!/bin/bash
# Vercel's "ignored build step": 0 skips, 1 builds. Every version of the site is kept for weeks and
# counts as storage, so one is only built when something it is made of changed. In doubt, build.
PARTS=(web src/contracts src/lib/import src/lib/format-rest.ts pnpm-lock.yaml pnpm-workspace.yaml package.json)
cd "$(git rev-parse --show-toplevel)" || exit 1

# The branch's last built version; a new branch is compared with what is live.
base="${VERCEL_GIT_PREVIOUS_SHA:-main}"
# The same commit again is someone pressing Redeploy.
[ "$base" = "$(git rev-parse HEAD)" ] && exit 1
# On main with nothing built yet, there is nothing to compare with.
[ "$base" = main ] && [ "$VERCEL_GIT_COMMIT_REF" = main ] && exit 1

# Vercel's copy of the repository is shallow, so the version to compare with is fetched.
git fetch --quiet --depth=1 "https://github.com/$VERCEL_GIT_REPO_OWNER/$VERCEL_GIT_REPO_SLUG" "$base" || exit 1
git diff --quiet FETCH_HEAD HEAD -- "${PARTS[@]}" || exit 1
echo "Nothing the website is made of has changed."
exit 0
