import type { Invite, ProfileOption } from "../../../../src/contracts/access/invites";
import type { FeatureKey } from "../../../../src/contracts/access/features";
import type { Person } from "../../../../src/contracts/access/people";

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
  newFeedback: 0,
  editable: true,
};

export const DEMO_PEOPLE: { invites: Invite[]; profiles: ProfileOption[]; people: Person[]; switchedOff: FeatureKey[]; owner: boolean } = {
  owner: true,
  switchedOff: [],
  people: [
    { ...person, id: "user_demo", name: "Sam Rivera", email: "sam@example.com", tier: "owner", ownTier: "owner", profileId: null, aiWeek: 42, editable: false, joinedAt: Date.now() - 200 * DAY, lastActiveAt: Date.now() },
    { ...person, id: "user_demo2", name: "Robin Okafor", email: "robin@example.com", profileId: LIFTER, on: ["mcp"], aiWeek: 9, newFeedback: 1, joinedAt: Date.now() - 20 * DAY, lastActiveAt: Date.now() - DAY },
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
