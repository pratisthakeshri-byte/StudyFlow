-- ============================================================================
-- StudyFlow — Supabase PostgreSQL Schema & Row Level Security (RLS) Policies
-- Run this script in your Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles (linked 1:1 with auth.users, supports Email & Google OAuth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null default '',
  avatar_url text default '',
  major text default '',
  theme text not null default 'light',
  accent_color text default '',
  preferences jsonb not null default '{"inAppAlerts":true,"urgent24h":true,"browserNotifications":false,"sidebarCollapsed":false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Trigger to auto-create/update profile on Sign Up or Google OAuth without duplicates
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture', '')
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
    avatar_url = coalesce(nullif(public.profiles.avatar_url, ''), excluded.avatar_url),
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Assignments
create table if not exists public.assignments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject text not null,
  description text default '',
  deadline timestamptz not null,
  priority text not null check (priority in ('Low', 'Medium', 'High')),
  status text not null check (status in ('Pending', 'In Progress', 'Completed')),
  subtasks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_assignments_user_deadline on public.assignments(user_id, deadline);
alter table public.assignments enable row level security;

create policy "Users manage own assignments"
  on public.assignments for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Study Plans
create table if not exists public.study_plans (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  assignment_id text,
  date_key text not null,
  title text not null,
  subject text default '',
  duration_mins integer not null default 30,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_study_plans_user_date on public.study_plans(user_id, date_key);
alter table public.study_plans enable row level security;

create policy "Users manage own study plans"
  on public.study_plans for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Focus / Study Sessions
create table if not exists public.study_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  assignment_id text,
  subject text default 'General Study',
  duration_mins integer not null default 25,
  mode text not null default 'focus',
  completed_at timestamptz not null default now()
);

create index if not exists idx_study_sessions_user on public.study_sessions(user_id, completed_at desc);
alter table public.study_sessions enable row level security;

create policy "Users manage own study sessions"
  on public.study_sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. User Productivity Goals
create table if not exists public.user_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_target_sessions integer not null default 2,
  weekly_target_assignments integer not null default 4,
  updated_at timestamptz not null default now()
);

alter table public.user_goals enable row level security;

create policy "Users manage own goals"
  on public.user_goals for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
