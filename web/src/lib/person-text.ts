import type { Person } from "../../../src/contracts/access/people";
import type { ProfileOption } from "../../../src/contracts/access/invites";

const ROLE: Record<Person["tier"], string> = { owner: "Owner", staff: "Staff", tester: "Tester", pro: "Pro", friend: "Friend", free: "Basic" };

export function personName(p: Person): string {
  return p.name ?? p.email ?? "No name";
}

/** Their profile's name, or what they are without one. */
export function roleOf(p: Person, profiles: ProfileOption[]): string {
  if (p.tier === "owner" || p.tier === "staff") return ROLE[p.tier];
  return profiles.find((x) => x.id === p.profileId)?.name ?? ROLE[p.tier];
}
