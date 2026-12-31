# Work list

What is open, in order. One line each: what a person gets, and the link that has the detail.

- **Finished?** Delete the line in the same change. Git and [What's new](../src/contracts/releases/whats-new.ts) remember it.
- **New?** One line in the right place. A case someone can meet goes in [flows](flows/README.md) as a `[gap]` instead.
- **More than three lines?** It belongs in `decisions/`, or in a GitHub issue.
- Names in `code` are the old slice names; their full notes are in the [list up to 30 December](archive/WORK-QUEUE-2026-12.md).

## Test week (from 2027-01-04)

Before it starts:

- [ ] Build 4: freeze 1 January, build 1–2 January, check 3 January. If not ready: Build 3 plus a phone update.
- [ ] After installing Build 4 over Build 3: app data stays small, music controls (allow, refuse, take back, music stops halfway, app reopened), rest on the lock screen, offline, an empty account.
- [ ] Speed on the Samsung A33, measured before anything is changed: cold start, opening a workout, ticking a set, long history.
- [ ] Turn account deletion on, after one test account went through it start to end.
- [ ] Go through [TEST-WEEK](TEST-WEEK.md) daily, with a second, brand-new account.
- [ ] The server functions were redeployed on 31 December. Open the app once signed in: Ask, People and the usage page still load.
- [ ] On a phone, with the real sign-in: a code by email, and signing out while offline.

Found on the way and fixed:

- [x] A new install felt stuck while the exercise library was saved line by line.
- [x] A workout left open past the 4-week line changed its target after the weights were filled in.
- [x] "Tired" was forgotten when a workout ran past midnight.
- [x] The keyboard covered the row being typed in on Android.
- [x] A finished exercise you opened could not be closed again.
- [x] AI boxes still showed on accounts with AI off. AI is now the owner's alone, and nobody else sees it mentioned.
- [x] The week's seven days moved to Progress; Home keeps one line.
- [x] A workout left open for hours: the app asks "Still training?", and starting another one offers to save it.
- [x] A 4 kg lift was asked to jump to 7.5; it goes to 5 now. Any exercise can have its own weight step.
- [x] The web download stopped at 1,000 rows without saying so. Both downloads now hold routines, plans and Friends too.
- [x] "What's new" opened over another screen when the app was started from a notification or a link.
- [x] A very large import could stop sync. Imports now also keep notes, dates and decimal commas.
- [x] A lighter day could change the routine itself, and typing while editing an old workout could be lost.
- [x] Equal weight counted as a record, and a half-done week was compared with a full one.
- [x] A first download that failed looked like a new account. It says so now, with Try again.
- [x] The web's totals and records stopped at the newest part of a long history, and its days followed the server's clock.

## Next: features

The plan, with every flow and what can go wrong: [NEXT-FEATURES](decisions/NEXT-FEATURES.md). Built on the branch `next`, so Build 4 stays as it is.

0. **Front page** without Ask and Claude, and the remaining database tests on every push.
1. **Friends:** walk the feed with two real accounts, then switch it on for everyone (`SOCIAL` in `features.ts`). Likes and comments are built. Then the feed and comments on the website (`social-feed`).
2. **Photo and banner online** (`profile-media`).
3. **Save** someone's workout or routine (`share-copy`).
4. **Coaching:** walk what exists with two accounts, then suggest changes, messages, whole plans (`coach-plans`).
5. **Test lifters** (`replay-check`), then **easing off** for days or weeks.
6. **Notifications.** One plan for who sends what and when, then push. Built, and switched off in Build 4 on purpose (`PUSH_READY`) ([INBOX](decisions/INBOX.md)); it also needs the Firebase file (`GOOGLE_SERVICES_JSON`) inside the build and the FCM key at EAS, both the owner's to add (`inbox-push-fcm`).
7. **Plans.** Deload pulled forward when needed (`plans-adapt`), presets for little time or coming back (`plans-crowds`). [PLANS §11](decisions/PLANS.md).

## Training research

Do these together, with sources, in [TRAINING-RULES](decisions/TRAINING-RULES.md).

- **Ease off**: how much lighter, and how to come back. The flow is in [NEXT-FEATURES §5](decisions/NEXT-FEATURES.md).
- Every tip and warning: true, useful, worth its space?
- Smaller weight steps stay a choice per exercise, 2.5 kg is the standard. Later: ask during setup, or offer it when someone keeps going lower than suggested.
- Order and tiredness: a lift done later than usual, or after the same muscles, gets a fairer target.
- Read the papers marked "summary only"; compare suggested with used weight per rule.
- The effort question sits in the rest bar, so someone with rest off is never asked.
- Sleep and food against performance, once there are about four weeks of paired nights.

## Smaller things

**App**
- Summary photos open full screen (`photo-viewer`). The exercise History tab shows only the last 10 sets.
- Photo and banner go blank after an iOS app update, because the full path is saved. Before the iOS launch.
- An empty "previous" column still takes room when editing a workout. Workouts imported earlier keep their old dates.
- Copying a routine, making an easier week and saving a workout as a routine write piece by piece; linking exercises in a saved routine is two writes. One `mutate()` each. A row whose removal failed stays hidden until reopened.
- "This week" differs between screens when the week starts on Sunday: one rule in contracts, with a test.
- Lookalike exercises keep separate histories: offer to merge (`duplicate-lifts`). Exercise filters: look at other apps after the week.
- A skipped exercise leaves no trace once finished (`skip-in-history`). Earlier routine versions stay on one phone (`routine-versions-sync`).
- Switches for coach links, messages, Health and widgets: decide which get one (`src/contracts/access/features.ts`).

**Web**
- First-run, empty and error states on every page; charts on the exercise page; photos and records on the workout page.
- Speed: less startup JavaScript, Ask's consent in a cookie. [WEB-PASS](design/WEB-PASS.md).
- One of the two measuring scripts (visits or speed) is missing on the live site: switch it on at Vercel or remove it.
- Profile still follows the server's clock. The browser's Back button does not ask about unsaved edits.
- The privacy page and [PEOPLE](decisions/PEOPLE.md) still mention Ask: decide what someone without AI should read.

**Native, with the next build**
- Expo SDK 59, after the test week: stable is planned for early January, and Clerk must allow it first ([clerk/javascript#11422](https://github.com/clerk/javascript/pull/11422)). It needs a new build, and phones on the old one get no more updates from main. Our `expo-widgets` patch and the three uses of `expo-file-system/legacy` move with it.
- Widgets follow dark mode and roll over at midnight; new picker previews. [WIDGETS](design/WIDGETS.md).
- A shared `/people/name` link opens the website; opening the app needs Android app links.
- A smaller download (`smaller-apk`). The iOS launch is [#282](https://github.com/chrisdco/incline/issues/282).

**AI and Claude (owner only, so when useful)**
- Turn on one-click connect (`mcp-oauth-enable`), let Ask quote a training rule, a full test run as the baseline (`ai-eval-baseline`).
- Add `incline-mcp` and `send-push` to `supabase/config.toml`. Memory, voice and on-device AI: [AI-CHAT](decisions/AI-CHAT.md), [AI-MODELS](decisions/AI-MODELS.md).

**Proof still owed**
- Two phones, one account: sets, measures, plans, settings and photos arrive on the second, also what was logged offline ([#143](https://github.com/chrisdco/incline/issues/143)).
- Comments on a real Android: Reply from the "…" sheet brings the keyboard, and what you answer stays in sight above it.
- Nobody has seen these running: "Done for today" on Home, the flag on a finished plan, light mode in Ask.

## After the test week

The audit of 30 December is done and its bugs are fixed. Left from it:

- **Speed, after the A33 numbers.** Changing a unit or step redraws every exercise in the workout. Every logged set rebuilds the plan overview and all widgets. The exercise list keeps every instruction in memory. Home works out its coaching twice. Start-up runs about 150 statements one by one and waits for all records.
- **Structure.** Remove unused files and about 40 unused exports. Split `src/sync/engine.ts`, `incline-mcp/data.ts` and the web's `queries.ts`.
- **Checks.** Run the other four SQL tests on every push. A daily look for deletions past their date.
- `incline-mcp/data.ts` also stops at 1,000 rows.

## After the holidays

Design polish and widgets, with the owner's new references: [REFERENCES](design/REFERENCES.md). One color accent on web (`color-unify`).

## Decided, not coming back

- A number pad of our own: more than logging needs (2026-12-30).
- Plus and minus buttons on sets: tap last time's numbers to copy them.
- Tapping a volume to switch its unit stays.
- Closing a forgotten workout without asking: a long gap can be a real break.
- Logging a set from a notification.
- An item set aside comes back only with a reason, as a line above or an issue.
