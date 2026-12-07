create table if not exists public.studio_admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  action text not null,
  target_user_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.studio_admin_audit enable row level security;
revoke all on public.studio_admin_audit from public, anon, authenticated;
create index if not exists studio_admin_audit_created_idx on public.studio_admin_audit(created_at desc);
