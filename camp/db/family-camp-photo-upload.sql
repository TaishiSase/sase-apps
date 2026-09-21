-- Family members may create photos only under their own folder in an existing camp.
create policy family_camp_photo_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'camp-photos'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (select 1 from public.sase_accounts a where a.user_id = (select auth.uid()))
    and exists (select 1 from public.camps c where c.id::text = (storage.foldername(name))[1])
  );
