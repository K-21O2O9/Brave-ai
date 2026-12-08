-- Restrict direct Studio file access while preserving only the intended user operations.
-- Captured from the applied Studio Supabase migration history (version 20261208155514).

revoke all on table public.studio_files from public, anon, authenticated;
grant select, insert, delete on table public.studio_files to authenticated;
grant update (folder_id) on table public.studio_files to authenticated;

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
notify pgrst, 'reload schema';
