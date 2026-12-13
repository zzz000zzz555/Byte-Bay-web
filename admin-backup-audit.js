/* Historial de respaldos en Admin > Auditoria (solo jefe). Cada corrida de
   RESPALDAR.bat / backup-supabase-api.ps1 deja una fila en bb_backup_registros. */
(function () {
  'use strict';

  const URL = 'https://inwugycvtaaceugvtfpv.supabase.co';
  const KEY = 'sb_publishable_5cTHcYI6byM03VSffW0OlQ_JlBB8D9u';
  let cliente = null;
  try { cliente = (typeof supabaseClient !== 'undefined' ? supabaseClient : null); } catch (e) { cliente = null; }
  if (!cliente) cliente = window.supabase?.createClient(URL, KEY);
  const $ = selector => document.querySelector(selector);
  const lista = $('#backupList');
  if (!cliente || !lista) return;

  const escapar = valor => String(valor ?? '').replace(/[&<>'"]/g, caracter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[caracter]));
  const numero = valor => Number(valor || 0).toLocaleString('es-PE');
  const fecha = valor => {
    if (!valor) return '—';
    const objeto = new Date(valor);
    return Number.isNaN(objeto.getTime()) ? String(valor) : objeto.toLocaleString('es-PE');
  };

  let cargando = false;

  function estado(texto, esError) {
    const aviso = $('#backupStatus');
    if (!aviso) return;
    aviso.textContent = texto || '';
    if (esError === undefined) aviso.removeAttribute('data-error');
    else aviso.setAttribute('data-error', esError ? 'true' : 'false');
  }

  function marcar(id, valor) {
    const elemento = $(id);
    if (elemento) elemento.textContent = valor;
  }

  function renderizar(resumen, respaldos) {
    const datos = resumen || {};
    marcar('#backupTotalCount', numero(datos.total));
    marcar('#backupLastDate', datos.ultimo ? fecha(datos.ultimo) : '—');
    marcar('#backupLastRows', numero(datos.ultimo_filas));
    marcar('#backupMonthCount', numero(datos.este_mes));

    const contador = $('#backupCount');
    if (contador) contador.textContent = `${respaldos.length} ${respaldos.length === 1 ? 'respaldo mostrado' : 'respaldos mostrados'}`;

    lista.innerHTML = respaldos.length ? respaldos.map(respaldo => {
      const resultado = String(respaldo.resultado || 'OK').toUpperCase();
      const clase = resultado === 'OK' ? '' : ' satisfaction-score';
      return `<article class="admin-list-item backup-item">
        <div>
          <strong>${escapar(fecha(respaldo.fecha))} · ${escapar(resultado)}</strong>
          <span>${numero(respaldo.tablas)} tablas · ${numero(respaldo.filas)} filas · ${numero(respaldo.tamano_mb)} MB${respaldo.errores ? ` · errores: ${numero(respaldo.errores)}` : ''}</span>
          ${respaldo.detalle ? `<span class="backup-detail">${escapar(respaldo.detalle)}</span>` : ''}
        </div>
        <b class="${clase.trim() || 'backup-result'}">${escapar(resultado)}</b>
      </article>`;
    }).join('') : '<p class="admin-help">Todavía no hay respaldos registrados. Haz doble clic en RESPALDAR.bat (D:\\ByteBay-Respaldos) para crear el primero.</p>';
  }

  async function cargar() {
    if (cargando) return;
    cargando = true;
    try {
      const [resumen, listado] = await Promise.all([
        cliente.rpc('bb_admin_respaldos_resumen'),
        cliente.rpc('bb_admin_respaldos_listar', { p_limite: 20 })
      ]);
      const error = resumen.error || listado.error;
      if (error) throw error;
      renderizar(resumen.data, Array.isArray(listado.data) ? listado.data : []);
      estado('');
    } catch (error) {
      console.warn('Respaldos admin:', error?.message || error);
      estado('No se pudo cargar el historial de respaldos. Revisa tu sesión de jefe.', true);
    } finally {
      cargando = false;
    }
  }

  window.bbCargarRespaldos = cargar;
})();
