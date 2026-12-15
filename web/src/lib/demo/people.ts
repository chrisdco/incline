import type { Invite, ProfileOption } from "../../../../src/contracts/access/invites";

/** Sample people for demo mode (flag.ts). Not real addresses. */
const LIFTER = "00000000-0000-4000-8000-000000000001";
const BEGINNER = "00000000-0000-4000-8000-000000000002";
const DAY = 86_400_000;
const profile = { tier: "friend", features_on: [], features_off: [] };

export const DEMO_PEOPLE: { invites: Invite[]; profiles: ProfileOption[] } = {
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
