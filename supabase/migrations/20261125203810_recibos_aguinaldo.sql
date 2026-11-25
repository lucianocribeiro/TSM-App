-- CR-7: the aguinaldo (SAC) receipt (PRD Fase 2 v1.2 RF-25, Constitution
-- §11 v0.15).
--
-- A receipt has a type: sueldo (the monthly salary receipt, every existing
-- row) or aguinaldo (June and December only). One receipt per employee,
-- period and type. The type never changes on an existing receipt. The
-- history row of a replaced receipt keeps its type.
--
-- recibo_registrar gains p_tipo: the "current receipt" is the one for
-- (period, employee, type). Everything else in it is unchanged. Signing
-- (recibo_firmar), signatures (firma_registrar), the period functions, the
-- employee counter, the RLS and storage policies and the guard triggers work
-- per receipt id or per row and need no change.
--
-- New typed refusals (HINT):
--   aguinaldo_mes_invalido  an aguinaldo receipt in a period that is not June
--                           or December (also for the service role: trigger)
--   tipo_inmutable          an UPDATE that changes a receipt's type
--   tipo_invalido           recibo_registrar called without a type

-- ---------------------------------------------------------------------------
-- Type
-- ---------------------------------------------------------------------------
create type public.recibo_tipo as enum ('sueldo', 'aguinaldo');

-- Existing rows become sueldo (constant default: no table rewrite, and no row
-- trigger runs, so the append-only history accepts the new column).
alter table public.recibos
  add column tipo public.recibo_tipo not null default 'sueldo';

alter table public.recibo_historial
  add column tipo public.recibo_tipo not null default 'sueldo';

-- One receipt per employee, period and type; also the index by period.
alter table public.recibos drop constraint recibos_periodo_empleado_key;
alter table public.recibos
  add constraint recibos_periodo_empleado_tipo_key unique (periodo_id, empleado_id, tipo);

-- ---------------------------------------------------------------------------
-- Aguinaldo only in June and December; the type never changes
-- ---------------------------------------------------------------------------
-- A row trigger, so it holds for every role, the service role and SECURITY
-- DEFINER callers included.
create function public.recibos_tipo_valido()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mes integer;
begin
  if tg_op = 'UPDATE' and new.tipo is distinct from old.tipo then
    raise exception 'The type of a receipt cannot change'
      using errcode = '55000', hint = 'tipo_inmutable';
  end if;
  if new.tipo = 'aguinaldo'::public.recibo_tipo then
    select p.mes into v_mes
    from public.recibo_periodos as p
    where p.id = new.periodo_id;
    if v_mes is null or v_mes not in (6, 12) then
      raise exception 'An aguinaldo receipt exists only in June and December'
        using errcode = '23514', hint = 'aguinaldo_mes_invalido';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.recibos_tipo_valido() from public, anon, authenticated;

create trigger recibos_tipo_valido
  before insert or update on public.recibos
  for each row
  execute function public.recibos_tipo_valido();

-- ---------------------------------------------------------------------------
-- Receipt registration, per type
-- ---------------------------------------------------------------------------
drop function public.recibo_registrar(uuid, uuid, text, integer, boolean, public.recibo_override_motivo);

-- As in F2-04 (20261109143216_recibos_carga.sql), with p_tipo: the uploaded
-- file becomes the employee's receipt of that type in the period, a new
-- pendiente receipt or, with p_reemplazar, the replacement of the current one
-- of that type (copied to the history as it was, type included).
create function public.recibo_registrar(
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
  v_periodo_mes integer;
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
  select p.estado, p.mes into v_periodo_estado, v_periodo_mes
  from public.recibo_periodos as p
  where p.id = p_periodo_id
  for share;
  if not found then
    raise exception 'Period not found' using errcode = 'P0002', hint = 'periodo_inexistente';
  end if;
  if v_periodo_estado = 'cerrado'::public.recibo_periodo_estado then
    raise exception 'The period is closed' using errcode = '55000', hint = 'periodo_cerrado';
  end if;
  -- The trigger refuses it too; checked here first, before any write.
  if p_tipo = 'aguinaldo'::public.recibo_tipo and v_periodo_mes not in (6, 12) then
    raise exception 'An aguinaldo receipt exists only in June and December'
      using errcode = '23514', hint = 'aguinaldo_mes_invalido';
  end if;

  if not exists (
    select 1
    from public.profiles as e
    where e.id = p_empleado_id
      and e.role = 'empleado'::public.app_role
      and e.estado_cuenta = 'activa'::public.cuenta_estado
  ) then
    raise exception 'Not an active employee account' using errcode = '55000', hint = 'empleado_no_elegible';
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
    raise exception 'The employee already has a receipt of this type in this period'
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
