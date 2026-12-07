-- Adds a protected administrator allow-list and per-user shared-storage quotas.
-- Applied to Supabase project qfkbvwtpbjqodaqlhixu.

create table if not exists public.studio_storage_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  quota_bytes bigint not null default 52428800
    check (quota_bytes between 1048576 and 5368709120),
  updated_at timestamptz not null default now()
);
alter table public.studio_storage_limits enable row level security;
revoke all on public.studio_storage_limits from public, anon, authenticated;

create table if not exists public.studio_admins (
  email text primary key,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  constraint studio_admins_email_lower check (email = lower(email))
);
alter table public.studio_admins enable row level security;
revoke all on public.studio_admins from public, anon, authenticated;
insert into public.studio_admins(email, enabled)
values ('k210209.studios@gmail.com', true)
on conflict (email) do update set enabled = excluded.enabled;

create or replace function public.enforce_studio_file_quota()
returns trigger language plpgsql set search_path = ''
as $function$
declare used_bytes bigint; allowed_bytes bigint;
begin
  if tg_op = 'INSERT' then
    if new.user_id is distinct from (select auth.uid()) then
      raise exception 'You can only reserve storage for your own account' using errcode = '42501';
    end if;
    new.created_at := pg_catalog.now();
    new.expires_at := new.created_at + interval '7 days';
  else
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id
       or new.app_id is distinct from old.app_id or new.object_path is distinct from old.object_path
       or new.size_bytes is distinct from old.size_bytes or new.created_at is distinct from old.created_at then
      raise exception 'Studio file reservations are immutable' using errcode = '42501';
    end if;
    new.expires_at := old.created_at + interval '7 days';
  end if;
  if new.app_id not in ('docu-blend', 'k2-x') then raise exception 'Invalid Studio application' using errcode = '22023'; end if;
  if new.size_bytes < 1 or new.size_bytes > 52428800 then raise exception 'File size must be between 1 byte and 50 MiB' using errcode = '22023'; end if;
  if length(new.file_name) < 1 or length(new.file_name) > 180 or new.file_name ~ '[[:cntrl:]]' then raise exception 'Invalid file name' using errcode = '22023'; end if;
  if new.object_path <> new.user_id::text || '/' || new.app_id || '/' || new.id::text then raise exception 'Invalid shared storage object path' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  select coalesce(sum(size_bytes), 0) into used_bytes from public.studio_files where user_id = new.user_id and id is distinct from new.id;
  select coalesce((select l.quota_bytes from public.studio_storage_limits l where l.user_id = new.user_id), 52428800) into allowed_bytes;
  if used_bytes + new.size_bytes > allowed_bytes then raise exception 'Your shared storage allowance is full' using errcode = '54000'; end if;
  return new;
end;
$function$;
drop trigger if exists enforce_studio_file_quota_before_insert on public.studio_files;
drop trigger if exists enforce_studio_file_quota_before_write on public.studio_files;
create trigger enforce_studio_file_quota_before_write before insert or update on public.studio_files for each row execute function public.enforce_studio_file_quota();
create index if not exists studio_files_user_created_idx on public.studio_files(user_id, created_at desc);
create index if not exists studio_files_expiry_idx on public.studio_files(expires_at);
