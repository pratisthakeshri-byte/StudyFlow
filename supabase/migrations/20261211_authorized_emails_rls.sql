-- ============================================================================
-- StudyFlow — Server-Side Email Authorization Allowlist & RLS Enforcement
-- Additive migration: preserves all existing tables, data, and RLS policies.
-- Run this script in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Admin-controlled table of authorized student/instructor emails.
-- RLS is enabled with NO client policies so only Supabase Dashboard / postgres
-- / service_role administrators can read or modify the allowlist.
create table if not exists public.authorized_emails (
  email text primary key,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.authorized_emails enable row level security;

-- Normalize stored emails cleanly on write
create or replace function public.normalize_authorized_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(trim(new.email));
  return new;
end;
$$;

drop trigger if exists trg_normalize_authorized_email on public.authorized_emails;
create trigger trg_normalize_authorized_email
  before insert or update on public.authorized_emails
  for each row execute procedure public.normalize_authorized_email();

-- 2. Boolean-only RPC for pre-login / pre-signup checks (never exposes table rows)
create or replace function public.is_email_authorized(check_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.authorized_emails ae
    where lower(trim(ae.email)) = lower(trim(coalesce(check_email, '')))
  );
$$;

revoke all on function public.is_email_authorized(text) from public;
grant execute on function public.is_email_authorized(text) to anon, authenticated;

-- Helper used inside restrictive RLS policies on every user table
create or replace function public.is_current_user_authorized()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.authorized_emails ae
    where lower(trim(ae.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

-- 3. Database-level block preventing unauthorized account creation in auth.users
create or replace function public.enforce_authorized_email_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.authorized_emails ae
    where lower(trim(ae.email)) = lower(trim(coalesce(new.email, '')))
  ) then
    raise exception 'Access denied: Email % is not authorized for StudyFlow.', new.email
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_authorize_email on auth.users;
create trigger on_auth_user_authorize_email
  before insert on auth.users
  for each row execute procedure public.enforce_authorized_email_signup();

-- 4. Restrictive RLS policies across all application tables & private storage
-- Even if an unauthorized JWT exists, Postgres denies all reads/writes.
drop policy if exists "Restrict access to authorized emails on profiles" on public.profiles;
create policy "Restrict access to authorized emails on profiles"
  on public.profiles as restrictive
  for all to authenticated
  using (public.is_current_user_authorized())
  with check (public.is_current_user_authorized());

drop policy if exists "Restrict access to authorized emails on assignments" on public.assignments;
create policy "Restrict access to authorized emails on assignments"
  on public.assignments as restrictive
  for all to authenticated
  using (public.is_current_user_authorized())
  with check (public.is_current_user_authorized());

drop policy if exists "Restrict access to authorized emails on study_plans" on public.study_plans;
create policy "Restrict access to authorized emails on study_plans"
  on public.study_plans as restrictive
  for all to authenticated
  using (public.is_current_user_authorized())
  with check (public.is_current_user_authorized());

drop policy if exists "Restrict access to authorized emails on study_sessions" on public.study_sessions;
create policy "Restrict access to authorized emails on study_sessions"
  on public.study_sessions as restrictive
  for all to authenticated
  using (public.is_current_user_authorized())
  with check (public.is_current_user_authorized());

drop policy if exists "Restrict access to authorized emails on user_goals" on public.user_goals;
create policy "Restrict access to authorized emails on user_goals"
  on public.user_goals as restrictive
  for all to authenticated
  using (public.is_current_user_authorized())
  with check (public.is_current_user_authorized());

drop policy if exists "Restrict attachment storage to authorized emails" on storage.objects;
create policy "Restrict attachment storage to authorized emails"
  on storage.objects as restrictive
  for all to authenticated
  using (
    bucket_id <> 'assignment-attachments'
    or public.is_current_user_authorized()
  )
  with check (
    bucket_id <> 'assignment-attachments'
    or public.is_current_user_authorized()
  );

-- ============================================================================
-- ADMIN ACTION REQUIRED AFTER RUNNING THIS MIGRATION:
-- Insert authorized student email addresses via Supabase SQL Editor, e.g.:
--   insert into public.authorized_emails (email, note)
--   values ('your-email@university.edu', 'Authorized student');
-- ============================================================================
