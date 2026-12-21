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
EOSQL
