-- Team Daily database setup.
-- In Supabase: open your project > SQL Editor > New query, paste this whole file, click Run.
-- Safe to run again.

-- ============================================================ tables
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text,
  is_admin boolean not null default false,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id bigint generated always as identity primary key,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  due_date date,
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id, status);

create table if not exists public.routines (
  id bigint generated always as identity primary key,
  title text not null check (length(trim(title)) > 0),
  time_of_day text not null default '',
  user_id uuid references public.profiles(id) on delete cascade,  -- null = everyone
  weekdays_only boolean not null default true,
  active boolean not null default true
);

create table if not exists public.routine_checks (
  routine_id bigint not null references public.routines(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null,
  checked_at timestamptz not null default now(),
  primary key (routine_id, user_id, day)
);

create table if not exists public.logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day date not null,
  content text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists logs_day_idx on public.logs (day);

-- ============================================================ helpers
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and is_admin from public.profiles where id = auth.uid()), false)
$$;

-- New sign-up gets a profile. The very first person becomes the approved admin;
-- everyone after that waits for an admin to approve them.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, display_name, email, is_admin, approved)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    first_user,
    first_user
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- Members may change their own name, but only admins may change roles or approval.
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.is_admin := old.is_admin;
    new.approved := old.approved;
  end if;
  new.id := old.id;
  new.email := old.email;
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile
  before update on public.profiles for each row execute function public.protect_profile();

create or replace function public.touch_task() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.created_by := old.created_by;
  return new;
end $$;

drop trigger if exists touch_task on public.tasks;
create trigger touch_task
  before update on public.tasks for each row execute function public.touch_task();

-- ============================================================ row level security
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.routines enable row level security;
alter table public.routine_checks enable row level security;
alter table public.logs enable row level security;

-- profiles
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_approved());
drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles delete" on public.profiles;
create policy "profiles delete" on public.profiles for delete to authenticated
  using (public.is_admin() and id <> auth.uid());

-- tasks: everyone on the team sees and adds; assignee, creator or admin can change/delete
drop policy if exists "tasks read" on public.tasks;
create policy "tasks read" on public.tasks for select to authenticated
  using (public.is_approved());
drop policy if exists "tasks insert" on public.tasks;
create policy "tasks insert" on public.tasks for insert to authenticated
  with check (public.is_approved() and created_by = auth.uid());
drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update to authenticated
  using (public.is_approved() and (public.is_admin() or auth.uid() = assignee_id or auth.uid() = created_by))
  with check (public.is_approved());
drop policy if exists "tasks delete" on public.tasks;
create policy "tasks delete" on public.tasks for delete to authenticated
  using (public.is_approved() and (public.is_admin() or auth.uid() = assignee_id or auth.uid() = created_by));

-- routines: everyone reads, admins manage
drop policy if exists "routines read" on public.routines;
create policy "routines read" on public.routines for select to authenticated
  using (public.is_approved());
drop policy if exists "routines insert" on public.routines;
create policy "routines insert" on public.routines for insert to authenticated
  with check (public.is_admin());
drop policy if exists "routines update" on public.routines;
create policy "routines update" on public.routines for update to authenticated
  using (public.is_admin());
drop policy if exists "routines delete" on public.routines;
create policy "routines delete" on public.routines for delete to authenticated
  using (public.is_admin());

-- routine checks: everyone sees team progress, each person ticks only their own
drop policy if exists "checks read" on public.routine_checks;
create policy "checks read" on public.routine_checks for select to authenticated
  using (public.is_approved());
drop policy if exists "checks insert" on public.routine_checks;
create policy "checks insert" on public.routine_checks for insert to authenticated
  with check (public.is_approved() and user_id = auth.uid());
drop policy if exists "checks delete" on public.routine_checks;
create policy "checks delete" on public.routine_checks for delete to authenticated
  using (user_id = auth.uid());

-- work logs: everyone reads, each person writes their own, admins can delete
drop policy if exists "logs read" on public.logs;
create policy "logs read" on public.logs for select to authenticated
  using (public.is_approved());
drop policy if exists "logs insert" on public.logs;
create policy "logs insert" on public.logs for insert to authenticated
  with check (public.is_approved() and user_id = auth.uid());
drop policy if exists "logs update" on public.logs;
create policy "logs update" on public.logs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "logs delete" on public.logs;
create policy "logs delete" on public.logs for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ============================================================ API access
-- Logged-in users may use these tables through the website; the row level
-- security rules above still decide exactly which rows. Visitors who are not
-- logged in (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.tasks, public.routines,
  public.routine_checks, public.logs to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_approved(), public.is_admin() to authenticated;
revoke all on public.profiles, public.tasks, public.routines, public.routine_checks, public.logs from anon;

-- ============================================================ live updates
do $$
declare t text;
begin
  foreach t in array array['profiles', 'tasks', 'routines', 'routine_checks', 'logs'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
