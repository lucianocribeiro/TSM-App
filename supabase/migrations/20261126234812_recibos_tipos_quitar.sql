-- CR-8: receipt types, Quitar, Admins with receipts, no future periods (PRD
-- Fase 2 v1.3, Constitution §11 v0.16).
--
-- 1. Four receipt types (sueldo, vacaciones, aguinaldo, otro), every type in
--    every month (the June/December rule of CR-7 goes), one receipt per
--    account, period and type (unique key unchanged). The type still never
--    changes on an existing receipt.
-- 2. Every active account, Empleado or Admin, receives receipts, but only
--    with a DNI in its legajo. recibo_firmar and firma_registrar accept an
--    active Admin acting on their own receipts and signature, exactly like an
--    Empleado (they already work by owner: auth.uid()). Nothing else changes
--    for the owner checks: mis_recibos_pendientes_count, the RLS policies and
--    the storage policies already filter by owner (or let an Admin read).
-- 3. recibo_periodo_crear refuses a month later than the current one in
--    Argentina time.
-- 4. Quitar: recibo_quitar removes an unsigned, never-signed receipt of a
--    period that is not closed, with its replacement history and its DNI
--    override evidence, and keeps one append-only line in recibo_quitados
--    (no file, path or hash). It returns the storage paths for the Server
--    Action to remove. History and override rows stay append-only for every
--    other path: their DELETE is allowed only inside recibo_quitar, for that
--    receipt's rows (see "Controlled delete" below).
--
-- New typed refusals (HINT):
--   sin_dni             the target account has no DNI in its legajo
--   periodo_futuro      the period is later than the current month
--   recibo_inexistente  recibo_quitar: no such receipt
--   recibo_con_firma    recibo_quitar: the receipt is signed, or was signed
--                       at some point (any signature evidence)
-- Removed: aguinaldo_mes_invalido (no month rule any more).
--
-- ALTER TYPE ... ADD VALUE: Postgres accepts it inside the migration's
-- transaction, but the new values cannot be used by other statements of the
-- same transaction. Nothing below names them outside a plpgsql body (bodies
-- are parsed when they first run, after the commit), so the migration needs
-- no split.

-- ---------------------------------------------------------------------------
-- 1. Types
-- ---------------------------------------------------------------------------
alter type public.recibo_tipo add value if not exists 'vacaciones' before 'aguinaldo';
alter type public.recibo_tipo add value if not exists 'otro' after 'aguinaldo';

-- Same trigger and name (recibos_tipo_valido): only the immutability rule
-- stays. A row trigger, so it holds for every role, the service role and
-- SECURITY DEFINER callers included.
create or replace function public.recibos_tipo_valido()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.tipo is distinct from old.tipo then
    raise exception 'The type of a receipt cannot change'
      using errcode = '55000', hint = 'tipo_inmutable';
  end if;
  return new;
end;
$$;

revoke execute on function public.recibos_tipo_valido() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who receives receipts: active Empleado or Admin, with a DNI
-- ---------------------------------------------------------------------------
-- As in CR-7 (20261125203810_recibos_aguinaldo.sql), with two changes: the
-- target is any active account (Empleado or Admin) and it must have a DNI
-- in its legajo (sin_dni); the June/December check is gone.
create or replace function public.recibo_registrar(
  p_periodo_id uuid,
  p_empleado_id uuid,
  p_tipo public.recibo_tipo,
  p_archivo_path text,
  p_archivo_bytes integer,
  p_reemplazar boolean,
  p_override_motivo public.recibo_override_motivo default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periodo_estado public.recibo_periodo_estado;
  v_actual public.recibos%rowtype;
  v_id uuid;
begin
  if not (public.is_admin() and public.cuenta_activa()) then
    raise exception 'Only an active admin can register receipts' using errcode = '42501';
  end if;
  if p_tipo is null then
    raise exception 'The receipt type is required' using errcode = '22023', hint = 'tipo_invalido';
  end if;

  -- Shared lock: no state change of the period while the receipt is written.
  select p.estado into v_periodo_estado
  from public.recibo_periodos as p
  where p.id = p_periodo_id
  for share;
  if not found then
    raise exception 'Period not found' using errcode = 'P0002', hint = 'periodo_inexistente';
  end if;
  if v_periodo_estado = 'cerrado'::public.recibo_periodo_estado then
    raise exception 'The period is closed' using errcode = '55000', hint = 'periodo_cerrado';
  end if;

  if not exists (
    select 1
    from public.profiles as e
    where e.id = p_empleado_id
      and e.role in ('empleado'::public.app_role, 'admin'::public.app_role)
      and e.estado_cuenta = 'activa'::public.cuenta_estado
  ) then
    raise exception 'Not an active account' using errcode = '55000', hint = 'empleado_no_elegible';
  end if;
  if not exists (
    select 1
    from public.legajos as l
    where l.profile_id = p_empleado_id
      and l.dni is not null
  ) then
    raise exception 'The account has no DNI in its legajo' using errcode = '55000', hint = 'sin_dni';
  end if;

  select * into v_actual
  from public.recibos as r
  where r.periodo_id = p_periodo_id
    and r.empleado_id = p_empleado_id
    and r.tipo = p_tipo
  for update;

  if not found then
    begin
      insert into public.recibos (periodo_id, empleado_id, tipo, archivo_path, archivo_bytes, cargado_por)
      values (p_periodo_id, p_empleado_id, p_tipo, p_archivo_path, p_archivo_bytes, auth.uid())
      returning id into v_id;
    exception
      when unique_violation then
        raise exception 'Another upload registered this receipt first'
          using errcode = '40001', hint = 'conflicto_concurrente';
    end;
  elsif not coalesce(p_reemplazar, false) then
    raise exception 'The account already has a receipt of this type in this period'
      using errcode = '55000',
            hint = 'requiere_reemplazo',
            detail = v_actual.estado::text;
  elsif v_actual.archivo_path = p_archivo_path then
    raise exception 'The replacement is the current file'
      using errcode = '22023', hint = 'archivo_repetido';
  else
    -- The current receipt, exactly as it is (type included), and only then
    -- the reset (the signed receipt guard looks for this history row).
    insert into public.recibo_historial (
      recibo_id, periodo_id, empleado_id, tipo, archivo_path, archivo_bytes, estado_al_reemplazo,
      firmado_at, firma_id, cargado_por, cargado_at, reemplazado_por, reemplazado_at
    )
    values (
      v_actual.id, v_actual.periodo_id, v_actual.empleado_id, v_actual.tipo, v_actual.archivo_path, v_actual.archivo_bytes,
      v_actual.estado, v_actual.firmado_at, v_actual.firma_id, v_actual.cargado_por, v_actual.cargado_at,
      auth.uid(), pg_catalog.now()
    );

    update public.recibos
    set archivo_path = p_archivo_path,
        archivo_bytes = p_archivo_bytes,
        estado = 'pendiente'::public.recibo_estado,
        firmado_at = null,
        firma_id = null,
        cargado_por = auth.uid(),
        cargado_at = pg_catalog.now()
    where id = v_actual.id;
    v_id := v_actual.id;
  end if;

  if p_override_motivo is not null then
    insert into public.recibo_overrides (recibo_id, motivo, archivo_path, admin_id)
    values (v_id, p_override_motivo, p_archivo_path, auth.uid());
  end if;

  return v_id;
end;
$$;

revoke execute on function public.recibo_registrar(uuid, uuid, public.recibo_tipo, text, integer, boolean, public.recibo_override_motivo) from public, anon;
grant execute on function public.recibo_registrar(uuid, uuid, public.recibo_tipo, text, integer, boolean, public.recibo_override_motivo) to authenticated;

-- As in F2-05 (20261109153702_recibos_firma.sql); the caller may now be an
-- active Admin as well. Still the caller's own versions only (auth.uid()).
create or replace function public.firma_registrar(p_imagen_path text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
begin
  if not (
    public.current_app_role() in ('empleado'::public.app_role, 'admin'::public.app_role)
    and public.cuenta_activa()
  ) then
    raise exception 'Only an active account can register a signature' using errcode = '42501';
  end if;

  -- Every version of the caller, locked: concurrent registrations queue.
  perform 1
  from public.firmas_empleado as f
  where f.empleado_id = auth.uid()
  for update;

  select coalesce(max(f.version), 0) + 1 into v_version
  from public.firmas_empleado as f
  where f.empleado_id = auth.uid();

  update public.firmas_empleado
  set activa = false
  where empleado_id = auth.uid()
    and activa;

  insert into public.firmas_empleado (empleado_id, version, imagen_path, activa)
  values (auth.uid(), v_version, p_imagen_path, true);

  return v_version;
end;
$$;

-- As in F2-05; the caller may now be an active Admin as well. The receipt
-- is still looked up as the caller's own (r.empleado_id = auth.uid()), so an
-- Admin signs only their own receipts: another account's receipt is
-- recibo_ajeno, as for an Empleado.
create or replace function public.recibo_firmar(
  p_recibo_id uuid,
  p_archivo_path text,
  p_archivo_bytes integer,
  p_firmado_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recibo public.recibos%rowtype;
  v_periodo_estado public.recibo_periodo_estado;
  v_firma_id uuid;
begin
  if not (
    public.current_app_role() in ('empleado'::public.app_role, 'admin'::public.app_role)
    and public.cuenta_activa()
  ) then
    raise exception 'Only an active account can sign a receipt' using errcode = '42501';
  end if;

  select * into v_recibo
  from public.recibos as r
  where r.id = p_recibo_id
    and r.empleado_id = auth.uid()
  for update;
  if not found then
    -- The same answer for a missing receipt and another account's.
    raise exception 'Receipt not found' using errcode = 'P0002', hint = 'recibo_ajeno';
  end if;

  select p.estado into v_periodo_estado
  from public.recibo_periodos as p
  where p.id = v_recibo.periodo_id;
  if v_periodo_estado = 'borrador'::public.recibo_periodo_estado then
    -- Owners see nothing of a draft: the same answer as a missing receipt.
    raise exception 'Receipt not found' using errcode = 'P0002', hint = 'periodo_no_visible';
  end if;

  if v_recibo.estado <> 'pendiente'::public.recibo_estado then
    raise exception 'The receipt is already signed' using errcode = '55000', hint = 'recibo_ya_firmado';
  end if;

  select f.id into v_firma_id
  from public.firmas_empleado as f
  where f.empleado_id = auth.uid()
    and f.activa;
  if not found then
    raise exception 'No active signature' using errcode = '55000', hint = 'sin_firma';
  end if;

  if p_firmado_at is null
    or p_firmado_at < pg_catalog.now() - interval '2 minutes'
    or p_firmado_at > pg_catalog.now() + interval '5 seconds'
  then
    raise exception 'Signing time out of range' using errcode = '22023', hint = 'hora_invalida';
  end if;

  if p_archivo_path = v_recibo.archivo_path then
    raise exception 'The signed file is the current file' using errcode = '22023', hint = 'archivo_repetido';
  end if;

  update public.recibos
  set archivo_path = p_archivo_path,
      archivo_bytes = p_archivo_bytes,
      estado = 'firmado'::public.recibo_estado,
      firmado_at = p_firmado_at,
      firma_id = v_firma_id
  where id = v_recibo.id;

  insert into public.recibo_firmas (recibo_id, empleado_id, firma_id, firmado_at)
  values (v_recibo.id, auth.uid(), v_firma_id, p_firmado_at);

  -- The unsigned file, unless a history row or an override still holds it.
  if exists (select 1 from public.recibo_historial as h where h.archivo_path = v_recibo.archivo_path)
    or exists (select 1 from public.recibo_overrides as o where o.archivo_path = v_recibo.archivo_path)
  then
    return null;
  end if;
  return v_recibo.archivo_path;
end;
$$;

-- create or replace keeps the existing grants; stated again for clarity.
revoke execute on function public.firma_registrar(text) from public, anon;
revoke execute on function public.recibo_firmar(uuid, text, integer, timestamptz) from public, anon;
grant execute on function public.firma_registrar(text) to authenticated;
grant execute on function public.recibo_firmar(uuid, text, integer, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. No future periods
-- ---------------------------------------------------------------------------
-- As in F2-04 (20261109143216_recibos_carga.sql), plus: a (year, month) later
-- than the current month in America/Argentina/Buenos_Aires is refused.
create or replace function public.recibo_periodo_crear(p_anio integer, p_mes integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_hoy date;
begin
  if not (public.is_admin() and public.cuenta_activa()) then
    raise exception 'Only an active admin can manage receipt periods' using errcode = '42501';
  end if;
  if p_anio is null or p_mes is null or p_anio not between 2000 and 2100 or p_mes not between 1 and 12 then
    raise exception 'Year or month out of range'
      using errcode = '22023', hint = 'periodo_invalido';
  end if;
  v_hoy := (pg_catalog.now() at time zone 'America/Argentina/Buenos_Aires')::date;
  if p_anio * 12 + p_mes > pg_catalog.date_part('year', v_hoy)::integer * 12 + pg_catalog.date_part('month', v_hoy)::integer then
    raise exception 'The period is later than the current month'
      using errcode = '22023', hint = 'periodo_futuro';
  end if;

  begin
    insert into public.recibo_periodos (anio, mes, estado, created_by)
    values (p_anio, p_mes, 'borrador'::public.recibo_periodo_estado, auth.uid())
    returning id into v_id;
  exception
    when unique_violation then
      raise exception 'A period for that month already exists'
        using errcode = '23505', hint = 'periodo_existente';
  end;

  insert into public.recibo_periodo_historial (periodo_id, accion, actor_id)
  values (v_id, 'creado'::public.recibo_periodo_accion, auth.uid());
  return v_id;
end;
$$;

revoke execute on function public.recibo_periodo_crear(integer, integer) from public, anon;
grant execute on function public.recibo_periodo_crear(integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Quitar: the removal log
-- ---------------------------------------------------------------------------
-- The state of the receipt when it was removed: in a draft period, or
-- published and unsigned (signed receipts and closed periods are refused).
create type public.recibo_quitado_estado as enum ('borrador', 'publicado_pendiente');

-- One line per removed receipt: who, when, whose, which period and type, and
-- the state at removal. No file, file name, hash or content. Read by nobody
-- from the app (RLS on, no policy, no grant); append-only for every role.
create table public.recibo_quitados (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.recibo_periodos (id) on delete restrict,
  empleado_id uuid not null references public.profiles (id) on delete restrict,
  tipo public.recibo_tipo not null,
  estado_al_quitar public.recibo_quitado_estado not null,
  quitado_por uuid not null references public.profiles (id) on delete restrict,
  quitado_en timestamptz not null default now()
);

create index recibo_quitados_periodo_id_idx on public.recibo_quitados (periodo_id);
create index recibo_quitados_empleado_id_idx on public.recibo_quitados (empleado_id);

alter table public.recibo_quitados enable row level security;
revoke all on table public.recibo_quitados from anon, authenticated;

create trigger recibo_quitados_solo_agregar
  before update or delete on public.recibo_quitados
  for each row
  execute function public.recibos_solo_agregar();

-- ---------------------------------------------------------------------------
-- 4. Quitar: the controlled delete of history and override rows
-- ---------------------------------------------------------------------------
-- recibo_historial and recibo_overrides stay append-only (UPDATE and DELETE
-- refused for every role, the service role included), with one exception: a
-- DELETE of a row of receipt R runs only when, in the same transaction,
--   (a) the transaction-local setting tsm.recibo_quitar holds R's id (set by
--       recibo_quitar with set_config(..., true), cleared before it returns),
--   (b) R still exists and is not signed and has no signature evidence, and
--   (c) the recibo_quitados line for R's period, owner and type was written
--       at this transaction's time (now()).
-- (a) cannot be set together with a DELETE through PostgREST (one request,
-- one transaction, and set_config is not exposed); (c) ties it to the line
-- only recibo_quitar writes; (b) and the row's own recibo_id keep any other
-- receipt's rows out of reach even inside the function's transaction.
create function public.recibos_solo_agregar_salvo_quitar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_permitido text;
begin
  if tg_op = 'DELETE' then
    v_permitido := pg_catalog.current_setting('tsm.recibo_quitar', true);
    if v_permitido is not null
      and v_permitido <> ''
      and old.recibo_id::text = v_permitido
      and exists (
        select 1
        from public.recibos as r
        join public.recibo_quitados as q
          on q.periodo_id = r.periodo_id
         and q.empleado_id = r.empleado_id
         and q.tipo = r.tipo
         and q.quitado_en = pg_catalog.now()
        where r.id = old.recibo_id
          and r.estado = 'pendiente'::public.recibo_estado
          and not exists (select 1 from public.recibo_firmas as f where f.recibo_id = r.id)
      )
    then
      return old;
    end if;
  end if;
  raise exception 'Rows of % cannot be changed or deleted', tg_table_name
    using errcode = '55000', hint = 'registro_inmutable';
end;
$$;

revoke execute on function public.recibos_solo_agregar_salvo_quitar() from public, anon, authenticated;

drop trigger recibo_historial_solo_agregar on public.recibo_historial;
create trigger recibo_historial_solo_agregar
  before update or delete on public.recibo_historial
  for each row
  execute function public.recibos_solo_agregar_salvo_quitar();

drop trigger recibo_overrides_solo_agregar on public.recibo_overrides;
create trigger recibo_overrides_solo_agregar
  before update or delete on public.recibo_overrides
  for each row
  execute function public.recibos_solo_agregar_salvo_quitar();

-- ---------------------------------------------------------------------------
-- 4. Quitar: the function
-- ---------------------------------------------------------------------------
-- Active Admin only. Locks the period (share, as recibo_registrar does) and
-- then the receipt (update). Refuses a missing receipt, a closed period and a
-- receipt that is signed or has any signature evidence (recibo_firmas rows
-- are per receipt id, so they cover every replaced version too; a history
-- row replaced while signed is checked as well). Then, in this order: the
-- recibo_quitados line, the setting, the receipt's overrides, its history
-- and the receipt itself. Returns every distinct stored path the receipt
-- held (current file, every replaced file, every override's file) for the
-- Server Action to remove from storage after the commit. A refusal raises,
-- so nothing is written or deleted.
create function public.recibo_quitar(p_recibo_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periodo_id uuid;
  v_periodo_estado public.recibo_periodo_estado;
  v_recibo public.recibos%rowtype;
  v_paths text[];
begin
  if not (public.is_admin() and public.cuenta_activa()) then
    raise exception 'Only an active admin can remove receipts' using errcode = '42501';
  end if;

  select r.periodo_id into v_periodo_id
  from public.recibos as r
  where r.id = p_recibo_id;
  if not found then
    raise exception 'Receipt not found' using errcode = 'P0002', hint = 'recibo_inexistente';
  end if;

  select p.estado into v_periodo_estado
  from public.recibo_periodos as p
  where p.id = v_periodo_id
  for share;

  select * into v_recibo
  from public.recibos as r
  where r.id = p_recibo_id
  for update;
  if not found or v_recibo.periodo_id <> v_periodo_id then
    raise exception 'Receipt not found' using errcode = 'P0002', hint = 'recibo_inexistente';
  end if;

  if v_periodo_estado = 'cerrado'::public.recibo_periodo_estado then
    raise exception 'The period is closed' using errcode = '55000', hint = 'periodo_cerrado';
  end if;
  if v_recibo.estado <> 'pendiente'::public.recibo_estado
    or exists (select 1 from public.recibo_firmas as f where f.recibo_id = v_recibo.id)
    or exists (
      select 1 from public.recibo_historial as h
      where h.recibo_id = v_recibo.id
        and h.estado_al_reemplazo = 'firmado'::public.recibo_estado
    )
  then
    raise exception 'The receipt is or was signed' using errcode = '55000', hint = 'recibo_con_firma';
  end if;

  select coalesce(pg_catalog.array_agg(distinct t.path order by t.path), '{}'::text[]) into v_paths
  from (
    select v_recibo.archivo_path as path
    union all
    select h.archivo_path from public.recibo_historial as h where h.recibo_id = v_recibo.id
    union all
    select o.archivo_path from public.recibo_overrides as o where o.recibo_id = v_recibo.id
  ) as t;

  insert into public.recibo_quitados (periodo_id, empleado_id, tipo, estado_al_quitar, quitado_por, quitado_en)
  values (
    v_recibo.periodo_id,
    v_recibo.empleado_id,
    v_recibo.tipo,
    case
      when v_periodo_estado = 'borrador'::public.recibo_periodo_estado then 'borrador'::public.recibo_quitado_estado
      else 'publicado_pendiente'::public.recibo_quitado_estado
    end,
    auth.uid(),
    pg_catalog.now()
  );

  perform pg_catalog.set_config('tsm.recibo_quitar', v_recibo.id::text, true);
  delete from public.recibo_overrides where recibo_id = v_recibo.id;
  delete from public.recibo_historial where recibo_id = v_recibo.id;
  perform pg_catalog.set_config('tsm.recibo_quitar', '', true);
  delete from public.recibos where id = v_recibo.id;

  return v_paths;
end;
$$;

revoke execute on function public.recibo_quitar(uuid) from public, anon;
grant execute on function public.recibo_quitar(uuid) to authenticated;
