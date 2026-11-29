-- Byte Bay: historial de visitantes, búsqueda y baneos de cliente/IP.
-- El bloqueo vive en Supabase. El JavaScript de la tienda solo muestra el estado.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- 1) Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.bb_visitas_eventos (
  id bigint generated always as identity primary key,
  visitor_id text not null,
  ip_hash text,
  ip_red cidr,
  evento text not null check (evento in ('page_view','search','product_view','login','checkout','reclamo')),
  ruta text,
  busqueda text,
  producto_id bigint,
  customer_id bigint,
  creado_en timestamptz not null default now()
);

create index if not exists bb_visitas_eventos_visitante_idx
  on public.bb_visitas_eventos (visitor_id, creado_en desc);
create index if not exists bb_visitas_eventos_fecha_idx
  on public.bb_visitas_eventos (creado_en desc);
create index if not exists bb_visitas_eventos_ip_idx
  on public.bb_visitas_eventos (ip_hash);
create index if not exists bb_visitas_eventos_cliente_idx
  on public.bb_visitas_eventos (customer_id, creado_en desc);

alter table public.bb_visitas_eventos enable row level security;
revoke all on public.bb_visitas_eventos from public, anon, authenticated;

create table if not exists public.bb_baneos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('ip','cidr','ip_hash','visitante','cuenta')),
  valor text not null,
  etiqueta text,
  motivo text,
  activo boolean not null default true,
  expira_en timestamptz,
  creado_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (tipo, valor)
);

alter table public.bb_baneos add column if not exists etiqueta text;
alter table public.bb_baneos drop constraint if exists bb_baneos_tipo_check;
alter table public.bb_baneos add constraint bb_baneos_tipo_check check (tipo in ('ip','cidr','ip_hash','visitante','cuenta'));
alter table public.bb_baneos enable row level security;
revoke all on public.bb_baneos from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Helpers privados
-- ---------------------------------------------------------------------------

create or replace function private.bb_ip_actual()
returns inet language plpgsql stable set search_path = '' as $$
declare
  v_crudo text;
begin
  v_crudo := nullif(btrim(coalesce(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for'), '');
  if v_crudo is null then return null; end if;
  begin
    return split_part(v_crudo, ',', 1)::inet;
  exception when others then
    return null;
  end;
end $$;

create or replace function private.bb_red_cliente(p_ip inet)
returns cidr language plpgsql immutable set search_path = '' as $$
begin
  if p_ip is null then return null; end if;
  if family(p_ip) = 4 then
    return set_masklen(p_ip, 24)::cidr;
  end if;
  return set_masklen(p_ip, 64)::cidr;
exception when others then
  return null;
end $$;

create or replace function private.bb_ip_etiqueta(p_ip inet)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_host text;
begin
  if p_ip is null then return null; end if;
  v_host := host(p_ip);
  if family(p_ip) = 4 then
    return split_part(v_host, '.', 1) || '.' || split_part(v_host, '.', 2) || '.' ||
           split_part(v_host, '.', 3) || '.*';
  end if;
  return left(v_host, 18) || '...*';
end $$;

create or replace function private.bb_cliente_id_actual()
returns bigint language plpgsql security definer stable set search_path = '' as $$
declare
  v_correo text;
  v_id bigint;
begin
  if (select auth.uid()) is null then return null; end if;
  begin
    select lower(email) into v_correo from auth.users where id = (select auth.uid());
  exception when others then
    return null;
  end;
  if v_correo is null then return null; end if;
  select id into v_id from public.cuentas_clientes where correo = v_correo limit 1;
  return v_id;
end $$;

create or replace function private.bb_evaluar_baneos(
  p_ip inet,
  p_visitor_id text,
  p_cliente_id bigint
)
returns jsonb language plpgsql security definer stable set search_path = '' as $$
declare
  v_hash text;
  v_fila public.bb_baneos%rowtype;
  v_estado text;
  v_eliminado timestamptz;
  v_valor text;
begin
  if p_cliente_id is not null then
    select estado_cuenta, deleted_at into v_estado, v_eliminado
    from public.cuentas_clientes where id = p_cliente_id;
    if found and (coalesce(v_estado, 'activo') <> 'activo' or v_eliminado is not null) then
      return jsonb_build_object(
        'baneado', true,
        'tipo', 'cuenta',
        'motivo', 'Tu cuenta está bloqueada. Comunícate con soporte.'
      );
    end if;
  end if;

  if p_ip is not null then v_hash := md5(host(p_ip)); end if;
  v_valor := nullif(btrim(coalesce(p_visitor_id, '')), '');

  if p_ip is null and v_valor is null and p_cliente_id is null then
    return jsonb_build_object('baneado', false);
  end if;

  for v_fila in
    select *
    from public.bb_baneos
    where activo and (expira_en is null or expira_en > now())
    order by case tipo when 'cuenta' then 0 when 'visitante' then 1 when 'ip' then 2 when 'ip_hash' then 3 else 4 end, id
  loop
    if v_fila.tipo = 'cuenta' and p_cliente_id is not null and v_fila.valor = p_cliente_id::text then
      return jsonb_build_object('baneado', true, 'tipo', 'cuenta', 'motivo', coalesce(v_fila.motivo, 'Tu cuenta está bloqueada.'));
    elsif v_fila.tipo = 'visitante' and v_valor is not null and v_fila.valor = v_valor then
      return jsonb_build_object('baneado', true, 'tipo', 'visitante', 'motivo', coalesce(v_fila.motivo, 'Tu acceso ha sido bloqueado.'));
    elsif v_fila.tipo = 'ip' and v_hash is not null and v_fila.valor = v_hash then
      return jsonb_build_object('baneado', true, 'tipo', 'ip', 'motivo', coalesce(v_fila.motivo, 'Tu acceso ha sido bloqueado.'));
    elsif v_fila.tipo = 'ip_hash' and v_hash is not null and v_fila.valor = v_hash then
      return jsonb_build_object('baneado', true, 'tipo', 'ip', 'motivo', coalesce(v_fila.motivo, 'Tu acceso ha sido bloqueado.'));
    elsif v_fila.tipo = 'cidr' and p_ip is not null then
      begin
        if p_ip <<= v_fila.valor::cidr then
          return jsonb_build_object('baneado', true, 'tipo', 'cidr', 'motivo', coalesce(v_fila.motivo, 'Tu acceso ha sido bloqueado.'));
        end if;
      exception when others then
        null;
      end;
    end if;
  end loop;

  return jsonb_build_object('baneado', false);
end $$;

create or replace function private.bb_baneo_activo(p_visitor_id text default null)
returns jsonb language plpgsql security definer stable set search_path = '' as $$
begin
  return private.bb_evaluar_baneos(private.bb_ip_actual(), p_visitor_id, private.bb_cliente_id_actual());
end $$;

create or replace function private.bb_exigir_cliente_no_baneado(p_visitor_id text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
begin
  v_resultado := private.bb_baneo_activo(p_visitor_id);
  if coalesce((v_resultado->>'baneado')::boolean, false) then
    raise exception '%', coalesce(nullif(btrim(v_resultado->>'motivo'), ''), 'Tu acceso ha sido bloqueado.');
  end if;
end $$;

create or replace function private.bb_renombrar_si_existe(
  p_nombre text,
  p_renombrado text,
  p_args text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure(format('public.%I(%s)', p_nombre, p_args)) is not null
     and to_regprocedure(format('public.%I(%s)', p_renombrado, p_args)) is null then
    execute format('alter function public.%I(%s) rename to %I', p_nombre, p_args, p_renombrado);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) RPC usadas por la tienda
-- ---------------------------------------------------------------------------

create or replace function public.bb_estado_acceso_visitante(p_visitor_id text default null)
returns jsonb language plpgsql security definer stable set search_path = '' as $$
declare
  v_visitante text := nullif(btrim(coalesce(p_visitor_id, '')), '');
  v_resultado jsonb;
  v_ip inet := private.bb_ip_actual();
begin
  if v_visitante is not null and v_visitante !~ '^[A-Za-z0-9_-]{16,80}$' then
    v_visitante := null;
  end if;
  v_resultado := private.bb_evaluar_baneos(v_ip, v_visitante, private.bb_cliente_id_actual());
  return v_resultado || jsonb_build_object(
    'ip_hash', case when v_ip is null then null else md5(host(v_ip)) end
  );
end $$;

create or replace function public.bb_registrar_evento_visita(
  p_visitor_id text,
  p_evento text,
  p_ruta text default null,
  p_busqueda text default null,
  p_producto_id bigint default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_visitante text := nullif(btrim(coalesce(p_visitor_id, '')), '');
  v_evento text := lower(btrim(coalesce(p_evento, '')));
  v_busqueda text;
  v_ip inet := private.bb_ip_actual();
begin
  if v_visitante is null or v_visitante !~ '^[A-Za-z0-9_-]{16,80}$' then
    raise exception 'Identificador de visitante no válido';
  end if;
  if v_evento not in ('page_view','search','product_view','login','checkout','reclamo') then
    raise exception 'Evento de visita no válido';
  end if;

  perform private.bb_exigir_cliente_no_baneado(v_visitante);

  v_busqueda := nullif(left(btrim(coalesce(p_busqueda, '')), 120), '');
  if v_busqueda is not null then
    v_busqueda := regexp_replace(v_busqueda, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[correo]', 'g');
    v_busqueda := regexp_replace(v_busqueda, '[0-9]{9,}', '[numero]', 'g');
  end if;

  insert into public.bb_visitas_eventos (
    visitor_id, ip_hash, ip_red, evento, ruta, busqueda, producto_id, customer_id, creado_en
  ) values (
    v_visitante,
    case when v_ip is null then null else md5(host(v_ip)) end,
    private.bb_red_cliente(v_ip),
    v_evento,
    nullif(left(btrim(coalesce(p_ruta, '')), 200), ''),
    v_busqueda,
    case when p_producto_id is not null and p_producto_id > 0 then p_producto_id else null end,
    private.bb_cliente_id_actual(),
    now()
  );

  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- 4) RPC administrativas
-- ---------------------------------------------------------------------------

create or replace function public.bb_admin_visitantes_resumen()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.bb_exigir_acceso_admin('jefe');
  return jsonb_build_object(
    'visitas_hoy', (select count(*) from public.bb_visitas_eventos where creado_en >= current_date),
    'visitantes_hoy', (select count(distinct visitor_id) from public.bb_visitas_eventos where creado_en >= current_date),
    'busquedas_hoy', (select count(*) from public.bb_visitas_eventos where creado_en >= current_date and evento = 'search'),
    'en_linea', (select count(distinct visitor_id) from public.bb_visitas_eventos where creado_en >= now() - interval '30 minutes'),
    'total_eventos', (select count(*) from public.bb_visitas_eventos)
  );
end $$;

create or replace function public.bb_admin_visitantes_listar(
  p_buscar text default null,
  p_desde timestamptz default null,
  p_hasta timestamptz default null,
  p_limite integer default 100
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_buscar text := nullif(lower(btrim(coalesce(p_buscar, ''))), '');
  v_limite integer := least(greatest(coalesce(p_limite, 100), 1), 300);
  v_resultado jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');

  with filtrado as (
    select e.*
    from public.bb_visitas_eventos e
    where (p_desde is null or e.creado_en >= p_desde)
      and (p_hasta is null or e.creado_en < p_hasta)
      and (
        v_buscar is null
        or lower(e.visitor_id) like '%' || v_buscar || '%'
        or coalesce(lower(e.ip_hash), '') like '%' || v_buscar || '%'
        or coalesce(lower(e.busqueda), '') like '%' || v_buscar || '%'
        or coalesce(lower(e.ruta), '') like '%' || v_buscar || '%'
        or coalesce(lower(e.ip_red::text), '') like '%' || v_buscar || '%'
      )
  ), agrupado as (
    select
      visitor_id,
      max(ip_hash) as ip_hash,
      max(ip_red) as ip_red,
      count(*) as eventos,
      count(*) filter (where evento = 'search') as busquedas,
      min(creado_en) as primera,
      max(creado_en) as ultima,
      (array_agg(ruta order by creado_en desc))[1] as ultima_ruta,
      (array_agg(busqueda order by creado_en desc))[1] as ultima_busqueda,
      max(customer_id) as customer_id
    from filtrado
    group by visitor_id
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'visitor_id', a.visitor_id,
      'ip_hash', a.ip_hash,
      'ip_red', a.ip_red::text,
      'eventos', a.eventos,
      'busquedas', a.busquedas,
      'primera', a.primera,
      'ultima', a.ultima,
      'ultima_ruta', a.ultima_ruta,
      'ultima_busqueda', a.ultima_busqueda,
      'customer_id', a.customer_id,
      'correo', c.correo,
      'baneado', exists (
        select 1 from public.bb_baneos b
        where b.activo and (b.expira_en is null or b.expira_en > now())
          and (
            (b.tipo = 'visitante' and b.valor = a.visitor_id)
            or (b.tipo in ('ip','ip_hash') and a.ip_hash is not null and b.valor = a.ip_hash)
          )
      )
    ) order by a.ultima desc
  ), '[]'::jsonb)
  into v_resultado
  from (
    select * from agrupado order by ultima desc limit v_limite
  ) a
  left join public.cuentas_clientes c on c.id = a.customer_id;

  return v_resultado;
end $$;

create or replace function public.bb_admin_visitante_detalle(p_visitor_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_visitante text := nullif(btrim(coalesce(p_visitor_id, '')), '');
  v_resultado jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');
  if v_visitante is null then raise exception 'Indica un visitante'; end if;

  select jsonb_build_object(
    'visitor_id', v_visitante,
    'eventos', coalesce(jsonb_agg(
      jsonb_build_object(
        'evento', e.evento,
        'ruta', e.ruta,
        'busqueda', e.busqueda,
        'producto_id', e.producto_id,
        'ip_red', e.ip_red::text,
        'customer_id', e.customer_id,
        'correo', c.correo,
        'creado_en', e.creado_en
      ) order by e.creado_en desc
    ), '[]'::jsonb)
  )
  into v_resultado
  from public.bb_visitas_eventos e
  left join public.cuentas_clientes c on c.id = e.customer_id
  where e.visitor_id = v_visitante;

  return coalesce(v_resultado, jsonb_build_object('visitor_id', v_visitante, 'eventos', '[]'::jsonb));
end $$;

create or replace function public.bb_admin_baneos_listar()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'tipo', b.tipo,
      'valor', b.valor,
      'etiqueta', coalesce(nullif(btrim(coalesce(b.etiqueta, '')), ''), b.valor),
      'motivo', b.motivo,
      'activo', b.activo,
      'expira_en', b.expira_en,
      'creado_en', b.creado_en,
      'actualizado_en', b.actualizado_en
    ) order by b.activo desc, b.creado_en desc
  ), '[]'::jsonb)
  into v_resultado
  from public.bb_baneos b;
  return v_resultado;
end $$;

create or replace function public.bb_admin_baneo_guardar(
  p_tipo text,
  p_valor text,
  p_motivo text default null,
  p_activo boolean default true,
  p_expira_en timestamptz default null,
  p_id bigint default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_valor text := btrim(coalesce(p_valor, ''));
  v_ip inet;
  v_cuenta bigint;
  v_etiqueta text;
  v_id bigint;
begin
  perform private.bb_exigir_acceso_admin('jefe');

  if v_tipo not in ('ip','cidr','ip_hash','visitante','cuenta') then
    raise exception 'Tipo de baneo no válido';
  end if;
  if v_valor = '' then
    raise exception 'Indica una IP, red, visitante o cuenta';
  end if;
  if p_activo and p_expira_en is not null and p_expira_en <= now() then
    raise exception 'La fecha de expiración debe ser futura';
  end if;

  if v_tipo = 'ip' then
    begin
      v_ip := v_valor::inet;
    exception when others then
      raise exception 'La IP no es válida. Usa por ejemplo 181.45.20.7';
    end;
    if masklen(v_ip) not in (32, 128) then
      raise exception 'Para rangos usa el tipo cidr';
    end if;
    v_valor := md5(host(v_ip));
    v_etiqueta := private.bb_ip_etiqueta(v_ip);
  elsif v_tipo = 'ip_hash' then
    if v_valor !~ '^[A-Fa-f0-9]{32}$' then
      raise exception 'El hash de IP no es válido';
    end if;
    v_valor := lower(v_valor);
    v_etiqueta := left(v_valor, 8) || '...';
  elsif v_tipo = 'cidr' then
    begin
      v_valor := v_valor::cidr::text;
    exception when others then
      raise exception 'La red CIDR no es válida. Usa por ejemplo 181.45.20.0/24';
    end;
    v_etiqueta := v_valor;
  elsif v_tipo = 'visitante' then
    if v_valor !~ '^[A-Za-z0-9_-]{16,80}$' then
      raise exception 'El identificador de visitante no es válido';
    end if;
    v_etiqueta := left(v_valor, 12) || '...';
  else
    begin
      v_cuenta := v_valor::bigint;
    exception when others then
      raise exception 'El id de cuenta no es válido';
    end;
    if not exists (select 1 from public.cuentas_clientes where id = v_cuenta) then
      raise exception 'Cuenta de cliente no encontrada';
    end if;
    v_valor := v_cuenta::text;
    select correo into v_etiqueta from public.cuentas_clientes where id = v_cuenta;
  end if;

  if p_id is not null then
    update public.bb_baneos
    set tipo = v_tipo,
        valor = v_valor,
        etiqueta = v_etiqueta,
        motivo = nullif(left(btrim(coalesce(p_motivo, '')), 200), ''),
        activo = coalesce(p_activo, true),
        expira_en = p_expira_en,
        actualizado_en = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Baneo no encontrado'; end if;
  else
    insert into public.bb_baneos (tipo, valor, etiqueta, motivo, activo, expira_en, creado_por, creado_en, actualizado_en)
    values (
      v_tipo, v_valor, v_etiqueta,
      nullif(left(btrim(coalesce(p_motivo, '')), 200), ''),
      coalesce(p_activo, true), p_expira_en, auth.uid(), now(), now()
    )
    on conflict (tipo, valor) do update
    set etiqueta = excluded.etiqueta,
        motivo = excluded.motivo,
        activo = excluded.activo,
        expira_en = excluded.expira_en,
        actualizado_en = now()
    returning id into v_id;
  end if;

  return jsonb_build_object('id', v_id, 'tipo', v_tipo, 'valor', v_valor);
end $$;

create or replace function public.bb_admin_baneo_estado(p_id bigint, p_activo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_activo boolean := coalesce(p_activo, false);
begin
  perform private.bb_exigir_acceso_admin('jefe');
  update public.bb_baneos
  set activo = v_activo, actualizado_en = now()
  where id = p_id
  returning id into v_id;
  if v_id is null then raise exception 'Baneo no encontrado'; end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'activo', v_activo);
end $$;

create or replace function public.bb_admin_baneo_eliminar(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.bb_exigir_acceso_admin('jefe');
  delete from public.bb_baneos where id = p_id;
  if not found then raise exception 'Baneo no encontrado'; end if;
  return jsonb_build_object('ok', true, 'id', p_id);
end $$;

-- ---------------------------------------------------------------------------
-- 5) Guards de cuenta e IP sobre login y validación de sesión
-- ---------------------------------------------------------------------------

select private.bb_renombrar_si_existe('bb_validar_token_sesion', 'bb_validar_token_sesion_sin_baneo', 'text');
select private.bb_renombrar_si_existe('bb_iniciar_sesion_cliente', 'bb_iniciar_sesion_cliente_sin_baneo', 'text,text,text,text');
select private.bb_renombrar_si_existe('bb_registrar_cuenta_cliente', 'bb_registrar_cuenta_cliente_sin_baneo', 'text,text,text,text,text');
select private.bb_renombrar_si_existe('iniciar_sesion_cliente', 'iniciar_sesion_cliente_sin_baneo', 'text,text');
select private.bb_renombrar_si_existe('sincronizar_cuenta_cliente_google', 'sincronizar_cuenta_cliente_google_sin_baneo', '');
select private.bb_renombrar_si_existe('cambiar_estado_cliente_jefe', 'cambiar_estado_cliente_jefe_sin_baneo', 'bigint,text,text');

create or replace function public.bb_validar_token_sesion(p_access_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
  v_baneo jsonb;
begin
  v_resultado := public.bb_validar_token_sesion_sin_baneo(p_access_token);
  if not coalesce((v_resultado->>'valid')::boolean, false) then
    return v_resultado;
  end if;

  v_baneo := private.bb_evaluar_baneos(
    private.bb_ip_actual(),
    null,
    nullif(v_resultado->>'customer_id', '')::bigint
  );
  if coalesce((v_baneo->>'baneado')::boolean, false) then
    return v_resultado || jsonb_build_object(
      'valid', false,
      'reason', coalesce(v_baneo->>'tipo', 'ACCESO_BLOQUEADO')
    );
  end if;
  return v_resultado;
end $$;

create or replace function public.bb_validar_sesion_con_ip(p_access_token text, p_ip text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
  v_ip inet;
  v_baneo jsonb;
begin
  v_resultado := public.bb_validar_token_sesion_sin_baneo(p_access_token);
  if not coalesce((v_resultado->>'valid')::boolean, false) then
    return v_resultado;
  end if;

  begin
    v_ip := nullif(btrim(coalesce(p_ip, '')), '')::inet;
  exception when others then
    v_ip := null;
  end;

  v_baneo := private.bb_evaluar_baneos(v_ip, null, nullif(v_resultado->>'customer_id', '')::bigint);
  if coalesce((v_baneo->>'baneado')::boolean, false) then
    return v_resultado || jsonb_build_object(
      'valid', false,
      'reason', coalesce(v_baneo->>'tipo', 'ACCESO_BLOQUEADO')
    );
  end if;
  return v_resultado;
end $$;

create or replace function public.bb_iniciar_sesion_cliente(
  p_correo text,
  p_contrasena text,
  p_guest_id text default null,
  p_user_agent text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_estado text;
  v_eliminado timestamptz;
begin
  perform private.bb_exigir_cliente_no_baneado(p_guest_id);

  select estado_cuenta, deleted_at into v_estado, v_eliminado
  from public.cuentas_clientes
  where correo = lower(btrim(coalesce(p_correo, '')));
  if found and (coalesce(v_estado, 'activo') <> 'activo' or v_eliminado is not null) then
    raise exception 'Tu cuenta está bloqueada. Comunícate con soporte.';
  end if;

  return public.bb_iniciar_sesion_cliente_sin_baneo(p_correo, p_contrasena, p_guest_id, p_user_agent);
end $$;

create or replace function public.bb_registrar_cuenta_cliente(
  p_correo text,
  p_nombres text default null,
  p_apellidos text default null,
  p_nombre_usuario text default null,
  p_contrasena text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.bb_exigir_cliente_no_baneado(null);
  return public.bb_registrar_cuenta_cliente_sin_baneo(
    p_correo, p_nombres, p_apellidos, p_nombre_usuario, p_contrasena
  );
end $$;

create or replace function public.iniciar_sesion_cliente(p_correo text, p_contrasena text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_estado text;
  v_eliminado timestamptz;
begin
  perform private.bb_exigir_cliente_no_baneado(null);

  select estado_cuenta, deleted_at into v_estado, v_eliminado
  from public.cuentas_clientes
  where correo = lower(btrim(coalesce(p_correo, '')));
  if found and (coalesce(v_estado, 'activo') <> 'activo' or v_eliminado is not null) then
    raise exception 'Tu cuenta está bloqueada. Comunícate con soporte.';
  end if;

  return public.iniciar_sesion_cliente_sin_baneo(p_correo, p_contrasena);
end $$;

create or replace function public.sincronizar_cuenta_cliente_google()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_estado text;
  v_eliminado timestamptz;
begin
  perform private.bb_exigir_cliente_no_baneado(null);

  select c.estado_cuenta, c.deleted_at into v_estado, v_eliminado
  from public.cuentas_clientes c
  join auth.users u on lower(u.email) = c.correo
  where u.id = (select auth.uid())
  limit 1;
  if found and (coalesce(v_estado, 'activo') <> 'activo' or v_eliminado is not null) then
    raise exception 'Tu cuenta está bloqueada. Comunícate con soporte.';
  end if;

  return public.sincronizar_cuenta_cliente_google_sin_baneo();
end $$;

create or replace function public.cambiar_estado_cliente_jefe(
  p_id bigint,
  p_estado text,
  p_motivo text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb;
begin
  v_resultado := public.cambiar_estado_cliente_jefe_sin_baneo(p_id, p_estado, p_motivo);

  if p_estado = 'activo' then
    update public.bb_baneos
    set activo = false, actualizado_en = now()
    where tipo = 'cuenta' and valor = p_id::text and activo;
  else
    update public.sesiones_tokens
    set revoked_at = coalesce(revoked_at, now()),
        revoked_reason = 'CUENTA_BLOQUEADA'
    where customer_id = p_id and revoked_at is null;

    insert into public.bb_baneos (tipo, valor, etiqueta, motivo, activo, creado_por, creado_en, actualizado_en)
    select 'cuenta', c.id::text, c.correo,
           nullif(left(btrim(coalesce(p_motivo, '')), 200), ''), true, auth.uid(), now(), now()
    from public.cuentas_clientes c
    where c.id = p_id
    on conflict (tipo, valor) do update
    set etiqueta = excluded.etiqueta,
        motivo = coalesce(excluded.motivo, public.bb_baneos.motivo),
        activo = true,
        actualizado_en = now();
  end if;

  return v_resultado;
end $$;

-- ---------------------------------------------------------------------------
-- 6) Permisos
-- ---------------------------------------------------------------------------

revoke all on function public.bb_validar_token_sesion(text) from public, anon, authenticated;
grant execute on function public.bb_validar_token_sesion(text) to service_role;
revoke all on function public.bb_validar_token_sesion_sin_baneo(text) from public, anon, authenticated;
grant execute on function public.bb_validar_token_sesion_sin_baneo(text) to service_role;

revoke all on function public.bb_validar_sesion_con_ip(text,text) from public, anon, authenticated;
grant execute on function public.bb_validar_sesion_con_ip(text,text) to service_role;

revoke all on function public.bb_iniciar_sesion_cliente_sin_baneo(text,text,text,text) from public, anon, authenticated;
grant execute on function public.bb_iniciar_sesion_cliente_sin_baneo(text,text,text,text) to service_role;
grant execute on function public.bb_iniciar_sesion_cliente(text,text,text,text) to anon, authenticated, service_role;

revoke all on function public.bb_registrar_cuenta_cliente_sin_baneo(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.bb_registrar_cuenta_cliente_sin_baneo(text,text,text,text,text) to service_role;
grant execute on function public.bb_registrar_cuenta_cliente(text,text,text,text,text) to anon, authenticated, service_role;

revoke all on function public.iniciar_sesion_cliente_sin_baneo(text,text) from public, anon, authenticated;
grant execute on function public.iniciar_sesion_cliente_sin_baneo(text,text) to service_role;
grant execute on function public.iniciar_sesion_cliente(text,text) to anon, authenticated, service_role;

revoke all on function public.sincronizar_cuenta_cliente_google_sin_baneo() from public, anon, authenticated;
grant execute on function public.sincronizar_cuenta_cliente_google_sin_baneo() to service_role;
grant execute on function public.sincronizar_cuenta_cliente_google() to authenticated, service_role;

revoke all on function public.cambiar_estado_cliente_jefe_sin_baneo(bigint,text,text) from public, anon, authenticated;
grant execute on function public.cambiar_estado_cliente_jefe_sin_baneo(bigint,text,text) to service_role;
grant execute on function public.cambiar_estado_cliente_jefe(bigint,text,text) to authenticated, service_role;

revoke all on function public.bb_estado_acceso_visitante(text) from public;
grant execute on function public.bb_estado_acceso_visitante(text) to anon, authenticated, service_role;

revoke all on function public.bb_registrar_evento_visita(text,text,text,text,bigint) from public;
grant execute on function public.bb_registrar_evento_visita(text,text,text,text,bigint) to anon, authenticated, service_role;

revoke all on function public.bb_admin_visitantes_resumen() from public, anon, authenticated;
grant execute on function public.bb_admin_visitantes_resumen() to authenticated, service_role;
revoke all on function public.bb_admin_visitantes_listar(text,timestamptz,timestamptz,integer) from public, anon, authenticated;
grant execute on function public.bb_admin_visitantes_listar(text,timestamptz,timestamptz,integer) to authenticated, service_role;
revoke all on function public.bb_admin_visitante_detalle(text) from public, anon, authenticated;
grant execute on function public.bb_admin_visitante_detalle(text) to authenticated, service_role;
revoke all on function public.bb_admin_baneos_listar() from public, anon, authenticated;
grant execute on function public.bb_admin_baneos_listar() to authenticated, service_role;
revoke all on function public.bb_admin_baneo_guardar(text,text,text,boolean,timestamptz,bigint) from public, anon, authenticated;
grant execute on function public.bb_admin_baneo_guardar(text,text,text,boolean,timestamptz,bigint) to authenticated, service_role;
revoke all on function public.bb_admin_baneo_estado(bigint,boolean) from public, anon, authenticated;
grant execute on function public.bb_admin_baneo_estado(bigint,boolean) to authenticated, service_role;
revoke all on function public.bb_admin_baneo_eliminar(bigint) from public, anon, authenticated;
grant execute on function public.bb_admin_baneo_eliminar(bigint) to authenticated, service_role;

revoke all on function private.bb_ip_actual() from public, anon, authenticated;
revoke all on function private.bb_red_cliente(inet) from public, anon, authenticated;
revoke all on function private.bb_ip_etiqueta(inet) from public, anon, authenticated;
revoke all on function private.bb_cliente_id_actual() from public, anon, authenticated;
revoke all on function private.bb_evaluar_baneos(inet,text,bigint) from public, anon, authenticated;
revoke all on function private.bb_baneo_activo(text) from public, anon, authenticated;
revoke all on function private.bb_exigir_cliente_no_baneado(text) from public, anon, authenticated;
revoke all on function private.bb_renombrar_si_existe(text,text,text) from public, anon, authenticated;

notify pgrst, 'reload schema';
