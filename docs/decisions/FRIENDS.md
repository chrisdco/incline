# Friends: how it all connects

Decided 30 December 2026. The screens are in [friends.html](../design/friends.html).
This page is the map. Other pages keep their detail and link here:
[PEOPLE](PEOPLE.md) (coaching, overlaps), [PROFILE](PROFILE.md) (sections, usernames), [INBOX](INBOX.md), [SPACES](SPACES.md) (proposed).

## One question, one answer

Every surface asks the server the same thing: **what is this person to me?**

| Answer | When | Sees |
|---|---|---|
| nobody | either has Friends off, is leaving, or blocked the other | nothing, same words as "no such person" |
| signed in | Friends on for both | the header; on a public account also what is set to Everyone |
| follower | their follow was accepted | also what is set to Followers |
| self | it is me | everything |
| coach | a separate yes, with its own scopes | only those scopes; following adds nothing to it, and it adds nothing to following |

- Words, states and limits: `src/contracts/social/people.ts`. Who sees what: `canSee` in `visibility.ts`. Coaches: `coachCan` in `people/coach.ts`.
- The server decides: `social_viewer()` and `social_can_see()` in `supabase/social.sql`. Its test holds the whole `canSee` table, and `social-people.test.ts` checks that both are the same.
- Which workouts: `social_logs()` alone decides, for the profile, the count, the feed and one workout. A workout can have its own choice (`workout_logs.audience`); empty follows Privacy, and a private account still caps it.
- **A new surface (feed, likes, comments, copying, groups, Ask, MCP) calls these two. It never reads someone else's rows itself.**

## What each thing does to the others

| When | Following | Coaching | Inbox | Workouts |
|---|---|---|---|---|
| Ask, private account | waits | – | they get a note, once a day per person | nothing yet |
| Follow, public account | at once | – | they get a note | what is set to Everyone or Followers |
| Yes | one way; following back is its own step | – | the asker gets a note | from the day Friends was turned on, older ones by choice |
| No | the asker keeps seeing "Requested"; asking again is quiet for 7 days | – | the note goes, nobody is told | – |
| Unfollow, or remove a follower | ends | stays | nobody is told | gone at once |
| Block | ends both ways | ends, and cannot start | notes between the two go | gone both ways, likes and comments under each other's workouts too; elsewhere neither sees the other's comments; unblocking restores nothing |
| Like | – | – | one note per workout, kept up to date; unread again at most once an hour | the person who trained sees names, others the number |
| Comment | – | – | one note per writer and workout, one more for a reply; the words leave the note when the comment is deleted | whoever sees the workout reads and writes. Delete your own, and anyone's under your workout. Off per workout or for all: hidden, not deleted. Reports keep the words and show on the person's page in admin |
| Save a workout as a routine | – | – | nobody is told | the copy is theirs: exercises, sets, reps and rest, never weights, notes or effort. It keeps the workout's id; the name shows only to someone who may see that workout at that moment, so it goes with a block, a deleted or hidden workout, or Friends off. A copy of a copy names the first maker under the same rule, else the one it was saved from |
| Private to public | everyone waiting is let in | – | their notes go | – |
| Public to private | followers stay | – | – | followers only |
| Friends off | hidden, kept for later | stays | – | hidden from everyone |
| Account deleted | goes, both ways | goes | goes | go |
| Report | nothing changes | – | the owner gets a note | – |

**Profile photo and banner** go with the name: whoever finds someone sees them, blocked people and everyone else don't. The files are private with random names (`supabase/social-media.sql`), cropped and written anew on the phone, so place and time stay there. A phone sends only the last pick and keeps showing its own until then. A photo from before this stays on the phone until its owner shows it, if Friends was already on. The owner of Incline can take one down on the person's page in admin: the file goes, that person is told, and no phone puts it back.

Never shared here, whatever the settings: notes, workout and progress photos, gym, effort, body weight, measurements.

## Why this way

- **Off until turned on.** Like Strava's per-activity audience and Instagram's private accounts, but private is the default.
- **Nobody is told about a no, a removal or a block.** So follows are not in `relationships`, which both sides can read; no client reads these tables at all.
- **Report and block came with the first version.** Both app stores ask for it once people see each other's content.
- **Accounts are named by username** between people, never by account id.

## Not yet

Friends' workouts, likes and comments on the website, copying a routine, Focus mode, messages between friends.
Coaching gets its own pass: walked with two accounts, then plan proposals.
