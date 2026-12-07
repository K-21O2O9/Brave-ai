create table if not exists public.studio_cleanup_auth (
  id text primary key check (id = 'primary'),
  token_hash text not null,
  updated_at timestamptz not null default now()
);
alter table public.studio_cleanup_auth enable row level security;
revoke all on public.studio_cleanup_auth from public, anon, authenticated;
drop policy if exists "No direct client access to Studio cleanup credentials" on public.studio_cleanup_auth;
create policy "No direct client access to Studio cleanup credentials"
on public.studio_cleanup_auth for all to anon, authenticated
using (false) with check (false);
-- The actual random credential is stored in Supabase Vault, never in this migration.
