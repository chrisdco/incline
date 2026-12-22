# Spaces: one model for you, people you coach, and shared projects (proposed 2026-12-10)

Status: **proposed**. The owner wants coaching, friends and group work to
slot into the app rather than sit in a separate "coach mode", and wants
agents layered on clean, deterministic data. Builds on
[PEOPLE.md](./PEOPLE.md) (relationships, scopes, proposals, overlap rules)
and [PROFILE.md](./PROFILE.md) (visibility).

## 1. Layers

1. **Facts.** Phone SQLite is the source of truth, synced to the server
   mirror, plus an append-only **event log** (`logged`, `proposed`,
   `accepted`, `pr`, `plan_phase`, `message`). Events are what agents and
   timelines read. They're never derived again from screens.
2. **Contracts** (`src/contracts/`). Pure rules and derived facts:
   on-track, a daily progress score, recovery per muscle, `canSee`,
   `coachCan`. They're deterministic, tested, and answer the same way on
   every surface.
3. **Spaces.** "Who, about whom, allowed to do what":
   - `spaces` (id, kind `self` | `coaching` | `group` | `project`, title,
     goal, plan_id?, created_by);
   - `space_members` (space_id, user_id, role `owner` | `coach` |
     `member` | `subject`, scopes).

   Your own training is the implicit `self` space. A coaching link
   (PEOPLE.md §2) is a `coaching` space with two members. A "Squat 140
   crew" is a `group`. "Sam's comeback" is a `project`: a goal, a plan,
   people, a timeline and its own Ask thread.
4. **Surfaces and agents.** App, web, Ask, Claude (MCP) and a proactive
   coach agent all act *inside a space*, with its scopes. They read through
   contracts and write through proposals (PEOPLE.md §3). They're
   swappable, because none of them owns data or rules.

`relationships` stays the permission record. A space references it, so
blocking or ending a link (PEOPLE.md overlap table) also closes the space.

## 2. Moving between spaces (no separate mode)

- **Projects on Home:** "Your projects" cards, each with goal progress,
  people and the next thing.
- **Palette and Ask:** "Sam's week" or "draft next week for Sam" opens the
  right space. There's no mode to remember.
- **Lens chip:** any screen (Progress, a plan, an exercise) can switch to
  a person you coach. It's limited to their scopes; edits become
  proposals.
- **Not chosen (yet):** a workspace rail. It's the strongest "mode", but
  hardest for a beginner friend. Revisit when someone coaches more than a
  few people.

**Keep the other modes alive** (owner, 2026-12-10: combine C + D + B, but
don't close the door).
- Navigation goes through one `openSpace(spaceId, screen?)` entry, so a
  rail, tabs per space or something new can be added without touching
  screens.
- The rail (A) and any new idea ship first behind a feature key
  (ACCESS.md) for the owner and a few friends, and are compared on use:
  switches per week and time to reach a coached person.
- Offer a user choice only once two modes have each proven better for a
  different kind of person (for example a rail for people coaching
  several friends). Until then, one good default beats a setting nobody
  finds.
- Revisit this section when someone coaches more than three people, or
  when groups ship.

## 3. Friend instructions (in the gym loop)

- A coach **cue** shows as text under the exercise name in the session,
  for example "Chris: 2 s pause at the bottom, stop at RPE 8". It's text,
  never a box, like prev. It travels with the plan proposal, so it's there
  offline.
- **Note to coach** from the session: it lands in the coaching thread with
  the set attached (PEOPLE.md §4).
- The coach agent may draft cues and next-week changes. The coach approves
  them; they're never sent unseen.

## 4. Ideas from the owner's references

Pulso Q4 recap (x.com/nachomargulies/status/2130653304006889830): a
proactive AI coach over nutrition, sleep and activity, and a daily 0–100
progress score.

| Idea | Fit for Incline | Lands in |
|---|---|---|
| Daily progress score (0–100) | Yes, as a contract: plan adherence + key-lift trend + recovery + habits (steps). Shown in the plan, the project card and widgets; explained in plain words, never a black box | `plans-report` |
| Proactive coach | Yes: the coach agent runs on events (missed session, stall, PR) and writes inbox items or proposals. Rules decide *when*; the model only words it | after `coach-link` |
| Recovery by muscle | Yes: body map + sets per muscle already exist; add "ready / recovering" from recent volume | `recovery` (new) |
| Gyms with their equipment | Yes: per-gym equipment filters exercise swaps and plan building | `gyms` (new) |
| One timeline of logs | Partly: workouts, body, steps and sleep from Health Connect on one timeline per space | `timeline` (new) |
| Routine import from CSV/Excel | Already have import; check Excel | — |
| Bento-style release recap | Yes, for the changelog / What's new | web pass |
| Hydration / meals | Not now: off-focus for a strength log | — |

More references go in this table as the owner adds them.

### How it grows: one friend to many (proposed 2026-12-22)

From Repzy and Rivals ([REFERENCES.md](../design/REFERENCES.md)), tailored to
Incline. The same space, shown differently by size:

| Who | What they see | Compared by |
|---|---|---|
| One friend | A duo: two rows of days, this week, next shared session | Sessions done out of each person's own plan |
| 3 to about 10 | A crew: members with this week's ring, one shared goal, chat with workouts as cards | Share of own plan; the crew's total |
| Several groups | A list of groups with one line each ("4 of 6 trained today"); a workout is shared per group, off by default | Each group keeps its own goal |
| A creator or coach with many | A public page with one-way follow: plans to copy, updates; followers don't see each other | Nothing by default; opt-in challenges |

- Raw weight never ranks people; a beginner must be able to lead the week.
- A rest day in the plan counts as kept, not missed.
- Sharing stays as in PROFILE.md and PEOPLE.md: a bigger group never sees more
  than each person allowed.
- Order: duo and crew with `group` spaces, then several groups, then creators,
  who also need block, report and moderation at scale.

## 5. What could be its own tool (reuse across projects)

Extract only once a second project needs it. Until then, keep it as a
folder with a clean boundary.

| Piece | Reuse value | Form |
|---|---|---|
| Web checks: demo mode + catalogue + Lighthouse budgets | High: every web app needs it | Claude Code plugin (skill + templates) |
| Ways of working: AGENTS.md rules, verify-myself, perf guardrails, MCP-PRACTICE | High, and cheap to share | Claude Code plugin of skills |
| MCP server kit: output schemas, preview/apply, activity log with Undo, evals | High for any app with an MCP | npm package from `src/contracts/mcp` + the edge helpers |
| Contracts sync to Deno (`scripts/sync-contracts.mjs`) | Medium | Small CLI |
| Access / feature profiles contract | Medium | npm package |
| Offline SQLite outbox sync | High but costly to extract | Later, once stable |
| Tilt (mascot) | Brand-specific | Stays here |

## 6. Order (proposal)

1. `spaces-model`: tables + contract (`spaceScopes`, `coachCan`), `self`
   implicit. Coaching links create a space.
2. `projects-home`: project cards on Home (app + web), palette and Ask
   entry points.
3. `lens`: the lens chip on Progress, plan and exercise screens.
4. `coach-cues`: cues in plan payloads, shown in the session; note to
   coach.
5. `progress-score` (with `plans-report`), then the coach agent on events.

Owner to decide: the switching model (§2), whether `project` and `group`
ship together, and the progress-score inputs.
