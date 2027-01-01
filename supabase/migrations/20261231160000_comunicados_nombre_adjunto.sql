-- CR-12: the real name of an announcement's attachments.
--
-- comunicado_adjuntos gets the name of the file the Admin chose, shown as
-- text and never part of the path. comunicado_publicar and comunicado_editar
-- take each new attachment as a pair, {"ruta": <path>, "nombre": <name>}:
-- the type of that parameter changes, so they are dropped and created again
-- with the same checks, hints and grants, plus nombre_adjunto_invalido.
-- Every other rule of 20261230190000_comunicados_esquema.sql stands.

-- ---------------------------------------------------------------------------
-- The name
-- ---------------------------------------------------------------------------
-- Up to 200 characters, not blank, no slash of either kind (it is a name, not
-- a path) and no control character.
create function interno.comunicado_nombre_valido(p_nombre text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    pg_catalog.char_length(p_nombre) <= 200
      and p_nombre ~ '[^[:space:]]'
      and p_nombre !~ '[/\\\u0001-\u001f\u007f-\u009f]',
    false
  );
$$;

-- For the check constraint: only the functions below and the service role
-- ever insert a row.
revoke execute on function interno.comunicado_nombre_valido(text) from public, anon, authenticated;
grant execute on function interno.comunicado_nombre_valido(text) to service_role;

alter table public.comunicado_adjuntos add column nombre text;

-- The attachments from before have no name on record: each keeps the text the
-- app has shown for it until now, by its place in the announcement. Their
-- trigger refuses every update, so it is off for this statement only.
alter table public.comunicado_adjuntos disable trigger comunicado_adjuntos_proteger;
update public.comunicado_adjuntos as a
set nombre = pg_catalog.format(
  'Adjunto %s (%s)', x.lugar, pg_catalog.upper(pg_catalog.split_part(a.archivo_path, '.', 2))
)
from (
  select b.id, pg_catalog.row_number() over (partition by b.comunicado_id order by b.subido_en, b.id) as lugar
  from public.comunicado_adjuntos as b
) as x
where x.id = a.id;
alter table public.comunicado_adjuntos enable trigger comunicado_adjuntos_proteger;

alter table public.comunicado_adjuntos
  alter column nombre set not null,
  add constraint comunicado_adjuntos_nombre_valido check (interno.comunicado_nombre_valido(nombre));

-- ---------------------------------------------------------------------------
-- The functions, with the name of each attachment
-- ---------------------------------------------------------------------------
drop function public.comunicado_publicar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], text[]);
drop function public.comunicado_editar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], text[], uuid[]);
drop function interno.comunicado_agregar_adjuntos(uuid, text[]);

-- The attachments: each exactly {"ruta": <text>, "nombre": <text>}, at most 5
-- in total, each with a valid name, in the announcement's folder and already
-- stored. Each file's row stays locked
-- until the end, so it cannot be deleted meanwhile; always by path. A path
-- given twice is one attachment.
create function interno.comunicado_agregar_adjuntos(p_id uuid, p_adjuntos jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_adjunto record;
begin
  if p_adjuntos is null then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p_adjuntos) <> 'array' then
    raise exception 'The attachments are not a list'
      using errcode = '22023', hint = 'archivo_inexistente';
  end if;

  -- The shape of every item, before anything reads it: ->> would turn a
  -- number into text and overlook any other key. An item with no usable path
  -- (or with more than a path and a name) is not a file; one that only lacks
  -- a text name has an invalid name.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_adjuntos) as x (item)
    where case
      when pg_catalog.jsonb_typeof(x.item) <> 'object' then true
      else x.item - 'ruta' - 'nombre' <> '{}'::jsonb
        or pg_catalog.jsonb_typeof(x.item -> 'ruta') is distinct from 'string'
    end
  ) then
    raise exception 'An attachment is not a path and a name'
      using errcode = '22023', hint = 'archivo_inexistente';
  end if;
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_adjuntos) as x (item)
    where pg_catalog.jsonb_typeof(x.item -> 'nombre') is distinct from 'string'
  ) then
    raise exception 'The name of an attachment is not text'
      using errcode = '22023', hint = 'nombre_adjunto_invalido';
  end if;

  if (select pg_catalog.count(*) from public.comunicado_adjuntos as a where a.comunicado_id = p_id)
    + (select pg_catalog.count(distinct x.item ->> 'ruta') from pg_catalog.jsonb_array_elements(p_adjuntos) as x (item)) > 5
  then
    raise exception 'An announcement takes up to 5 attachments'
      using errcode = '55000', hint = 'limite_adjuntos';
  end if;

  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_adjuntos) as x (item)
    where not interno.comunicado_nombre_valido(x.item ->> 'nombre')
  ) then
    raise exception 'The name of an attachment is not valid'
      using errcode = '22023', hint = 'nombre_adjunto_invalido';
  end if;

  for v_adjunto in
    select distinct on (x.item ->> 'ruta') x.item ->> 'ruta' as ruta, x.item ->> 'nombre' as nombre
    from pg_catalog.jsonb_array_elements(p_adjuntos) with ordinality as x (item, lugar)
    order by x.item ->> 'ruta', x.lugar
  loop
    if interno.comunicado_ruta_valida(v_adjunto.ruta)
      and pg_catalog.split_part(v_adjunto.ruta, '/', 1) = p_id::text
    then
      perform 1
      from storage.objects as o
      where o.bucket_id = 'comunicados' and o.name = v_adjunto.ruta
      for update;
      if found then
        insert into public.comunicado_adjuntos (comunicado_id, archivo_path, nombre, subido_por)
        values (p_id, v_adjunto.ruta, v_adjunto.nombre, auth.uid());
        continue;
      end if;
    end if;
    raise exception 'The file is not stored in the announcement''s folder'
      using errcode = '22023', hint = 'archivo_inexistente';
  end loop;
end;
$$;

revoke execute on function interno.comunicado_agregar_adjuntos(uuid, jsonb) from public, anon, authenticated;

-- As before, but for the type of p_adjuntos.
create function public.comunicado_publicar(
  p_id uuid,
  p_titulo text,
  p_cuerpo text,
  p_audiencia public.comunicado_audiencia,
  p_area uuid default null,
  p_sucursal uuid default null,
  p_personas uuid[] default '{}',
  p_adjuntos jsonb default '[]'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can write announcements' using errcode = '42501';
  end if;
  perform interno.comunicado_validar(p_titulo, p_cuerpo, p_audiencia, p_area, p_sucursal, p_personas);
  perform interno.comunicado_bloquear();

  insert into public.comunicados (id, titulo, cuerpo, audiencia, area_id, sucursal_id, publicado_por)
  values (p_id, p_titulo, p_cuerpo, p_audiencia, p_area, p_sucursal, auth.uid());
  perform interno.comunicado_agregar_destinatarios(p_id, p_personas);
  perform interno.comunicado_agregar_adjuntos(p_id, p_adjuntos);
  perform interno.comunicado_notificar(p_id, 'comunicado_nuevo');
  return p_id;
end;
$$;

-- As before, but for the type of p_adjuntos_nuevos.
create function public.comunicado_editar(
  p_id uuid,
  p_titulo text,
  p_cuerpo text,
  p_audiencia public.comunicado_audiencia,
  p_area uuid default null,
  p_sucursal uuid default null,
  p_personas uuid[] default '{}',
  p_adjuntos_nuevos jsonb default '[]',
  p_adjuntos_quitar uuid[] default '{}'
)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quitados text[];
begin
  if not public.is_admin() then
    raise exception 'Only an active admin can write announcements' using errcode = '42501';
  end if;
  perform interno.comunicado_validar(p_titulo, p_cuerpo, p_audiencia, p_area, p_sucursal, p_personas);
  perform interno.comunicado_bloquear();

  perform 1 from public.comunicados as c where c.id = p_id for update;
  if not found then
    raise exception 'Announcement not found' using errcode = 'P0002', hint = 'comunicado_no_encontrado';
  end if;

  -- An id that is not one of its attachments (removed meanwhile, or of
  -- another announcement) refuses the whole edit.
  if exists (
    select 1
    from pg_catalog.unnest(p_adjuntos_quitar) as x (id)
    where not exists (
      select 1 from public.comunicado_adjuntos as a where a.id = x.id and a.comunicado_id = p_id
    )
  ) then
    raise exception 'The attachment is not of this announcement'
      using errcode = '22023', hint = 'archivo_inexistente';
  end if;

  update public.comunicados
  set
    titulo = p_titulo,
    cuerpo = p_cuerpo,
    audiencia = p_audiencia,
    area_id = p_area,
    sucursal_id = p_sucursal,
    version = version + 1,
    editado_por = auth.uid(),
    editado_en = pg_catalog.now()
  where id = p_id;

  perform pg_catalog.set_config('tsm.comunicado_editar', p_id::text, true);
  delete from public.comunicado_destinatarios where comunicado_id = p_id;
  with quitados as (
    delete from public.comunicado_adjuntos
    where comunicado_id = p_id and id = any (p_adjuntos_quitar)
    returning archivo_path
  )
  select coalesce(pg_catalog.array_agg(q.archivo_path order by q.archivo_path), '{}'::text[])
  into v_quitados
  from quitados as q;
  perform pg_catalog.set_config('tsm.comunicado_editar', '', true);

  perform interno.comunicado_agregar_destinatarios(p_id, p_personas);
  perform interno.comunicado_agregar_adjuntos(p_id, p_adjuntos_nuevos);
  perform interno.comunicado_notificar(p_id, 'comunicado_editado');
  return v_quitados;
end;
$$;

revoke execute on function
  public.comunicado_publicar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], jsonb),
  public.comunicado_editar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], jsonb, uuid[])
from public, anon;
grant execute on function
  public.comunicado_publicar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], jsonb),
  public.comunicado_editar(uuid, text, text, public.comunicado_audiencia, uuid, uuid, uuid[], jsonb, uuid[])
to authenticated;
