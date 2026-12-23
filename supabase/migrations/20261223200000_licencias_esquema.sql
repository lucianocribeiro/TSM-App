-- F3-03: licencias (leave requests). PRD Fase 3 v0.3 §3, Constitution §13
-- (v0.20).
--
-- Database only: requests, their proofs (comprobantes), their history, the
-- private bucket and the functions that move a request between states. The
-- screens arrive with F3-04 and F3-05.
--
--   (new) ----------------> pendiente            licencia_pedir
--   (new) ----------------> aprobada             licencia_cargar_admin
--   pendiente ------------> comprobante_pedido   licencia_pedir_comprobante
--   comprobante_pedido ---> pendiente            licencia_registrar_comprobante (the owner)
--   pendiente, comprobante_pedido -> aprobada    licencia_aprobar
--   pendiente, comprobante_pedido -> rechazada   licencia_rechazar
--   pendiente, comprobante_pedido -> cancelada   licencia_cancelar
--
-- aprobada, rechazada and cancelada are final.
--
-- New typed refusals (HINT):
--   fechas_invalidas         22023  a date is missing or not finite, or hasta < desde
--   archivo_inexistente      22023  the proof's file is not in the bucket
--   motivo_requerido         22023  the Admin's reason is missing or blank
--   licencia_superpuesta     55000  overlaps another open or approved leave of the account
--   limite_comprobantes      55000  the leave already has 5 proofs
--   licencia_propia          55000  an Admin deciding on, or entering, their own leave
--   empleado_invalido        55000  the account is unknown or not active
--   estado_invalido          55000  the leave's state does not allow the change
--   licencia_inmutable       55000  a change to anything but the state, or a delete
--   cuenta_con_licencias     55000  the account cannot be purged
--   licencia_no_encontrada   P0002  unknown, or another account's (same answer)

create type public.licencia_tipo as enum (
  'vacaciones',
  'salud',
  'examen',
  'matrimonio',
  'maternidad_paternidad',
  'fallecimiento_familiar'
);

create type public.licencia_estado as enum (
  'pendiente',
  'comprobante_pedido',
  'aprobada',
  'rechazada',
  'cancelada'
);

-- ---------------------------------------------------------------------------
-- Object path convention: <empleado_id>/<licencia_id>/<uuid>.<pdf|jpg|png>
-- ---------------------------------------------------------------------------
-- As is_valid_legajo_doc_path (F1-06): lowercase UUIDs and one extension per
-- allowed MIME type; anything else does not match.
create function public.is_valid_licencia_path(path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    path ~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
      || '\.(pdf|jpg|png)$'
    ),
    false
  );
$$;

revoke execute on function public.is_valid_licencia_path(text) from public, anon;
grant execute on function public.is_valid_licencia_path(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.licencias (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.profiles (id) on delete restrict,
  tipo public.licencia_tipo not null,
  desde date not null,
  hasta date not null,
  estado public.licencia_estado not null default 'pendiente',
  -- The employee's optional note.
  nota text,
  -- Only when an Admin entered it on the employee's behalf.
  cargada_por_admin_id uuid references public.profiles (id) on delete restrict,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),

  constraint licencias_fechas check (hasta >= desde),
  constraint licencias_nota check (char_length(nota) <= 500)
);

create index licencias_empleado_desde_idx on public.licencias (empleado_id, desde);
create index licencias_estado_idx on public.licencias (estado);
create index licencias_cargada_por_idx on public.licencias (cargada_por_admin_id);

create table public.licencia_comprobantes (
  id uuid primary key default gen_random_uuid(),
  licencia_id uuid not null references public.licencias (id) on delete restrict,
  archivo_path text not null unique,
  subido_por uuid not null references public.profiles (id) on delete restrict,
  subido_en timestamptz not null default now(),

  -- The second folder is this leave; the first one, its owner, is checked by
  -- licencia_registrar_comprobante (a CHECK cannot read the leave).
  constraint licencia_comprobantes_archivo_path_valido
    check (
      public.is_valid_licencia_path(archivo_path)
      and split_part(archivo_path, '/', 2) = licencia_id::text
    )
);

create index licencia_comprobantes_licencia_idx on public.licencia_comprobantes (licencia_id);
create index licencia_comprobantes_subido_por_idx on public.licencia_comprobantes (subido_por);

create table public.licencia_historial (
  id uuid primary key default gen_random_uuid(),
  licencia_id uuid not null references public.licencias (id) on delete restrict,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  -- Null on the line of the creation.
  estado_anterior public.licencia_estado,
  estado_nuevo public.licencia_estado not null,
  -- The Admin's reason (reject, ask for a proof). The employee reads it.
  comentario text,
  creado_en timestamptz not null default now(),

  constraint licencia_historial_comentario check (char_length(comentario) <= 500)
);

create index licencia_historial_licencia_idx on public.licencia_historial (licencia_id, creado_en);
create index licencia_historial_actor_idx on public.licencia_historial (actor_id);

-- ---------------------------------------------------------------------------
-- Guard triggers
-- ---------------------------------------------------------------------------
-- licencias: after the creation only estado and actualizada_en change, and
-- only from the functions below. Those are SECURITY DEFINER, so inside them
-- current_user is their owner; a direct write runs as an API role, the
-- service role included. Never deleted.
create function public.licencias_proteger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and current_user not in ('anon', 'authenticated', 'service_role')
    and pg_catalog.to_jsonb(new) - array['estado', 'actualizada_en']
      = pg_catalog.to_jsonb(old) - array['estado', 'actualizada_en']
  then
    return new;
  end if;
  raise exception 'A leave only changes its state, through its functions'
    using errcode = '55000', hint = 'licencia_inmutable';
end;
$$;

revoke execute on function public.licencias_proteger() from public, anon, authenticated;

create trigger licencias_proteger
  before update or delete on public.licencias
  for each row
  execute function public.licencias_proteger();

-- Proofs and history: append-only for every role, with the shared guard of
-- F2-02 (hint registro_inmutable).
create trigger licencia_comprobantes_solo_agregar
  before update or delete on public.licencia_comprobantes
  for each row
  execute function public.recibos_solo_agregar();

create trigger licencia_historial_solo_agregar
  before update or delete on public.licencia_historial
  for each row
  execute function public.recibos_solo_agregar();

-- ---------------------------------------------------------------------------
-- RLS and grants: read only
-- ---------------------------------------------------------------------------
alter table public.licencias enable row level security;
alter table public.licencia_comprobantes enable row level security;
alter table public.licencia_historial enable row level security;

revoke all on table public.licencias, public.licencia_comprobantes, public.licencia_historial
  from anon, authenticated;
grant select on table public.licencias, public.licencia_comprobantes, public.licencia_historial
  to authenticated;

create policy licencias_select_propias_o_admin
  on public.licencias
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (empleado_id = (select auth.uid()) and (select public.cuenta_activa()))
  );

create policy licencia_comprobantes_select_propios_o_admin
  on public.licencia_comprobantes
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.cuenta_activa())
      and exists (
        select 1 from public.licencias as l
        where l.id = licencia_id and l.empleado_id = (select auth.uid())
      )
    )
  );

create policy licencia_historial_select_propio_o_admin
  on public.licencia_historial
  for select
  to authenticated
  using (
    (select public.is_admin())
    or (
      (select public.cuenta_activa())
      and exists (
        select 1 from public.licencias as l
        where l.id = licencia_id and l.empleado_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Bucket (private). Idempotent, as the legajo-docs migration.
-- ---------------------------------------------------------------------------
-- 10 MB = 10485760 bytes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'licencias',
  'licencias',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- SELECT (download, signed URL): an Admin, every object; the owner, only the
-- ones in their folder that a proof of their own leave references (read
-- under that table's RLS), as the recibos bucket.
create policy licencias_storage_select_propio_o_admin
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'licencias'
    and (
      (select public.is_admin())
      or (
        (select public.cuenta_activa())
        and split_part(objects.name, '/', 1) = (select auth.uid())::text
        and exists (
          select 1 from public.licencia_comprobantes as c
          where c.archivo_path = objects.name
        )
      )
    )
  );

-- INSERT (upload with the caller's own session, as legajo-docs): a valid
-- path in the folder of an existing leave and its owner, while
-- licencia_registrar_comprobante would take it: the owner on an open leave;
-- an Admin on someone else's open or approved one.
-- No UPDATE or DELETE policy: a proof is never overwritten or removed.
create policy licencias_storage_insert_propio_o_admin
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'licencias'
    and (select public.cuenta_activa())
    and public.is_valid_licencia_path(objects.name)
    and exists (
      select 1 from public.licencias as l
      where l.id::text = split_part(objects.name, '/', 2)
        and l.empleado_id::text = split_part(objects.name, '/', 1)
        and (
          (
            l.empleado_id = (select auth.uid())
            and l.estado in ('pendiente', 'comprobante_pedido')
          )
          or (
            l.empleado_id <> (select auth.uid())
            and (select public.is_admin())
            and l.estado in ('pendiente', 'comprobante_pedido', 'aprobada')
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- Internal helpers (no API role may execute them)
-- ---------------------------------------------------------------------------
-- Every function that creates or changes a leave takes these locks first, in
-- the order of purgar_cuenta: the active Admins by id, then the employee's
-- row. The employee's row makes two simultaneous requests of one account
-- wait for each other, so the overlap check of the second sees the first.
-- The Admins' rows are needed too: notifying them share-locks them, and in
-- another order two Admins asking at the same time would deadlock. NO KEY
-- UPDATE leaves the foreign-key checks of other writes alone.
create function public.licencia_bloquear(p_empleado uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1
  from public.profiles as p
  where p.role = 'admin' and p.estado_cuenta = 'activa'
  order by p.id
  for no key update;

  perform 1 from public.profiles as p where p.id = p_empleado for update;
end;
$$;

revoke execute on function public.licencia_bloquear(uuid) from public, anon, authenticated;

-- Creates a leave with its first history line. Called with the locks taken.
create function public.licencia_crear(
  p_empleado uuid,
  p_tipo public.licencia_tipo,
  p_desde date,
  p_hasta date,
  p_nota text,
  p_estado public.licencia_estado,
  p_admin uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (
    select 1 from public.licencias as l
    where l.empleado_id = p_empleado
      and l.estado in ('pendiente', 'comprobante_pedido', 'aprobada')
      and l.desde <= p_hasta
      and l.hasta >= p_desde
  ) then
    raise exception 'The leave overlaps another one of the account'
      using errcode = '55000', hint = 'licencia_superpuesta';
  end if;

  insert into public.licencias (empleado_id, tipo, desde, hasta, nota, estado, cargada_por_admin_id)
  values (
    p_empleado,
    p_tipo,
    p_desde,
    p_hasta,
    case when p_nota ~ '[^[:space:]]' then p_nota end,
    p_estado,
    p_admin
  )
  returning id into v_id;

  insert into public.licencia_historial (licencia_id, actor_id, estado_anterior, estado_nuevo)
  values (v_id, auth.uid(), null, p_estado);
  return v_id;
end;
$$;

revoke execute on function public.licencia_crear(
  uuid, public.licencia_tipo, date, date, text, public.licencia_estado, uuid
) from public, anon, authenticated;

-- Moves a leave to a state, with its history line.
create function public.licencia_cambiar_estado(
  p_licencia uuid,
  p_anterior public.licencia_estado,
  p_nuevo public.licencia_estado,
  p_comentario text
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.licencias
  set estado = p_nuevo, actualizada_en = pg_catalog.now()
  where id = p_licencia;

  insert into public.licencia_historial (licencia_id, actor_id, estado_anterior, estado_nuevo, comentario)
  values (p_licencia, auth.uid(), p_anterior, p_nuevo, p_comentario);
end;
$$;

revoke execute on function public.licencia_cambiar_estado(
  uuid, public.licencia_estado, public.licencia_estado, text
) from public, anon, authenticated;

-- licencia_pendiente to every active Admin but the leave's owner.
create function public.licencia_notificar_admins(p_licencia uuid, p_empleado uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.notificacion_crear(p.id, 'licencia_pendiente', p_licencia)
  from public.profiles as p
  where p.role = 'admin'
    and p.estado_cuenta = 'activa'
    and p.id <> p_empleado;
end;
$$;

revoke execute on function public.licencia_notificar_admins(uuid, uuid) from public, anon, authenticated;

-- An Admin's decision on someone else's leave: guard, locks, checks, state,
-- history and the owner's notification. An owner deactivated meanwhile gets
-- none (notificacion_crear would refuse, and the request could never be
-- closed).
create function public.licencia_decidir(
  p_licencia uuid,
  p_desde_estados public.licencia_estado[],
  p_nuevo public.licencia_estado,
  p_comentario text,
  p_notificacion public.notificacion_tipo
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_licencia public.licencias%rowtype;
begin
  select * into v_licencia from public.licencias where id = p_licencia;
  if not found then
    raise exception 'Leave not found' using errcode = 'P0002', hint = 'licencia_no_encontrada';
  end if;
  if v_licencia.empleado_id = auth.uid() then
    raise exception 'An Admin cannot decide on their own leave'
      using errcode = '55000', hint = 'licencia_propia';
  end if;

  perform public.licencia_bloquear(v_licencia.empleado_id);
  -- The caller may have lost Admin rights while waiting.
  if not public.is_admin() then
    raise exception 'Only an active admin can decide on leaves' using errcode = '42501';
  end if;

  select * into v_licencia from public.licencias where id = p_licencia for update;
  if v_licencia.estado <> all (p_desde_estados) then
    raise exception 'The leave does not allow this change'
      using errcode = '55000', hint = 'estado_invalido';
  end if;

  perform public.licencia_cambiar_estado(p_licencia, v_licencia.estado, p_nuevo, p_comentario);

  perform public.notificacion_crear(p.id, p_notificacion, p_licencia)
  from public.profiles as p
  where p.id = v_licencia.empleado_id and p.estado_cuenta = 'activa';
end;
$$;

revoke execute on function public.licencia_decidir(
  uuid, public.licencia_estado[], public.licencia_estado, text, public.notificacion_tipo
) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The employee's functions (any active account, on its own leaves)
-- ---------------------------------------------------------------------------
create function public.licencia_pedir(
  p_tipo public.licencia_tipo,
  p_desde date,
  p_hasta date,
  p_nota text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.cuenta_activa() then
    raise exception 'Only an active account can ask for a leave' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null
    or not pg_catalog.isfinite(p_desde) or not pg_catalog.isfinite(p_hasta)
    or p_hasta < p_desde
  then
    raise exception 'Invalid dates' using errcode = '22023', hint = 'fechas_invalidas';
  end if;

  perform public.licencia_bloquear(auth.uid());
  -- The account may have been deactivated while waiting.
  if not public.cuenta_activa() then
    raise exception 'Only an active account can ask for a leave' using errcode = '42501';
  end if;

  v_id := public.licencia_crear(auth.uid(), p_tipo, p_desde, p_hasta, p_nota, 'pendiente', null);
  perform public.licencia_notificar_admins(v_id, auth.uid());
  return v_id;
end;
$$;

-- The owner on an open leave, or an Admin on someone else's open or approved
-- one. When the owner answers a request for a proof, the leave goes back to
-- pendiente and the Admins are told; an Admin's upload never changes it.
create function public.licencia_registrar_comprobante(p_licencia uuid, p_archivo_path text)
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
  -- Without this, a path with no file would answer a request for a proof.
  if not exists (
    select 1 from storage.objects as o
    where o.bucket_id = 'licencias' and o.name = p_archivo_path
  ) then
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

-- The owner only. An Admin, who reads every leave, is told so (42501);
-- anyone else gets the answer of an unknown one.
create function public.licencia_cancelar(p_licencia uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_licencia public.licencias%rowtype;
begin
  if not public.cuenta_activa() then
    raise exception 'Only an active account can cancel its leaves' using errcode = '42501';
  end if;

  select * into v_licencia from public.licencias where id = p_licencia;
  if v_licencia.id is null or (v_licencia.empleado_id <> auth.uid() and not public.is_admin()) then
    raise exception 'Leave not found' using errcode = 'P0002', hint = 'licencia_no_encontrada';
  end if;
  if v_licencia.empleado_id <> auth.uid() then
    raise exception 'Only its owner can cancel a leave' using errcode = '42501';
  end if;

  perform public.licencia_bloquear(v_licencia.empleado_id);
  if not public.cuenta_activa() then
    raise exception 'Only an active account can cancel its leaves' using errcode = '42501';
  end if;

  select * into v_licencia from public.licencias where id = p_licencia for update;
  if v_licencia.estado not in ('pendiente', 'comprobante_pedido') then
    raise exception 'The leave cannot be cancelled'
      using errcode = '55000', hint = 'estado_invalido';
  end if;

  perform public.licencia_cambiar_estado(p_licencia, v_licencia.estado, 'cancelada', null);
end;
$$;

-- ---------------------------------------------------------------------------
-- The Admin's functions (someone else's leaves)
-- ---------------------------------------------------------------------------
create function public.licencia_aprobar(p_licencia uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can decide on leaves' using errcode = '42501';
  end if;
  perform public.licencia_decidir(
    p_licencia, array['pendiente', 'comprobante_pedido']::public.licencia_estado[],
    'aprobada', null, 'licencia_aprobada'
  );
end;
$$;

create function public.licencia_rechazar(p_licencia uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can decide on leaves' using errcode = '42501';
  end if;
  if p_motivo is null or p_motivo !~ '[^[:space:]]' then
    raise exception 'A reason is required' using errcode = '22023', hint = 'motivo_requerido';
  end if;
  perform public.licencia_decidir(
    p_licencia, array['pendiente', 'comprobante_pedido']::public.licencia_estado[],
    'rechazada', p_motivo, 'licencia_rechazada'
  );
end;
$$;

create function public.licencia_pedir_comprobante(p_licencia uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can decide on leaves' using errcode = '42501';
  end if;
  if p_motivo is null or p_motivo !~ '[^[:space:]]' then
    raise exception 'A reason is required' using errcode = '22023', hint = 'motivo_requerido';
  end if;
  perform public.licencia_decidir(
    p_licencia, array['pendiente']::public.licencia_estado[],
    'comprobante_pedido', p_motivo, 'licencia_comprobante_pedido'
  );
end;
$$;

create function public.licencia_cargar_admin(
  p_empleado uuid,
  p_tipo public.licencia_tipo,
  p_desde date,
  p_hasta date,
  p_nota text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can enter leaves' using errcode = '42501';
  end if;
  if p_empleado = auth.uid() then
    raise exception 'An Admin cannot enter their own leave'
      using errcode = '55000', hint = 'licencia_propia';
  end if;
  if p_desde is null or p_hasta is null
    or not pg_catalog.isfinite(p_desde) or not pg_catalog.isfinite(p_hasta)
    or p_hasta < p_desde
  then
    raise exception 'Invalid dates' using errcode = '22023', hint = 'fechas_invalidas';
  end if;

  perform public.licencia_bloquear(p_empleado);
  if not public.is_admin() then
    raise exception 'Only an active admin can enter leaves' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles as p
    where p.id = p_empleado and p.estado_cuenta = 'activa'
  ) then
    raise exception 'Unknown or inactive account'
      using errcode = '55000', hint = 'empleado_invalido';
  end if;

  v_id := public.licencia_crear(p_empleado, p_tipo, p_desde, p_hasta, p_nota, 'aprobada', auth.uid());
  perform public.notificacion_crear(p_empleado, 'licencia_aprobada', v_id);
  return v_id;
end;
$$;

revoke execute on function
  public.licencia_pedir(public.licencia_tipo, date, date, text),
  public.licencia_registrar_comprobante(uuid, text),
  public.licencia_cancelar(uuid),
  public.licencia_aprobar(uuid),
  public.licencia_rechazar(uuid, text),
  public.licencia_pedir_comprobante(uuid, text),
  public.licencia_cargar_admin(uuid, public.licencia_tipo, date, date, text)
from public, anon;
grant execute on function
  public.licencia_pedir(public.licencia_tipo, date, date, text),
  public.licencia_registrar_comprobante(uuid, text),
  public.licencia_cancelar(uuid),
  public.licencia_aprobar(uuid),
  public.licencia_rechazar(uuid, text),
  public.licencia_pedir_comprobante(uuid, text),
  public.licencia_cargar_admin(uuid, public.licencia_tipo, date, date, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Account purge: an account with leaves stays
-- ---------------------------------------------------------------------------
-- As in 20261223130000_notificaciones.sql, plus the typed refusal below,
-- after the existing ones and before any delete. Nothing else changes; create
-- or replace keeps the grants.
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

  -- F3-03: the leaves this account is part of (its own, the ones it entered
  -- as Admin, the proofs it uploaded, the history lines it wrote) are kept,
  -- so the account stays.
  if exists (
      select 1 from public.licencias as l
      where l.empleado_id = p_profile_id or l.cargada_por_admin_id = p_profile_id
    )
    or exists (
      select 1 from public.licencia_comprobantes as c
      where c.subido_por = p_profile_id
    )
    or exists (
      select 1 from public.licencia_historial as h
      where h.actor_id = p_profile_id
    )
  then
    raise exception 'The account has leaves'
      using errcode = '55000', hint = 'cuenta_con_licencias';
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
