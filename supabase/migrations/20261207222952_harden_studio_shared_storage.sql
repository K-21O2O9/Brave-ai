-- Canonical shared-storage hardening migration for K210209 Studios.
-- Applied to Supabase project qfkbvwtpbjqodaqlhixu.

create or replace function public.enforce_studio_file_quota()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare used_bytes bigint;
begin
  if tg_op = 'INSERT' then
    if new.user_id is distinct from (select auth.uid()) then
      raise exception 'You can only reserve storage for your own account' using errcode = '42501';
    end if;
    new.created_at := pg_catalog.now();
    new.expires_at := new.created_at + interval '7 days';
  else
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.app_id is distinct from old.app_id
       or new.object_path is distinct from old.object_path
       or new.size_bytes is distinct from old.size_bytes
       or new.created_at is distinct from old.created_at then
      raise exception 'Studio file reservations are immutable' using errcode = '42501';
    end if;
    new.expires_at := old.created_at + interval '7 days';
  end if;

  if new.app_id not in ('docu-blend', 'k2-x') then
    raise exception 'Invalid Studio application' using errcode = '22023';
  end if;
  if new.size_bytes < 1 or new.size_bytes > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB' using errcode = '22023';
  end if;
  if length(new.file_name) < 1 or length(new.file_name) > 180 or new.file_name ~ '[[:cntrl:]]' then
    raise exception 'Invalid file name' using errcode = '22023';
  end if;
  if new.object_path <> new.user_id::text || '/' || new.app_id || '/' || new.id::text then
    raise exception 'Invalid shared storage object path' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  select coalesce(sum(size_bytes), 0) into used_bytes
    from public.studio_files where user_id = new.user_id and id is distinct from new.id;
  if used_bytes + new.size_bytes > 52428800 then
    raise exception 'Your shared 50 MiB storage allowance is full' using errcode = '54000';
  end if;
  return new;
end;
$function$;

drop trigger if exists enforce_studio_file_quota_before_insert on public.studio_files;
drop trigger if exists enforce_studio_file_quota_before_write on public.studio_files;
create trigger enforce_studio_file_quota_before_write
before insert or update on public.studio_files
for each row execute function public.enforce_studio_file_quota();

create or replace function public.prevent_studio_file_orphan_delete()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'studio-shared' and o.name = old.object_path) then
    raise exception 'Delete the stored object before deleting its reservation' using errcode = '23503';
  end if;
  return old;
end;
$function$;

drop trigger if exists prevent_studio_file_orphan_delete on public.studio_files;
create trigger prevent_studio_file_orphan_delete
before delete on public.studio_files
for each row execute function public.prevent_studio_file_orphan_delete();

drop policy if exists "Studio users can upload reserved files" on storage.objects;
create policy "Studio users can upload reserved files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'studio-shared'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.studio_files f
    where f.user_id = (select auth.uid())
      and f.object_path = objects.name
      and f.size_bytes = nullif(objects.metadata->>'size', '')::bigint
  )
);

drop policy if exists "Studio users can read their files" on storage.objects;
create policy "Studio users can read their files"
on storage.objects for select to authenticated
using (
  bucket_id = 'studio-shared'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.studio_files f where f.user_id = (select auth.uid()) and f.object_path = objects.name)
);

drop policy if exists "Studio users can delete their files" on storage.objects;
create policy "Studio users can delete their files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'studio-shared'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.studio_files f where f.user_id = (select auth.uid()) and f.object_path = objects.name)
);

revoke all on function public.prevent_studio_file_orphan_delete() from public, anon, authenticated;
revoke all on function public.enforce_studio_file_quota() from public, anon, authenticated;
