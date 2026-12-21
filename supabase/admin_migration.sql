-- Reference SQL migration for SRS Admin features (run manually in Supabase SQL Editor)
-- Project: reconnct-next

-- 1. Account suspension columns on profiles
alter table public.profiles
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid references auth.users(id);

-- 2. Extend reports to support post / comment / profile / chat (per SRS)
do $$
begin
  if not exists (select 1 from pg_type where typname = 'report_target_type') then
    create type public.report_target_type as enum ('post', 'comment', 'profile', 'chat');
  end if;
end $$;

alter table public.reports
  alter column post_id drop not null,
  add column if not exists target_type public.report_target_type not null default 'post',
  add column if not exists target_id text,
  add column if not exists resolution_note text,
  add column if not exists handled_by uuid references auth.users(id),
  add column if not exists handled_at timestamptz;

update public.reports
set target_id = post_id::text
where target_id is null and post_id is not null;

-- 3. Admin action audit log (kept permanently per SRS)
create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users(id),
  action text not null,
  target_type text not null,
  target_id text not null,
  target_label text not null default '',
  reason text not null default '',
  created_at timestamptz not null default now()
);

alter table public.admin_logs enable row level security;

drop policy if exists "Admins can view admin_logs" on public.admin_logs;
create policy "Admins can view admin_logs"
  on public.admin_logs
  for select
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can insert admin_logs" on public.admin_logs;
create policy "Admins can insert admin_logs"
  on public.admin_logs
  for insert
  with check (public.has_role(auth.uid(), 'admin') and auth.uid() = admin_id);

-- 4. Grant admin role to a specific user (replace UUID before running)
-- insert into public.user_roles (user_id, role)
-- values ('<YOUR-USER-UUID>', 'admin')
-- on conflict do nothing;
