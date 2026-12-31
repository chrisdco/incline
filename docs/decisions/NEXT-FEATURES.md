# After Build 4: feed, coaching, easing off (plan, 31 December 2026)

What each part does, what can go wrong, and the order. Decided rules stay where they are and are linked:
[FRIENDS](FRIENDS.md), [PEOPLE](PEOPLE.md) (coaching), [PROFILE](PROFILE.md), [ROUTINE-CHANGES](ROUTINE-CHANGES.md), [TRAINING-RULES](TRAINING-RULES.md).
Drawn already: [friends.html](../design/friends.html), [people.html](../design/people.html). Names below are made up: **Sam** trains, **Chris** coaches, **Maya** is a friend.

When a part is built, its cases move to [flows](../flows/README.md) with a test or a walk, and leave this page.

## How we work on it

- `main` takes fixes only during the test week: the website and phone updates come from it. New features go on the branch `next`, one pull request per part.
- **There is one live database.** On `next` we only add: new tables, new functions, new optional columns. Build 4 must keep working against it, and that is tested before each change goes live.
- Each part is behind its switch, off until walked with two accounts. `social.feed` and `share.copy` are the owner's alone on `next`; add them to `SOCIAL` in `features.ts` once walked. Coaching gets its own.
- Per part: flow agreed → mockup, light and dark, with the empty, loading, offline and error states → build with tests → walk with two accounts → a second look with fresh eyes.

## Order

| # | Part | Why here |
|---|---|---|
| 0 | Front page; the remaining database tests on every push | Testers see the page first. Neither touches the phone |
| 1 | Feed, a friend's workout, likes and comments, hide one workout | The biggest gap in Friends. The server can already list what the people you follow share |
| 2 | Profile photo and banner online | A feed without faces looks unfinished |
| 3 | Save someone's workout or routine | Brings "something from another person becomes mine", which coaching needs too |
| 4 | Coaching: changes to a routine, then messages, then whole plans | Uses 3, and the message threads we have |
| 5 | Test lifters, then easing off | The test lifters show what a rule change does before a person meets it |
| 6 | Splitting the big files | Last, or it collides with everything above |

---

## 1. Feed

**Built on `next`, 31 December 2026:** the three lists, a friend's workout, who sees one workout, likes and comments. Its cases are in [6-people](../flows/6-people.md). Not yet: the website.

**Flow.** Home, below today's workout: *Recent workouts* gets **All · Following · Mine** once you follow someone. Before that it is your own list plus one line, "Find people". It opens on All, then remembers. A card opens the workout, read only, in your unit. One tap likes it, one opens the comments.

| Case | What happens |
|---|---|
| Offline | Your own list as always. Friends' cards from last time stay, with "Last updated yesterday". After 7 days they are dropped |
| Mine and theirs mixed | Ordered by when the workout started. All only shows as far back as both lists are loaded, so nothing appears above where you already scrolled |
| Two workouts started at the same moment | Paging goes by time and id; today it goes by time alone and could skip one |
| A phone with its clock ahead | Sorted as "now" at most, so it can't sit on top for days |
| Someone imports 300 old workouts | They land on their own dates, and only from the day Friends was turned on |
| A workout is edited, hidden or deleted | Follows at the next refresh. An open page says "No longer shared" |
| Unfollow or block | Their cards leave the phone at once, the saved ones too |
| You sign out or switch account | Saved cards are wiped with everything else |
| You follow people who shared nothing yet | "Nothing yet. Workouts show here when they finish one." |
| Friends turned off | Home is exactly what it was before Friends |

**Never in the feed:** a workout still running, notes, photos, gym, effort, body weight.

### Likes

A heart under every workout, one per person; tap again to take it back. Nobody likes their own. On your own workout the heart appears with the first like, and a tap shows who.

| Case | What happens |
|---|---|
| Offline | Shows at once, sent later. Only the last state is sent |
| The workout is gone when it arrives | Dropped quietly |
| Many likes | One inbox note per workout: "Maya and 2 others liked Push day". Never a phone alert |
| Taken back | The note is corrected, or goes if it was the only one |
| Blocked, or account deleted | Their likes go |

### Comments

Under the workout, beside the heart. Text only, up to 500 characters. A comment can be liked and replied to; replies go one step in, and a reply to a reply stays in the same thread. Whoever can see the workout can read and write, and the box says so the first time.

**Report, delete and block come in the same release as the first comment, never after.**

| Case | What happens |
|---|---|
| Whose decision | You delete your own anywhere, and anyone's under your workout. They aren't told |
| Comments off | A switch in Privacy for all workouts, and one per workout. What was written is hidden, not deleted |
| Deleted, with replies | "Comment deleted" stays in its place. Without replies it is gone |
| Offline | Kept with "Waiting to send", sent once. If the workout is gone by then, you are told and can copy your text |
| Closed halfway | What you typed is still there, per workout, until you sign out |
| Someone you blocked writes to a friend | You don't see it, they don't see yours, and the count you see leaves it out |
| Someone starts a private account | Their comments on others' workouts stay readable there |
| The workout becomes Only me | Comments go out of sight with it, and come back if it is shared again |
| The workout is deleted | Its comments too |
| Many at once | A limit per hour, said plainly |
| Links and pictures | Links are plain text; no pictures |
| Inbox | One note per comment on your workout or reply to you, none for your own. Several from one person on one workout are grouped. Never a phone alert |
| Reported | Hidden for the person who reported it; the owner looks at it and can remove it |
| Account deleted | Their comments go; replies by others stay under "Comment not available" |
| Account download | Holds the comments you wrote and the ones under your workouts |

Not at first: editing (delete and write again), mentions, comments on routines. Tilt never comments.

### Who sees one workout

On the summary, one line: "Followers can see this · Change". It opens **As in Privacy · Followers · Only me**, and separately **Hide from my coach** if there is one.

| Case | What happens |
|---|---|
| Finished offline and hidden before it was sent | Must never be visible in between: the choice travels with the workout itself |
| Hidden a minute after finishing | Followers may have seen it in that minute. Someone who wants to choose first sets Workouts to Only me in Privacy, and opens up single ones |
| Account is private, workout set to Everyone | The stricter one wins, and the screen says so |
| Changed on another phone, or edited by an older app | Its own column on the workout: sync leaves alone what an older app doesn't send. Tested before release |

## 2. Photo and banner online

**Built on `next`, 31 December 2026.** Its cases are in [6-people](../flows/6-people.md), who can load a picture in [FRIENDS](FRIENDS.md). Not yet: faces on the website.

## 3. Save someone's workout or routine

**Flow.** On a friend's workout: **Save as routine** → a look at what you get → Save. It sits with your routines, "from @maya". First from a workout, then from the routines someone chooses to share.

**Saving a workout is built on `next`, 31 December 2026.** Its cases are in [6-people](../flows/6-people.md). The routine keeps the id of the workout, never a name: who made it is asked from the server (`social_credits`), so the name goes when they do. Not yet: routines someone shares, and saving from the website.

**What comes along:** exercises, order, supersets, sets, reps, rest. **What doesn't:** their weights ("Your own weights are filled in"), notes, effort.

| Case | What happens |
|---|---|
| An exercise they made themselves | If you have one with the same name, that one; otherwise it is added to yours |
| You already saved it | "You have this already": open it, or save another |
| You have a "Push day" | Yours stays; the new one becomes "Push day (Maya)" |
| Either side changes it later | Nothing happens on the other side |
| They delete it, block you, or leave | Your copy stays, the name goes |
| They stop sharing while you look | "No longer shared", nothing is half saved |
| A copy of a copy | Credits the first maker |
| Warm-ups, drop sets, sets done to failure | Warm-ups stay warm-ups; extra drop sets are left out, as with your own routines |
| Someone does it all with body weight, or in lb | Works the same: no weights travel |

## 4. Coaching

**Today.** Asking, accepting, choosing what is shared, and ending work, with tests, but were never walked with two accounts. The coach side is web only and only looks. Missing: suggesting, talking, plans.

**The whole flow**

1. Chris asks. Sam sees who, picks what to share, accepts or declines. Nothing is shared before that.
2. Chris opens Sam's page: last trained, this week, plan, stalled lifts, and what needs an answer.
3. Chris changes a routine and says why. Sam gets it as a suggestion.
4. Sam sees it inside the workout it belongs to: old and new side by side, each change can be left out. **Apply** or **Keep mine**.
5. Chris sees: not opened, applied (all or part), kept.
6. Either writes from a workout, an exercise or a routine, so the subject is attached.
7. Either stops at any time. Plans stay Sam's.

**Drawn:** [coaching.html](../design/coaching.html), in the app's own sizes, light and dark: Sam's phone, the awkward moments and the coach's website. New in it, and not yet agreed:

- A suggestion needs a reason. Without one it is hard to trust.
- A coach's weight counts once, is named in "Why this weight?", and can be swapped for Incline's there.
- Home shows two rows from a coach at most; the rest is in the inbox.
- "Coaching" appears in the website's menu once someone coaches a person.

### 4a. First, what exists

Walk 1, 2 and 7 with two accounts. Add to the coach's page: "Last synced 3 days ago", so silence isn't mistaken for not training.

New permissions, off until Sam turns them on: **Suggest changes** (includes seeing your routines and plan) and **Message you**.
**An app that doesn't know a permission must not remove it:** today a phone sends the whole list when one switch flips. The server gets one switch at a time, and keeps what an older app didn't name.

### 4b. Suggest a change to a routine

Built on `next` (table `supabase/coach-suggestions.sql`, rules `src/contracts/people/suggestions.ts`). Not yet: changing the order, rest or notes from the website, and answering on the website.

| Case | What happens |
|---|---|
| Sam changed the routine in the meantime | Compared line by line. Lines Sam touched are marked "You changed this since" and start switched off |
| Sam deleted the routine | Offered as a new routine |
| Sam is in the middle of that workout | It counts from the next time; the running workout never changes |
| Sam starts without looking | The current version is used; the suggestion waits |
| Chris sends a second one for the same routine | Replaces the unopened first one. Never two for one routine |
| Chris takes it back | Gone, unless already applied |
| Sam applies offline | Works; Chris hears later |
| Two phones | Applied once. The other phone sees the result, not the question |
| Sam regrets it | Undo right after; later through the routine's version history |
| An exercise Chris made himself | Added to Sam's exercises, under Chris's name for it |
| Weights | Shown in Sam's unit, rounded to what Sam can load |
| Chris says 60 kg, the app would say 62.5 | Chris's number is used next time and labelled as his; after that the normal rules go on from what Sam lifted |
| Sam is tired, coming back or easing off | Those still make it lighter: a coach's number never overrules them |
| The routine is in two plans | Says so: "Also used in Cut" |
| Nothing done for 14 days | Moves from Home to the inbox. Chris sees "Not opened" |
| Coaching ends | Open suggestions are withdrawn; applied ones stay |

**Apply automatically** is a later switch on the coach's page, off to begin with, with Undo each time.

### 4c. Messages

Text only. The threads we have are between one person and Incline; they get a second person, and the same rules for reading, sending and deleting.

| Case | What happens |
|---|---|
| Offline | Saved and sent later, once, with "Waiting" beside it |
| Coaching ends, or one blocks the other | Both can read back, nobody can write |
| Something is wrong with a message | Report and block are in the thread from the first version |
| Sam writes about pain | A fixed line: "For pain that stays or gets worse, see a doctor or physio." No AI, no Tilt |
| Too many messages | A limit per hour, said plainly |
| No phone alerts yet | A badge on the inbox and a line on Home. Alerts come with the notifications plan |
| The workout it was about is deleted | The message stays; the subject says "Deleted workout" |
| An account is deleted | Their name becomes "Former member" |

### 4d. A whole plan

Chris picks one of his plans or builds one, and sends it. Sam sees weeks, days and time per workout, then **Start**, **Save for later** or **No thanks**.

| Case | What happens |
|---|---|
| Sam is in another plan | Asked: stop that one now, or start this when it ends. Its history stays |
| A change halfway through a plan | Only the days still to come |
| Sam moved or paused days | Kept |
| Sam changed the plan himself | Compared line by line, as with a routine |

### Limits at first

One coach per person. A second one can ask, but Sam has to stop with the first. Chris works on the web; on the phone he reads, answers and sees who needs him. Editing for someone else on a phone comes later.

## 5. Test lifters and easing off

**Test lifters.** About ten made-up people, each with weeks of workouts: a beginner, someone stuck, a typo of 800 kg, back after two months, pounds, body weight only, trains once a week, trains daily, ill halfway, a plan with a deload. The rules run over them on every push, and a change in what they are told shows up as a difference to approve.

**Easing off.** "Tired" covers one day. This covers longer: **Ease off** on the plan and beside "How do you feel?".

1. How long: 3 days, a week, two weeks, or until I say.
2. How: **lighter** or **full rest**.
3. Lifts to leave out, if something hurts.

It doesn't ask why: that is health information, and the app needs only the answer to 2 and 3. How much lighter is settled in [TRAINING-RULES](TRAINING-RULES.md) with sources before building. No diagnosis and no treatment advice; one line says to see a doctor for pain that stays, or in pregnancy for what is right for you.

| Case | What happens |
|---|---|
| While it is on | No "stalled", no "you missed a day", no pushing for more. The streak waits instead of breaking |
| Together with Tired, a deload week or a comeback | The lightest one counts; they never add up |
| A plan | Lighter: the days go on. Full rest: the plan waits, and the end moves along |
| No plan | Works the same on routines |
| Lifting more than suggested | Fine, it counts, no comment |
| It ends | Asked once: "Back to normal, or a bit longer?" Weights come back in steps, not in one jump |
| Forgotten | Never ends by itself into full weights: the first workout after it asks |
| Judging progress later | Those weeks don't count as falling behind; a record in them still counts |
| Coach | Someone who shares training is told before turning it on: "Chris sees that you ease off, not which lifts" |
| Second phone, or the website | The same state everywhere. Not kept in the preferences block: that syncs as a whole, and an older app would drop it |

## 0. Front page

Shows only what an invited tester has. Ask and Claude leave the page and its description until they are for everyone.

- What it is in one line, a real workout screen, then: log a set, see what changed, plan your weeks, train with friends (Beta), bring your Hevy or Strong history.
- Screenshots from the demo account: phone and web, light and dark, retaken by a script so they don't age.
- Questions: what does it cost, how do I get in, does it work offline, can I take my data out, who sees my training, iPhone?
- Terms, next to the privacy policy. The owner has to give the name and contact address, and read them.
- One button: sign in. Someone without an invitation is told how it works, not left at an error.
- The privacy page describes Ask only for accounts that have it.

## Mockups to make

One board per group, made in Claude, sample names only, light and dark:

1. **Friends:** Home with the three lists, a friend's workout with likes, comments and Save, the save preview, who can see this workout, the empty and offline states.
2. **Coaching:** the invitation with four switches, the suggestion on Home and its review (also with "you changed this since"), a thread, the coach's list and Sam's page, sending a plan.
3. **Easing off and the front page:** the three questions, Home while it is on, coming back; the front page on a phone and a desktop.

## Decided (31 December 2026)

1. **Who can coach:** only the owner during the test week, then anyone a person accepts.
2. **Who liked it:** names for the person who trained, a number for everyone else.
3. **Saving a workout** doesn't tell its maker.
4. **The streak waits** while someone eases off.

5. **Like instead of Cheer**, because everybody knows it, **and comments** with likes and one level of replies.

Still open: the name and contact address for the terms (the owner's to give).

First drawings of all three boards were shown to the owner on 31 December. A detailed mockup follows per part, right before it is built. Friends: [friends-feed.html](../design/friends-feed.html), in the app's own sizes.

**Home, decided 31 December 2026:** the new suggestion in [home-compare.html](../design/home-compare.html), not the Home in that drawing, which was made for looks. Built on `next`:

- **Muscle picture:** stays. It says what today is faster than words. Small beside the name, as in the routine rows, it leaves room for the feed.
- **"How do you feel?":** Fresh and OK give the same weights, only Tired changes them. So no daily question: a quiet "Tired? Go lighter" that shows what changes and can be undone, and a line by itself when Health says you slept badly.
- The workout starts with the weights the card showed, however it is started. Once it is open there is nothing left to choose.
- "Half the sets" only inside a plan: without one there is no session to mark.
- Whether that is better in use is for the test week to say: do people find it when they are tired, and do they miss the question?
