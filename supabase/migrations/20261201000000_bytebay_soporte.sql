-- Byte Bay: módulo de soporte con mensajes guardados en Supabase.
-- El visitante puede enviar mensajes sin cuenta. El panel solo lo lee el jefe.
-- La IP completa nunca se guarda: se conserva hash y prefijo de red.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- 1) Tabla
-- ---------------------------------------------------------------------------

create table if not exists public.bb_soporte_mensajes (
  id bigint generated always as identity primary key,
  visitor_id text,
  ip_hash text,
  ip_red cidr,
  ip_etiqueta text,
  customer_id bigint,
  nombre text not null,
  correo text not null,
  asunto text not null,
  mensaje text not null,
  canal text not null default 'web',
  estado text not null default 'nuevo',
  leido_en timestamptz,
  respondido_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

alter table public.bb_soporte_mensajes drop constraint if exists bb_soporte_mensajes_canal_check;
alter table public.bb_soporte_mensajes add constraint bb_soporte_mensajes_canal_check
  check (canal in ('web', 'whatsapp'));
alter table public.bb_soporte_mensajes drop constraint if exists bb_soporte_mensajes_estado_check;
alter table public.bb_soporte_mensajes add constraint bb_soporte_mensajes_estado_check
  check (estado in ('nuevo', 'en_proceso', 'resuelto', 'cerrado', 'spam'));

create index if not exists bb_soporte_mensajes_fecha_idx
  on public.bb_soporte_mensajes (creado_en desc);
create index if not exists bb_soporte_mensajes_estado_idx
  on public.bb_soporte_mensajes (estado, creado_en desc);
create index if not exists bb_soporte_mensajes_visitante_idx
  on public.bb_soporte_mensajes (visitor_id, creado_en desc);
create index if not exists bb_soporte_mensajes_ip_idx
  on public.bb_soporte_mensajes (ip_hash);
create index if not exists bb_soporte_mensajes_cliente_idx
  on public.bb_soporte_mensajes (customer_id, creado_en desc);

alter table public.bb_soporte_mensajes enable row level security;
revoke all on public.bb_soporte_mensajes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Helpers privados
-- ---------------------------------------------------------------------------

create or replace function private.bb_soporte_texto(p_texto text, p_max integer)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  v := regexp_replace(coalesce(p_texto, ''), '[[:cntrl:]]', ' ', 'g');
  v := regexp_replace(v, '\s+', ' ', 'g');
  return left(btrim(v), greatest(p_max, 1));
end $$;

create or replace function private.bb_soporte_baneado(
  p_visitor_id text,
  p_ip_hash text,
  p_ip_red cidr,
  p_customer_id bigint
)
returns boolean language plpgsql security definer stable set search_path = '' as $$
begin
  if p_customer_id is not null and exists (
    select 1 from public.cuentas_clientes c
    where c.id = p_customer_id
      and (c.estado_cuenta <> 'activo' or c.deleted_at is not null)
  ) then
    return true;
  end if;

  return exists (
    select 1
    from public.bb_baneos b
    where b.activo
      and (b.expira_en is null or b.expira_en > now())
      and (
        (b.tipo = 'visitante' and b.valor = p_visitor_id)
        or (b.tipo in ('ip', 'ip_hash') and b.valor = p_ip_hash)
        or (b.tipo = 'cidr' and p_ip_red is not null and p_ip_red <<= b.valor::cidr)
        or (b.tipo = 'cuenta' and p_customer_id is not null and b.valor = p_customer_id::text)
      )
  );
end $$;

-- ---------------------------------------------------------------------------
-- 3) Envío público
-- ---------------------------------------------------------------------------

create or replace function public.bb_soporte_enviar(
  p_nombre text,
  p_correo text,
  p_asunto text,
  p_mensaje text,
  p_visitor_id text,
  p_canal text default 'web'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text := private.bb_soporte_texto(p_nombre, 80);
  v_correo text := lower(private.bb_soporte_texto(p_correo, 120));
  v_asunto text := private.bb_soporte_texto(p_asunto, 120);
  v_mensaje text := private.bb_soporte_texto(p_mensaje, 2000);
  v_visitante text := nullif(btrim(coalesce(p_visitor_id, '')), '');
  v_canal text := lower(btrim(coalesce(p_canal, 'web')));
  v_ip inet := private.bb_ip_actual();
  v_hash text;
  v_red cidr;
  v_etiqueta text;
  v_cliente bigint;
  v_conteo integer;
  v_id bigint;
begin
  if char_length(v_nombre) < 2 then
    raise exception 'Indica tu nombre.';
  end if;
  if v_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]{2,}$' then
    raise exception 'Indica un correo válido.';
  end if;
  if v_asunto = '' then
    v_asunto := 'Consulta general';
  end if;
  if char_length(v_mensaje) < 10 then
    raise exception 'Escribe un mensaje de al menos 10 caracteres.';
  end if;
  if v_visitante is not null and v_visitante !~ '^[A-Za-z0-9_-]{16,80}$' then
    v_visitante := null;
  end if;
  if v_canal not in ('web', 'whatsapp') then
    v_canal := 'web';
  end if;

  if v_ip is not null then
    v_hash := md5(host(v_ip));
    v_red := private.bb_red_cliente(v_ip);
    v_etiqueta := private.bb_ip_etiqueta(v_ip);
  end if;
  v_cliente := private.bb_cliente_id_actual();

  if v_visitante is not null then
    select count(*) into v_conteo
    from public.bb_soporte_mensajes
    where visitor_id = v_visitante and creado_en > now() - interval '1 hour';
    if v_conteo >= 5 then
      raise exception 'Has enviado varios mensajes. Espera un momento antes de escribirnos otra vez.';
    end if;
  end if;

  if v_hash is not null then
    select count(*) into v_conteo
    from public.bb_soporte_mensajes
    where ip_hash = v_hash and creado_en > now() - interval '1 hour';
    if v_conteo >= 6 then
      raise exception 'Se alcanzó el límite de mensajes desde esta red. Intenta más tarde.';
    end if;
  end if;

  select count(*) into v_conteo
  from public.bb_soporte_mensajes
  where correo = v_correo and creado_en > now() - interval '2 minutes';
  if v_conteo >= 2 then
    raise exception 'Espera un momento antes de enviar otro mensaje con el mismo correo.';
  end if;

  insert into public.bb_soporte_mensajes (
    visitor_id, ip_hash, ip_red, ip_etiqueta, customer_id,
    nombre, correo, asunto, mensaje, canal, estado, creado_en, actualizado_en
  ) values (
    v_visitante, v_hash, v_red, v_etiqueta, v_cliente,
    v_nombre, v_correo, v_asunto, v_mensaje, v_canal, 'nuevo', now(), now()
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- ---------------------------------------------------------------------------
-- 4) Panel administrativo
-- ---------------------------------------------------------------------------

create or replace function public.bb_admin_soporte_resumen()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');

  select jsonb_build_object(
    'total', count(*),
    'nuevos', count(*) filter (where estado = 'nuevo'),
    'en_proceso', count(*) filter (where estado = 'en_proceso'),
    'resueltos', count(*) filter (where estado in ('resuelto', 'cerrado')),
    'spam', count(*) filter (where estado = 'spam'),
    'hoy', count(*) filter (where creado_en >= current_date),
    'baneados', count(*) filter (where private.bb_soporte_baneado(visitor_id, ip_hash, ip_red, customer_id))
  )
  into v_resultado
  from public.bb_soporte_mensajes;

  return v_resultado;
end $$;

create or replace function public.bb_admin_soporte_listar(
  p_buscar text default null,
  p_estado text default 'todos',
  p_canal text default 'todos',
  p_baneo text default 'todos',
  p_desde timestamptz default null,
  p_hasta timestamptz default null,
  p_limite integer default 100
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_buscar text := lower(btrim(coalesce(p_buscar, '')));
  v_estado text := lower(btrim(coalesce(p_estado, 'todos')));
  v_canal text := lower(btrim(coalesce(p_canal, 'todos')));
  v_baneo text := lower(btrim(coalesce(p_baneo, 'todos')));
  v_limite integer := least(greatest(coalesce(p_limite, 100), 1), 200);
  v_resultado jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');

  if v_estado not in ('todos','nuevo','en_proceso','resuelto','cerrado','spam') then
    v_estado := 'todos';
  end if;
  if v_canal not in ('todos','web','whatsapp') then
    v_canal := 'todos';
  end if;
  if v_baneo not in ('todos','si','no') then
    v_baneo := 'todos';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'nombre', m.nombre,
      'correo', m.correo,
      'asunto', m.asunto,
      'mensaje', m.mensaje,
      'estado', m.estado,
      'canal', m.canal,
      'visitor_id', m.visitor_id,
      'ip_hash', m.ip_hash,
      'ip_red', m.ip_red::text,
      'ip_etiqueta', m.ip_etiqueta,
      'customer_id', m.customer_id,
      'cuenta_correo', c.correo,
      'baneado', private.bb_soporte_baneado(m.visitor_id, m.ip_hash, m.ip_red, m.customer_id),
      'leido_en', m.leido_en,
      'creado_en', m.creado_en,
      'actualizado_en', m.actualizado_en
    ) order by m.creado_en desc
  ), '[]'::jsonb)
  into v_resultado
  from (
    select m.*
    from public.bb_soporte_mensajes m
    where (v_estado = 'todos' or m.estado = v_estado)
      and (v_canal = 'todos' or m.canal = v_canal)
      and (p_desde is null or m.creado_en >= p_desde)
      and (p_hasta is null or m.creado_en <= p_hasta)
      and (v_buscar = ''
        or lower(m.nombre) like '%' || v_buscar || '%'
        or lower(m.correo) like '%' || v_buscar || '%'
        or lower(m.asunto) like '%' || v_buscar || '%'
        or lower(m.mensaje) like '%' || v_buscar || '%'
        or lower(coalesce(m.visitor_id, '')) like '%' || v_buscar || '%'
        or lower(coalesce(m.ip_etiqueta, '')) like '%' || v_buscar || '%'
        or lower(coalesce(m.ip_hash, '')) like '%' || v_buscar || '%'
        or lower(coalesce(m.ip_red::text, '')) like '%' || v_buscar || '%'
        or (m.customer_id is not null and m.customer_id::text like '%' || v_buscar || '%')
        or exists (
          select 1 from public.cuentas_clientes c2
          where c2.id = m.customer_id and lower(c2.correo) like '%' || v_buscar || '%'
        ))
      and (v_baneo = 'todos'
        or private.bb_soporte_baneado(m.visitor_id, m.ip_hash, m.ip_red, m.customer_id) = (v_baneo = 'si'))
    order by m.creado_en desc
    limit v_limite
  ) m
  left join public.cuentas_clientes c on c.id = m.customer_id;

  return v_resultado;
end $$;

create or replace function public.bb_admin_soporte_estado(
  p_id bigint,
  p_estado text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_estado text := lower(btrim(coalesce(p_estado, '')));
begin
  perform private.bb_exigir_acceso_admin('jefe');

  if v_estado not in ('nuevo','en_proceso','resuelto','cerrado','spam') then
    raise exception 'Estado de soporte no válido';
  end if;

  update public.bb_soporte_mensajes
  set estado = v_estado,
      leido_en = case when v_estado = 'nuevo' then leido_en else coalesce(leido_en, now()) end,
      respondido_por = case when v_estado = 'nuevo' then respondido_por else (select auth.uid()) end,
      actualizado_en = now()
  where id = p_id;

  if not found then
    raise exception 'Mensaje de soporte no encontrado';
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'estado', v_estado);
end $$;

create or replace function public.bb_admin_soporte_eliminar(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.bb_exigir_acceso_admin('jefe');

  delete from public.bb_soporte_mensajes where id = p_id;
  if not found then
    raise exception 'Mensaje de soporte no encontrado';
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end $$;

-- ---------------------------------------------------------------------------
-- 5) Permisos
-- ---------------------------------------------------------------------------

revoke all on function private.bb_soporte_texto(text, integer) from public, anon, authenticated;
revoke all on function private.bb_soporte_baneado(text, text, cidr, bigint) from public, anon, authenticated;

revoke all on function public.bb_soporte_enviar(text, text, text, text, text, text) from public;
grant execute on function public.bb_soporte_enviar(text, text, text, text, text, text) to anon, authenticated, service_role;

revoke all on function public.bb_admin_soporte_resumen() from public, anon, authenticated;
grant execute on function public.bb_admin_soporte_resumen() to authenticated, service_role;
revoke all on function public.bb_admin_soporte_listar(text, text, text, text, timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.bb_admin_soporte_listar(text, text, text, text, timestamptz, timestamptz, integer) to authenticated, service_role;
revoke all on function public.bb_admin_soporte_estado(bigint, text) from public, anon, authenticated;
grant execute on function public.bb_admin_soporte_estado(bigint, text) to authenticated, service_role;
revoke all on function public.bb_admin_soporte_eliminar(bigint) from public, anon, authenticated;
grant execute on function public.bb_admin_soporte_eliminar(bigint) to authenticated, service_role;

notify pgrst, 'reload schema';
