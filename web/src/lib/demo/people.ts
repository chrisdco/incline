import type { Invite, ProfileOption } from "../../../../src/contracts/access/invites";
import type { FeatureKey } from "../../../../src/contracts/access/features";
import type { Person } from "../../../../src/contracts/access/people";
import type { CoachedPerson, CoachTraining, CoachView } from "../../../../src/contracts/people/coach";
import type { CoachRoutine, CoachRoutineItem, SentSuggestion } from "../../../../src/contracts/people/suggestions";
import type { AdminThreadPage } from "../../../../src/contracts/people/threads";

/** Sample people for demo mode (flag.ts). Not real addresses. */
const LIFTER = "00000000-0000-4000-8000-000000000001";
const BEGINNER = "00000000-0000-4000-8000-000000000002";
const DAY = 86_400_000;
const profile = { tier: "friend", features_on: [], features_off: [] };

const person: Omit<Person, "id" | "name" | "email" | "joinedAt" | "lastActiveAt"> = {
  tier: "friend",
  ownTier: "free",
  status: "active",
  profileId: BEGINNER,
  on: [],
  off: [],
  features: ["ai.ask", "ai.narrate"],
  aiWeek: 0,
  waiting: 0,
  coaching: null,
  editable: true,
};

export const DEMO_PEOPLE: { invites: Invite[]; profiles: ProfileOption[]; people: Person[]; switchedOff: FeatureKey[]; owner: boolean; me: string } = {
  me: "user_demo",
  owner: true,
  switchedOff: [],
  people: [
    { ...person, id: "user_demo", name: "Sam Rivera", email: "sam@example.com", tier: "owner", ownTier: "owner", profileId: null, aiWeek: 42, editable: false, joinedAt: Date.now() - 200 * DAY, lastActiveAt: Date.now() },
    { ...person, id: "user_demo2", name: "Robin Okafor", email: "robin@example.com", profileId: LIFTER, on: ["mcp"], aiWeek: 9, waiting: 1, coaching: { id: "c0000000-0000-4000-8000-000000000301", status: "active", scopes: ["view_training", "view_friction"] }, joinedAt: Date.now() - 20 * DAY, lastActiveAt: Date.now() - DAY },
    { ...person, id: "user_demo3", name: null, email: "kim@example.com", status: "suspended", features: [], joinedAt: Date.now() - 50 * DAY, lastActiveAt: null },
  ],
  profiles: [
    { ...profile, id: BEGINNER, name: "Beginner friend", note: "New to lifting" },
    { ...profile, id: LIFTER, name: "Lifter friend", note: "Knows their way around a gym" },
  ],
  invites: [
    { id: "inv_demo1", email: "alex@example.com", status: "pending", profileId: BEGINNER, createdAt: Date.now() - 2 * DAY, url: "https://example.com/join" },
    { id: "inv_demo2", email: "a.much.longer.address.than.usual@example.com", status: "accepted", profileId: LIFTER, createdAt: Date.now() - 6 * DAY, url: null },
    { id: "inv_demo3", email: "jo@example.com", status: "expired", profileId: LIFTER, createdAt: Date.now() - 40 * DAY, url: null },
  ],
};

const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const TRAINING: CoachTraining = {
    week: 2,
    streakWeeks: 5,
    lastTrained: ago(1),
    lastSynced: ago(0),
    plan: { name: "Push pull legs", week: 3, weeks: 8, weekDone: 2, weekScheduled: 4, finished: false },
    stalled: [{ exercise: "Overhead press", sessions: 4, best: "40 kg x 6", why: "No progress for 4 sessions in a row." }],
    workouts: [
      { id: "w1", name: "Push day", date: ago(1), minutes: 58, sets: 17 },
      { id: "w2", name: "Pull day", date: ago(3), minutes: 52, sets: 15 },
      { id: "w3", name: "Leg day", date: ago(6), minutes: 61, sets: 16 },
    ],
};
const coached = (n: number, person: string, name: string, p: Partial<CoachView>): CoachView => ({
  id: `c0000000-0000-4000-8000-00000000030${n}`, person, name, status: "active", scopes: ["view_training"], since: ago(19), training: TRAINING, friction: null, routines: null, sent: [], ...p,
});
const PUSH = "e0000000-0000-4000-8000-000000000002";
const PULL = "e0000000-0000-4000-8000-000000000001";
const ROUTINES: CoachRoutineItem[] = [
  { id: PULL, name: "Pull day", exercises: ["Barbell row", "Lat pulldown", "Cable row", "Biceps curl"] },
  { id: PUSH, name: "Push day", exercises: ["Overhead press", "Bench press", "Triceps pushdown"] },
];
const sentOne = (n: number, title: string, p: Partial<SentSuggestion>): SentSuggestion => ({ id: `e0000000-0000-4000-8000-00000000010${n}`, title, total: 1, taken: 0, status: "open", seen: false, at: ago(1), ...p });
const SENT = [sentOne(1, "Pull day", { total: 3 }), sentOne(2, "Leg day", { total: 2, taken: 1, status: "part", seen: true, at: ago(9) }), sentOne(3, "Push day", { status: "kept", seen: true, at: ago(17) })];
const line = (n: number, name: string, sets: number, repsMin: number, repsMax: number, last: { kg: number; reps: number }): CoachRoutine["rows"][number] => ({
  id: `e0000000-0000-4000-8000-00000000020${n}`, ref: `catalog:demo-${n}`, name, make: null, sets, repsMin, repsMax, restSeconds: 90, warmupSets: 0, notes: "", kg: null, superset: null, muscle: "back", last,
});
export const demoRoutine = (id: string): CoachRoutine | null => {
  const found = ROUTINES.find((r) => r.id === id);
  const pull = [line(1, "Barbell row", 4, 6, 10, { kg: 62.5, reps: 6 }), line(2, "Lat pulldown", 4, 8, 12, { kg: 55, reps: 10 }), line(3, "Cable row", 3, 10, 12, { kg: 50, reps: 11 }), line(4, "Biceps curl", 3, 8, 12, { kg: 14, reps: 10 })];
  const push = [line(5, "Overhead press", 3, 6, 8, { kg: 40, reps: 6 }), line(6, "Bench press", 4, 6, 8, { kg: 72.5, reps: 7 }), line(7, "Triceps pushdown", 3, 10, 15, { kg: 25, reps: 12 })];
  return found ? { id, name: found.name, person: "Robin Okafor", unit: "metric", waiting: id === PULL, rows: id === PULL ? pull : push } : null;
};

/** Someone stuck, someone quiet whose phone hasn't synced, someone sharing nothing, and one still to answer. */
export const demoCoached = (): (CoachedPerson & CoachView)[] => [
  coached(1, "user_demo2", "Robin Okafor", { scopes: ["view_training", "view_friction", "edit_plans", "message"], friction: { searches: [{ query: "landmine press", times: 2 }], discarded: 1 }, routines: ROUTINES, sent: SENT }),
  coached(2, "user_demo5", "Ana Lopes", { since: ago(28), training: { ...TRAINING, stalled: [], week: 0, streakWeeks: 0, lastTrained: ago(16), lastSynced: ago(9), plan: null, workouts: [{ id: "w4", name: "Full body", date: ago(16), minutes: 45, sets: 12 }] } }),
  coached(3, "user_demo6", "Leo Brandt", { since: ago(41), scopes: ["message"], training: null }),
  coached(4, "user_demo7", "Kim Vos", { status: "pending", scopes: [], since: ago(3), training: null }),
];

const THREAD = { user_id: "user_demo2", name: "Robin Okafor", created_at: new Date(Date.now() - 3 * DAY).toISOString() };
const said = (thread_id: string, seq: number, from_team: boolean, body: string, days: number) => ({
  id: `${thread_id}-${seq}`,
  thread_id,
  seq,
  from_team,
  body,
  created_at: new Date(Date.now() - days * DAY).toISOString(),
});
const WAITING = "c0000000-0000-4000-8000-000000000101";
const ANSWERED = "c0000000-0000-4000-8000-000000000202";

export const DEMO_ADMIN_THREADS: AdminThreadPage[] = [
  {
    thread: {
      ...THREAD,
      id: WAITING,
      topic: "bug",
      subject: { type: "exercise", id: "catalog:seed:1", label: "Bench press" },
      status: "open",
      updated_at: new Date(Date.now() - DAY).toISOString(),
      context: { app_version: "1.0.0", platform: "android 36", screen: "/exercise/1", last_sync: "2026-12-15T18:20:00.000Z" },
    },
    messages: [said(WAITING, 1, false, "The chart shows 60 kg but I lifted 62.5 kg.\nIt was right last week.", 1)],
  },
  {
    thread: { ...THREAD, id: ANSWERED, topic: "idea", subject: null, status: "answered", updated_at: new Date(Date.now() - 2 * DAY).toISOString(), context: { platform: "web" } },
    messages: [said(ANSWERED, 1, false, "Could the plan page show the month?", 3), said(ANSWERED, 2, true, "Good idea, it's on the list.", 2)],
  },
];
