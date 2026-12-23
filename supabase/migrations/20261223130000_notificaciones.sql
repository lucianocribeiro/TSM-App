-- F3-02: in-app notifications (PRD Fase 3 v0.1, Constitution §12 v0.19).
--
-- Infrastructure only: no module creates a notification yet. One row per
-- recipient. No free text and no personal data: the screen text comes from
-- the app's copy by type, and any detail is read from the entity.
--
-- Each account reads only its own rows, an Admin included (unlike every
-- other table). Rows are written only by the SECURITY DEFINER functions
-- below; the only change is marking a row read, once; the only delete is the
-- one inside purgar_cuenta.
--
-- New typed refusals (HINT):
--   notificacion_inmutable      a change other than marking read, or a delete
--   destinatario_invalido       the recipient is unknown or not active
--   notificacion_no_encontrada  unknown, or another account's (same answer)

create type public.notificacion_tipo as enum (
  'licencia_pendiente',
  'licencia_aprobada',
  'licencia_rechazada',
  'licencia_comprobante_pedido',
  'comunicado_nuevo'
);

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  destinatario_id uuid not null references public.profiles (id) on delete restrict,
  tipo public.notificacion_tipo not null,
  -- The request or announcement it refers to. No foreign key yet: those
  -- tables do not exist (F3-03, F3-07).
  entidad_id uuid,
  creada_en timestamptz not null default now(),
  leida_en timestamptz
);

create index notificaciones_destinatario_idx
  on public.notificaciones (destinatario_id, leida_en, creada_en desc);

-- ---------------------------------------------------------------------------
-- Immutability, for every role (the service role included)
-- ---------------------------------------------------------------------------
-- UPDATE: only leida_en, only from null to a value. DELETE: only inside
-- purgar_cuenta's transaction, for the purged account's rows (a
-- transaction-local setting it sets and clears; set_config is not reachable
-- through PostgREST).
create function public.notificaciones_proteger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.destinatario_id::text = pg_catalog.current_setting('tsm.purgar_notificaciones', true) then
      return old;
    end if;
    raise exception 'A notification cannot be deleted'
      using errcode = '55000', hint = 'notificacion_inmutable';
  end if;
  if old.leida_en is null
    and new.leida_en is not null
    and pg_catalog.to_jsonb(new) - 'leida_en' = pg_catalog.to_jsonb(old) - 'leida_en'
  then
    return new;
  end if;
  raise exception 'A notification can only be marked as read, once'
    using errcode = '55000', hint = 'notificacion_inmutable';
end;
$$;

revoke execute on function public.notificaciones_proteger() from public, anon, authenticated;

create trigger notificaciones_proteger
  before update or delete on public.notificaciones
  for each row
  execute function public.notificaciones_proteger();

-- ---------------------------------------------------------------------------
-- RLS and grants: own rows, read only
-- ---------------------------------------------------------------------------
alter table public.notificaciones enable row level security;

revoke all on table public.notificaciones from anon, authenticated;
grant select on table public.notificaciones to authenticated;

-- No is_admin() here, on purpose: an Admin reads only their own.
create policy notificaciones_select_propias
  on public.notificaciones
  for select
  to authenticated
  using ((select public.cuenta_activa()) and destinatario_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Create
-- ---------------------------------------------------------------------------
-- Called only by other SECURITY DEFINER functions, each with its own role
-- guard: no API user may execute it, so the grant is the guard. It does not
-- check auth.uid(): the caller acts for someone else by definition.
-- The recipient's profile row is share-locked, so a deactivation or a purge
-- of the same account waits for this one, or is seen here.
create function public.notificacion_crear(
  p_destinatario uuid,
  p_tipo public.notificacion_tipo,
  p_entidad uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform 1
  from public.profiles as p
  where p.id = p_destinatario
    and p.estado_cuenta = 'activa'::public.cuenta_estado
  for share;
  if not found then
    raise exception 'Unknown or inactive recipient'
      using errcode = '55000', hint = 'destinatario_invalido';
  end if;

  insert into public.notificaciones (destinatario_id, tipo, entidad_id)
  values (p_destinatario, p_tipo, p_entidad)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.notificacion_crear(uuid, public.notificacion_tipo, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Mark as read
-- ---------------------------------------------------------------------------
-- The recipient only, any role, active account. Already read: nothing
-- changes. Another account's or an unknown id: the same refusal, so it does
-- not tell whether the id exists.
create function public.notificacion_marcar_leida(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.cuenta_activa() then
    raise exception 'Only an active account can mark its notifications' using errcode = '42501';
  end if;

  update public.notificaciones as n
  set leida_en = pg_catalog.now()
  where n.id = p_id
    and n.destinatario_id = auth.uid()
    and n.leida_en is null;
  if found then
    return;
  end if;

  if not exists (
    select 1 from public.notificaciones as n
    where n.id = p_id and n.destinatario_id = auth.uid()
  ) then
    raise exception 'Notification not found'
      using errcode = 'P0002', hint = 'notificacion_no_encontrada';
  end if;
end;
$$;

revoke execute on function public.notificacion_marcar_leida(uuid) from public, anon;
grant execute on function public.notificacion_marcar_leida(uuid) to authenticated;

-- Every unread notification of the caller. Returns how many it marked.
create function public.notificaciones_marcar_todas_leidas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_marcadas integer;
begin
  if not public.cuenta_activa() then
    raise exception 'Only an active account can mark its notifications' using errcode = '42501';
  end if;

  update public.notificaciones as n
  set leida_en = pg_catalog.now()
  where n.destinatario_id = auth.uid()
    and n.leida_en is null;
  get diagnostics v_marcadas = row_count;
  return v_marcadas;
end;
$$;

revoke execute on function public.notificaciones_marcar_todas_leidas() from public, anon;
grant execute on function public.notificaciones_marcar_todas_leidas() to authenticated;

-- ---------------------------------------------------------------------------
-- Account purge: the account's notifications go with it
-- ---------------------------------------------------------------------------
-- As in 20261127132453_recibos_inclusion.sql, plus the delete of the
-- account's notifications right before its profile. No typed refusal, on
-- purpose (Constitution §12): they are not evidence, and a refusal would keep
-- any account that got a general announcement from ever being purged. Every
-- refusal, its order and the returned summary are unchanged; create or
-- replace keeps the grants.
create or replace function public.purgar_cuenta(p_profile_id uuid, p_email_confirmacion text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cuenta public.profiles%rowtype;
  email_cuenta text;
  target_legajo uuid;
  admins_activos integer;
  resumen jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can purge accounts' using errcode = '42501';
  end if;
  if p_profile_id = auth.uid() then
    raise exception 'An account cannot be purged by itself'
      using errcode = '55000', hint = 'cuenta_propia';
  end if;

  perform 1
  from public.profiles as p
  where p.role = 'admin' and p.estado_cuenta = 'activa'
  order by p.id
  for update;

  -- The caller may have lost Admin rights, or been purged, while waiting.
  if not public.is_admin() then
    raise exception 'Only an admin can purge accounts' using errcode = '42501';
  end if;

  select * into cuenta from public.profiles where id = p_profile_id for update;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;

  -- Exact match: no trimming, no case folding.
  select u.email into email_cuenta from auth.users as u where u.id = p_profile_id;
  if email_cuenta is null or email_cuenta is distinct from p_email_confirmacion then
    raise exception 'The confirmation email does not match'
      using errcode = '55000', hint = 'email_no_coincide';
  end if;

  if cuenta.role = 'admin' and cuenta.estado_cuenta = 'activa' then
    select pg_catalog.count(*) into admins_activos
    from public.profiles as p
    where p.role = 'admin' and p.estado_cuenta = 'activa';
    if admins_activos <= 1 then
      raise exception 'The last active admin cannot be purged'
        using errcode = '55000', hint = 'ultimo_admin';
    end if;
  end if;

  select l.id into target_legajo from public.legajos as l where l.profile_id = p_profile_id;

  -- Other accounts' history, the lists' history or the export log names this
  -- account: it must stay.
  if exists (
      select 1 from public.legajo_documentos as d
      where (d.uploaded_by = p_profile_id or d.revisado_por = p_profile_id)
        and d.legajo_id is distinct from target_legajo
    )
    or exists (
      select 1 from public.solicitudes_cambio as s
      where (s.revisado_por = p_profile_id or s.solicitado_por = p_profile_id)
        and s.legajo_id is distinct from target_legajo
    )
    or exists (
      select 1 from public.cuenta_eventos as e
      where e.actor_id = p_profile_id and e.profile_id <> p_profile_id
    )
    or exists (
      select 1 from public.catalogo_eventos as c
      where c.actor_id = p_profile_id
    )
    or exists (
      select 1 from public.exportaciones as x
      where x.actor_id = p_profile_id
    )
  then
    raise exception 'The account is named in other accounts'' history'
      using errcode = '55000', hint = 'historial_otras_cuentas';
  end if;

  -- CR-10: the receipts history this account is part of, as the account or
  -- as the author (exclusions and their log, CR-10; removed receipts, CR-8):
  -- kept, so the account stays (a typed refusal instead of the foreign-key
  -- error at the profile delete).
  if exists (
      select 1 from public.recibo_exclusiones as x
      where x.cuenta_id = p_profile_id or x.excluida_por = p_profile_id
    )
    or exists (
      select 1 from public.recibo_exclusiones_historial as h
      where h.cuenta_id = p_profile_id or h.cambiado_por = p_profile_id
    )
    or exists (
      select 1 from public.recibo_quitados as q
      where q.empleado_id = p_profile_id or q.quitado_por = p_profile_id
    )
  then
    raise exception 'The account has receipts history'
      using errcode = '55000', hint = 'cuenta_con_historial_recibos';
  end if;

  resumen := pg_catalog.jsonb_build_object(
    'documentos', (select pg_catalog.count(*) from public.legajo_documentos as d where d.legajo_id = target_legajo),
    'hijos', (select pg_catalog.count(*) from public.legajo_hijos as h where h.legajo_id = target_legajo),
    'solicitudes', (select pg_catalog.count(*) from public.solicitudes_cambio as s where s.legajo_id = target_legajo),
    'eventos', (select pg_catalog.count(*) from public.cuenta_eventos as e where e.profile_id = p_profile_id)
  );

  -- F3-02: the account's notifications go with it (they are not evidence).
  -- The transaction-local setting opens the delete for this account's rows
  -- only (notificaciones_proteger); a refusal below undoes it all.
  perform pg_catalog.set_config('tsm.purgar_notificaciones', p_profile_id::text, true);
  delete from public.notificaciones where destinatario_id = p_profile_id;
  perform pg_catalog.set_config('tsm.purgar_notificaciones', '', true);

  delete from public.profiles where id = p_profile_id;

  return resumen;
end;
$$;
