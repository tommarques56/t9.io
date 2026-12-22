-- Hosted Supabase schema for T9 accounts and live sync.
-- Apply this file in the SQL Editor of the managed project.
-- Auth users live in auth.users. OAuth tokens stay off these tables.
-- The user's computer is not a sync server.

create table if not exists public.profiles (
  user_id uuid primary key default auth.uid(),
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.client_settings (
  user_id uuid primary key default auth.uid(),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.client_preferences (
  user_id uuid primary key default auth.uid(),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.linked_environments (
  user_id uuid not null default auth.uid(),
  environment_id text not null,
  label text,
  endpoint text,
  updated_at timestamptz not null default now(),
  primary key (user_id, environment_id)
);

create table if not exists public.cloud_projects (
  user_id uuid not null default auth.uid(),
  project_id text not null,
  title text not null,
  storage text not null,
  workspace_root text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create table if not exists public.cloud_vm_sessions (
  user_id uuid not null default auth.uid(),
  session_id text not null,
  repository text not null,
  state text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

create table if not exists public.billing_accounts (
  user_id uuid primary key default auth.uid(),
  plan text not null default 'free',
  stripe_customer_id text,
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_meters (
  user_id uuid not null default auth.uid(),
  meter text not null,
  used bigint not null default 0,
  period_start timestamptz not null default now(),
  primary key (user_id, meter, period_start)
);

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

alter table public.profiles enable row level security;
alter table public.client_settings enable row level security;
alter table public.client_preferences enable row level security;
alter table public.linked_environments enable row level security;
alter table public.cloud_projects enable row level security;
alter table public.cloud_vm_sessions enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.usage_meters enable row level security;
alter table public.sync_threads enable row level security;
alter table public.sync_messages enable row level security;

drop policy if exists profiles_own on public.profiles;
drop policy if exists client_settings_own on public.client_settings;
drop policy if exists client_preferences_own on public.client_preferences;
drop policy if exists linked_environments_own on public.linked_environments;
drop policy if exists cloud_projects_own on public.cloud_projects;
drop policy if exists cloud_vm_sessions_own on public.cloud_vm_sessions;
drop policy if exists billing_accounts_own on public.billing_accounts;
drop policy if exists usage_meters_own on public.usage_meters;
drop policy if exists sync_threads_own on public.sync_threads;
drop policy if exists sync_messages_own on public.sync_messages;

create policy profiles_own on public.profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy client_settings_own on public.client_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy client_preferences_own on public.client_preferences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy linked_environments_own on public.linked_environments
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy cloud_projects_own on public.cloud_projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy cloud_vm_sessions_own on public.cloud_vm_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy billing_accounts_own on public.billing_accounts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy usage_meters_own on public.usage_meters
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy sync_threads_own on public.sync_threads
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy sync_messages_own on public.sync_messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.client_settings to authenticated;
grant select, insert, update, delete on public.client_preferences to authenticated;
grant select, insert, update, delete on public.linked_environments to authenticated;
grant select, insert, update, delete on public.cloud_projects to authenticated;
grant select, insert, update, delete on public.cloud_vm_sessions to authenticated;
grant select, insert, update, delete on public.billing_accounts to authenticated;
grant select, insert, update, delete on public.usage_meters to authenticated;
grant select, insert, update, delete on public.sync_threads to authenticated;
grant select, insert, update, delete on public.sync_messages to authenticated;

grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.client_settings to service_role;
grant select, insert, update, delete on public.client_preferences to service_role;
grant select, insert, update, delete on public.linked_environments to service_role;
grant select, insert, update, delete on public.cloud_projects to service_role;
grant select, insert, update, delete on public.cloud_vm_sessions to service_role;
grant select, insert, update, delete on public.billing_accounts to service_role;
grant select, insert, update, delete on public.usage_meters to service_role;
grant select, insert, update, delete on public.sync_threads to service_role;
grant select, insert, update, delete on public.sync_messages to service_role;

revoke all on public.profiles from anon;
revoke all on public.client_settings from anon;
revoke all on public.client_preferences from anon;
revoke all on public.linked_environments from anon;
revoke all on public.cloud_projects from anon;
revoke all on public.cloud_vm_sessions from anon;
revoke all on public.billing_accounts from anon;
revoke all on public.usage_meters from anon;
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

alter table public.sync_threads add column if not exists connection_id text;
alter table public.sync_threads add column if not exists model_id text;

create table if not exists public.account_model_connections (
  user_id uuid not null default auth.uid(),
  connection_id text not null,
  kind text not null,
  api text not null,
  label text not null,
  base_url text not null default '',
  api_key text not null default '',
  models jsonb not null default '[]'::jsonb,
  selected_model_id text,
  updated_at timestamptz not null default now(),
  primary key (user_id, connection_id)
);

alter table public.account_model_connections enable row level security;
drop policy if exists account_model_connections_own on public.account_model_connections;
create policy account_model_connections_own on public.account_model_connections
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.account_model_connections to authenticated;
grant select, insert, update, delete on public.account_model_connections to service_role;
revoke all on public.account_model_connections from anon;
alter table public.account_model_connections replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.account_model_connections;
  exception
    when duplicate_object then null;
  end;
end $$;
