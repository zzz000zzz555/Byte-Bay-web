/* Centro de soporte publico: guarda cada mensaje en Supabase mediante RPC. */
(function () {
  'use strict';

  var modal = document.querySelector('#supportModal');
  var form = document.querySelector('#supportForm');
  if (!modal || !form) return;

  var status = document.querySelector('#supportStatus');
  var submit = document.querySelector('#supportSubmit');

  function abrir() {
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('support-modal-open');
    var campo = form.elements.namedItem('nombre');
    if (campo) campo.focus({ preventScroll: true });
  }

  function cerrar() {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('support-modal-open');
  }

  function mensaje(texto, esError) {
    if (!status) return;
    status.textContent = texto || '';
    if (esError === undefined) status.removeAttribute('data-error');
    else status.setAttribute('data-error', esError ? 'true' : 'false');
  }

  document.querySelectorAll('[data-support-open]').forEach(function (trigger) {
    trigger.addEventListener('click', function (event) {
      event.preventDefault();
      var desdeDrawer = !!trigger.closest('#settingsDrawer');
      window.setTimeout(abrir, desdeDrawer ? 230 : 0);
    });
  });

  document.querySelector('#supportClose')?.addEventListener('click', cerrar);
  modal.addEventListener('click', function (event) {
    if (event.target === modal) cerrar();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && modal.classList.contains('open')) cerrar();
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    var honeypot = form.elements.namedItem('website');
    if (honeypot && String(honeypot.value || '').trim()) return;

    var puente = window.ByteBayVisitRPC;
    if (typeof puente !== 'function') {
      mensaje('El servicio de soporte no está disponible. Intenta más tarde.', true);
      return;
    }

    var nombre = String(form.elements.namedItem('nombre')?.value || '').trim();
    var correo = String(form.elements.namedItem('correo')?.value || '').trim();
    var asunto = String(form.elements.namedItem('asunto')?.value || '').trim();
    var tipoSelect = form.elements.namedItem('tipo');
    var tipo = tipoSelect?.selectedOptions?.[0]?.textContent?.trim() || 'Consulta general';
    var texto = String(form.elements.namedItem('mensaje')?.value || '').trim();
    var visitante = '';
    try {
      visitante = window.ByteBayEngagement?.visitante?.() || localStorage.getItem('bytebay_visitante_id') || '';
    } catch (error) {
      visitante = '';
    }

    submit.disabled = true;
    submit.textContent = 'Enviando…';
    mensaje('Enviando tu mensaje…');

    try {
      var respuesta = await puente('bb_soporte_enviar', {
        p_nombre: nombre,
        p_correo: correo,
        p_asunto: (asunto ? tipo + ': ' + asunto : tipo).slice(0, 120),
        p_mensaje: texto,
        p_visitor_id: visitante || null,
        p_canal: 'web'
      });
      if (respuesta?.error) throw respuesta.error;
      var id = respuesta?.data?.id;
      form.reset();
      mensaje(id
        ? 'Mensaje registrado. Código de seguimiento: BB-SOP-' + id + '.'
        : 'Mensaje registrado correctamente.', false);
    } catch (error) {
      var detalle = String(error?.message || 'No se pudo enviar el mensaje.');
      if (/PGRST202|does not exist|404/i.test(detalle)) {
        detalle = 'El módulo de soporte aún no está activo en la base de datos.';
      }
      mensaje('No se pudo enviar: ' + detalle, true);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Enviar mensaje';
    }
  });

  window.ByteBaySupport = { abrir: abrir, cerrar: cerrar };
}());
