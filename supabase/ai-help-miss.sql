-- Help misses (docs/decisions/AI-CHAT.md §3.7). Re-runnable.
--
-- A get_help call that matched nothing leaves one row: the question's words
-- (stop words out, at most 6 words / 60 chars) and the surface. No user id,
-- no other chat text. The owner reads the most-missed words to decide which
-- help entries to write next. Rows go after 90 days.
--
-- Read:  select * from public.ai_help_miss_summary(30);

create table if not exists public.ai_help_miss (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  surface text not null,
  words text not null check (char_length(words) between 1 and 60)
);
create index if not exists ai_help_miss_created_idx on public.ai_help_miss (created_at);

alter table public.ai_help_miss enable row level security;
revoke all on table public.ai_help_miss from public, anon, authenticated;
grant select, insert, delete on table public.ai_help_miss to service_role;

create or replace function public.ai_help_miss_summary(p_days integer default 30)
returns table (words text, misses bigint, surfaces text[], last_seen timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.ai_help_miss where created_at < now() - interval '90 days';
  return query
    select m.words, count(*), array_agg(distinct m.surface), max(m.created_at)
      from public.ai_help_miss m
     where m.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)))
     group by m.words
     order by 2 desc, 4 desc
     limit 50;
end;
$$;

revoke all on function public.ai_help_miss_summary(integer) from public, anon, authenticated;
grant execute on function public.ai_help_miss_summary(integer) to service_role;
