-- Profile photo and banner online (docs/decisions/FRIENDS.md). Run after social-comments.sql. Safe to run again.
-- Files are private and named at random: no name says whose it is, and one only loads for its owner, for people
-- the owner exists for in Friends, and, while others can see it, for staff. The table (social.sql) says which file is in use.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- "<uuid>.jpg" to the uuid, anything else to null.
create or replace function public.media_id(p_name text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then left(p_name, 36)::uuid end;
$$;

create or replace function public.media_visible(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from profile_media m where m.name = media_id(p_name)
    and (social_viewer(auth.jwt() ->> 'sub', m.user_id) is not null or (social_on(m.user_id) and comments_staff())));
$$;

create or replace function public.media_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select comments_staff();
$$;

-- Room for the two in use and a few on their way; replaced ones are removed by the phone (media_set says which).
create or replace function public.media_room()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.jwt() ->> 'sub' is not null
    and (select count(*) from storage.objects where bucket_id = 'profile-media' and owner_id = auth.jwt() ->> 'sub') < 12;
$$;

drop policy if exists "profile_media_read" on storage.objects;
create policy "profile_media_read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-media' and (owner_id = (select auth.jwt() ->> 'sub')
    -- Someone else's only one at a time, by its name: no listing, and no link that outlives a block.
    or ((select storage.allow_only_operation('object.get_authenticated')) and public.media_visible(name))
    or ((select public.media_staff()) and public.media_visible(name))));
drop policy if exists "profile_media_add" on storage.objects;
create policy "profile_media_add" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-media' and public.media_id(name) is not null and public.media_room());
drop policy if exists "profile_media_remove" on storage.objects;
create policy "profile_media_remove" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-media' and (owner_id = (select auth.jwt() ->> 'sub') or ((select public.media_staff()) and public.media_visible(name))));

create or replace function public.media_mine()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.jwt() ->> 'sub' as id)
  select jsonb_build_object('avatar', social_photo(me.id), 'banner', social_photo(me.id, 'banner'),
    'known', coalesce((select jsonb_agg(kind) from profile_media where user_id = me.id), '[]'), 'on', social_on(me.id)) from me where me.id is not null;
$$;

-- Use an uploaded file as my photo or banner, or none (p_name null). Answers the files to remove now: the one this
-- replaces, and leftovers of uploads that never finished. Null: nothing changed.
create or replace function public.media_set(p_kind text, p_name uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := auth.jwt() ->> 'sub';
  v_old uuid;
begin
  if v_me is null or p_kind is null or p_kind not in ('avatar', 'banner') then return null; end if;
  perform pg_advisory_xact_lock(hashtext('media:' || v_me));
  select name into v_old from profile_media where user_id = v_me and kind = p_kind;
  if p_name is not null then
    if not exists (select 1 from storage.objects where bucket_id = 'profile-media' and name = p_name || '.jpg' and owner_id = v_me) then return null; end if;
    if exists (select 1 from profile_media where name = p_name and kind <> p_kind) then return null; end if;
  end if;
  insert into profile_media (user_id, kind, name) values (v_me, p_kind, p_name)
  on conflict (user_id, kind) do update set name = excluded.name, updated_at = now();
  return coalesce((select jsonb_agg(o.name) from storage.objects o
    where o.bucket_id = 'profile-media' and o.owner_id = v_me
      and (o.name = v_old || '.jpg' or o.created_at < now() - interval '10 minutes')
      and not exists (select 1 from profile_media m where m.name = media_id(o.name))), '[]');
end;
$$;

-- ---------- owner and staff ----------

create or replace function public.media_of(p_user text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when social_on(p_user) and comments_staff() then jsonb_build_object('avatar', social_photo(p_user), 'banner', social_photo(p_user, 'banner')) end;
$$;

-- The file itself is removed first, by the admin page (profile_media_remove). They are told: it is their photo.
create or replace function public.media_take_down(p_user text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not comments_staff() then return false; end if;
  update profile_media set name = null, updated_at = now() where user_id = p_user and kind = p_kind and name is not null;
  if found then
    perform inbox_notify(p_user, 'photo_removed', case p_kind when 'banner' then 'Your banner was removed' else 'Your profile photo was removed' end,
      'It breaks the rules. You can choose another one.');
  end if;
  return true;
end;
$$;

-- For the account purge, which removes the files before the rows.
create or replace function public.media_files(p_user text)
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select name from storage.objects where bucket_id = 'profile-media' and owner_id = p_user;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'media\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['media_id(text)', 'media_visible(text)', 'media_staff()', 'media_room()', 'media_mine()', 'media_set(text,uuid)',
    'media_of(text)', 'media_take_down(text,text)']::regprocedure[] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  grant execute on function public.media_files(text) to service_role;
end $$;

notify pgrst, 'reload schema';
