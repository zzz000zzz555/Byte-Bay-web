/* Panel de soporte del jefe: listado filtrable y acciones sobre el origen del mensaje. */
(function () {
  'use strict';

  const URL = 'https://inwugycvtaaceugvtfpv.supabase.co';
  const KEY = 'sb_publishable_5cTHcYI6byM03VSffW0OlQ_JlBB8D9u';
  let cliente = null;
  try { cliente = (typeof supabaseClient !== 'undefined' ? supabaseClient : null); } catch (e) { cliente = null; }
  if (!cliente) cliente = window.supabase?.createClient(URL, KEY);
  const $ = selector => document.querySelector(selector);
  const lista = $('#supportList');
  if (!cliente || !lista) return;

  const escapar = valor => String(valor ?? '').replace(/[&<>'"]/g, caracter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[caracter]));
  const numero = valor => Number(valor || 0).toLocaleString('es-PE');
  const fecha = valor => {
    if (!valor) return '-';
    const objeto = new Date(valor);
    return Number.isNaN(objeto.getTime()) ? String(valor) : objeto.toLocaleString('es-PE');
  };
  const corto = (valor, tamaño = 18) => {
    const texto = String(valor || '');
    return texto.length > tamaño ? texto.slice(0, tamaño) + '…' : texto;
  };
  const ESTADOS = {
    nuevo: { texto: 'Nuevo', clase: 'nuevo' },
    en_proceso: { texto: 'En proceso', clase: 'en_proceso' },
    resuelto: { texto: 'Resuelto', clase: 'resuelto' },
    cerrado: { texto: 'Cerrado', clase: 'cerrado' },
    spam: { texto: 'Spam', clase: 'spam' }
  };
  let mensajes = [];
  let temporizadorBusqueda = 0;

  function estado(texto, esError) {
    const aviso = $('#supportStatus');
    if (!aviso) return;
    aviso.textContent = texto || '';
    if (esError === undefined) aviso.removeAttribute('data-error');
    else aviso.setAttribute('data-error', esError ? 'true' : 'false');
  }

  function fechaFiltro(id, finalDia) {
    const valor = $(id)?.value;
    if (!valor) return null;
    const sufijo = finalDia ? 'T23:59:59' : 'T00:00:00';
    const objeto = new Date(valor + sufijo);
    return Number.isNaN(objeto.getTime()) ? null : objeto.toISOString();
  }

  function parametros() {
    return {
      p_buscar: $('#supportSearch')?.value.trim() || null,
      p_estado: $('#supportStateFilter')?.value || 'todos',
      p_canal: $('#supportChannelFilter')?.value || 'todos',
      p_baneo: $('#supportBanFilter')?.value || 'todos',
      p_desde: fechaFiltro('#supportFrom', false),
      p_hasta: fechaFiltro('#supportTo', true),
      p_limite: 200
    };
  }

  function mostrarResumen(resumen) {
    const datos = resumen || {};
    const campos = {
      '#supportTotal': datos.total,
      '#supportNuevos': datos.nuevos,
      '#supportProceso': datos.en_proceso,
      '#supportHoy': datos.hoy,
      '#supportBaneados': datos.baneados
    };
    Object.entries(campos).forEach(([selector, valor]) => {
      const elemento = $(selector);
      if (elemento) elemento.textContent = numero(valor);
    });
  }

  function opcionesEstado(actual) {
    return Object.entries(ESTADOS).map(([valor, datos]) =>
      `<option value="${valor}"${valor === actual ? ' selected' : ''}>${datos.texto}</option>`
    ).join('');
  }

  function botonesBaneo(mensaje) {
    const botones = [];
    if (mensaje.visitor_id) botones.push(`<button class="btn secondary" type="button" data-support-ban="visitante" data-support-id="${mensaje.id}">Banear visitante</button>`);
    if (mensaje.ip_red) botones.push(`<button class="btn secondary" type="button" data-support-ban="red" data-support-id="${mensaje.id}">Banear red</button>`);
    if (mensaje.ip_hash) botones.push(`<button class="btn secondary" type="button" data-support-ban="ip" data-support-id="${mensaje.id}">Banear IP</button>`);
    if (mensaje.customer_id) botones.push(`<button class="btn secondary" type="button" data-support-ban="cuenta" data-support-id="${mensaje.id}">Banear cuenta</button>`);
    return botones.join('');
  }

  function detalle(mensaje) {
    const filas = [
      ['ID', '#' + mensaje.id],
      ['Visitante', mensaje.visitor_id || 'Sin visitor_id'],
      ['Cuenta', mensaje.customer_id ? `${mensaje.cuenta_correo || 'ID ' + mensaje.customer_id} (#${mensaje.customer_id})` : 'Sin cuenta asociada'],
      ['Red IP', mensaje.ip_red || 'No disponible'],
      ['Etiqueta IP', mensaje.ip_etiqueta || 'No disponible'],
      ['Hash IP', mensaje.ip_hash || 'No disponible'],
      ['Canal', mensaje.canal],
      ['Creado', fecha(mensaje.creado_en)],
      ['Actualizado', fecha(mensaje.actualizado_en)],
      ['Leído', fecha(mensaje.leido_en)]
    ];
    return `<div class="support-detail hidden" data-support-detail><dl>${filas.map(([clave, valor]) =>
      `<dt>${escapar(clave)}</dt><dd>${escapar(valor)}</dd>`
    ).join('')}</dl></div>`;
  }

  function renderizar() {
    const contador = $('#supportFilterCount');
    if (contador) contador.textContent = `${mensajes.length} ${mensajes.length === 1 ? 'mensaje' : 'mensajes'}`;
    lista.innerHTML = mensajes.length ? mensajes.map(mensaje => {
      const estadoDatos = ESTADOS[mensaje.estado] || { texto: mensaje.estado, clase: 'cerrado' };
      return `
      <article class="admin-list-item support-item">
        <div class="support-item-body">
          <div class="support-item-title">
            <strong>#${mensaje.id} · ${escapar(mensaje.nombre)}</strong>
            <span class="support-badge support-badge--${estadoDatos.clase}">${escapar(estadoDatos.texto)}</span>
            ${mensaje.baneado ? '<span class="support-badge support-badge--baneado">Origen baneado</span>' : ''}
          </div>
          <div class="support-item-meta">
            <span>${escapar(mensaje.correo)}</span>
            <span>${escapar(mensaje.asunto)}</span>
            <span>Canal: ${escapar(mensaje.canal)}</span>
            <span>${escapar(fecha(mensaje.creado_en))}</span>
          </div>
          <p class="support-item-message">${escapar(mensaje.mensaje)}</p>
          <div class="support-item-meta">
            ${mensaje.visitor_id ? `<span>Visitante: ${escapar(corto(mensaje.visitor_id))}</span>` : ''}
            ${mensaje.ip_red ? `<span>Red: ${escapar(mensaje.ip_etiqueta || mensaje.ip_red)}</span>` : ''}
            ${mensaje.customer_id ? `<span>Cuenta: ${escapar(corto(mensaje.cuenta_correo || 'ID ' + mensaje.customer_id, 28))}</span>` : ''}
            ${mensaje.leido_en ? `<span>Leído: ${escapar(fecha(mensaje.leido_en))}</span>` : ''}
          </div>
          ${detalle(mensaje)}
        </div>
        <div class="support-actions">
          <select data-support-estado data-support-id="${mensaje.id}" aria-label="Estado del mensaje ${mensaje.id}">${opcionesEstado(mensaje.estado)}</select>
          <button class="btn secondary" type="button" data-support-ver="${mensaje.id}">Ver detalle</button>
          ${botonesBaneo(mensaje)}
          <button class="btn secondary" type="button" data-support-eliminar="${mensaje.id}">Eliminar</button>
        </div>
      </article>`;
    }).join('') : 'No hay mensajes con estos filtros.';

    lista.querySelectorAll('[data-support-estado]').forEach(select => {
      select.addEventListener('change', async () => {
        const id = Number(select.dataset.supportId);
        const { error } = await cliente.rpc('bb_admin_soporte_estado', {
          p_id: id,
          p_estado: select.value
        });
        if (error) {
          estado('No se pudo cambiar el estado: ' + error.message, true);
          select.value = mensajes.find(item => item.id === id)?.estado || 'nuevo';
          return;
        }
        estado('Estado actualizado.');
        await cargar();
      });
    });
    lista.querySelectorAll('[data-support-ver]').forEach(boton => {
      boton.onclick = () => {
        const articulo = boton.closest('.support-item');
        const panel = articulo?.querySelector('[data-support-detail]');
        if (!panel) return;
        panel.classList.toggle('hidden');
        boton.textContent = panel.classList.contains('hidden') ? 'Ver detalle' : 'Ocultar detalle';
      };
    });
    lista.querySelectorAll('[data-support-eliminar]').forEach(boton => {
      boton.onclick = async () => {
        const id = Number(boton.dataset.supportEliminar);
        if (!window.confirm('¿Eliminar este mensaje de soporte? Esta acción no se puede deshacer.')) return;
        const { error } = await cliente.rpc('bb_admin_soporte_eliminar', { p_id: id });
        if (error) return estado('No se pudo eliminar: ' + error.message, true);
        estado('Mensaje eliminado.');
        await cargar();
      };
    });
    lista.querySelectorAll('[data-support-ban]').forEach(boton => {
      boton.onclick = () => banear(boton.dataset.supportBan, Number(boton.dataset.supportId));
    });
  }

  async function banear(tipo, id) {
    const mensaje = mensajes.find(item => item.id === id);
    if (!mensaje) return;

    if (tipo === 'cuenta') {
      if (!mensaje.customer_id) return estado('Este mensaje no tiene cuenta asociada.', true);
      const motivo = window.prompt('Motivo del bloqueo de la cuenta:');
      if (!motivo || !motivo.trim()) return;
      if (!window.confirm('¿Bloquear la cuenta y revocar sus sesiones activas?')) return;
      const { error } = await cliente.rpc('cambiar_estado_cliente_jefe', {
        p_id: Number(mensaje.customer_id),
        p_estado: 'inactivo',
        p_motivo: motivo.trim()
      });
      if (error) return estado('No se pudo bloquear la cuenta: ' + error.message, true);
      estado('Cuenta bloqueada y sesiones revocadas.');
      await cargar();
      return;
    }

    let tipoBan = '';
    let valor = '';
    let descripcion = '';
    if (tipo === 'visitante' && mensaje.visitor_id) {
      tipoBan = 'visitante'; valor = mensaje.visitor_id; descripcion = 'el visitante';
    } else if (tipo === 'red' && mensaje.ip_red) {
      tipoBan = 'cidr'; valor = mensaje.ip_red; descripcion = 'la red ' + mensaje.ip_red;
    } else if (tipo === 'ip' && mensaje.ip_hash) {
      tipoBan = 'ip_hash'; valor = mensaje.ip_hash; descripcion = 'la IP asociada';
    } else {
      return estado('El mensaje no tiene datos suficientes para este baneo.', true);
    }

    const motivo = window.prompt('Motivo del baneo:', 'Soporte: mensaje fraudulento o abusivo');
    if (!motivo || !motivo.trim()) return;
    if (!window.confirm(`¿Banear ${descripcion} de forma permanente?`)) return;
    const { error } = await cliente.rpc('bb_admin_baneo_guardar', {
      p_tipo: tipoBan,
      p_valor: String(valor),
      p_motivo: motivo.trim().slice(0, 200),
      p_activo: true,
      p_expira_en: null
    });
    if (error) return estado('No se pudo guardar el baneo: ' + error.message, true);
    estado('Baneo permanente guardado.');
    await cargar();
  }

  async function cargar() {
    estado('Cargando mensajes de soporte…');
    const peticion = parametros();
    const [resumen, resultado] = await Promise.all([
      cliente.rpc('bb_admin_soporte_resumen'),
      cliente.rpc('bb_admin_soporte_listar', peticion)
    ]);
    const error = resumen.error || resultado.error;
    if (error) {
      mensajes = [];
      renderizar();
      estado(/PGRST202|404|does not exist/i.test(error.message)
        ? 'Ejecuta la migración de soporte en Supabase para activar este módulo.'
        : 'No se pudo cargar el soporte: ' + error.message, true);
      return;
    }
    mostrarResumen(resumen.data);
    mensajes = Array.isArray(resultado.data) ? resultado.data : [];
    renderizar();
    estado('');
  }

  function limpiarFiltros() {
    ['#supportSearch', '#supportFrom', '#supportTo'].forEach(selector => {
      const elemento = $(selector);
      if (elemento) elemento.value = '';
    });
    [['#supportStateFilter', 'todos'], ['#supportChannelFilter', 'todos'], ['#supportBanFilter', 'todos']].forEach(([selector, valor]) => {
      const elemento = $(selector);
      if (elemento) elemento.value = valor;
    });
    cargar();
  }

  $('#supportRefresh')?.addEventListener('click', cargar);
  $('#supportResetFilters')?.addEventListener('click', limpiarFiltros);
  $('#supportSearch')?.addEventListener('input', () => {
    window.clearTimeout(temporizadorBusqueda);
    temporizadorBusqueda = window.setTimeout(cargar, 300);
  });
  $('#supportSearch')?.addEventListener('keydown', evento => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      window.clearTimeout(temporizadorBusqueda);
      cargar();
    }
  });
  ['#supportStateFilter', '#supportChannelFilter', '#supportBanFilter', '#supportFrom', '#supportTo'].forEach(selector => {
    $(selector)?.addEventListener('change', cargar);
  });

  window.bbCargarSoporte = cargar;
  window.ByteBayAdminSupport = { cliente, cargar, get mensajes() { return mensajes; } };
}());
