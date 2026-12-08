-- Persistent per-user folders and account-bound acceptance of the Studio Terms.
-- Files retain their existing seven-day expiry; folders have no expiry.
-- Captured from the applied Studio Supabase migration history (version 20261208161753).

create table if not exists public.studio_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_name text not null,
  created_at timestamptz not null default now(),
  constraint studio_folders_name_valid check (
    folder_name = btrim(folder_name)
    and char_length(folder_name) between 1 and 64
    and folder_name !~ '[[:cntrl:]]'
  )
);

create unique index if not exists studio_folders_user_name_ci
  on public.studio_folders (user_id, lower(folder_name));

alter table public.studio_folders enable row level security;
revoke all on table public.studio_folders from public, anon, authenticated;
grant select, insert, delete on table public.studio_folders to authenticated;

drop policy if exists "Users can read their own Studio folders" on public.studio_folders;
create policy "Users can read their own Studio folders"
  on public.studio_folders for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Studio folders" on public.studio_folders;
create policy "Users can create their own Studio folders"
  on public.studio_folders for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own Studio folders" on public.studio_folders;
create policy "Users can delete their own Studio folders"
  on public.studio_folders for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.studio_files
  add column if not exists folder_id uuid null
  references public.studio_folders(id) on delete set null;

create index if not exists studio_files_user_folder_created_idx
  on public.studio_files (user_id, folder_id, created_at desc);

drop policy if exists "Users can move their own Studio files between folders" on public.studio_files;
create policy "Users can move their own Studio files between folders"
  on public.studio_files for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Only folder_id may be changed by an authenticated client.
revoke update on table public.studio_files from anon, authenticated;
grant update (folder_id) on table public.studio_files to authenticated;

create or replace function public.validate_studio_file_folder_owner()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.folder_id is not null and not exists (
    select 1
    from public.studio_folders f
    where f.id = new.folder_id
      and f.user_id = new.user_id
  ) then
    raise exception 'The selected folder does not belong to this account'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists validate_studio_file_folder_owner_before_write on public.studio_files;
create trigger validate_studio_file_folder_owner_before_write
  before insert or update of folder_id on public.studio_files
  for each row execute function public.validate_studio_file_folder_owner();

revoke all on function public.validate_studio_file_folder_owner() from public, anon, authenticated;

create table if not exists public.studio_terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  source text not null check (source in ('signup', 'existing_account')),
  primary key (user_id, terms_version)
);

alter table public.studio_terms_acceptances enable row level security;
revoke all on table public.studio_terms_acceptances from public, anon, authenticated;
grant select, insert on table public.studio_terms_acceptances to authenticated;

drop policy if exists "Users can read their own Studio terms acceptances" on public.studio_terms_acceptances;
create policy "Users can read their own Studio terms acceptances"
  on public.studio_terms_acceptances for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can record their own Studio terms acceptance" on public.studio_terms_acceptances;
create policy "Users can record their own Studio terms acceptance"
  on public.studio_terms_acceptances for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and source = 'existing_account'
  );

create or replace function public.capture_studio_signup_terms_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  accepted_version text;
begin
  accepted_version := new.raw_user_meta_data ->> 'studio_terms_version';
  if new.raw_user_meta_data ->> 'studio_terms_accepted' = 'true'
     and accepted_version in ('2026-12-08-v1', '2026-12-08-v2') then
    insert into public.studio_terms_acceptances (user_id, terms_version, accepted_at, source)
    values (new.id, accepted_version, pg_catalog.now(), 'signup')
    on conflict (user_id, terms_version) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function public.capture_studio_signup_terms_acceptance() from public, anon, authenticated;
drop trigger if exists capture_studio_terms_acceptance_after_insert on auth.users;
create trigger capture_studio_terms_acceptance_after_insert
  after insert on auth.users
  for each row execute function public.capture_studio_signup_terms_acceptance();

notify pgrst, 'reload schema';
