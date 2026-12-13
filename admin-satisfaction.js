/* Panel del jefe: encuestas de satisfacción y preguntas sin respuesta del asistente. */
(function () {
  'use strict';

  const URL = 'https://inwugycvtaaceugvtfpv.supabase.co';
  const KEY = 'sb_publishable_5cTHcYI6byM03VSffW0OlQ_JlBB8D9u';
  let cliente = null;
  try { cliente = (typeof supabaseClient !== 'undefined' ? supabaseClient : null); } catch (e) { cliente = null; }
  if (!cliente) cliente = window.supabase?.createClient(URL, KEY);
  const $ = selector => document.querySelector(selector);
  const seccion = document.querySelector('[data-admin-section="satisfaccion"]');
  if (!cliente || !seccion) return;

  const escapar = valor => String(valor ?? '').replace(/[&<>'"]/g, caracter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[caracter]));
  const numero = valor => Number(valor || 0).toLocaleString('es-PE');
  const fecha = valor => {
    if (!valor) return '-';
    const objeto = new Date(valor);
    return Number.isNaN(objeto.getTime()) ? String(valor) : objeto.toLocaleString('es-PE');
  };
  const estrellas = valor => {
    const n = Math.max(0, Math.min(5, Number(valor) || 0));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  };

  let encuestas = [];
  let preguntas = [];
  let cargando = false;

  function estado(texto, esError) {
    const aviso = $('#satisfactionStatus');
    if (!aviso) return;
    aviso.textContent = texto || '';
    if (esError === undefined) aviso.removeAttribute('data-error');
    else aviso.setAttribute('data-error', esError ? 'true' : 'false');
  }

  function mostrarResumen(resumen) {
    const datos = resumen || {};
    const campos = {
      '#satisfactionAverage': Number(datos.promedio || 0).toFixed(2),
      '#satisfactionTotal': numero(datos.total),
      '#satisfactionToday': numero(datos.hoy),
      '#satisfactionComments': numero(datos.con_comentario)
    };
    Object.entries(campos).forEach(([selector, valor]) => {
      const elemento = $(selector);
      if (elemento) elemento.textContent = valor;
    });

    const distribucion = datos.distribucion || {};
    const maximo = Math.max(1, ...[1, 2, 3, 4, 5].map(n => Number(distribucion[n] || 0)));
    const contenedor = $('#satisfactionDistribution');
    if (contenedor) {
      contenedor.innerHTML = [5, 4, 3, 2, 1].map(n => {
        const cantidad = Number(distribucion[n] || 0);
        const ancho = Math.round((cantidad / maximo) * 100);
        return `<div class="satisfaction-bar"><span>${n} ${n === 1 ? 'estrella' : 'estrellas'}</span><span class="satisfaction-bar-track"><span class="satisfaction-bar-fill" style="width:${ancho}%"></span></span><b>${numero(cantidad)}</b></div>`;
      }).join('');
    }
  }

  function renderizarEncuestas() {
    const contador = $('#satisfactionFilterCount');
    if (contador) contador.textContent = `${encuestas.length} ${encuestas.length === 1 ? 'encuesta' : 'encuestas'}`;
    const lista = $('#satisfactionList');
    if (!lista) return;
    lista.innerHTML = encuestas.length ? encuestas.map(encuesta => {
      const clienteTexto = encuesta.cliente || encuesta.correo || 'Cliente';
      return `<article class="admin-list-item satisfaction-item">
        <div>
          <strong>${escapar(estrellas(encuesta.calificacion))} · Pedido #${escapar(encuesta.numero || '—')}</strong>
          <span>${escapar(clienteTexto)} · ${escapar(fecha(encuesta.creado_en))}</span>
          ${encuesta.comentario ? `<span class="satisfaction-comment">${escapar(encuesta.comentario)}</span>` : ''}
        </div>
        <b class="satisfaction-score">${numero(encuesta.calificacion)}/5</b>
      </article>`;
    }).join('') : '<p class="admin-help">Todavía no hay encuestas respondidas.</p>';
  }

  function renderizarPreguntas(resumen) {
    const total = resumen?.pendientes ?? preguntas.filter(pregunta => !pregunta.respondida).length;
    const contador = $('#assistantQuestionCount');
    if (contador) contador.textContent = `${numero(total)} ${Number(total) === 1 ? 'pregunta pendiente' : 'preguntas pendientes'}`;
    const lista = $('#assistantQuestionList');
    if (!lista) return;
    lista.innerHTML = preguntas.length ? preguntas.map(pregunta => `
      <article class="admin-list-item satisfaction-item">
        <div>
          <strong>${escapar(pregunta.pregunta)}</strong>
          <span>${escapar(pregunta.contexto || 'general')} · ${escapar(fecha(pregunta.creado_en))}${pregunta.respondida ? ' · respondida' : ''}</span>
        </div>
        <button class="btn secondary" type="button" data-assistant-question="${pregunta.id}" data-answer="${pregunta.respondida ? 'false' : 'true'}">${pregunta.respondida ? 'Reabrir' : 'Marcar respondida'}</button>
      </article>`).join('') : '<p class="admin-help">No hay preguntas registradas.</p>';
  }

  async function cargar() {
    if (cargando) return;
    cargando = true;
    estado('Cargando satisfacción…');
    try {
      const [resumenEncuestas, listaEncuestas, resumenAsistente, listaPreguntas] = await Promise.all([
        cliente.rpc('bb_admin_encuestas_resumen'),
        cliente.rpc('bb_admin_encuestas_listar', { p_limite: 100 }),
        cliente.rpc('bb_admin_asistente_resumen'),
        cliente.rpc('bb_admin_asistente_listar', { p_limite: 100 })
      ]);
      const error = resumenEncuestas.error || listaEncuestas.error || resumenAsistente.error || listaPreguntas.error;
      if (error) throw error;
      encuestas = Array.isArray(listaEncuestas.data) ? listaEncuestas.data : [];
      preguntas = Array.isArray(listaPreguntas.data) ? listaPreguntas.data : [];
      mostrarResumen(resumenEncuestas.data);
      renderizarEncuestas();
      renderizarPreguntas(resumenAsistente.data);
      estado(`Actualizado ${new Date().toLocaleTimeString('es-PE')}.`);
    } catch (error) {
      console.warn('Satisfacción admin:', error?.message || error);
      estado('No se pudo cargar la satisfacción. Revisa tu sesión de jefe.', true);
    } finally {
      cargando = false;
    }
  }

  seccion.addEventListener('click', async event => {
    const boton = event.target.closest('[data-assistant-question]');
    if (!boton) return;
    const id = Number(boton.dataset.assistantQuestion);
    if (!Number.isFinite(id)) return;
    boton.disabled = true;
    try {
      const { error } = await cliente.rpc('bb_admin_asistente_estado', {
        p_id: id,
        p_respondida: boton.dataset.answer === 'true'
      });
      if (error) throw error;
      estado('Pregunta actualizada.');
      await cargar();
    } catch (error) {
      boton.disabled = false;
      estado('No se pudo actualizar la pregunta.', true);
    }
  });

  $('#satisfactionRefresh')?.addEventListener('click', cargar);
  window.bbCargarSatisfaccion = cargar;
})();
