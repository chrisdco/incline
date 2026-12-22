# Home screen widgets

17 Dec 2026, updated 21 Dec. **Step 1 is in code**, not yet checked on a phone. Step 2 waits for a native build. Mocks: [widgets.html](widgets.html), images in `img/widgets-*.png`. All values in the mocks are samples.

Researched by reading our code, expo-widgets 58.0.22 and the Expo v58 docs. To see the real layouts without a phone, run the layout test with `WIDGET_PREVIEW=<file.html>` (`src/widgets/__tests__/layouts.test.ts`).

## The proposal

Seven widgets become five. Each one answers one question.

| Widget | Answers | Sizes | Replaces |
|---|---|---|---|
| **Today** | What do I do now? | 2x1, 2x2, 4x2, 4x3 | Next workout, Quick start |
| **Week** | Am I on track? | 2x2, 4x2 | This week, Streak |
| **Key lift** | Am I getting stronger? | 2x2, 4x2 | Volume |
| **Month** | When did I train? | 4x2, 4x3 | Month, same facts but quieter |
| **Routines** | Start a specific one | 4x3 | Routines, today's first |

The rest timer stays a notification.

**Today** changes with the day:

| State | Shows | Tap |
|---|---|---|
| Training day | Workout, first lift and target | Starts that workout |
| Mid-workout | Next set, sets done | Back to the workout |
| Done | What went up since the same workout last time, what's next | Workout summary |
| Rest day | Rest day, next workout | The plan. "Train anyway" is quiet |
| Day one | One invitation, no zeros | Start, or pick a plan |

## Decisions

All agreed 21 Dec 2026.

1. **Style for Today: C, set strip.** One mark per set shows the size of the session, then fills as you log.
2. **Seven down to five.** Sessions, volume, streak and trained days each show up in two or three widgets now.
3. **Weights show, with a "Hide weights on widgets" setting** (Settings, Basics, this phone only). Never body weight or photos. Keep all widgets off the lock screen at first.
4. **Month is a blend.** Workouts are the main number, time and volume are quiet gray lines, the up and down marks are gone. See `img/widgets-month.png`.
5. **Ship in two steps.** Restyle what we can by app update, then one native build after 1 January.

## Ship order

**Step 1, app update: built**
- Today in the Next workout slot (4x2, stretches to 4x3) and in the Quick start slot (2x1).
- Week in the This week slot (2x2, stretches to 4x2). Month and Routines restyled.
- Bugs 1 to 6 and 8 below fixed.
- Different from the mocks: the next session is named by weekday ("Friday", never "tomorrow"), because widgets don't redraw at midnight.
- The picker keeps the old names and previews until step 2. Streak and Volume stay as they are.

**Step 2, one native build**
- New names and previews. Today at 2x2. Key lift.
- Widgets change at midnight and follow dark mode by themselves.
- Take Streak and Volume out of the picker. Removing a widget also removes it from phones that have it placed, so say so in the changelog, or keep them hidden for one release.
- Lock screen opt-out.

**Later:** Muscles due, rest timer as an Android Live Update, a quick settings tile, logging a set from a widget.

## What's wrong today

| Widget | Shows | Weak point |
|---|---|---|
| Quick start 2x1 | Today's workout name, start | Starts an **empty** workout, not the one it names |
| Next workout 4x2 | Next workout, week volume | Ignores rest days. Tap opens Home. Volume competes with the workout |
| This week 2x2 | Sessions, day dots | Fine. Same count as Next workout |
| Streak 2x1 | Weeks in a row | One small number takes a whole widget |
| Month 4x2 | Calendar, three stats, deltas | Too many numbers |
| Volume 2x2 | Volume, seven bars, delta | Reads as a big drop early in the week |
| Routines 4x3 | Six routines | Fine. Today's isn't marked |

### Bugs found

Fixed in step 1, except 7 (picker previews, step 2). 5 is fixed where it was shown on Next workout; the Volume widget keeps it until step 2 removes it.

1. Quick start names today's workout but `src/app/start.tsx` starts an empty one.
2. On a rest day, Next workout suggests the last trained routine. `refresh.android.ts` treats a rest day as "no plan".
3. Next workout opens Home instead of the workout.
4. Font weights 500 and 600 draw as regular. Only regular and bold exist.
5. The volume change shows a big drop early in the week when training days shift. Compare with the same workout last time instead.
6. If one widget fails to refresh, the ones after it don't refresh either.
7. Picker previews are out of date.
8. `SYSTEM.md` says the renderer can't draw images or progress bars. It can now.
9. Sign-out: wiping the data triggers a refresh like any other change, so widgets go back to day one. Read from the code, not checked on a phone.

## Real limits

| Want | App update | Native build |
|---|---|---|
| New layout in an existing widget, images, progress bars, lists | Yes | |
| Opening a specific screen from a tap | Yes | |
| Flipping pages inside a widget with the app closed | Yes | |
| Line chart or Tilt as a picture | Probably. Test on a phone first | |
| New widget, name, preview or smaller minimum size | | Yes |
| Change at midnight, follow dark mode | | Yes, small patch |
| Saving a set from a widget with the app closed | | Yes, patch to queue the tap |
| Countdown in the status bar | | Yes |

- Widgets refresh when the app posts new data: on open, after changes, and after each set. Android's own timer runs every 30 minutes at best.
- Android limits from its docs: [updates](https://developer.android.com/develop/ui/views/appwidgets/advanced), [sizes](https://developer.android.com/develop/ui/views/appwidgets/layouts).

## Which tool

**Keep expo-widgets and grow our patch.** Layouts keep shipping by app update, and iOS can reuse the data and rules later, though its layouts must be written again.

| Option | Gains | Cost |
|---|---|---|
| **expo-widgets + patch** | App updates, shared iOS path | We keep the patch working on each Expo upgrade |
| [react-native-android-widget](https://saleksovski.github.io/react-native-android-widget/docs/handling-clicks) | SVG, light and dark together, JS on tap | Native build, rewrite, Android only |
| [Voltra](https://www.use-voltra.dev/android/introduction) | Charts, updates from a server | Second library. Its buttons always open the app. Training data would go through a server |
| Own Kotlin | Everything | Every layout change needs a build. Written again for iOS |

Use our own Kotlin only for small parts: midnight, the tap queue, a quick settings tile.

## Claude's widgets

**Can Incline use them? Not in a useful way.** The widget guide bans connectors for health, fitness or money, in widgets and in scheduled tasks. It also bans API keys and private links. What's left is a widget you fill in by hand, which knows nothing about your training. Not worth it.

Ideas worth borrowing:
- Each size is its own design. Bigger adds information.
- One main value, always with its noun.
- One shape that carries data. Ours is the set strip.
- Day one invites, it doesn't show zeros.
- The look changes with the state, but buttons stay put.
- A tap opens the exact thing it names.
- Say "old" only when the data really is old. This drops our "Updated 10:48" line.

## All ideas, ranked

| # | Idea | Useful | Effort | Verdict |
|---|---|---|---|---|
| 1 | Today, before training: workout, first target, real start | High | Low | Step 1 |
| 2 | Today, mid-workout: next set, sets done | High | Low | Step 1 |
| 3 | Today, rest day and done | High | Low | Step 1 |
| 4 | Week with streak and plan week | High | Low | Step 1 |
| 5 | Key lift trend, says when it's stuck | High | Medium | Step 2 |
| 6 | Change at midnight, dark mode | High | Medium | Step 2 |
| 7 | Rest timer as a Live Update | High | Medium | Later. Our custom notification doesn't qualify, so it needs a standard one |
| 8 | Muscles due | Medium | Medium | Later, 4x2 |
| 9 | Log a set from a widget | Medium | High | Later. Easy to log the wrong set |
| 10 | Quick settings tile: start workout | Medium | Medium | Later |
| 11 | "Log weight" shortcut | Low | None | Already an app icon shortcut |
| 12 | Coach message | Low | Low | At most "1 new message" in Today, never the text |
| 13 | Suggestion of the day | Low | Low | Only inside Key lift, when a lift is stuck |
| 14 | Body weight number | Low | Low | No. Others can see it |
| 15 | Progress photos | Low | Medium | No. Private |
| 16 | A widget just for Tilt | Low | Low | No. Tilt appears small on rest, done and day one, and never when set to Off |

## Style rules

- Colors, spacing and type from [SYSTEM.md](SYSTEM.md) and `src/lib/widgets/scale.ts`. Neutral card, accent only on done marks, gains and the one button.
- Never state by color alone: the strip has a count beside it, trained days have a tick, planned days a ring.
- Buttons draw 40 high. Give them a 48 touch area.
- Under 150 wide, the set strip becomes one bar per lift.
- Compare like with like: the same workout, or the same point in the month.
- Numbers and rules come from `src/contracts/`, the same as the app, MCP, web and Ask.

## References

**Seen (screenshots):** [Hevy widgets](https://www.hevyapp.com/features/home-screen-widgets/) on iOS: volume bars in two sizes, and a calendar with filled trained days on plain white cards.

**Read only:**
- Hevy, same page: calendar, seven-day data, routine by weekday, quick log, streak with rest days.
- [Gentler Streak 2025](https://9to5mac.com/2025/02/14/gentler-streak-new-widgets/): body metrics, refreshed each morning.
- [Streaks](https://apps.apple.com/us/app/streaks/id963034692): tick a habit from the home screen.
- [Strong](https://apps.apple.com/app/id464254577): has iOS widgets. I found no sign of Android ones.
- [Google Tasks](https://9to5google.com/2026/06/04/google-tasks-expressive-widget/) and [Gmail](https://9to5google.com/2026/01/14/gmail-widget-material-3-expressive/): small header, one pill button.
- [Android widget quality guide](https://developer.android.com/design/ui/mobile/guides/widgets/widget_quality_guide): rearrange instead of scaling, 48 touch areas, a useful empty state.
- [Live Updates](https://developer.android.com/develop/ui/views/notifications/live-update), [quick settings tiles](https://developer.android.com/develop/ui/views/quicksettings-tiles), [lock screen widgets](https://android-developers.googleblog.com/2025/03/widgets-on-lock-screen-faq.html). I didn't check which phones have lock screen widgets today.
