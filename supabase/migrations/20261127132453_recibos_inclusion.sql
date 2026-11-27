-- CR-10: which accounts receive payslips (PRD Fase 2 v1.5 RF-33,
-- Constitution §11 v0.18).
--
-- Default: every account is included. A row in recibo_exclusiones means the
-- account is excluded; no row means included, so existing and future
-- accounts are included without touching any row. An account with any
-- receipt (any period, state or type) cannot be excluded. Only
-- recibo_inclusion_cambiar (active Admin) writes either table; every change
-- leaves one append-only line in recibo_exclusiones_historial.
--
-- The flag is a table, not a profiles column: no account may change its own
-- flag by any path, and profiles keeps its single Admin-only update grant.
-- The existing configuration log (catalogo_eventos) is shaped for list items,
-- so the history is a table of its own, like cuenta_eventos.
--
-- New typed refusals (HINT):
--   cuenta_con_recibos  exclude: the account has at least one receipt
--   cuenta_inexistente  the account is unknown or not active
--   cuenta_excluida     recibo_registrar: the account does not receive payslips
--
-- Lock order: the account's profile row. recibo_inclusion_cambiar takes it
-- FOR UPDATE; recibo_registrar takes it FOR SHARE (after the period, before
-- the receipt), so an exclusion and an upload of the same account serialize.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.recibo_exclusiones (
  cuenta_id uuid primary key references public.profiles (id) on delete restrict,
  excluida_por uuid not null references public.profiles (id) on delete restrict,
  excluida_en timestamptz not null default now()
);

create index recibo_exclusiones_excluida_por_idx on public.recibo_exclusiones (excluida_por);

create type public.recibo_inclusion_accion as enum ('incluir', 'excluir');

create table public.recibo_exclusiones_historial (
  id uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references public.profiles (id) on delete restrict,
  accion public.recibo_inclusion_accion not null,
  cambiado_por uuid not null references public.profiles (id) on delete restrict,
  cambiado_en timestamptz not null default now()
);

create index recibo_exclusiones_historial_cuenta_id_idx on public.recibo_exclusiones_historial (cuenta_id);
create index recibo_exclusiones_historial_cambiado_por_idx on public.recibo_exclusiones_historial (cambiado_por);

-- The history is append-only for every role, the service role included.
create trigger recibo_exclusiones_historial_solo_agregar
  before update or delete on public.recibo_exclusiones_historial
  for each row
  execute function public.recibos_solo_agregar();

-- ---------------------------------------------------------------------------
-- RLS and grants: read only, no write grant or policy for any API role
-- ---------------------------------------------------------------------------
alter table public.recibo_exclusiones enable row level security;
alter table public.recibo_exclusiones_historial enable row level security;

revoke all on table public.recibo_exclusiones from anon, authenticated;
revoke all on table public.recibo_exclusiones_historial from anon, authenticated;
grant select on table public.recibo_exclusiones to authenticated;
grant select on table public.recibo_exclusiones_historial to authenticated;

-- Every row for an active Admin; an active account its own row (the app
-- layout hides Mis Recibos for an excluded account with the caller's
-- session). Nothing for anon or an inactive account.
create policy recibo_exclusiones_select_admin_o_propia
  on public.recibo_exclusiones
  for select
  to authenticated
  using (
    (select public.is_admin())
    or ((select public.cuenta_activa()) and cuenta_id = (select auth.uid()))
  );

create policy recibo_exclusiones_historial_select_admin
  on public.recibo_exclusiones_historial
  for select
  to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Include or exclude an account
-- ---------------------------------------------------------------------------
-- Active Admin only. Locks the account's profile row FOR UPDATE (the lock
-- recibo_registrar waits on), then:
--   exclude: refuses an account with any receipt (cuenta_con_recibos); an
--            account already excluded is a no-op (no history line);
--   include: removes the exclusion row; an account already included is a
--            no-op (no history line).
-- Unknown or inactive accounts are refused either way (cuenta_inexistente).
-- Returns whether anything changed.
create function public.recibo_inclusion_cambiar(p_cuenta_id uuid, p_incluir boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_excluida boolean;
begin
  if not (public.is_admin() and public.cuenta_activa()) then
    raise exception 'Only an active admin can change who receives payslips' using errcode = '42501';
  end if;
  if p_cuenta_id is null or p_incluir is null then
    raise exception 'Account and choice are required' using errcode = '22023', hint = 'cuenta_inexistente';
  end if;

  perform 1
  from public.profiles as p
  where p.id = p_cuenta_id
    and p.role in ('empleado'::public.app_role, 'admin'::public.app_role)
    and p.estado_cuenta = 'activa'::public.cuenta_estado
  for update;
  if not found then
    raise exception 'Unknown or inactive account' using errcode = 'P0002', hint = 'cuenta_inexistente';
  end if;

  v_excluida := exists (select 1 from public.recibo_exclusiones as x where x.cuenta_id = p_cuenta_id);

  if p_incluir then
    if not v_excluida then
      return false;
    end if;
    delete from public.recibo_exclusiones where cuenta_id = p_cuenta_id;
  else
    if v_excluida then
      return false;
    end if;
    if exists (select 1 from public.recibos as r where r.empleado_id = p_cuenta_id) then
      raise exception 'The account has receipts and cannot be excluded'
        using errcode = '55000', hint = 'cuenta_con_recibos';
    end if;
    insert into public.recibo_exclusiones (cuenta_id, excluida_por, excluida_en)
    values (p_cuenta_id, auth.uid(), pg_catalog.now());
  end if;

  insert into public.recibo_exclusiones_historial (cuenta_id, accion, cambiado_por, cambiado_en)
  values (
    p_cuenta_id,
    case when p_incluir then 'incluir'::public.recibo_inclusion_accion else 'excluir'::public.recibo_inclusion_accion end,
    auth.uid(),
    pg_catalog.now()
  );
  return true;
end;
$$;

revoke execute on function public.recibo_inclusion_cambiar(uuid, boolean) from public, anon;
grant execute on function public.recibo_inclusion_cambiar(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Receipt registration: an excluded account receives none
-- ---------------------------------------------------------------------------
-- As in CR-8 (20261126234812_recibos_tipos_quitar.sql), plus the account's
-- profile share lock and the cuenta_excluida refusal. Same signature.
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

  -- CR-10: the account's profile row, share-locked, before the exclusion
  -- check: recibo_inclusion_cambiar takes it FOR UPDATE, so an upload and an
  -- exclusion of the same account queue and cannot both succeed.
  perform 1
  from public.profiles as e
  where e.id = p_empleado_id
  for share;
  if not exists (
    select 1
    from public.profiles as e
    where e.id = p_empleado_id
      and e.role in ('empleado'::public.app_role, 'admin'::public.app_role)
      and e.estado_cuenta = 'activa'::public.cuenta_estado
  ) then
    raise exception 'Not an active account' using errcode = '55000', hint = 'empleado_no_elegible';
  end if;
  if exists (select 1 from public.recibo_exclusiones as x where x.cuenta_id = p_empleado_id) then
    raise exception 'The account does not receive payslips' using errcode = '55000', hint = 'cuenta_excluida';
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
