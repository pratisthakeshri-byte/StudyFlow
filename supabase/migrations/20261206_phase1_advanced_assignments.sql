-- ============================================================================
-- StudyFlow 2.0 — Phase 1 Migration: Recurring Assignments & Private Storage
-- Safe additive migration: preserves all existing tables, RLS, and rows.
-- Run this script in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Extend existing public.assignments table with recurrence & attachment metadata
alter table public.assignments
  add column if not exists recurrence jsonb not null
  default '{"enabled":false,"interval":"weekly","everyDays":7,"endDate":null,"seriesId":null,"spawnedNext":false}'::jsonb;

alter table public.assignments
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- 2. Private Supabase Storage bucket for student assignment attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assignment-attachments',
  'assignment-attachments',
  false,
  5242880,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880;

-- 3. Strict user-scoped RLS policies on storage.objects
-- Every file must live inside folder "<auth.uid()>/..." so users can only access their own files.
drop policy if exists "Users can view own assignment attachments" on storage.objects;
create policy "Users can view own assignment attachments"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'assignment-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own assignment attachments" on storage.objects;
create policy "Users can upload own assignment attachments"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'assignment-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own assignment attachments" on storage.objects;
create policy "Users can update own assignment attachments"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'assignment-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own assignment attachments" on storage.objects;
create policy "Users can delete own assignment attachments"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'assignment-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
