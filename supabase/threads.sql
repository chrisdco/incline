-- Messages (docs/decisions/PEOPLE.md "Threads"; shapes in
-- src/contracts/people/threads.ts). A thread is one conversation with a
-- subject; messages are append-only text. Today every thread is `support`
-- (a person and Incline); coach threads reuse the same tables.
--
-- People never write these tables: they call thread_send(), which checks who
-- they are, limits the rate and is safe to retry (client-made ids). Replies
-- come from the `people` function through thread_reply(). Both put one note
-- in the other side's inbox.
-- Idempotent: safe to re-run. Run after inbox.sql, feedback-events.sql and
-- the account_access table.

create table if not exists public.threads (
  id uuid primary key,
  -- Who it is about and who opened it; account-purge deletes by this column.
  user_id text not null,
  type text not null default 'support' check (type in ('support')),
  topic text not null default 'question' check (topic in ('bug', 'idea', 'question')),
  -- What it was started from: { type, id, label } (a workout, exercise or plan).
  subject jsonb check (subject is null or pg_column_size(subject) <= 1024),
  -- App version, platform, screen, sync state. Never workout content.
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) <= 2048),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists threads_waiting_idx on public.threads (status, updated_at desc);
create index if not exists threads_user_idx on public.threads (user_id, updated_at desc);

create table if not exists public.thread_members (
  thread_id uuid not null references public.threads (id) on delete cascade,
  user_id text not null,
  joined_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index if not exists thread_members_user_idx on public.thread_members (user_id);

create table if not exists public.thread_messages (
  id uuid primary key,
  thread_id uuid not null references public.threads (id) on delete cascade,
  -- Order of arrival. Phone clocks can be wrong, so never sort by created_at.
  seq bigint generated always as identity,
  author_id text not null,
  from_team boolean not null default false,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index if not exists thread_messages_thread_idx on public.thread_messages (thread_id, seq);
create index if not exists thread_messages_author_idx on public.thread_messages (author_id, received_at desc);

alter table public.threads enable row level security;
alter table public.thread_members enable row level security;
alter table public.thread_messages enable row level security;

revoke all on public.threads, public.thread_members, public.thread_messages from anon, authenticated;
grant select on public.threads, public.thread_members to authenticated;
-- Not author_id: a reply is from Incline, not from a named staff account.
grant select (id, thread_id, seq, from_team, body, created_at) on public.thread_messages to authenticated;

drop policy if exists thread_members_read on public.thread_members;
create policy thread_members_read on public.thread_members for select to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'));
drop policy if exists threads_read on public.threads;
create policy threads_read on public.threads for select to authenticated
  using (exists (select 1 from public.thread_members m where m.thread_id = threads.id and m.user_id = (select auth.jwt() ->> 'sub')));
drop policy if exists thread_messages_read on public.thread_messages;
create policy thread_messages_read on public.thread_messages for select to authenticated
  using (exists (select 1 from public.thread_members m where m.thread_id = thread_messages.thread_id and m.user_id = (select auth.jwt() ->> 'sub')));

-- One message from a person, opening the thread when it is new. Internal:
-- the caller has already established who p_user is.
create or replace function public.thread_add(
  p_user text, p_thread uuid, p_id uuid, p_body text, p_at timestamptz, p_topic text, p_subject jsonb, p_context jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(p_body);
  v_name text;
  v_admin text;
begin
  -- A retry after a lost answer.
  if exists (select 1 from thread_messages where id = p_id) then
    if exists (select 1 from thread_messages where id = p_id and author_id = p_user and thread_id = p_thread) then return; end if;
    raise exception 'thread_add: id taken' using errcode = '22023';
  end if;
  if v_body is null or char_length(v_body) not between 1 and 2000 then
    raise exception 'thread_add: bad text' using errcode = '22023';
  end if;
  if (select count(*) from thread_messages where author_id = p_user and received_at > now() - interval '1 hour') >= 30 then
    raise exception 'thread_add: too many messages' using errcode = '54000';
  end if;

  if not exists (select 1 from threads where id = p_thread) then
    insert into threads (id, user_id, topic, subject, context)
    values (p_thread, p_user, case when p_topic in ('bug', 'idea', 'question') then p_topic else 'question' end, p_subject, coalesce(p_context, '{}'::jsonb))
    on conflict (id) do nothing;
    if exists (select 1 from threads where id = p_thread and user_id = p_user) then
      insert into thread_members (thread_id, user_id) values (p_thread, p_user) on conflict do nothing;
    end if;
  end if;
  if not exists (select 1 from thread_members where thread_id = p_thread and user_id = p_user) then
    raise exception 'thread_add: not a member' using errcode = '42501';
  end if;

  insert into thread_messages (id, thread_id, author_id, body, created_at)
  values (p_id, p_thread, p_user, v_body, least(coalesce(p_at, now()), now()));
  update threads set status = 'open', updated_at = now() where id = p_thread;

  -- One unread note per thread: three messages in a row are one thing to answer.
  select nullif(btrim(name), '') into v_name from profiles where user_id = p_user and deleted_at is null limit 1;
  for v_admin in select user_id from account_access where tier in ('owner', 'staff') and status = 'active'
      and not exists (select 1 from inbox_items i where i.user_id = account_access.user_id and i.kind = 'message_new'
                        and i.data ->> 'thread' = p_thread::text and i.read_at is null and i.deleted_at is null)
  loop
    perform inbox_notify(v_admin, 'message_new', 'Message from ' || left(coalesce(v_name, 'someone'), 60), left(v_body, 300),
      'admin_thread', jsonb_build_object('thread', p_thread), p_user, null);
  end loop;
end;
$$;

-- What the app and the web call, as the signed-in person.
create or replace function public.thread_send(
  p_thread uuid, p_id uuid, p_body text, p_at timestamptz default null, p_topic text default null,
  p_subject jsonb default null, p_context jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text := (select auth.jwt() ->> 'sub');
begin
  if v_user is null or v_user = '' then
    raise exception 'thread_send: not signed in' using errcode = '28000';
  end if;
  perform thread_add(v_user, p_thread, p_id, p_body, p_at, p_topic, p_subject, p_context);
end;
$$;

-- A reply from Incline (the `people` function, after its owner/staff check).
create or replace function public.thread_reply(p_thread uuid, p_id uuid, p_body text, p_author text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user text;
begin
  select user_id into v_user from threads where id = p_thread;
  if v_user is null then return false; end if;
  insert into thread_messages (id, thread_id, author_id, from_team, body, created_at)
  values (p_id, p_thread, p_author, true, btrim(p_body), now())
  on conflict (id) do nothing;
  if not found then
    return exists (select 1 from thread_messages where id = p_id and thread_id = p_thread and from_team);
  end if;
  update threads set status = 'answered', updated_at = now() where id = p_thread;
  perform inbox_notify(v_user, 'message_reply', 'Incline replied', left(btrim(p_body), 300),
    'thread', jsonb_build_object('thread', p_thread), null, 'message:' || p_id);
  return true;
end;
$$;

-- App versions from before messages still insert into `feedback`. Same inbox for the owner.
create or replace function public.feedback_to_thread()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform thread_add(new.user_id, new.id, new.id, new.message, new.created_at, new.kind, null,
    jsonb_strip_nulls(jsonb_build_object('screen', new.screen, 'app_version', new.app_version, 'platform', new.platform)));
  return new;
end;
$$;
drop trigger if exists feedback_to_thread on public.feedback;
create trigger feedback_to_thread after insert on public.feedback for each row execute function public.feedback_to_thread();

revoke all on function public.thread_add(text, uuid, uuid, text, timestamptz, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.thread_send(uuid, uuid, text, timestamptz, text, jsonb, jsonb) from public, anon;
revoke all on function public.thread_reply(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.feedback_to_thread() from public, anon, authenticated;
grant execute on function public.thread_send(uuid, uuid, text, timestamptz, text, jsonb, jsonb) to authenticated;
grant execute on function public.thread_reply(uuid, uuid, text, text) to service_role;
