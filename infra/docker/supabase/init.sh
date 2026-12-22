#!/bin/bash
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
do \$\$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticator') then
    create role authenticator login password '${POSTGRES_PASSWORD}' noinherit;
  else
    alter role authenticator with login password '${POSTGRES_PASSWORD}';
  end if;
  if not exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin login password '${POSTGRES_PASSWORD}' createrole;
  else
    alter role supabase_auth_admin with login password '${POSTGRES_PASSWORD}';
  end if;
end
\$\$;

grant anon to authenticator;
grant authenticated to authenticator;
grant service_role to authenticator;

create schema if not exists auth authorization supabase_auth_admin;
alter schema auth owner to supabase_auth_admin;
grant usage, create on schema auth to supabase_auth_admin;
grant all on schema auth to supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth;
grant connect on database postgres to supabase_auth_admin, authenticator;
grant usage on schema public to anon, authenticated, service_role;

set role supabase_auth_admin;
create or replace function auth.uid() returns uuid
language sql stable
as \$\$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
\$\$;
reset role;

create table if not exists public.profiles (
  user_id uuid primary key,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.client_settings (
  user_id uuid primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.client_preferences (
  user_id uuid primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.linked_environments (
  user_id uuid not null,
  environment_id text not null,
  label text,
  endpoint text,
  updated_at timestamptz not null default now(),
  primary key (user_id, environment_id)
);

create table if not exists public.cloud_projects (
  user_id uuid not null,
  project_id text not null,
  title text not null,
  storage text not null,
  workspace_root text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create table if not exists public.cloud_vm_sessions (
  user_id uuid not null,
  session_id text not null,
  repository text not null,
  state text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

create table if not exists public.billing_accounts (
  user_id uuid primary key,
  plan text not null default 'free',
  stripe_customer_id text,
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_meters (
  user_id uuid not null,
  meter text not null,
  used bigint not null default 0,
  period_start timestamptz not null default now(),
  primary key (user_id, meter, period_start)
);

alter table public.profiles enable row level security;
alter table public.client_settings enable row level security;
alter table public.client_preferences enable row level security;
alter table public.linked_environments enable row level security;
alter table public.cloud_projects enable row level security;
alter table public.cloud_vm_sessions enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.usage_meters enable row level security;

drop policy if exists profiles_own on public.profiles;
drop policy if exists client_settings_own on public.client_settings;
drop policy if exists client_preferences_own on public.client_preferences;
drop policy if exists linked_environments_own on public.linked_environments;
drop policy if exists cloud_projects_own on public.cloud_projects;
drop policy if exists cloud_vm_sessions_own on public.cloud_vm_sessions;
drop policy if exists billing_accounts_own on public.billing_accounts;
drop policy if exists usage_meters_own on public.usage_meters;

create policy profiles_own on public.profiles for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy client_settings_own on public.client_settings for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy client_preferences_own on public.client_preferences for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy linked_environments_own on public.linked_environments for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy cloud_projects_own on public.cloud_projects for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy cloud_vm_sessions_own on public.cloud_vm_sessions for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy billing_accounts_own on public.billing_accounts for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy usage_meters_own on public.usage_meters for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.client_settings to authenticated;
grant select, insert, update, delete on public.client_preferences to authenticated;
grant select, insert, update, delete on public.linked_environments to authenticated;
grant select, insert, update, delete on public.cloud_projects to authenticated;
grant select, insert, update, delete on public.cloud_vm_sessions to authenticated;
grant select, insert, update, delete on public.billing_accounts to authenticated;
grant select, insert, update, delete on public.usage_meters to authenticated;

create table if not exists public.live_environments (
  user_id uuid not null,
  environment_id text not null,
  label text,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, environment_id)
);

create table if not exists public.live_shells (
  user_id uuid not null,
  environment_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, environment_id)
);

create table if not exists public.live_threads (
  user_id uuid not null,
  environment_id text not null,
  thread_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, environment_id, thread_id)
);

create table if not exists public.live_commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  environment_id text not null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists live_commands_pending_idx
  on public.live_commands (user_id, environment_id, status, created_at);

alter table public.live_environments enable row level security;
alter table public.live_shells enable row level security;
alter table public.live_threads enable row level security;
alter table public.live_commands enable row level security;

drop policy if exists live_environments_own on public.live_environments;
drop policy if exists live_shells_own on public.live_shells;
drop policy if exists live_threads_own on public.live_threads;
drop policy if exists live_commands_own on public.live_commands;

create policy live_environments_own on public.live_environments for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy live_shells_own on public.live_shells for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy live_threads_own on public.live_threads for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy live_commands_own on public.live_commands for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.live_environments to authenticated;
grant select, insert, update, delete on public.live_shells to authenticated;
grant select, insert, update, delete on public.live_threads to authenticated;
grant select, insert, update, delete on public.live_commands to authenticated;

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

create policy sync_threads_own on public.sync_threads for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy sync_messages_own on public.sync_messages for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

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
create policy account_model_connections_own on public.account_model_connections for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.account_model_connections to authenticated;
grant select, insert, update, delete on public.account_model_connections to service_role;
revoke all on public.account_model_connections from anon;
alter table public.account_model_connections replica identity full;
EOSQL
