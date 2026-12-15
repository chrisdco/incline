-- Invitations (docs/decisions/PEOPLE.md). Invites themselves live in Clerk;
-- the profile id travels in the invitation's public metadata and becomes an
-- account_access row on the person's first request (_shared/edge/access.ts).
-- This only fills in the starting settings (parseStartingDefaults in
-- src/contracts/access/invites.ts). Safe to re-run: never overwrites an edit.
update public.access_profiles
   set defaults = '{"experience":"beginner","showRpe":false,"weeklyGoal":3}'::jsonb
 where name = 'Beginner friend' and defaults = '{}'::jsonb;
