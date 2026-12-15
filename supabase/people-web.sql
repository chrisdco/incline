-- People page (docs/decisions/PEOPLE.md §5). The "off for everyone" switches
-- are ai_flags rows keyed `feature:<key>` (ACCESS.md), which the original
-- check refused. Safe to re-run.
alter table public.ai_flags drop constraint if exists ai_flags_key_check;
alter table public.ai_flags add constraint ai_flags_key_check check (key ~ '^(task|actor|feature):[a-z0-9._:*-]{1,96}$');
