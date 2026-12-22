-- Account live sync. Supabase is the source of truth for threads and messages.
-- Clients read and write these tables directly. The user's computer is not a sync server.
-- OAuth tokens stay off these tables.

create table if not exists public.sync_threads (
  user_id uuid not null default auth.uid(),
  thread_id text not null,
  project_id text not null default 'cloud',
  title text not null,
  status text not null default 'idle',
  preview text,
  connection_id text,
  model_id text,
  updated_at timestamptz not null default now(),
  primary key (user_id, thread_id)
);

create table if not exists public.sync_messages (
  user_id uuid not null default auth.uid(),
  message_id text not null,
  thread_id text not null,
  role text not null,
  text text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create index if not exists sync_messages_thread_idx
  on public.sync_messages (user_id, thread_id, created_at);

alter table public.sync_threads enable row level security;
alter table public.sync_messages enable row level security;

drop policy if exists sync_threads_own on public.sync_threads;
drop policy if exists sync_messages_own on public.sync_messages;

create policy sync_threads_own on public.sync_threads
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy sync_messages_own on public.sync_messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.sync_threads to authenticated;
grant select, insert, update, delete on public.sync_messages to authenticated;
grant select, insert, update, delete on public.sync_threads to service_role;
grant select, insert, update, delete on public.sync_messages to service_role;
revoke all on public.sync_threads from anon;
revoke all on public.sync_messages from anon;

alter table public.sync_threads replica identity full;
alter table public.sync_messages replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  begin
    alter publication supabase_realtime add table public.sync_threads;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.sync_messages;
  exception
    when duplicate_object then null;
  end;
end $$;
