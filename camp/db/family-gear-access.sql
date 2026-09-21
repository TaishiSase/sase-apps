-- Read shared inventory; editing new gear requires ownership. Legacy rows stay unowned.
alter table public.gear_items add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;
create policy family_gear_read on public.gear_items for select to authenticated
  using (exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())));
create policy family_gear_insert on public.gear_items for insert to authenticated
  with check (created_by = (select auth.uid()) and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())));
create policy family_gear_update_own on public.gear_items for update to authenticated
  using (created_by = (select auth.uid()) and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())))
  with check (created_by = (select auth.uid()) and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())));
create policy family_gear_delete_own on public.gear_items for delete to authenticated
  using (created_by = (select auth.uid()) and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())));
-- Packing operations require both a family account and the requested camp scope.
create policy family_camp_gear_scoped on public.camp_gear for all to authenticated
  using (camp_id::text = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-camp-id') and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())))
  with check (camp_id::text = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-camp-id') and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid())));
