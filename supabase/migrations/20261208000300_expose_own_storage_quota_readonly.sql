drop policy if exists "Users can read their own Studio storage limit" on public.studio_storage_limits;
create policy "Users can read their own Studio storage limit"
on public.studio_storage_limits for select to authenticated
using ((select auth.uid()) = user_id);
grant select on public.studio_storage_limits to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.studio_storage_limits from anon, authenticated;
