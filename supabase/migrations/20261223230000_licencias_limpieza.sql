-- F3-04 (Mis licencias): uploaded files that never became a proof can be
-- removed by whoever uploaded them, with their own session (the sweep of
-- src/lib/licencias/limpieza.ts, as the legajo-docs one). A registered proof
-- is never removed, by anyone.
--
-- Two policies on storage.objects, bucket licencias. Both reach the same
-- objects: uploaded by the caller (storage sets owner_id from the session),
-- in the caller's own folder or, for an Admin, in someone else's, with no
-- licencia_comprobantes row. The caller reads the proofs of that folder
-- under RLS (its owner their own, an Admin all), so a registered one is
-- always seen.

-- SELECT: without it the sweep could neither list these objects nor delete
-- them (a DELETE only reaches rows a SELECT policy shows). It adds to
-- licencias_storage_select_propio_o_admin: the registered ones.
create policy licencias_storage_select_sin_registrar
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'licencias'
    and owner_id = (select auth.uid())::text
    and (select public.cuenta_activa())
    and (
      split_part(objects.name, '/', 1) = (select auth.uid())::text
      or (select public.is_admin())
    )
    and not exists (
      select 1 from public.licencia_comprobantes as c
      where c.archivo_path = objects.name
    )
  );

create policy licencias_storage_delete_sin_registrar
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'licencias'
    and owner_id = (select auth.uid())::text
    and (select public.cuenta_activa())
    and (
      split_part(objects.name, '/', 1) = (select auth.uid())::text
      or (select public.is_admin())
    )
    and not exists (
      select 1 from public.licencia_comprobantes as c
      where c.archivo_path = objects.name
    )
  );
