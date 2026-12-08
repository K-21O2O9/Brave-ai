-- Keep signup-time Terms acceptance in sync with the current shared Terms.
-- Forward-only correction: existing v1 records remain as historical evidence.
-- Apply this migration to the Studio Supabase project before deploying the v2 terms gate.

create or replace function public.capture_studio_signup_terms_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- User metadata records the signup attestation only; it is never used for
  -- authorization to files, folders, administrator tools, or other resources.
  if new.raw_user_meta_data ->> 'studio_terms_accepted' = 'true'
     and new.raw_user_meta_data ->> 'studio_terms_version' = '2026-12-08-v2' then
    insert into public.studio_terms_acceptances (user_id, terms_version, accepted_at, source)
    values (new.id, '2026-12-08-v2', pg_catalog.now(), 'signup')
    on conflict (user_id, terms_version) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function public.capture_studio_signup_terms_acceptance() from public, anon, authenticated;

notify pgrst, 'reload schema';
