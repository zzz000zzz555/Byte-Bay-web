-- Byte Bay · control de acceso al panel por IP, reforzado en Supabase.
-- Idempotente. La IP se toma de x-forwarded-for, no de ip-api ni de la interfaz.
-- Modo inicial: "abierto" para no dejar fuera al jefe hasta que agregue reglas.

create schema if not exists private;

create table if not exists private.bb_admin_ip_config (
  id boolean primary key default true check (id),
  modo text not null default 'abierto' check (modo in ('abierto', 'solo_permitidos')),
  mensaje text not null default 'Acceso bloqueado por la política de IP de Byte Bay.',
  actualizado_por uuid,
  actualizado_en timestamptz not null default now()
);
insert into private.bb_admin_ip_config (id) values (true)
on conflict (id) do nothing;

create table if not exists public.bb_admin_ip_reglas (
  id bigserial primary key,
  accion text not null check (accion in ('permitir', 'denegar')),
  ip_red inet not null,
  descripcion text,
  activo boolean not null default true,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
alter table public.bb_admin_ip_reglas enable row level security;
revoke all on table public.bb_admin_ip_reglas from public, anon, authenticated;
grant select on table public.bb_admin_ip_reglas to service_role;

create table if not exists private.bb_admin_funciones_protegidas (
  nombre text not null,
  firma text not null,
  funcion_original text not null,
  protegida_en timestamptz not null default now(),
  oid_original oid,
  oid_wrapper oid,
  primary key (nombre, firma)
);
alter table private.bb_admin_funciones_protegidas add column if not exists oid_original oid;
alter table private.bb_admin_funciones_protegidas add column if not exists oid_wrapper oid;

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

create or replace function private.bb_admin_ip_permitida()
returns boolean language plpgsql security definer stable set search_path = '' as $$
declare
  v_config private.bb_admin_ip_config%rowtype;
  v_ip inet;
begin
  select * into v_config from private.bb_admin_ip_config where id;
  if not found or v_config.modo = 'abierto' then return true; end if;

  v_ip := private.bb_ip_actual();
  if v_ip is null then return false; end if;

  if exists (
    select 1 from public.bb_admin_ip_reglas r
    where r.activo and r.accion = 'denegar' and v_ip <<= r.ip_red
  ) then return false; end if;

  if exists (
    select 1 from public.bb_admin_ip_reglas r
    where r.activo and r.accion = 'permitir' and v_ip <<= r.ip_red
  ) then return true; end if;

  return false;
end $$;

create or replace function private.bb_es_jefe_actual()
returns boolean language sql security definer stable set search_path = '' as $$
  select exists (
    select 1 from public.personal p
    where p.id_usuario = (select auth.uid()) and p.activo and p.rol = 'jefe'
  );
$$;

create or replace function private.bb_exigir_acceso_admin(p_rol text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rol text;
  v_mensaje text;
begin
  if (select auth.uid()) is null then
    raise exception 'Solo el personal activo puede usar el panel';
  end if;

  select p.rol into v_rol
  from public.personal p
  where p.id_usuario = (select auth.uid()) and p.activo;

  if v_rol is null then
    raise exception 'La cuenta no pertenece al personal activo';
  end if;
  if p_rol is not null and v_rol <> p_rol then
    raise exception 'Esta acción está reservada al jefe';
  end if;
  if not private.bb_admin_ip_permitida() then
    select coalesce(nullif(btrim(mensaje), ''), 'Acceso bloqueado por la política de IP de Byte Bay.')
    into v_mensaje
    from private.bb_admin_ip_config
    where id;
    raise exception '%', coalesce(v_mensaje, 'Acceso bloqueado por la política de IP de Byte Bay.');
  end if;
end $$;

create or replace function private.bb_admin_crear_wrapper(
  p_nombre text,
  p_ident text,
  p_oid oid,
  p_renombrado text,
  p_args_call text
)
returns oid language plpgsql security definer set search_path = '' as $$
declare
  v_resultado text;
  v_volatilidad "char";
  v_devuelve_conjunto boolean;
  v_tipo_retorno oid;
  v_vol text;
  v_cuerpo text;
  v_wrapper_oid oid;
begin
  select pg_get_function_result(p.oid), p.provolatile, p.proretset, p.prorettype
  into v_resultado, v_volatilidad, v_devuelve_conjunto, v_tipo_retorno
  from pg_catalog.pg_proc p
  where p.oid = p_oid;
  if not found then raise exception 'No se encontró la función %', p_oid; end if;

  v_vol := case v_volatilidad when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end;
  p_args_call := coalesce(p_args_call, '');

  if not v_devuelve_conjunto and v_tipo_retorno = 'void'::regtype then
    v_cuerpo := format(
      'begin perform private.bb_exigir_acceso_admin(); perform public.%I(%s); return; end',
      p_renombrado, p_args_call
    );
  elsif v_devuelve_conjunto then
    v_cuerpo := format(
      'begin perform private.bb_exigir_acceso_admin(); return query select * from public.%I(%s); end',
      p_renombrado, p_args_call
    );
  else
    v_cuerpo := format(
      'begin perform private.bb_exigir_acceso_admin(); return public.%I(%s); end',
      p_renombrado, p_args_call
    );
  end if;

  execute format(
    'create or replace function public.%I(%s) returns %s language plpgsql %s security definer set search_path = public, extensions as $bb$ %s $bb$',
    p_nombre, p_ident, v_resultado, v_vol, v_cuerpo
  );
  execute format('revoke all on function public.%I(%s) from public, anon, authenticated', p_nombre, p_ident);
  execute format('grant execute on function public.%I(%s) to authenticated, service_role', p_nombre, p_ident);

  select p.oid into v_wrapper_oid
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = p_nombre
    and pg_get_function_identity_arguments(p.oid) = p_ident;
  return v_wrapper_oid;
end $$;

create or replace function private.bb_admin_wrap_funcion(p_nombre text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_renombrado text;
  v_firma record;
  v_ident text;
  v_oid_original oid;
  v_oid_renombrada oid;
  v_oid_origen oid;
  v_args_call text;
  v_protegida boolean;
  v_oid_wrapper_reg oid;
  v_oid_wrapper oid;
begin
  v_renombrado := left(p_nombre || '_sin_ip', 63);

  for v_firma in
    select distinct pg_get_function_identity_arguments(p.oid) as ident
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (p_nombre, v_renombrado)
    loop
      v_ident := v_firma.ident;

      select p.oid into v_oid_original
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = p_nombre
        and pg_get_function_identity_arguments(p.oid) = v_ident;

      select p.oid into v_oid_renombrada
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = v_renombrado
        and pg_get_function_identity_arguments(p.oid) = v_ident;

      v_oid_origen := coalesce(v_oid_original, v_oid_renombrada);
      if v_oid_origen is null then continue; end if;

      select f.oid_wrapper, true
      into v_oid_wrapper_reg, v_protegida
      from private.bb_admin_funciones_protegidas f
      where f.nombre = p_nombre and f.firma = v_ident;

      if v_protegida and v_oid_original is not null and v_oid_original = v_oid_wrapper_reg then
        continue;
      end if;

      if v_oid_original is not null and v_oid_renombrada is not null then
        raise exception 'Estado inconsistente: % y % existen a la vez', p_nombre, v_renombrado;
      end if;

      if v_oid_original is not null then
        if v_firma.ident is null then continue; end if;
        execute format('alter function public.%I(%s) rename to %I', p_nombre, v_ident, v_renombrado);
      end if;

      declare
        v_all_args oid[];
        v_arg_names text[];
        v_arg_modes "char"[];
      begin
        select p.proallargtypes, p.proargnames, p.proargmodes
        into v_all_args, v_arg_names, v_arg_modes
        from pg_catalog.pg_proc p where p.oid = v_oid_origen;

        if v_all_args is not null then
          select string_agg(
            case when nullif(v_arg_names[i], '') is null
                 then '$' || (i + 1)::text
                 else quote_ident(v_arg_names[i])
            end, ', ' order by i)
          into v_args_call
          from generate_subscripts(v_all_args, 1) as g(i)
          where coalesce(v_arg_modes[i], 'i') in ('i', 'b', 'v');
        else
          select string_agg(
            case when nullif(v_arg_names[i], '') is null
                 then '$' || (i + 1)::text
                 else quote_ident(v_arg_names[i])
            end, ', ' order by i)
          into v_args_call
          from generate_subscripts(v_arg_names, 1) as g(i);
        end if;
      end;

      v_oid_wrapper := private.bb_admin_crear_wrapper(p_nombre, v_ident, v_oid_origen, v_renombrado, v_args_call);

      execute format('revoke all on function public.%I(%s) from public, anon, authenticated', v_renombrado, v_ident);
      execute format('grant execute on function public.%I(%s) to service_role', v_renombrado, v_ident);

      insert into private.bb_admin_funciones_protegidas (nombre, firma, funcion_original, oid_original, oid_wrapper)
      values (p_nombre, v_ident, v_renombrado, v_oid_origen, v_oid_wrapper)
      on conflict (nombre, firma) do update
      set funcion_original = excluded.funcion_original,
          oid_original = excluded.oid_original,
          oid_wrapper = excluded.oid_wrapper,
          protegida_en = now();
    end loop;
end $$;

do $$
declare
  v_nombre text;
begin
  foreach v_nombre in array array[
    'actualizar_producto_extra_personal',
    'asignar_personal',
    'bb_admin_cambiar_estado_pedido',
    'bb_admin_listar_logs_pedido',
    'bb_admin_listar_pedidos',
    'bb_listar_pagos_personal',
    'cambiar_estado_cliente_jefe',
    'cambiar_estado_producto_personal',
    'clientes_registrados_hoy_personal',
    'crear_notificacion_jefe',
    'dashboard_operativo_personal',
    'guardar_configuracion_sitio_jefe',
    'guardar_media_producto_personal',
    'guardar_oferta_personal',
    'guardar_producto_personal',
    'guardar_proveedor_personal',
    'listar_auditoria_personal',
    'listar_clientes_jefe',
    'listar_comentarios_moderacion_personal',
    'listar_movimientos_inventario_filtrado',
    'listar_movimientos_inventario_personal',
    'listar_ofertas_automaticas_jefe',
    'listar_ofertas_automaticas_personal',
    'listar_ofertas_personal',
    'listar_productos_inventario_personal',
    'listar_proveedores_personal',
    'listar_reclamos_personal',
    'listar_reporte_lotes_personal',
    'marcar_oferta_especial_jefe',
    'mi_rol_personal',
    'moderar_comentario_personal',
    'regenerar_avisos_ofertas_jefe',
    'registrar_lote_personal',
    'responder_reclamo_personal',
    'resumen_ciclo_usuarios_jefe',
    'resumen_clientes_jefe',
    'resumen_movimientos_personal',
    'resumen_reportes_jefe'
  ] loop
    perform private.bb_admin_wrap_funcion(v_nombre);
  end loop;
end $$;

create or replace function public.bb_admin_ip_estado()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_config private.bb_admin_ip_config%rowtype;
  v_ip inet;
  v_reglas jsonb;
begin
  perform private.bb_exigir_acceso_admin('jefe');
  select * into v_config from private.bb_admin_ip_config where id;
  v_ip := private.bb_ip_actual();

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'accion', r.accion,
    'ip_red', text(r.ip_red),
    'descripcion', r.descripcion,
    'activo', r.activo
  ) order by r.id), '[]'::jsonb) into v_reglas
  from public.bb_admin_ip_reglas r;

  return jsonb_build_object(
    'modo', v_config.modo,
    'mensaje', coalesce(v_config.mensaje, ''),
    'ip_actual', coalesce(host(v_ip), ''),
    'ip_permitida', private.bb_admin_ip_permitida(),
    'reglas', v_reglas
  );
end $$;

create or replace function public.bb_admin_ip_guardar_config(
  p_modo text,
  p_mensaje text default null
)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform private.bb_exigir_acceso_admin('jefe');
  if p_modo not in ('abierto', 'solo_permitidos') then
    raise exception 'Modo no válido';
  end if;
  if p_modo = 'solo_permitidos' and not exists (
    select 1 from public.bb_admin_ip_reglas where activo and accion = 'permitir'
  ) then
    raise exception 'Agrega al menos una IP permitida antes de activar el modo estricto';
  end if;

  update private.bb_admin_ip_config
  set modo = p_modo,
      mensaje = coalesce(nullif(btrim(coalesce(p_mensaje, '')), ''), 'Acceso bloqueado por la política de IP de Byte Bay.'),
      actualizado_por = (select auth.uid()),
      actualizado_en = now()
  where id;
end $$;

create or replace function public.bb_admin_ip_guardar_regla(
  p_id bigint,
  p_accion text,
  p_ip_red text,
  p_descripcion text default null,
  p_activo boolean default true
)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare
  v_red inet;
  v_id bigint;
  v_modo text;
begin
  perform private.bb_exigir_acceso_admin('jefe');
  if p_accion not in ('permitir', 'denegar') then
    raise exception 'Acción no válida';
  end if;
  begin
    v_red := btrim(p_ip_red)::inet;
  exception when others then
    raise exception 'La IP o red no es válida. Usa por ejemplo 181.45.20.7 o 181.45.20.0/24';
  end;

  select modo into v_modo from private.bb_admin_ip_config where id;
  if v_modo = 'solo_permitidos' and (p_accion <> 'permitir' or coalesce(p_activo, true) is not true) then
    if not exists (
      select 1 from public.bb_admin_ip_reglas r
      where r.activo and r.accion = 'permitir' and (p_id is null or r.id <> p_id)
    ) then
      raise exception 'No puedes quitar la última IP permitida mientras el modo estricto esté activo';
    end if;
  end if;

  if p_id is null then
    insert into public.bb_admin_ip_reglas (accion, ip_red, descripcion, activo, creado_por)
    values (p_accion, v_red, nullif(btrim(coalesce(p_descripcion, '')), ''), coalesce(p_activo, true), (select auth.uid()))
    returning id into v_id;
  else
    update public.bb_admin_ip_reglas
    set accion = p_accion,
        ip_red = v_red,
        descripcion = nullif(btrim(coalesce(p_descripcion, '')), ''),
        activo = coalesce(p_activo, true),
        actualizado_en = now()
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.bb_admin_ip_eliminar_regla(p_id bigint)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_modo text;
  v_regla public.bb_admin_ip_reglas%rowtype;
begin
  perform private.bb_exigir_acceso_admin('jefe');
  select * into v_regla from public.bb_admin_ip_reglas where id = p_id;
  if not found then return; end if;

  select modo into v_modo from private.bb_admin_ip_config where id;
  if v_modo = 'solo_permitidos' and v_regla.activo and v_regla.accion = 'permitir' then
    if not exists (
      select 1 from public.bb_admin_ip_reglas r
      where r.activo and r.accion = 'permitir' and r.id <> p_id
    ) then
      raise exception 'No puedes eliminar la última IP permitida mientras el modo estricto esté activo';
    end if;
  end if;

  delete from public.bb_admin_ip_reglas where id = p_id;
end $$;

revoke all on function private.bb_ip_actual() from public, anon, authenticated;
revoke all on function private.bb_admin_ip_permitida() from public, anon, authenticated;
revoke all on function private.bb_es_jefe_actual() from public, anon, authenticated;
revoke all on function private.bb_exigir_acceso_admin(text) from public, anon, authenticated;
revoke all on function private.bb_admin_crear_wrapper(text,text,oid,text,text) from public, anon, authenticated;
revoke all on function private.bb_admin_wrap_funcion(text) from public, anon, authenticated;

revoke all on function public.bb_admin_ip_estado() from public, anon;
grant execute on function public.bb_admin_ip_estado() to authenticated, service_role;
revoke all on function public.bb_admin_ip_guardar_config(text,text) from public, anon;
grant execute on function public.bb_admin_ip_guardar_config(text,text) to authenticated, service_role;
revoke all on function public.bb_admin_ip_guardar_regla(bigint,text,text,text,boolean) from public, anon;
grant execute on function public.bb_admin_ip_guardar_regla(bigint,text,text,text,boolean) to authenticated, service_role;
revoke all on function public.bb_admin_ip_eliminar_regla(bigint) from public, anon;
grant execute on function public.bb_admin_ip_eliminar_regla(bigint) to authenticated, service_role;

notify pgrst, 'reload schema';
