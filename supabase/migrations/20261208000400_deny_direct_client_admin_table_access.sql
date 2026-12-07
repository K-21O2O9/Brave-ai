drop policy if exists "No direct client access to Studio admin allow-list" on public.studio_admins;
create policy "No direct client access to Studio admin allow-list"
on public.studio_admins for all to anon, authenticated
using (false) with check (false);
drop policy if exists "No direct client access to Studio admin audit" on public.studio_admin_audit;
create policy "No direct client access to Studio admin audit"
on public.studio_admin_audit for all to anon, authenticated
using (false) with check (false);
