-- Account-owned model connections and chat routing. Apply after hosted.sql.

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
