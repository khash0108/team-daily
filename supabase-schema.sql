-- Team Daily database setup (no-login version: anyone with the link can use it).
-- In Supabase: SQL Editor > New query, paste this whole file, click Run.
-- WARNING: running this resets the app's tables (tasks, logs, routine, members).

-- ------------------------------------------------------------ remove the old login-based version
drop trigger if exists on_auth_user_created on auth.users;
drop table if exists public.logs, public.routine_checks, public.routines, public.tasks, public.profiles, public.members cascade;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.protect_profile() cascade;
drop function if exists public.is_admin() cascade;
drop function if exists public.is_approved() cascade;
drop function if exists public.touch_task() cascade;

-- ------------------------------------------------------------ tables
create table public.members (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id bigint generated always as identity primary key,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  assignee_id bigint references public.members(id) on delete set null,
  created_by bigint references public.members(id) on delete set null,
  due_date date,
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.routines (
  id bigint generated always as identity primary key,
  title text not null check (length(trim(title)) > 0),
  time_of_day text not null default '',
  member_id bigint references public.members(id) on delete cascade,  -- null = everyone
  weekdays_only boolean not null default true,
  active boolean not null default true
);

create table public.routine_checks (
  routine_id bigint not null references public.routines(id) on delete cascade,
  member_id bigint not null references public.members(id) on delete cascade,
  day date not null,
  checked_at timestamptz not null default now(),
  primary key (routine_id, member_id, day)
);

create table public.logs (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  day date not null,
  content text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);
create index logs_day_idx on public.logs (day);

create or replace function public.touch_task() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger touch_task before update on public.tasks
  for each row execute function public.touch_task();

-- ------------------------------------------------------------ access: anyone with the link
do $$
declare t text;
begin
  foreach t in array array['members', 'tasks', 'routines', 'routine_checks', 'logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "team access" on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
grant usage on schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
