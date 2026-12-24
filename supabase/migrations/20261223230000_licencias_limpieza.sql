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
--
-- The DELETE one is also serialized with licencia_registrar_comprobante, so a
-- proof never ends up without its file (AUD-F3-04-01).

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

-- ---------------------------------------------------------------------------
-- Registering and deleting the same file are serialized
-- ---------------------------------------------------------------------------
-- Both sides lock the file's row in storage.objects, and look at the other
-- side's work only after getting it:
--   - registered first: the delete waits here, then sees the proof: refused;
--   - deleted first: licencia_registrar_comprobante waits, then the row is
--     gone: archivo_inexistente.
-- A row lock and not an advisory one: a Storage version that locks the row,
-- tries this policy inside a savepoint it rolls back and then deletes as
-- superuser would release an advisory lock before the delete, and would take
-- the two locks in the opposite order (a deadlock).

-- Not in public: PostgREST does not expose this schema and no user can name
-- its functions. The policy below only needs EXECUTE.
create schema interno;
revoke all on schema interno from public;

-- VOLATILE on purpose: in READ COMMITTED each statement of a volatile
-- function takes a new snapshot, so the second one sees a proof committed
-- while the first one waited. An inline subquery in the policy would keep the
-- snapshot of the DELETE and miss it.
create function interno.licencia_archivo_borrable(p_archivo_path text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1
  from storage.objects as o
  where o.bucket_id = 'licencias' and o.name = p_archivo_path
  for update;

  return not exists (
    select 1 from public.licencia_comprobantes as c
    where c.archivo_path = p_archivo_path
  );
end;
$$;
revoke execute on function interno.licencia_archivo_borrable(text) from public, anon, authenticated;
grant execute on function interno.licencia_archivo_borrable(text) to authenticated;

-- The SELECT policy needs no lock: it only shows the file, and the DELETE
-- policy decides.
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
    and interno.licencia_archivo_borrable(objects.name)
  );

-- As in 20261223200000_licencias_esquema.sql, except that the check of the
-- file locks its row. It is the last lock taken: the active Admins, the
-- employee's profile, the leave, the file. A delete only ever waits for files,
-- so the two cannot deadlock. create or replace keeps the grants.
create or replace function public.licencia_registrar_comprobante(p_licencia uuid, p_archivo_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_licencia public.licencias%rowtype;
  v_es_dueno boolean;
  v_id uuid;
begin
  if not public.cuenta_activa() then
    raise exception 'Only an active account can attach a proof' using errcode = '42501';
  end if;

  select * into v_licencia from public.licencias where id = p_licencia;
  v_es_dueno := v_licencia.empleado_id = auth.uid();
  if v_licencia.id is null or not (v_es_dueno or public.is_admin()) then
    raise exception 'Leave not found' using errcode = 'P0002', hint = 'licencia_no_encontrada';
  end if;

  perform public.licencia_bloquear(v_licencia.empleado_id);
  -- The caller may have been deactivated, or lost Admin rights, while waiting.
  if not public.cuenta_activa() or not (v_es_dueno or public.is_admin()) then
    raise exception 'Only an active account can attach a proof' using errcode = '42501';
  end if;

  select * into v_licencia from public.licencias where id = p_licencia for update;
  if v_licencia.estado not in ('pendiente', 'comprobante_pedido')
    and not (v_licencia.estado = 'aprobada' and not v_es_dueno)
  then
    raise exception 'The leave does not take a proof'
      using errcode = '55000', hint = 'estado_invalido';
  end if;
  if not public.is_valid_licencia_path(p_archivo_path)
    or not pg_catalog.starts_with(
      p_archivo_path,
      v_licencia.empleado_id::text || '/' || v_licencia.id::text || '/'
    )
  then
    raise exception 'The file is not in the leave''s folder' using errcode = '22023';
  end if;
  if (select pg_catalog.count(*) from public.licencia_comprobantes as c where c.licencia_id = p_licencia) >= 5 then
    raise exception 'The leave already has 5 proofs'
      using errcode = '55000', hint = 'limite_comprobantes';
  end if;
  -- Without this, a path with no file would answer a request for a proof. The
  -- row stays locked until the end, so the file cannot be deleted meanwhile.
  perform 1
  from storage.objects as o
  where o.bucket_id = 'licencias' and o.name = p_archivo_path
  for update;
  if not found then
    raise exception 'The file is not stored' using errcode = '22023', hint = 'archivo_inexistente';
  end if;

  insert into public.licencia_comprobantes (licencia_id, archivo_path, subido_por)
  values (p_licencia, p_archivo_path, auth.uid())
  returning id into v_id;

  if v_es_dueno and v_licencia.estado = 'comprobante_pedido' then
    perform public.licencia_cambiar_estado(p_licencia, v_licencia.estado, 'pendiente', null);
    perform public.licencia_notificar_admins(p_licencia, v_licencia.empleado_id);
  end if;
  return v_id;
end;
$$;
