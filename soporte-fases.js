/* soporte-fases.js — Centro de Soporte Técnico · GOAT Style Salón
   FASES 2 a 10 del Centro (ronda v79, 2026-12-20, orden de Ángel:
   «todo lo que sea visual Frontend puedes ponerlo desde ahora; lo que
   requiera base de datos lo hacemos después»).

   Se carga DESPUÉS de soporte-secciones.js y registra las secciones
   nuevas en window.GOATSupport con el mismo contrato de siempre.

   REGLAS DE ESTA RONDA (las de la especificación de Ángel):
   - El sistema de notificaciones NO se toca: la Fase 6 solo LEE y, para
     reenviar, LLAMA a las vías que ya existen (send_mass_notification y
     la función send-push por su nombre). Nada de este archivo modifica
     notifications.js, send-push, push_tokens ni la sección
     Notificaciones existente.
   - HONESTIDAD: lo que no tiene fuente de datos real funcionando se
     muestra «No conectado» en gris. Jamás se afirma que algo está
     operativo sin una prueba real detrás.
   - Lo que depende de SQL aún no aplicado (Fase 1 y las notas de las
     Fases 2–10, ver supabase/migrations/20261220130000_*) queda con la
     interfaz lista y degrada con el error visible, sin romper nada.
   - Toda acción importante pide confirmación con resumen y queda en el
     historial (log_audit / api.audit), como en el resto del Centro.
   - Tema oscuro + dorado #d4af37; clases nuevas con prefijo cs-.

   RONDA v80 (2026-12-20, consolidación pedida por Ángel): este archivo
   ya NO registra secciones sueltas por fase. Los pintores se enganchan
   DENTRO de las secciones existentes del Centro:
   - pintarHistorial  → pestaña de Papelera.
   - pintarAvisos     → pestaña de consulta de Notificaciones (solo la
     vista; el sistema de notificaciones sigue congelado).
   - pintarFunciones  → dentro de Mantenimiento, con las emergencias.
   - pintarEstado     → pestaña de «Sistema y Seguridad».
   - pintarClientes / pintarBarberos → pestañas de la sección Personas.
   - La Sesión de Soporte se lanza desde la lista de barberos
     («Ver su panel»). Citas e Inventario siguen como secciones propias.
   Ninguna funcionalidad de la v79 se pierde; solo cambia dónde vive.

   RONDA v82 (2026-12-20, pedido de Ángel): el Historial de Papelera es
   ahora el HISTORIAL ÚNICO — agrega audit_log, staff_sessions,
   login_attempts, account_locks y notifications_log en una sola línea
   de tiempo con etiquetas de colores por tipo de acción, leyenda en la
   vista y filtros por etiqueta y por persona. El «Deshacer» se
   mantiene para los eventos de auditoría que ya lo soportaban. */
(function () {
  'use strict';

  /* ================= Helpers puros (testeables) ================= */
  function normTxt(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
  function durMin(a) { var d = Number(a && a.duration); return d > 0 ? d : 40; }
  function rangoCita(a) {
    var ini = a && a.date_time ? new Date(a.date_time).getTime() : NaN;
    if (isNaN(ini)) return null;
    return { ini: ini, fin: ini + durMin(a) * 60000 };
  }
  function esActiva(a) {
    var st = String((a && a.status) || '').toUpperCase();
    return st === 'PENDIENTE' || st === 'APROBADA';
  }
  function claveCliente(a) {
    var email = normTxt(a && a.client_email);
    if (email) return 'e:' + email;
    return 'n:' + normTxt(a && a.client_name);
  }
  function diaLocal(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /* Duplicados: mismo barbero, mismo cliente, mismo día, ambas activas. */
  function detectarDuplicadosCitas(citas) {
    var grupos = {};
    (citas || []).forEach(function (a) {
      if (!esActiva(a) || !a.date_time) return;
      var k = String(a.barber_id || '') + '|' + claveCliente(a) + '|' + diaLocal(a.date_time);
      (grupos[k] = grupos[k] || []).push(a);
    });
    return Object.keys(grupos).filter(function (k) { return grupos[k].length > 1; })
      .map(function (k) { return grupos[k]; });
  }
  /* Choques: mismo barbero, activas, rangos que se cruzan. */
  function detectarChoquesCitas(citas) {
    var porBarbero = {};
    (citas || []).forEach(function (a) {
      if (!esActiva(a)) return;
      var r = rangoCita(a);
      if (!r) return;
      (porBarbero[a.barber_id || ''] = porBarbero[a.barber_id || ''] || []).push({ a: a, r: r });
    });
    var pares = [];
    Object.keys(porBarbero).forEach(function (b) {
      var lista = porBarbero[b].sort(function (x, y) { return x.r.ini - y.r.ini; });
      for (var i = 0; i < lista.length; i++) {
        for (var j = i + 1; j < lista.length; j++) {
          if (lista[j].r.ini >= lista[i].r.fin) break;
          pares.push([lista[i].a, lista[j].a]);
        }
      }
    });
    return pares;
  }
  /* Huérfanas o incompletas: sin barbero válido, sin nombre, sin fecha
     o sin ficha de cliente vinculada. */
  function detectarHuerfanas(citas, idsBarberos) {
    var set = {};
    (idsBarberos || []).forEach(function (id) { set[String(id)] = true; });
    return (citas || []).filter(function (a) {
      if (!a.barber_id || !set[String(a.barber_id)]) return true;
      if (!String(a.client_name || '').trim()) return true;
      if (!a.date_time || isNaN(new Date(a.date_time).getTime())) return true;
      if (!a.client_id) return true;
      return false;
    });
  }
  function problemasDeCita(a, barbero) {
    var p = [];
    if (a.deleted_at) p.push('La cita está en la papelera: ningún panel la muestra hasta restaurarla desde la Papelera del Centro.');
    if (!a.barber_id) p.push('La cita no tiene barbero asignado.');
    else if (!barbero) p.push('El barbero asignado (' + a.barber_id + ') ya no existe en la lista de barberos: la cita quedó huérfana.');
    else if (barbero.active === false) p.push('El barbero asignado está desactivado: su panel no ofrece esta cita como activa.');
    var st = String(a.status || '').toUpperCase();
    if (st === 'CANCELADA') p.push('La cita está cancelada: el barbero no la ve entre sus citas vigentes.');
    if (!a.date_time || isNaN(new Date(a.date_time).getTime())) p.push('La cita no tiene fecha y hora válidas.');
    else if (new Date(a.date_time).getTime() < Date.now() && esActiva(a)) p.push('La fecha ya pasó y la cita sigue en estado ' + st + ': en el panel queda en el historial, no en las próximas.');
    if (!String(a.client_name || '').trim()) p.push('La cita no tiene nombre de cliente.');
    if (!a.client_id) p.push('La cita no está vinculada a una ficha de cliente (client_id vacío): los avisos dirigidos al cliente pueden no llegarle.');
    return p;
  }
  function resumirAvisos(filas) {
    var r = { enviadas: 0, programadas: 0, fallidas: 0, canceladas: 0, total: (filas || []).length };
    (filas || []).forEach(function (f) {
      if (f.estado === 'enviado') r.enviadas++;
      else if (f.estado === 'programada') r.programadas++;
      else if (f.estado === 'fallido') r.fallidas++;
      else if (f.estado === 'cancelado') r.canceladas++;
    });
    return r;
  }
  /* Cuentas de clientes × notificaciones (SOLO LECTURA, pedido de Ángel
     2026-12-23): cuántas personas tienen cuenta de cliente, cuántas de
     esas tienen las notificaciones ACTIVADAS y la lista (nombre + correo)
     de las que NO, para que Ángel pueda contactarlas.
     El vínculo real que el sistema usa para avisar a un cliente es el
     código de sus citas: un dispositivo queda registrado en push_tokens
     con los códigos de las citas de ese teléfono (appointment_codes).
     Por tanto, una cuenta tiene notificaciones activadas cuando existe
     AL MENOS UN dispositivo registrado con el código de AL MENOS UNA
     cita de esa cuenta (la cita enlaza por el correo de la cuenta o por
     su ficha client_id — el mismo criterio de my_appointments).
     Las cuentas con borrado suave (deleted_at) no cuentan. Esta función
     es pura: solo lee los datos que recibe; no escribe en ninguna tabla
     y no toca el sistema de notificaciones, que está congelado. */
  function resumirCuentasNotif(cuentas, citas, tokens) {
    var codigosConToken = {};
    (tokens || []).forEach(function (t) {
      var codes = (t && t.appointment_codes) || [];
      if (!Array.isArray(codes)) return;
      codes.forEach(function (c) {
        var k = String(c || '').trim().toUpperCase();
        if (k) codigosConToken[k] = true;
      });
    });
    var codigosPorCorreo = {}, codigosPorFicha = {};
    (citas || []).forEach(function (a) {
      if (!a) return;
      var code = String(a.code || '').trim().toUpperCase();
      if (!code) return;
      var em = String(a.client_email || '').trim().toLowerCase();
      if (em) { (codigosPorCorreo[em] = codigosPorCorreo[em] || {})[code] = true; }
      if (a.client_id) { (codigosPorFicha[a.client_id] = codigosPorFicha[a.client_id] || {})[code] = true; }
    });
    var vistas = {}, lista = [];
    (cuentas || []).forEach(function (c) {
      if (!c || c.deleted_at) return;
      var email = String(c.email || '').trim().toLowerCase();
      if (!email || email.indexOf('@') < 0 || vistas[email]) return;
      vistas[email] = true;
      var codigos = {};
      Object.keys(codigosPorCorreo[email] || {}).forEach(function (k) { codigos[k] = true; });
      if (c.client_id) Object.keys(codigosPorFicha[c.client_id] || {}).forEach(function (k) { codigos[k] = true; });
      var activa = Object.keys(codigos).some(function (k) { return !!codigosConToken[k]; });
      lista.push({ name: String(c.name || '').trim(), email: email, activa: activa });
    });
    lista.sort(function (a, b) { return String(a.name || a.email).localeCompare(String(b.name || b.email), 'es'); });
    var sinNotif = lista.filter(function (x) { return !x.activa; });
    return { total: lista.length, conNotif: lista.length - sinNotif.length, sinNotif: sinNotif };
  }
  /* Reglas visuales de actividad sospechosa sobre login_attempts y
     account_locks (datos reales que ya guarda el servidor). */
  function reglasSospechosas(intentos, bloqueos) {
    var alertas = [];
    var porCorreo = {};
    (intentos || []).forEach(function (a) {
      var k = normTxt(a.email);
      if (!k) return;
      porCorreo[k] = porCorreo[k] || { count: 0, ips: {} };
      porCorreo[k].count += Number(a.count || 0);
      if (a.last_ip) porCorreo[k].ips[a.last_ip] = true;
    });
    Object.keys(porCorreo).forEach(function (k) {
      var d = porCorreo[k];
      if (d.count >= 5) alertas.push({ nivel: 'error', texto: k + ': ' + d.count + ' intentos fallidos acumulados.' });
      else if (d.count >= 3) alertas.push({ nivel: 'warn', texto: k + ': ' + d.count + ' intentos fallidos acumulados.' });
      var nIps = Object.keys(d.ips).length;
      if (nIps >= 3) alertas.push({ nivel: 'warn', texto: k + ': intentos desde ' + nIps + ' direcciones IP distintas.' });
    });
    (bloqueos || []).forEach(function (b) {
      alertas.push({ nivel: 'error', texto: (b.email || 'Una cuenta') + ': cuenta bloqueada desde ' + (b.locked_at || '—') + '.' });
    });
    return alertas;
  }
  function precioNum(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, ''));
    return isNaN(n) ? 0 : n;
  }

  window.GOATSupportFases = { _test: {
    normTxt: normTxt, detectarDuplicadosCitas: detectarDuplicadosCitas,
    detectarChoquesCitas: detectarChoquesCitas, detectarHuerfanas: detectarHuerfanas,
    problemasDeCita: problemasDeCita, resumirAvisos: resumirAvisos,
    reglasSospechosas: reglasSospechosas, precioNum: precioNum, esActiva: esActiva,
    resumirCuentasNotif: resumirCuentasNotif,
    clientesActivos: clientesActivos,
    tabsHTMLLocal: tabsHTMLLocal, wireTabsLocal: wireTabsLocal, tabsDe: tabsDe, wireDe: wireDe
  } };

  if (!window.GOATSupport || typeof window.GOATSupport.register !== 'function') return;
  var REG = window.GOATSupport;

  /* ================= v89 · Pestañas SIN depender del api recibido ======
     Misma defensa que en soporte-secciones.js: la sección Personas pinta
     sus pestañas con api.tabsHTML/api.wireTabs; si el api que llega no
     los trae (mezcla de versiones del Centro, el fallo que vio Ángel el
     21 dic 2026), se usa esta copia local, idéntica a la del núcleo. */
  function tabsHTMLLocal(items, activa) {
    return '<div class="cs-tabs" role="tablist">' + (items || []).map(function (t) {
      var on = t.key === activa;
      return '<button type="button" class="cs-tab' + (on ? ' is-active' : '') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-cs-tab="' + escLocal(t.key) + '">' + escLocal(t.label) + '</button>';
    }).join('') + '</div>';
  }
  function wireTabsLocal(scope, alMostrar) {
    if (!scope || !scope.querySelectorAll) return;
    var botones = scope.querySelectorAll('[data-cs-tab]');
    botones.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-cs-tab');
        botones.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        scope.querySelectorAll('[data-cs-pane]').forEach(function (p) {
          p.hidden = p.getAttribute('data-cs-pane') !== key;
        });
        if (typeof alMostrar === 'function') alMostrar(key);
      });
    });
  }
  function tabsDe(api) { return (api && typeof api.tabsHTML === 'function') ? api.tabsHTML : tabsHTMLLocal; }
  function wireDe(api) { return (api && typeof api.wireTabs === 'function') ? api.wireTabs : wireTabsLocal; }

  /* ================= Piezas de UI (mismo patrón del Centro) ================= */
  function escLocal(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(nombre) { return '<i data-lucide="' + nombre + '"></i>'; }
  function chip(texto, tono) {
    return '<span class="cs-chip' + (tono ? ' t-' + tono : '') + '">' + escLocal(texto) + '</span>';
  }
  function chipNC() { return '<span class="cs-chip t-nc">No conectado</span>'; }
  function panelNC(icono, titulo, texto) {
    return panel({ icon: icono, title: titulo, actions: chipNC(), body:
      '<p class="cs-nc-text">' + escLocal(texto) + '</p>' });
  }
  function panel(o) {
    o = o || {};
    return '<section class="cs-panel"><div class="cs-panel-head">' +
      '<span class="cs-panel-icon">' + ic(o.icon || 'circle') + '</span>' +
      '<div class="cs-panel-titles"><h3>' + escLocal(o.title || '') + '</h3>' +
      (o.sub ? '<p>' + escLocal(o.sub) + '</p>' : '') + '</div>' +
      (o.actions ? '<div class="cs-panel-actions">' + o.actions + '</div>' : '') +
      '</div><div class="cs-panel-body' + (o.flush ? ' flush' : '') + '">' + (o.body || '') + '</div></section>';
  }
  function vacio(icono, texto) {
    return '<div class="cs-empty">' + ic(icono) + '<p>' + escLocal(texto) + '</p></div>';
  }
  function filaUI(o) {
    o = o || {};
    return '<div class="cs-item' + (o.cls ? ' ' + o.cls : '') + '">' +
      '<span class="cs-item-lead' + (o.leadTone ? ' t-' + o.leadTone : '') + '">' + (o.leadHtml || (o.lead ? ic(o.lead) : '')) + '</span>' +
      '<div class="cs-item-main"><div class="cs-item-title">' + (o.title || '') + '</div>' +
      (o.meta ? '<div class="cs-item-meta">' + o.meta + '</div>' : '') +
      (o.body ? '<div class="cs-item-body">' + o.body + '</div>' : '') + '</div>' +
      (o.actions ? '<div class="cs-item-actions">' + o.actions + '</div>' : '') +
      (o.after ? '<div class="cs-item-extra">' + o.after + '</div>' : '') + '</div>';
  }
  function campo(etiqueta, control, o) {
    o = o || {};
    return '<label class="cs-f' + (o.cls ? ' ' + o.cls : '') + '"' + (o.hidden ? ' style="display:none"' : '') +
      '><span class="cs-f-label">' + escLocal(etiqueta) + '</span>' + control +
      (o.hint ? '<small class="cs-f-hint">' + escLocal(o.hint) + '</small>' : '') + '</label>';
  }
  function btn(texto, attrs, tipo, icono) {
    return '<button class="cs-btn' + (tipo ? ' cs-btn-' + tipo : '') + '"' + (attrs ? ' ' + attrs : '') + '>' +
      (icono ? ic(icono) : '') + escLocal(texto) + '</button>';
  }
  function metrica(etiqueta, valor, o) {
    o = o || {};
    return '<div class="cs-metric' + (o.cls ? ' ' + o.cls : '') + '"><span class="cs-metric-label">' + escLocal(etiqueta) + '</span>' +
      '<span class="cs-metric-value">' + valor + '</span></div>';
  }
  /* v83: un error «pendiente» (la función/tabla aún no existe porque el
     SQL no se ha aplicado) nunca se presenta como detalle técnico: es el
     estado amable «No conectado». El resto sigue mostrando solo el mensaje,
     nunca la traza. */
  function esPendienteLocal(err) {
    if (!err) return false;
    var code = String(err.code || '');
    if (code === 'PGRST202' || code === 'PGRST204' || code === 'PGRST205') return true;
    return /could not find the function|does not exist|schema cache|PGRST20[245]/i.test(String(err.message || err || ''));
  }
  var MSG_PENDIENTE_LOCAL = 'No conectado — esta parte se activa cuando apliquemos el SQL pendiente.';
  function detalles(err) {
    if (esPendienteLocal(err)) return '<p class="cs-nc-text">' + MSG_PENDIENTE_LOCAL + '</p>';
    return '<details class="cs-details"><summary>Ver detalles técnicos</summary><pre>' +
      escLocal(err && err.message ? err.message : String(err || '')) + '</pre></details>';
  }
  function cargando(el) { el.innerHTML = '<div class="cs-loading">Cargando…</div>'; }
  function errBox(api, err, msg) {
    if (api && typeof api.errorHtml === 'function') {
      var r = api.errorHtml(err, msg);
      if (r && typeof r === 'object' && typeof r.outerHTML === 'string') return r.outerHTML;
      return r;
    }
    return '<div class="cs-error-box"><p>' + escLocal(msg || 'Algo salió mal.') + '</p>' + detalles(err) + '</div>';
  }
  async function conCarga(b, fn) {
    if (!b) return fn();
    var html = b.innerHTML; b.disabled = true;
    b.innerHTML = '<span class="cs-spin" aria-hidden="true"></span> Trabajando…';
    try { return await fn(); } finally { b.disabled = false; b.innerHTML = html; }
  }
  /* Modal de motivo obligatorio (texto libre, mínimo configurable).
     Lo usa todo lo que exige razón escrita: ajustes de stock, cuadre,
     corrección de ventas. Resuelve el motivo o null. */
  function motivoModal(api, opts) {
    opts = opts || {};
    var min = opts.min || 10;
    return new Promise(function (resolve) {
      var root = document.getElementById('cs-modal-root');
      if (!root || !api.h) { resolve(null); return; }
      var h = api.h;
      var text = h('textarea', { rows: 3, placeholder: opts.placeholder || 'Escribe el motivo…' });
      var count = h('p', { 'class': 'cs-muted' }, '');
      var okBtn = h('button', { 'class': 'cs-btn ' + (opts.danger ? 'cs-btn-danger' : 'cs-btn-primary'), type: 'button', disabled: true }, opts.confirmText || 'Confirmar');
      var cancelBtn = h('button', { 'class': 'cs-btn cs-btn-ghost', type: 'button' }, 'Cancelar');
      var extra = opts.extraHtml || null;
      var modalChildren = [h('h3', {}, opts.title || 'Motivo obligatorio'),
        h('p', { 'class': 'cs-muted' }, opts.body || 'Esta acción queda registrada en el historial con tu motivo.')];
      if (extra) {
        var wrap = h('div', {});
        wrap.innerHTML = extra;
        modalChildren.push(wrap);
      }
      modalChildren.push(h('label', { 'class': 'cs-field' }, h('span', {}, 'Motivo'), text), count,
        h('div', { 'class': 'cs-modal-actions' }, cancelBtn, okBtn));
      var modal = h.apply(null, ['div', { 'class': 'cs-modal', role: 'dialog', 'aria-modal': 'true' }].concat(modalChildren));
      var backdrop = h('div', { 'class': 'cs-modal-backdrop' }, modal);
      root.innerHTML = '';
      root.appendChild(backdrop);
      var done = function (v) {
        document.removeEventListener('keydown', onKey, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        resolve(v);
      };
      var onKey = function (e) { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', onKey, true);
      function validate() {
        var v = text.value.trim();
        okBtn.disabled = v.length < min;
        count.textContent = v.length + ' / ' + min + ' caracteres mínimo del motivo';
      }
      text.addEventListener('input', validate);
      cancelBtn.addEventListener('click', function () { done(null); });
      okBtn.addEventListener('click', function () {
        var v = text.value.trim();
        if (v.length < min) return;
        if (opts.withExtra) {
          // Los campos extra viven dentro del modal: se leen ANTES de
          // cerrarlo (al resolver, el modal sale del DOM).
          var extraVals = {};
          modal.querySelectorAll('[data-cs-extra]').forEach(function (inp) {
            extraVals[inp.getAttribute('data-cs-extra')] = inp.value;
          });
          done({ motivo: v, extra: extraVals });
        } else done(v);
      });
      backdrop.addEventListener('click', function (e) { if (e.target === backdrop) done(null); });
      validate();
      try { text.focus(); } catch (_) {}
    });
  }
  /* Auditoría con antes/después de verdad (log_audit directo): las
     acciones de estas fases guardan la foto del registro, no solo texto. */
  async function auditRico(api, accion, tipo, id, antes, despues) {
    try {
      await api.rpc('log_audit', { p_action: accion, p_target_type: tipo, p_target_id: String(id || ''), p_before: antes || null, p_after: despues || null });
    } catch (e) {
      try { await api.audit(accion, tipo + ' ' + (id || '')); } catch (_) {}
    }
  }
  /* Envío a UN cliente por la vía existente: la RPC send_mass_notification
     crea el aviso con su código de cita y luego se dispara la función
     send-push por el id del aviso (solo llamarla; no se modifica). */
  async function pushAviso(api, nid) {
    try {
      var c = await api.client();
      if (c && c.functions && typeof c.functions.invoke === 'function') {
        var r = await c.functions.invoke('send-push', { body: { mode: 'send', notificationId: nid } });
        if (r && !r.error && r.data) {
          return { sent: typeof r.data.sent === 'number' ? r.data.sent : 0, note: r.data.note || null };
        }
      }
    } catch (e) {}
    return null;
  }
  async function avisarAClientes(api, titulo, cuerpo, idsFicha) {
    if (!idsFicha || !idsFicha.length) return { enviados: 0, nota: 'Sin fichas de cliente vinculadas.' };
    var desde = new Date(Date.now() - 5000).toISOString();
    var res = await api.rpc('send_mass_notification', { p_title: titulo, p_body: cuerpo, p_audience: 'client', p_client_ids: idsFicha, p_barber_ids: [] });
    var n = (res && res.inserted) ? res.inserted : 0;
    var enviados = 0, nota = null;
    if (n > 0) {
      var filas = await api.select('notifications', { columns: 'id', eq: [['audience', 'client'], ['type', 'masiva'], ['title', titulo]], gte: [['created_at', desde]], order: 'created_at', ascending: false, limit: n });
      for (var i = 0; i < filas.length; i++) {
        var rp = await pushAviso(api, filas[i].id);
        if (rp) { enviados += rp.sent; if (!nota && rp.note) nota = rp.note; }
      }
    }
    if (res && res.skipped) nota = (nota ? nota + ' ' : '') + res.skipped + ' cliente(s) sin cita registrada no pueden recibir avisos.';
    return { enviados: enviados, nota: nota };
  }
  function uid(prefijo) { return (prefijo || 'id') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8); }

  /* ==================== FASE 2 · Historial con «Deshacer» ====================
     La Papelera universal vive en soporte-secciones.js (lee list_trash_v2).
     Aquí: el historial completo de audit_log con botón «Deshacer» para las
     acciones que se pueden revertir con las vías que ya existen:
     - «borrar» de una de las 8 tablas de papelera → restaurar el registro.
     - «restaurar» → volver a moverlo a la papelera (con motivo).
     - «editar» con foto anterior → devolver los valores anteriores.
     - «crear» en tabla de papelera → moverlo a la papelera (con motivo).
     Todo pide confirmación con resumen y queda a su vez en el historial. */
  var TABLAS_PAPELERA = { appointments: 1, clients: 1, barbers: 1, services: 1, products: 1, discounts: 1, memos: 1, support_memos: 1 };
  function pkDe(tabla) { return tabla === 'appointments' ? 'code' : 'id'; }
  function accionDeshacible(f) {
    if (!f || !TABLAS_PAPELERA[f.target_type] || !f.target_id) return null;
    var a = String(f.action || '');
    if (a === 'borrar') return 'restaurar';
    if (a === 'restaurar') return 'volver a la papelera';
    if (a === 'editar' && f.before_data && typeof f.before_data === 'object' && !Array.isArray(f.before_data)) return 'revertir edición';
    if (a === 'crear') return 'mover a la papelera';
    return null;
  }
  /* ============ v82 · HISTORIAL ÚNICO con etiquetas de colores ============
     Pedido textual de Ángel (20 dic 2026): UN solo historial donde quede
     TODO movimiento — si alguien cambió algo, si alguien borró algo, si
     alguien inició sesión, si alguien ocultó algo, si a alguien se le
     bloqueó la cuenta — con etiquetas de diferentes colores según lo
     hecho. Fuentes REALES que se agregan en una sola línea de tiempo:
       · audit_log          — acciones del Centro con antes/después. Por
                              aquí pasan también maintenance.set (áreas,
                              botones de emergencia) y los interruptores.
       · staff_sessions     — inicios de sesión del personal.
       · login_attempts     — intentos fallidos (fila agregada por correo:
                              el evento es su ÚLTIMO intento).
       · account_locks      — bloqueos de cuenta.
       · notifications_log  — registro de entrega de avisos (enviado,
                              fallido, programado, cancelado).
     Deduplicación honesta: la acción 'notification.send' de audit_log NO
     se pinta desde la auditoría, porque su registro de entrega es la
     fila de notifications_log (sería el mismo aviso dos veces).
     Lo que registrarán los triggers automáticos de la Fase 1 (cambios
     desde los paneles de barberos) llegará por audit_log con los verbos
     crear/editar/borrar/restaurar: clasificarAudit ya los cubre, así
     que la vista los recibe sin cambios cuando el SQL se aplique. */
  var HIST_LEYENDA = [
    ['crear', 'Creado', 'ok', 'Algo nuevo aparece en el sistema.'],
    ['editar', 'Editado', 'info', 'Alguien cambió datos de un registro.'],
    ['borrar', 'Borrado', 'error', 'Un registro se movió a la Papelera.'],
    ['purga', 'Borrado definitivo', 'block', 'Un registro se eliminó para siempre desde la Papelera.'],
    ['restaurar', 'Restaurado', 'teal', 'Un registro volvió de la Papelera.'],
    ['deshacer', 'Deshacer', 'teal', 'Se revirtió un movimiento anterior.'],
    ['oculto', 'Ocultado', 'violet', 'Algo se desactivó u ocultó (producto, barbero, descuento…).'],
    ['sesion', 'Sesión', 'soft', 'Inicio o cierre de sesión del personal.'],
    ['intento', 'Intento fallido', 'orange', 'Un intento de acceso no pasó.'],
    ['bloqueo', 'Bloqueo', 'block', 'Una cuenta quedó bloqueada por intentos fallidos.'],
    ['desbloqueo', 'Desbloqueo', 'teal', 'Una cuenta volvió a poder entrar.'],
    ['mantenimiento', 'Mantenimiento', 'gold', 'Un área de mantenimiento se activó o desactivó.'],
    ['emergencia', 'Emergencia', 'gold', 'Botón de emergencia del sitio (mantenimiento, falta de pago, no disponible).'],
    ['interruptor', 'Interruptor', 'gold', 'Una función del sitio se encendió o apagó.'],
    ['soporte', 'Sesión de soporte', 'pink', 'Sesión de soporte sobre el panel de un barbero.'],
    ['aviso', 'Aviso', 'sky', 'Aviso del registro de envíos; su etiqueta fina dice el estado (enviado, fallido, programado, cancelado).'],
    ['seguridad', 'Seguridad', 'violet', 'Acción de seguridad (p. ej. restablecer una contraseña).'],
    ['movimiento', 'Movimiento', 'soft', 'Otro movimiento registrado.']
  ];
  function histTipo(tipo) {
    for (var i = 0; i < HIST_LEYENDA.length; i++) {
      if (HIST_LEYENDA[i][0] === tipo) return { etiqueta: HIST_LEYENDA[i][1], tono: HIST_LEYENDA[i][2] };
    }
    return { etiqueta: 'Movimiento', tono: 'soft' };
  }
  function fechaCortaPR(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts || '');
    try {
      return d.toLocaleString('es-PR', { timeZone: 'America/Puerto_Rico', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return d.toLocaleString(); }
  }
  function despuesOculta(d) {
    return !!(d && typeof d === 'object' && !Array.isArray(d) &&
      (d.active === false || d.activo === false || d.visible === false));
  }
  function detalleAudit(f) {
    var d = f.after_data && typeof f.after_data === 'object' && !Array.isArray(f.after_data) ? f.after_data : null;
    var partes = [];
    if (d) {
      if (d.motivo) partes.push('Motivo: ' + d.motivo);
      if (d.details) partes.push(String(d.details));
    }
    return partes.join(' · ');
  }
  /* Clasifica una fila de audit_log en un tipo de la leyenda.
     Devuelve null SOLO para 'notification.send' (deduplicación: su
     registro real es notifications_log). */
  function clasificarAudit(f) {
    var a = String((f && f.action) || '');
    if (a === 'notification.send') return null;
    if (a === 'maintenance.set') {
      var area = String((f && f.target_id) || '');
      var d = f.after_data && typeof f.after_data === 'object' ? f.after_data : {};
      var activo = d.activa === true || d.active === true || d.enabled === true;
      var esEmerg = area.indexOf('emergencia') === 0;
      return { tipo: esEmerg ? 'emergencia' : 'mantenimiento', icono: esEmerg ? 'siren' : 'wrench',
        titulo: (esEmerg ? 'Emergencia' : 'Mantenimiento') + ': área «' + (area || '—') + '» ' + (activo ? 'activada' : 'desactivada') };
    }
    if (a.indexOf('funciones.') === 0) {
      return { tipo: 'interruptor', icono: 'toggle-left',
        titulo: a === 'funciones.mensaje' ? 'Mensaje de una función actualizado' : ('Función ' + (a === 'funciones.encender' ? 'encendida' : 'apagada')) };
    }
    if (a === 'login') return { tipo: 'sesion', icono: 'log-in', titulo: 'Inicio de sesión en el Centro de Soporte' };
    if (a === 'logout') return { tipo: 'sesion', icono: 'log-out', titulo: 'Cierre de sesión del Centro de Soporte' };
    if (a === 'security.close_sessions') return { tipo: 'sesion', icono: 'log-out', titulo: 'Cierre de sesiones forzado' };
    if (a.indexOf('soporte.sesion') === 0 || a === 'support.view') {
      return { tipo: 'soporte', icono: 'life-buoy', titulo: a === 'soporte.sesion_fin' ? 'Fin de la sesión de soporte' : 'Sesión de soporte sobre un panel' };
    }
    if (a === 'security.unlock' || a === 'barberos.desbloquear_cuenta') return { tipo: 'desbloqueo', icono: 'lock-open', titulo: 'Cuenta desbloqueada' };
    if (a === 'security.password_reset') return { tipo: 'seguridad', icono: 'key-round', titulo: 'Restablecimiento de contraseña solicitado' };
    if (a.indexOf('avisos.') === 0 || a === 'clientes.aviso_prueba') return { tipo: 'aviso', icono: 'bell', titulo: 'Acción sobre un aviso' };
    if (a === 'trash.purge') return { tipo: 'purga', icono: 'trash-2', titulo: 'Borrado definitivo desde la Papelera' };
    if (a === 'borrar' || a === 'trash.soft_delete') return { tipo: 'borrar', icono: 'trash-2', titulo: 'Movido a la Papelera' };
    if (a === 'user.cancel') return { tipo: 'borrar', icono: 'user-x', titulo: 'Cuenta de cliente cancelada' };
    if (a.indexOf('historial.deshacer') === 0) return { tipo: 'deshacer', icono: 'undo-2', titulo: 'Se deshizo un movimiento' };
    if (a === 'restaurar' || a === 'trash.restore' || a === 'trash.restore_cascade' ||
        a === 'barberos.restaurar' || a === 'inventario.recuperar') {
      return { tipo: 'restaurar', icono: 'rotate-ccw', titulo: 'Registro restaurado' };
    }
    if (a === 'crear' || a === 'memo.save') return { tipo: 'crear', icono: 'plus', titulo: 'Registro creado' };
    var esEdicion = a === 'editar' || a.indexOf('.editar') !== -1 || a === 'memo.update' ||
      a === 'legal.publish' || a === 'legal.require_reaccept' || a === 'user.status' ||
      a.indexOf('.desactivar') !== -1 || a.indexOf('.reactivar') !== -1 || a.indexOf('.descuento_') !== -1;
    if (esEdicion && (despuesOculta(f.after_data) || a.indexOf('.desactivar') !== -1 || a.indexOf('descuento_desactivar') !== -1)) {
      return { tipo: 'oculto', icono: 'eye-off', titulo: 'Registro ocultado o desactivado' };
    }
    if (esEdicion) return { tipo: 'editar', icono: 'pencil', titulo: 'Registro editado' };
    if (a.indexOf('tools.') === 0) return { tipo: 'movimiento', icono: 'file-text', titulo: 'Herramienta del Centro utilizada' };
    if (a.indexOf('.') !== -1) return { tipo: 'editar', icono: 'pencil', titulo: 'Cambio registrado' };
    return { tipo: 'movimiento', icono: 'file-text', titulo: 'Movimiento registrado' };
  }
  /* ============ v104 · Historial en lenguaje claro ============
     Pedido del dueño (2026-12-24): el historial enseñaba títulos con el
     UUID crudo («clients · cl-d149017d-…») y los Antes/Después como JSON
     ({"fusionado_en": null}). Ahora todo se presenta para una persona
     que no programa: títulos con la acción y el nombre de la persona o
     registro (resuelto con mapas id→nombre cargados de la base), campos
     traducidos y valores legibles. Si un nombre no se puede resolver se
     enseña el sustantivo genérico («Cliente», «Barbero»…) — NUNCA el
     UUID crudo. */
  var HIST_SUSTANTIVOS = {
    clients: ['Cliente', 0], barbers: ['Barbero', 0], appointments: ['Cita', 1],
    services: ['Servicio', 0], products: ['Producto', 0], memos: ['Memo', 0],
    support_memos: ['Memo de soporte', 0], discounts: ['Descuento', 0],
    inventory: ['Material', 0], client_accounts: ['Cuenta de cliente', 1],
    profiles: ['Cuenta del personal', 1]
  };
  var HIST_TITULOS = {
    'clientes.fusionar': 'Cliente fusionado',
    'inventario.fusionar': 'Producto fusionado',
    'clientes.editar': 'Cliente editado',
    'clientes.crear': 'Cliente creado',
    'clientes.borrar': 'Cliente movido a la Papelera',
    'clientes.restaurar': 'Cliente restaurado',
    'clientes.nota_bloqueo': 'Nota de bloqueo en la ficha de un cliente',
    'clientes.aviso_prueba': 'Aviso de prueba enviado a un cliente',
    'historial.deshacer_restaurar': 'Se deshizo un borrado',
    'historial.deshacer_editar': 'Se deshizo una edición',
    'historial.deshacer_crear': 'Se deshizo una creación',
    'historial.deshacer_borrar': 'Se deshizo un borrado'
  };
  function histNombreSobre(f, mapas) {
    mapas = mapas || {};
    var sust = HIST_SUSTANTIVOS[f.target_type];
    var nombreSust = sust ? sust[0] : 'Registro';
    var id = f.target_id;
    if (!id) return nombreSust;
    var nombre = null;
    if (f.target_type === 'clients') nombre = (mapas.clientes || {})[id];
    else if (f.target_type === 'barbers') nombre = (mapas.barberos || {})[id];
    else if (f.target_type === 'services') nombre = (mapas.servicios || {})[id];
    else if (f.target_type === 'products') nombre = (mapas.productos || {})[id];
    else if (f.target_type === 'appointments') {
      // El código de la cita (GS-…) sí es legible para una persona: se
      // enseña con el nombre del cliente cuando se conoce.
      var nc = (mapas.citas || {})[id];
      return 'Cita ' + id + (nc ? ' · ' + nc : '');
    }
    return nombre ? nombreSust + ': ' + nombre : nombreSust;
  }
  function histTituloAmable(f, mapas) {
    var a = String((f && f.action) || '');
    if (HIST_TITULOS[a]) return HIST_TITULOS[a];
    var sust = HIST_SUSTANTIVOS[f.target_type];
    if (!sust) return null;
    var verbo = a.indexOf('.') !== -1 ? a.split('.').pop() : a;
    var fem = sust[1] === 1;
    if (verbo === 'crear') return sust[0] + (fem ? ' creada' : ' creado');
    if (verbo === 'editar') return sust[0] + (fem ? ' editada' : ' editado');
    if (verbo === 'restaurar') return sust[0] + (fem ? ' restaurada' : ' restaurado');
    if (verbo === 'borrar') return sust[0] + (fem ? ' movida' : ' movido') + ' a la Papelera';
    return null;
  }
  var HIST_CAMPOS = {
    fusionado_en: 'Fusionado con', name: 'Nombre', nombre: 'Nombre', email: 'Correo',
    phone: 'Teléfono', telefono: 'Teléfono', status: 'Estado', estado: 'Estado',
    barber_id: 'Barbero', barber: 'Barbero', client_id: 'Cliente', cliente: 'Cliente',
    client_name: 'Cliente', price: 'Precio', precio: 'Precio', minutes: 'Duración (min)',
    duration: 'Duración', active: 'Activo', activo: 'Activo', visible: 'Visible',
    deleted_at: 'En la Papelera', motivo: 'Motivo', reason: 'Motivo', details: 'Detalle',
    date_time: 'Fecha y hora', fecha: 'Fecha', service: 'Servicio', services: 'Servicios',
    appointment_code: 'Código de la cita', code: 'Código', rating: 'Calificación',
    text: 'Mensaje', texto: 'Mensaje', title: 'Título', titulo: 'Título', body: 'Mensaje',
    address: 'Dirección', alias: 'Apodo', specialty: 'Especialidad', specialties: 'Especialidades',
    schedule: 'Horario', qty: 'Cantidad', cantidad: 'Cantidad', stock: 'Inventario',
    description: 'Descripción', descripcion: 'Descripción', category: 'Categoría',
    birth_date: 'Cumpleaños', fecha_nacimiento: 'Cumpleaños', drink: 'Bebida',
    created_at: 'Creado', updated_at: 'Actualizado', published: 'Publicado',
    role: 'Rol', permitido: 'Permiso', area: 'Área', notes: 'Notas', nota: 'Nota'
  };
  function histCampo(campo) { return HIST_CAMPOS[campo] || campo.replace(/_/g, ' '); }
  function histValor(campo, valor, mapas) {
    mapas = mapas || {};
    if (valor === null || valor === undefined || valor === '') {
      return campo === 'fusionado_en' ? 'Sin fusionar' : '—';
    }
    if (campo === 'fusionado_en') return (mapas.clientes || {})[valor] || 'Otro cliente';
    if (campo === 'barber_id' || campo === 'barber') return (mapas.barberos || {})[valor] || 'Barbero';
    if (campo === 'client_id' || campo === 'cliente') return (mapas.clientes || {})[valor] || 'Cliente';
    if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
    if (Array.isArray(valor)) return valor.length ? valor.map(function (v) { return histValor('', v, mapas); }).join(', ') : '—';
    if (typeof valor === 'object') {
      var partes = Object.keys(valor).slice(0, 6).map(function (k) { return histCampo(k) + ': ' + histValor(k, valor[k], mapas); });
      return partes.length ? partes.join(' · ') : '(sin datos)';
    }
    var txt = String(valor);
    if ((/_at$/.test(campo) || campo === 'date_time') && !isNaN(new Date(txt).getTime()) && /\d{4}-\d{2}-\d{2}/.test(txt)) return fechaCortaPR(txt);
    return txt.length > 140 ? txt.slice(0, 140) + '…' : txt;
  }
  // Filas Antes/Después en texto etiquetado (nunca JSON): una fila por
  // campo, con el valor anterior y el nuevo; si solo hay un lado (crear
  // o borrar), se listan los campos de ese lado.
  function histFilasCambios(antes, despues, mapas) {
    var a = antes && typeof antes === 'object' && !Array.isArray(antes) ? antes : null;
    var d = despues && typeof despues === 'object' && !Array.isArray(despues) ? despues : null;
    if (!a && !d) return '';
    var claves = [];
    [a, d].forEach(function (lado) {
      if (!lado) return;
      Object.keys(lado).forEach(function (k) {
        if (k === 'id' || k === 'created_at' || k === 'updated_at') return;
        if (claves.indexOf(k) === -1) claves.push(k);
      });
    });
    var filas = claves.slice(0, 14).map(function (k) {
      var va = a ? histValor(k, a[k], mapas) : null;
      var vd = d ? histValor(k, d[k], mapas) : null;
      if (a && d) {
        if (va === vd) return '';
        return '<div class="cs-cambio"><span class="cs-cambio-campo">' + escLocal(histCampo(k)) + '</span>' +
          '<span class="cs-cambio-antes">Antes: ' + escLocal(va) + '</span>' +
          '<span class="cs-cambio-despues">Después: ' + escLocal(vd) + '</span></div>';
      }
      var v = a ? va : vd;
      return '<div class="cs-cambio"><span class="cs-cambio-campo">' + escLocal(histCampo(k)) + '</span>' +
        '<span>' + escLocal(v) + '</span></div>';
    }).filter(Boolean).join('');
    if (!filas) return '';
    var titulo = a && d ? 'Cambios' : (d ? 'Datos registrados' : 'Datos que tenía');
    return '<details class="cs-details"><summary>' + titulo + '</summary><div class="cs-cambios">' + filas + '</div></details>';
  }
  function eventoDeAudit(f, mapas) {
    var c = clasificarAudit(f);
    if (!c) return null;
    var t = histTipo(c.tipo);
    var sobre = f.target_type ? histNombreSobre(f, mapas) : '';
    var amable = histTituloAmable(f, mapas);
    var tituloBase = amable || c.titulo;
    return {
      ts: f.created_at || '', tipo: c.tipo, etiqueta: t.etiqueta, tono: t.tono, icono: c.icono,
      quien: f.actor_email || 'Sistema',
      titulo: tituloBase + (sobre ? ' — ' + sobre : ''),
      detalle: detalleAudit(f),
      fuente: 'audit_log', audit: f
    };
  }
  function eventoDeSesion(s, perfiles, mapas) {
    var p = perfiles && s.user_id ? perfiles[s.user_id] : null;
    var nombreBarbero = s.barber_id ? ((mapas && mapas.barberos || {})[s.barber_id] || 'Barbero') : '';
    return {
      ts: s.signed_in_at || '', tipo: 'sesion', etiqueta: 'Inicio de sesión', tono: 'soft', icono: 'log-in',
      quien: p ? (p.nombre ? p.nombre + ' (' + (p.email || '') + ')' : (p.email || s.user_id || 'Personal')) : (s.user_id || 'Personal'),
      titulo: 'Inicio de sesión del personal',
      detalle: (s.barber_id ? 'Barbero: ' + nombreBarbero + ' · ' : '') + (s.user_agent || ''),
      fuente: 'staff_sessions', audit: null
    };
  }
  function eventoDeIntento(x) {
    return {
      ts: x.last_at || '', tipo: 'intento', etiqueta: 'Intento fallido', tono: 'orange', icono: 'shield-alert',
      quien: x.email || '—',
      titulo: 'Intentos fallidos de acceso (' + (x.count || 1) + ' en total)',
      detalle: 'Último intento' + (x.last_ip ? ' desde ' + x.last_ip : '') + (x.last_device ? ' · ' + x.last_device : '') +
        (x.blocked_until ? ' · Bloqueado hasta ' + fechaCortaPR(x.blocked_until) : ''),
      fuente: 'login_attempts', audit: null
    };
  }
  function eventoDeBloqueo(l) {
    return {
      ts: l.locked_at || '', tipo: 'bloqueo', etiqueta: 'Bloqueo', tono: 'block', icono: 'lock',
      quien: l.email || '—',
      titulo: 'Cuenta bloqueada por intentos fallidos',
      detalle: (l.attempts ? l.attempts + ' intentos · ' : '') + 'Estado: ' + (l.status || '—') + (l.user_agent ? ' · ' + l.user_agent : ''),
      fuente: 'account_locks', audit: null
    };
  }
  var HIST_AVISOS = {
    enviado: ['Aviso enviado', 'sky'], fallido: ['Aviso fallido', 'error'],
    programada: ['Aviso programado', 'warn'], cancelado: ['Aviso cancelado', 'soft']
  };
  function eventoDeAviso(n) {
    var e = HIST_AVISOS[String(n.estado || '')] || ['Aviso', 'sky'];
    return {
      ts: n.created_at || '', tipo: 'aviso', etiqueta: e[0], tono: e[1], icono: 'bell',
      quien: 'Registro de avisos',
      titulo: n.titulo || 'Aviso sin título',
      detalle: (n.destinatario ? 'Para: ' + n.destinatario + ' · ' : '') + 'Audiencia: ' + (n.audiencia || '—') +
        (n.programada_para ? ' · Programado para ' + fechaCortaPR(n.programada_para) : '') + (n.error ? ' · Error: ' + n.error : ''),
      fuente: 'notifications_log', audit: null
    };
  }
  function unirEventos(listas) {
    var todos = [];
    (listas || []).forEach(function (l) { (l || []).forEach(function (ev) { if (ev) todos.push(ev); }); });
    todos.sort(function (x, y) {
      var tx = new Date(x.ts).getTime() || 0, ty = new Date(y.ts).getTime() || 0;
      return ty - tx;
    });
    return todos;
  }
  function filaEvento(api, ev, mapas) {
    var f = ev.audit;
    var puede = f ? accionDeshacible(f) : null;
    // v104: Antes/Después como filas de texto etiquetadas (histFilasCambios);
    // el JSON crudo ya no se pinta en ninguna parte de esta vista.
    var cambios = f ? histFilasCambios(f.before_data, f.after_data, mapas) : '';
    return filaUI({
      cls: 'cs-hist-row',
      lead: ev.icono, leadTone: ev.tono,
      title: chip(ev.etiqueta, ev.tono) + ' <strong>' + escLocal(ev.titulo) + '</strong>',
      meta: escLocal(ev.quien) + ' · ' + api.fmtFechaHora(ev.ts),
      body: (ev.detalle ? '<p class="cs-item-meta">' + escLocal(ev.detalle) + '</p>' : '') +
        (cambios ? '<div class="cs-actions">' + cambios + '</div>' : ''),
      actions: puede ? btn('Deshacer: ' + puede, 'data-h-undo="' + escLocal(f.id) + '"', '', 'undo-2') : ''
    });
  }
  async function deshacerHistorial(api, f, rerender, mapas) {
    var tabla = f.target_type, id = f.target_id, accion = String(f.action || '');
    var pk = pkDe(tabla);
    // v104: los textos de confirmación también van en lenguaje claro
    // (nombre del registro, nunca «tabla + UUID»).
    var sobre = histNombreSobre(f, mapas);
    if (accion === 'borrar') {
      var ok1 = await api.confirm({ title: 'Deshacer el borrado', danger: false, confirmText: 'Restaurar el registro',
        body: '<p>Vas a restaurar <strong>' + escLocal(sobre) + '</strong>, que ' +
          escLocal(f.actor_email || 'alguien') + ' movió a la papelera el ' + escLocal(api.fmtFechaHora(f.created_at)) + '.</p>' });
      if (!ok1) return;
      await api.rpc(tabla === 'discounts' || tabla === 'memos' ? 'restore_record' : 'restore_record_v2', { p_table: tabla, p_id: id });
      await api.audit('historial.deshacer_restaurar', sobre);
      api.toast('Registro restaurado.', 'ok');
    } else if (accion === 'restaurar' || accion === 'crear') {
      var motivo = await api.softDeleteReason({ title: tabla === 'crear'
        ? 'Deshacer la creación: el registro vuelve a la papelera'
        : 'Deshacer la restauración: el registro vuelve a la papelera' });
      if (!motivo) return;
      await api.softDelete(tabla, id, motivo);
      await api.audit('historial.deshacer_' + accion, sobre + ' · ' + motivo);
      api.toast('Registro de vuelta en la papelera.', 'ok');
    } else if (accion === 'editar') {
      var antes = f.before_data;
      var patch = {};
      Object.keys(antes).forEach(function (k) {
        if (k === 'id' || k === 'code' || k === 'created_at' || k === 'updated_at') return;
        patch[k] = antes[k];
      });
      var filasVuelven = Object.keys(patch).map(function (k) {
        return '<div class="cs-cambio"><span class="cs-cambio-campo">' + escLocal(histCampo(k)) + '</span>' +
          '<span>Vuelve a: ' + escLocal(histValor(k, patch[k], mapas)) + '</span></div>';
      }).join('');
      var ok2 = await api.confirm({ title: 'Revertir la edición', danger: true, confirmText: 'Revertir a los valores anteriores',
        body: '<p>Se devolverán estos campos de <strong>' + escLocal(sobre) + '</strong> a como estaban antes de la edición:</p><div class="cs-cambios">' + filasVuelven + '</div>' });
      if (!ok2) return;
      await api.update(tabla, patch, [[pk, id]]);
      await auditRico(api, 'historial.deshacer_editar', tabla, id, null, patch);
      api.toast('Edición revertida.', 'ok');
    }
    rerender();
  }
  /* v80: el Historial vive como pestaña de Papelera. v82: es el
     HISTORIAL ÚNICO — agrega las cinco fuentes reales (ver el bloque
     de clasificación) en una sola línea de tiempo con etiquetas de
     colores, leyenda en la propia vista, filtros por etiqueta y por
     persona, y el «Deshacer» de siempre para los eventos de auditoría
     que lo soportan. */
  async function pintarHistorial(el, api) {
      el.innerHTML = '<div class="cs-cols"><div id="cs-hist-main"></div><div id="cs-hist-side"></div></div>';
      var main = el.querySelector('#cs-hist-main'), side = el.querySelector('#cs-hist-side');
      cargando(main);
      cargando(side);
      function fuente(nombre, promesa, convertir) {
        return Promise.resolve(promesa).then(function (filas) {
          return { nombre: nombre, ok: true, filas: filas || [], eventos: (filas || []).map(convertir).filter(Boolean) };
        }).catch(function () {
          return { nombre: nombre, ok: false, filas: [], eventos: [] };
        });
      }
      function pintaSide(fuentes) {
        var leyenda = HIST_LEYENDA.map(function (l) {
          return '<div class="cs-rowline">' + chip(l[1], l[2]) + ' <span class="cs-muted">' + escLocal(l[3]) + '</span></div>';
        }).join('');
        var estadoFuentes = fuentes.map(function (fu) {
          return '<div class="cs-rowline"><strong>' + escLocal(fu.nombre) + '</strong> · ' +
            (fu.ok ? fu.eventos.length + ' movimiento(s)' : chip('No conectado', 'nc')) + '</div>';
        }).join('');
        side.innerHTML =
          panel({ icon: 'tags', title: 'Leyenda de colores', body:
            '<p>Todo movimiento del sistema aparece en esta línea con la etiqueta de su tipo; el color significa lo mismo en todo el historial:</p>' + leyenda }) +
          panel({ icon: 'undo-2', title: 'Cómo funciona «Deshacer»', body:
            '<p>Las entradas del historial que se pueden revertir traen su botón <strong>Deshacer</strong>:</p>' +
            '<ul class="cs-list"><li><strong>Borrado</strong> → restaura el registro desde la papelera.</li>' +
            '<li><strong>Restauración</strong> → lo devuelve a la papelera (con motivo).</li>' +
            '<li><strong>Edición</strong> → devuelve los valores anteriores guardados en la foto.</li>' +
            '<li><strong>Creación</strong> → mueve el registro a la papelera (con motivo).</li></ul>' +
            '<p class="cs-muted">Cada deshacer pide confirmación con resumen y queda registrado a su vez. Restaurar un barbero ofrece además recuperar sus citas, productos y memos: está en la Papelera.</p>' +
            '<div class="cs-actions">' + btn('Ir a la Papelera', 'data-h-papelera="1"', 'primary', 'trash-2') + '</div>' }) +
          panel({ icon: 'database', title: 'Fuentes de este historial', body:
            estadoFuentes +
            '<p class="cs-muted">Los cambios que los barberos hagan desde sus propios paneles se sumarán solos a esta misma línea cuando se aplique el SQL de la Fase 1: sus disparadores escriben en la auditoría con los verbos crear, editar, borrar y restaurar, que esta vista ya clasifica. El envío de un aviso se cuenta una sola vez, desde su registro de entrega, no desde la auditoría.</p>' });
        var bp = side.querySelector('[data-h-papelera]');
        if (bp) bp.addEventListener('click', function () {
          var pane = el.closest ? el.closest('[data-cs-pane]') : null;
          var tab = pane && pane.parentNode ? pane.parentNode.querySelector('[data-cs-tab="papelera"]') : null;
          if (tab) tab.click(); else api.openSection('papelera');
        });
      }
      try {
        var perfiles = {};
        try {
          var profs = await api.select('profiles', { columns: 'id,email,nombre', limit: 200 });
          (profs || []).forEach(function (p) { perfiles[p.id] = p; });
        } catch (e) {}
        // v104: mapas id→nombre para enseñar personas y registros por
        // su nombre en vez del UUID (cada lectura con su propia guarda:
        // si una falla, ese mapa queda vacío y se usa el sustantivo
        // genérico, nunca el id crudo).
        var mapas = { clientes: {}, barberos: {}, servicios: {}, productos: {}, citas: {} };
        try { (await api.select('clients', { columns: 'id,name', limit: 500 }) || []).forEach(function (c) { mapas.clientes[c.id] = c.name; }); } catch (eM1) {}
        try { (await api.select('barbers', { columns: 'id,name', limit: 100 }) || []).forEach(function (b) { mapas.barberos[b.id] = b.name; }); } catch (eM2) {}
        try { (await api.select('services', { columns: 'id,name', limit: 100 }) || []).forEach(function (s) { mapas.servicios[s.id] = s.name; }); } catch (eM3) {}
        try { (await api.select('products', { columns: 'id,name', limit: 200 }) || []).forEach(function (p) { mapas.productos[p.id] = p.name; }); } catch (eM4) {}
        try { (await api.select('appointments', { columns: 'code,client_name,client_id', limit: 500 }) || []).forEach(function (a2) { mapas.citas[a2.code] = a2.client_name || (a2.client_id ? mapas.clientes[a2.client_id] : '') || ''; }); } catch (eM5) {}
        var fuentes = await Promise.all([
          fuente('Auditoría del Centro', api.select('audit_log', { order: 'created_at', ascending: false, limit: 300 }),
            function (f) { return eventoDeAudit(f, mapas); }),
          fuente('Sesiones del personal', api.select('staff_sessions', { order: 'signed_in_at', ascending: false, limit: 100 }),
            function (s) { return eventoDeSesion(s, perfiles, mapas); }),
          fuente('Intentos fallidos', api.select('login_attempts', { order: 'last_at', ascending: false, limit: 100 }),
            function (x) { return eventoDeIntento(x); }),
          fuente('Bloqueos de cuenta', api.select('account_locks', { order: 'locked_at', ascending: false, limit: 100 }),
            function (l) { return eventoDeBloqueo(l); }),
          fuente('Registro de avisos', api.select('notifications_log', { order: 'created_at', ascending: false, limit: 150 }),
            function (n) { return eventoDeAviso(n); })
        ]);
        pintaSide(fuentes);
        if (!fuentes[0].ok) {
          main.innerHTML = errBox(api, new Error('La auditoría no respondió.'), 'No se pudo leer la fuente principal del historial (audit_log). El estado de cada fuente está en el panel lateral.');
          return;
        }
        var auditFilas = fuentes[0].filas;
        var eventos = unirEventos(fuentes.map(function (fu) { return fu.eventos; })).slice(0, 400);
        function pinta(lista) {
          main.innerHTML = panel({ icon: 'history', title: 'Historial del sistema', sub: lista.length + ' movimientos · todas las fuentes en una sola línea', flush: true,
            body: lista.length ? lista.map(function (ev) { return filaEvento(api, ev, mapas); }).join('') : vacio('history', 'Sin movimientos con esos filtros.') });
          main.querySelectorAll('[data-h-undo]').forEach(function (b) {
            b.addEventListener('click', function () {
              var f = auditFilas.filter(function (x) { return String(x.id) === b.getAttribute('data-h-undo'); })[0];
              if (!f) return;
              conCarga(b, async function () {
                try { await deshacerHistorial(api, f, function () { pintarHistorial(el, api); }, mapas); }
                catch (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'No se pudo deshacer. Intenta de nuevo.', esPendienteLocal(e) ? 'info' : 'error', 9000); }
              });
            });
          });
        }
        var tiposVistos = {};
        eventos.forEach(function (ev) { tiposVistos[ev.tipo] = true; });
        var optsTipo = HIST_LEYENDA.filter(function (l) { return tiposVistos[l[0]]; }).map(function (l) {
          return '<option value="' + l[0] + '">' + escLocal(l[1]) + '</option>';
        }).join('');
        var personasVistas = {};
        eventos.forEach(function (ev) { personasVistas[ev.quien] = true; });
        var optsPersona = Object.keys(personasVistas).sort().map(function (p) {
          return '<option value="' + escLocal(p) + '">' + escLocal(p) + '</option>';
        }).join('');
        var controles = '<div class="cs-filters">' +
          campo('Buscar', '<input class="cs-input" type="search" id="cs-hist-q" placeholder="Persona, registro, aviso, acción…">') +
          campo('Etiqueta', '<select class="cs-select" id="cs-hist-a"><option value="">Todas</option>' + optsTipo + '</select>') +
          campo('Persona', '<select class="cs-select" id="cs-hist-p"><option value="">Todas</option>' + optsPersona + '</select>') + '</div>';
        var wrap = document.createElement('div');
        wrap.innerHTML = controles;
        main.parentNode.insertBefore(wrap, main);
        function aplica() {
          var q = normTxt((el.querySelector('#cs-hist-q') || {}).value || '');
          var t = (el.querySelector('#cs-hist-a') || {}).value || '';
          var p = (el.querySelector('#cs-hist-p') || {}).value || '';
          pinta(eventos.filter(function (ev) {
            if (t && ev.tipo !== t) return false;
            if (p && ev.quien !== p) return false;
            if (!q) return true;
            return normTxt([ev.etiqueta, ev.titulo, ev.quien, ev.detalle, ev.fuente].join(' ')).indexOf(q) !== -1;
          }));
        }
        var qi = el.querySelector('#cs-hist-q'), ai = el.querySelector('#cs-hist-a'), pi = el.querySelector('#cs-hist-p');
        if (qi) qi.addEventListener('input', aplica);
        if (ai) ai.addEventListener('change', aplica);
        if (pi) pi.addEventListener('change', aplica);
        pinta(eventos);
      } catch (e) {
        main.innerHTML = errBox(api, e, 'No se pudo leer el historial.');
        side.innerHTML = '';
      }
  }

  /* ==================== FASE 3 · Centro de Citas ==================== */
  async function cargarCitas(api) {
    var datos = await Promise.all([
      api.select('appointments', { order: 'date_time', ascending: false, limit: 400 }),
      api.select('barbers', { columns: 'id,name,active,schedule', limit: 100 }),
      api.select('clients', { columns: 'id,name,phone,email', limit: 500 })
    ]);
    return { citas: datos[0], barberos: datos[1], clientes: datos[2] };
  }
  function nombreBarbero(barberos, id) {
    var b = (barberos || []).filter(function (x) { return String(x.id) === String(id); })[0];
    return b ? b.name : (id || 'Sin barbero');
  }
  function fichaDeCita(clientes, a) {
    if (a.client_id) {
      var f = (clientes || []).filter(function (c) { return String(c.id) === String(a.client_id); })[0];
      if (f) return f;
    }
    var em = normTxt(a.client_email);
    if (em) { var f2 = (clientes || []).filter(function (c) { return normTxt(c.email) === em; })[0]; if (f2) return f2; }
    return null;
  }
  function filaCita(api, a, barberos) {
    var st = String(a.status || '').toUpperCase();
    var tono = st === 'APROBADA' ? 'ok' : (st === 'CANCELADA' ? 'error' : 'warn');
    return filaUI({
      lead: 'calendar-clock', leadTone: tono === 'ok' ? 'ok' : (tono === 'error' ? 'error' : 'warn'),
      title: '<strong>' + escLocal(a.code || '') + '</strong> · ' + escLocal(a.client_name || 'Sin nombre') +
        ' <span class="cs-muted">con ' + escLocal(nombreBarbero(barberos, a.barber_id)) + '</span>',
      meta: api.fmtFechaHora(a.date_time) + ' · ' + escLocal(a.service || (a.services && a.services[0] && a.services[0].name) || 'Servicio') +
        ' · ' + escLocal(a.price || '') + ' · ' + chip(st || 'SIN ESTADO', tono) +
        (a.deleted_at ? ' ' + chip('En papelera', 'error') : ''),
      actions:
        btn('Diagnóstico', 'data-c-diag="' + escLocal(a.code) + '"', '', 'stethoscope') +
        (st === 'CANCELADA' ? btn('Reactivar', 'data-c-react="' + escLocal(a.code) + '"', '', 'rotate-ccw') : '') +
        (st !== 'CANCELADA' ? btn('Liberar horario', 'data-c-free="' + escLocal(a.code) + '"', 'danger', 'lock-open') : '') +
        btn('Editar', 'data-c-edit="' + escLocal(a.code) + '"', '', 'pencil') +
        btn('Reenviar confirmación', 'data-c-resend="' + escLocal(a.code) + '"', '', 'send'),
      after: '<div class="cs-edit-slot" data-c-slot="' + escLocal(a.code) + '"></div>'
    });
  }
  function formEditarCita(api, a, barberos) {
    var d = new Date(a.date_time);
    var local = isNaN(d.getTime()) ? '' : (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
      'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
    var optsB = barberos.map(function (b) {
      return '<option value="' + escLocal(b.id) + '"' + (String(b.id) === String(a.barber_id) ? ' selected' : '') + '>' + escLocal(b.name) + '</option>';
    }).join('');
    var estados = ['PENDIENTE', 'APROBADA', 'CANCELADA', 'COMPLETADA', 'NO_SHOW'];
    var optsE = estados.map(function (s) {
      return '<option value="' + s + '"' + (String(a.status || '').toUpperCase() === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
    return '<div class="cs-edit-box"><div class="cs-filters">' +
      campo('Fecha y hora', '<input class="cs-input" type="datetime-local" data-ce-fecha value="' + local + '">') +
      campo('Barbero', '<select class="cs-select" data-ce-barbero>' + optsB + '</select>') +
      campo('Estado', '<select class="cs-select" data-ce-estado>' + optsE + '</select>') +
      campo('Precio (etiqueta)', '<input class="cs-input" type="text" data-ce-precio value="' + escLocal(a.price || '') + '">') +
      campo('Servicio (etiqueta)', '<input class="cs-input" type="text" data-ce-servicio value="' + escLocal(a.service || '') + '">') +
      '</div><p class="cs-muted">El total con foto de precio (price_total) lo sigue calculando el servidor al reservar; aquí corriges la etiqueta, el horario, el barbero y el estado. El cambio queda en el historial.</p>' +
      '<div class="cs-actions">' + btn('Guardar cambios', 'data-ce-save="' + escLocal(a.code) + '"', 'primary', 'save') + '</div></div>';
  }
  REG.register({
    id: 'citas', icon: 'calendar-range', title: 'Centro de Citas', color: '#4da3ff',
    async badge(api) {
      try {
        var d = await cargarCitas(api);
        var n = detectarDuplicadosCitas(d.citas).length + detectarChoquesCitas(d.citas).length +
          detectarHuerfanas(d.citas, d.barberos.map(function (b) { return b.id; })).length;
        return n > 0 ? { count: n, level: 'warn' } : null;
      } catch (e) { return null; }
    },
    async render(el, api) {
      el.innerHTML = '<div id="cs-ci-busca"></div><div id="cs-ci-prob"></div><div class="cs-cols"><div id="cs-ci-main"></div><div id="cs-ci-side"></div></div>';
      var busca = el.querySelector('#cs-ci-busca'), prob = el.querySelector('#cs-ci-prob'),
          main = el.querySelector('#cs-ci-main'), side = el.querySelector('#cs-ci-side');
      cargando(main);
      var datos;
      try { datos = await cargarCitas(api); }
      catch (e) { main.innerHTML = errBox(api, e, 'No se pudieron leer las citas.'); return; }
      var citas = datos.citas, barberos = datos.barberos, clientes = datos.clientes;
      var idsB = barberos.map(function (b) { return b.id; });
      var dups = detectarDuplicadosCitas(citas), choques = detectarChoquesCitas(citas), huerf = detectarHuerfanas(citas, idsB);
      var ahora = Date.now();
      var proximas = citas.filter(function (a) { return esActiva(a) && a.date_time && new Date(a.date_time).getTime() >= ahora; }).length;

      /* ---- Buscador global de clientes ---- */
      busca.innerHTML = panel({ icon: 'search', title: 'Buscador global de clientes', sub: 'Nombre, teléfono, correo o código de cita', body:
        '<div class="cs-filters">' + campo('Buscar en todo el salón', '<input class="cs-input" type="search" id="cs-ci-q" placeholder="Ej.: Juan, 787…, juan@…, GS-123456">') + '</div>' +
        '<div id="cs-ci-qres"></div>' });
      var qIn = busca.querySelector('#cs-ci-q'), qRes = busca.querySelector('#cs-ci-qres');
      function buscaGlobal() {
        var q = normTxt(qIn.value);
        if (q.length < 2) { qRes.innerHTML = ''; return; }
        var cli = clientes.filter(function (c) { return normTxt([c.name, c.phone, c.email].join(' ')).indexOf(q) !== -1; }).slice(0, 8);
        var cit = citas.filter(function (a) { return normTxt([a.client_name, a.client_email, a.code].join(' ')).indexOf(q) !== -1; }).slice(0, 12);
        var html = '';
        if (cli.length) html += '<p class="cs-subh">Clientes</p>' + cli.map(function (c) {
          var suyas = citas.filter(function (a) { return String(a.client_id) === String(c.id) || normTxt(a.client_email) === normTxt(c.email); });
          return filaUI({ lead: 'user-round', title: '<strong>' + escLocal(c.name || 'Sin nombre') + '</strong>',
            meta: escLocal(c.phone || '') + (c.email ? ' · ' + escLocal(c.email) : '') + ' · ' + suyas.length + ' cita(s)',
            body: suyas.length ? suyas.slice(0, 5).map(function (a) {
              return '<div class="cs-rowline">' + escLocal(a.code) + ' · ' + escLocal(api.fmtFechaHora(a.date_time)) + ' · ' + escLocal(String(a.status || '')) + '</div>';
            }).join('') : '<p class="cs-muted">Sin citas registradas.</p>' });
        }).join('');
        if (cit.length) html += '<p class="cs-subh">Citas</p>' + cit.map(function (a) { return filaCita(api, a, barberos); }).join('');
        qRes.innerHTML = html || vacio('search-x', 'Nada coincide con esa búsqueda.');
        enlazaAcciones(qRes);
      }
      qIn.addEventListener('input', buscaGlobal);

      /* ---- Problemas detectados ---- */
      var probHtml = '<div class="cs-metrics">' +
        metrica('Citas leídas', String(citas.length)) +
        metrica('Próximas activas', String(proximas)) +
        metrica('Duplicados', String(dups.length), { cls: dups.length ? 'warn' : '' }) +
        metrica('Choques de horario', String(choques.length), { cls: choques.length ? 'warn' : '' }) +
        metrica('Huérfanas / incompletas', String(huerf.length), { cls: huerf.length ? 'warn' : '' }) + '</div>';
      if (dups.length) probHtml += '<p class="cs-subh">Posibles duplicados (mismo barbero, cliente y día)</p>' + dups.map(function (g) {
        return g.map(function (a) { return filaCita(api, a, barberos); }).join('') + '<hr class="cs-hr">';
      }).join('');
      if (choques.length) probHtml += '<p class="cs-subh">Choques de horario (mismo barbero, horas que se cruzan)</p>' + choques.map(function (par) {
        return par.map(function (a) { return filaCita(api, a, barberos); }).join('') + '<hr class="cs-hr">';
      }).join('');
      if (huerf.length) probHtml += '<p class="cs-subh">Citas huérfanas o incompletas</p>' + huerf.slice(0, 20).map(function (a) {
        var barbero = barberos.filter(function (b) { return String(b.id) === String(a.barber_id); })[0];
        var probs = problemasDeCita(a, barbero);
        return filaUI({ lead: 'circle-alert', leadTone: 'warn', title: '<strong>' + escLocal(a.code || '') + '</strong> · ' + escLocal(a.client_name || 'Sin nombre'),
          meta: api.fmtFechaHora(a.date_time), body: '<ul class="cs-list">' + probs.map(function (p) { return '<li>' + escLocal(p) + '</li>'; }).join('') + '</ul>',
          actions: btn('Editar para corregir', 'data-c-edit="' + escLocal(a.code) + '"', '', 'pencil'),
          after: '<div class="cs-edit-slot" data-c-slot="' + escLocal(a.code) + '"></div>' });
      }).join('');
      if (!dups.length && !choques.length && !huerf.length) probHtml += '<p class="cs-ok-line">Sin duplicados, choques ni citas huérfanas en las últimas ' + citas.length + ' citas.</p>';
      prob.innerHTML = panel({ icon: 'scan-search', title: 'Revisión automática', sub: 'Calculado ahora mismo con las citas reales', body: probHtml });
      enlazaAcciones(prob);

      /* ---- Lista principal ---- */
      function pintaLista(filtroEstado, texto) {
        var lista = citas.filter(function (a) {
          if (filtroEstado && String(a.status || '').toUpperCase() !== filtroEstado) return false;
          if (texto && normTxt([a.client_name, a.client_email, a.code, a.service].join(' ')).indexOf(texto) === -1) return false;
          return true;
        }).slice(0, 60);
        main.innerHTML = panel({ icon: 'calendar-range', title: 'Todas las citas', sub: 'Las 60 más recientes según el filtro', flush: true,
          body: lista.length ? lista.map(function (a) { return filaCita(api, a, barberos); }).join('') : vacio('calendar-x', 'Ninguna cita coincide.') });
        enlazaAcciones(main);
      }
      var controles = document.createElement('div');
      controles.innerHTML = '<div class="cs-filters">' +
        campo('Estado', '<select class="cs-select" id="cs-ci-estado"><option value="">Todos</option><option>PENDIENTE</option><option>APROBADA</option><option>CANCELADA</option><option>COMPLETADA</option><option>NO_SHOW</option></select>') +
        campo('Texto', '<input class="cs-input" type="search" id="cs-ci-texto" placeholder="Cliente, código, servicio…">') + '</div>';
      main.parentNode.insertBefore(controles, main);
      function aplicaLista() {
        pintaLista((el.querySelector('#cs-ci-estado') || {}).value || '', normTxt((el.querySelector('#cs-ci-texto') || {}).value || ''));
      }
      var eSel = el.querySelector('#cs-ci-estado'), tIn = el.querySelector('#cs-ci-texto');
      if (eSel) eSel.addEventListener('change', aplicaLista);
      if (tIn) tIn.addEventListener('input', aplicaLista);
      pintaLista('', '');

      /* ---- Acciones por cita ---- */
      function porCodigo(code) { return citas.filter(function (a) { return String(a.code) === String(code); })[0]; }
      function enlazaAcciones(scope) {
        scope.querySelectorAll('[data-c-diag]').forEach(function (b) {
          b.addEventListener('click', function () {
            var a = porCodigo(b.getAttribute('data-c-diag')); if (!a) return;
            var barbero = barberos.filter(function (x) { return String(x.id) === String(a.barber_id); })[0];
            var probs = problemasDeCita(a, barbero);
            var slot = scope.querySelector('[data-c-slot="' + CSS.escape(a.code) + '"]');
            if (!slot) return;
            slot.innerHTML = '<div class="cs-edit-box"><p class="cs-subh">Diagnóstico: ¿por qué ' + escLocal(nombreBarbero(barberos, a.barber_id)) + ' puede no ver esta cita?</p>' +
              (probs.length ? '<ul class="cs-list">' + probs.map(function (p) { return '<li>' + escLocal(p) + '</li>'; }).join('') + '</ul>'
                : '<p class="cs-ok-line">No se encontró ningún problema en los datos: barbero asignado y activo, cita vigente y con fecha. Si aun así no la ve, que cierre sesión y vuelva a entrar en su panel (la sesión pudo caducar).</p>') + '</div>';
          });
        });
        scope.querySelectorAll('[data-c-edit]').forEach(function (b) {
          b.addEventListener('click', function () {
            var a = porCodigo(b.getAttribute('data-c-edit')); if (!a) return;
            var slot = scope.querySelector('[data-c-slot="' + CSS.escape(a.code) + '"]');
            if (!slot) return;
            slot.innerHTML = formEditarCita(api, a, barberos);
            var save = slot.querySelector('[data-ce-save]');
            if (save) save.addEventListener('click', function () {
              conCarga(save, async function () {
                var fecha = slot.querySelector('[data-ce-fecha]').value;
                var patch = {
                  barber_id: slot.querySelector('[data-ce-barbero]').value,
                  status: slot.querySelector('[data-ce-estado]').value,
                  price: slot.querySelector('[data-ce-precio]').value.trim(),
                  service: slot.querySelector('[data-ce-servicio]').value.trim()
                };
                if (fecha) patch.date_time = new Date(fecha).toISOString();
                var ok = await api.confirm({ title: 'Guardar cambios en la cita ' + a.code, confirmText: 'Guardar',
                  body: '<p>Se actualizará la cita de <strong>' + escLocal(a.client_name || '') + '</strong>:</p><pre class="cs-pre">' + escLocal(JSON.stringify(patch, null, 1)) + '</pre><p>El cambio queda en el historial.</p>' });
                if (!ok) return;
                var antes = { barber_id: a.barber_id, status: a.status, price: a.price, service: a.service, date_time: a.date_time };
                await api.update('appointments', patch, [['code', a.code]]);
                await auditRico(api, 'citas.editar', 'appointments', a.code, antes, patch);
                api.toast('Cita actualizada.', 'ok');
                api.openSection('citas');
              }).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
            });
          });
        });
        scope.querySelectorAll('[data-c-react]').forEach(function (b) {
          b.addEventListener('click', function () {
            var a = porCodigo(b.getAttribute('data-c-react')); if (!a) return;
            conCarga(b, async function () {
              var ok = await api.confirm({ title: 'Reactivar la cita ' + a.code, confirmText: 'Reactivar como PENDIENTE',
                body: '<p>La cita de <strong>' + escLocal(a.client_name || '') + '</strong> (' + escLocal(api.fmtFechaHora(a.date_time)) + ') volverá a estado PENDIENTE y ocupará su horario otra vez.</p>' });
              if (!ok) return;
              await api.update('appointments', { status: 'PENDIENTE', canceled_at: null, canceled_by: null }, [['code', a.code]]);
              await auditRico(api, 'citas.reactivar', 'appointments', a.code, { status: a.status }, { status: 'PENDIENTE' });
              api.toast('Cita reactivada.', 'ok');
              api.openSection('citas');
            }).catch(function (e) { api.toast('No se pudo reactivar: ' + (e.message || e), 'error', 8000); });
          });
        });
        scope.querySelectorAll('[data-c-free]').forEach(function (b) {
          b.addEventListener('click', function () {
            var a = porCodigo(b.getAttribute('data-c-free')); if (!a) return;
            conCarga(b, async function () {
              var ok = await api.confirm({ title: 'Liberar el horario de ' + a.code, danger: true, confirmText: 'Cancelar y liberar',
                body: '<p>La cita de <strong>' + escLocal(a.client_name || '') + '</strong> (' + escLocal(api.fmtFechaHora(a.date_time)) + ') pasará a CANCELADA: el horario queda libre para otra reserva y la cita sigue recuperable desde aquí (Reactivar) o la Papelera.</p>' });
              if (!ok) return;
              await api.update('appointments', { status: 'CANCELADA', canceled_at: new Date().toISOString(), canceled_by: 'centro-soporte' }, [['code', a.code]]);
              await auditRico(api, 'citas.liberar_horario', 'appointments', a.code, { status: a.status }, { status: 'CANCELADA' });
              api.toast('Horario liberado.', 'ok');
              api.openSection('citas');
            }).catch(function (e) { api.toast('No se pudo liberar: ' + (e.message || e), 'error', 8000); });
          });
        });
        scope.querySelectorAll('[data-c-resend]').forEach(function (b) {
          b.addEventListener('click', function () {
            var a = porCodigo(b.getAttribute('data-c-resend')); if (!a) return;
            conCarga(b, async function () {
              var ficha = fichaDeCita(clientes, a);
              if (!ficha) {
                api.toast('Esta cita no está vinculada a una ficha de cliente: sin ficha no hay vía segura de reenviarle la confirmación desde aquí.', 'warn', 9000);
                return;
              }
              var ok = await api.confirm({ title: 'Reenviar confirmación', confirmText: 'Enviar aviso',
                body: '<p>Se enviará a <strong>' + escLocal(ficha.name || a.client_name || '') + '</strong> el aviso de su cita <strong>' + escLocal(a.code) + '</strong> (' + escLocal(api.fmtFechaHora(a.date_time)) + ') usando el sistema de notificaciones existente, sin modificarlo.</p>' });
              if (!ok) return;
              var r = await avisarAClientes(api, 'Confirmación de tu cita ' + a.code,
                'Hola ' + (a.client_name || '') + ', te confirmamos tu cita del ' + api.fmtFechaHora(a.date_time) + ' en GOAT Style Salón. Código: ' + a.code + '.', [ficha.id]);
              await api.audit('citas.reenviar_confirmacion', a.code + ' · ' + r.enviados + ' envío(s)' + (r.nota ? ' · ' + r.nota : ''));
              api.toast(r.enviados > 0 ? 'Confirmación reenviada (' + r.enviados + ' envío(s)).' : 'Aviso creado; entregas confirmadas: 0.' + (r.nota ? ' ' + r.nota : ''), r.enviados > 0 ? 'ok' : 'warn', 8000);
            }).catch(function (e) { api.toast('No se pudo reenviar: ' + (e.message || e), 'error', 8000); });
          });
        });
      }

      /* ---- Lado: emergencia de barbero + horarios ---- */
      var futurasPorBarbero = {};
      citas.forEach(function (a) {
        if (esActiva(a) && a.date_time && new Date(a.date_time).getTime() >= ahora) {
          futurasPorBarbero[a.barber_id] = (futurasPorBarbero[a.barber_id] || 0) + 1;
        }
      });
      var optsOrigen = barberos.map(function (b) {
        return '<option value="' + escLocal(b.id) + '">' + escLocal(b.name) + ' (' + (futurasPorBarbero[b.id] || 0) + ' futuras)</option>';
      }).join('');
      var optsDestino = '<option value="__cancelar">Cancelar todas (emergencia)</option>' + barberos.map(function (b) {
        return '<option value="' + escLocal(b.id) + '">Mover a ' + escLocal(b.name) + '</option>';
      }).join('');
      var horariosHtml = barberos.map(function (b) {
        return filaUI({ lead: 'clock', title: '<strong>' + escLocal(b.name) + '</strong>' + (b.active === false ? ' ' + chip('Desactivado', 'error') : ''),
          meta: b.schedule ? escLocal(b.schedule) : 'Sin horario escrito en su ficha',
          actions: '' });
      }).join('');
      side.innerHTML =
        panel({ icon: 'siren', title: 'Emergencia de un barbero', sub: 'Mover o cancelar todas sus citas futuras de una vez', body:
          '<div class="cs-filters">' +
          campo('Barbero con la emergencia', '<select class="cs-select" id="cs-ci-origen">' + optsOrigen + '</select>') +
          campo('Qué hacer con sus citas futuras', '<select class="cs-select" id="cs-ci-destino">' + optsDestino + '</select>') + '</div>' +
          '<label class="cs-check"><input type="checkbox" id="cs-ci-avisar" checked><span>Avisar a los clientes afectados por la vía de notificaciones existente</span></label>' +
          '<div class="cs-actions">' + btn('Ejecutar emergencia', 'id="cs-ci-ejecutar"', 'danger', 'siren') + '</div>' +
          '<p class="cs-muted">Pide confirmación con el resumen exacto (cuántas citas y a quién) antes de tocar nada, y cada cambio queda en el historial.</p>' }) +
        panel({ icon: 'clock', title: 'Horarios de los barberos', sub: 'Lo que cada ficha tiene escrito hoy', flush: true, body: horariosHtml || vacio('clock', 'Sin barberos.') }) +
        panelNC('calendar-off', 'Días bloqueados de barberos',
          'Hoy los días bloqueados viven solo en el dispositivo de cada barbero (no hay tabla en el servidor), así que desde el Centro no se pueden ver ni cambiar de verdad. Queda preparada la nota SQL en el documento de pendientes para crear la tabla y sincronizarlos.');
      var ej = side.querySelector('#cs-ci-ejecutar');
      if (ej) ej.addEventListener('click', function () {
        conCarga(ej, async function () {
          var origen = side.querySelector('#cs-ci-origen').value;
          var destino = side.querySelector('#cs-ci-destino').value;
          var avisar = side.querySelector('#cs-ci-avisar').checked;
          if (destino === origen) { api.toast('El destino no puede ser el mismo barbero.', 'warn'); return; }
          var afectadas = citas.filter(function (a) {
            return String(a.barber_id) === String(origen) && esActiva(a) && a.date_time && new Date(a.date_time).getTime() >= ahora;
          });
          if (!afectadas.length) { api.toast('Ese barbero no tiene citas futuras activas.', 'info'); return; }
          var esCancelar = destino === '__cancelar';
          var ok = await api.confirm({ title: 'Emergencia: ' + (esCancelar ? 'cancelar' : 'mover') + ' ' + afectadas.length + ' cita(s)', danger: true,
            confirmText: esCancelar ? 'Cancelar las ' + afectadas.length + ' citas' : 'Mover las ' + afectadas.length + ' citas',
            body: '<p>Barbero: <strong>' + escLocal(nombreBarbero(barberos, origen)) + '</strong>.</p>' +
              '<p>' + (esCancelar ? 'Todas sus citas futuras activas pasarán a CANCELADA y los horarios quedarán libres.'
                : 'Todas sus citas futuras activas pasarán a <strong>' + escLocal(nombreBarbero(barberos, destino)) + '</strong>.') + '</p>' +
              '<p>' + (avisar ? 'Se avisará a los clientes con ficha vinculada.' : 'No se avisará a los clientes.') + '</p>' +
              '<p class="cs-muted">Citas: ' + afectadas.slice(0, 12).map(function (a) { return escLocal(a.code); }).join(', ') + (afectadas.length > 12 ? '…' : '') + '</p>' });
          if (!ok) return;
          var hechas = 0, fichas = {};
          for (var i = 0; i < afectadas.length; i++) {
            var a = afectadas[i];
            var patch = esCancelar
              ? { status: 'CANCELADA', canceled_at: new Date().toISOString(), canceled_by: 'emergencia-centro' }
              : { barber_id: destino };
            await api.update('appointments', patch, [['code', a.code]]);
            await auditRico(api, esCancelar ? 'citas.emergencia_cancelar' : 'citas.emergencia_mover', 'appointments', a.code,
              { barber_id: a.barber_id, status: a.status }, patch);
            var ficha = fichaDeCita(clientes, a);
            if (ficha) fichas[ficha.id] = true;
            hechas++;
          }
          var notaAviso = '';
          if (avisar) {
            var ids = Object.keys(fichas);
            if (ids.length) {
              var r = await avisarAClientes(api,
                esCancelar ? 'Tu cita fue cancelada' : 'Tu cita cambió de barbero',
                esCancelar ? 'Por una emergencia, tu cita en GOAT Style Salón tuvo que cancelarse. Escríbenos para reagendar. ¡Gracias por tu comprensión!'
                  : 'Tu cita en GOAT Style Salón ahora será con ' + nombreBarbero(barberos, destino) + '. ¡Te esperamos!', ids);
              notaAviso = ' Avisos entregados: ' + r.enviados + '.' + (r.nota ? ' ' + r.nota : '');
            } else notaAviso = ' Ninguna cita afectada tenía ficha de cliente vinculada para avisar.';
          }
          await api.audit('citas.emergencia', nombreBarbero(barberos, origen) + ' · ' + hechas + ' cita(s) ' + (esCancelar ? 'canceladas' : 'movidas'));
          api.toast(hechas + ' cita(s) ' + (esCancelar ? 'canceladas' : 'movidas') + '.' + notaAviso, 'ok', 10000);
          api.openSection('citas');
        }).catch(function (e) { api.toast('La emergencia se detuvo: ' + (e.message || e), 'error', 9000); });
      });
    }
  });

  /* ==================== FASE 4 · Clientes ==================== */
  // v104: fichas activas = sin borrado suave (deleted_at vacío). La
  // Papelera es la única vista que enseña las borradas.
  function clientesActivos(clientes) {
    return (clientes || []).filter(function (c) { return c && !c.deleted_at; });
  }
  function gruposDuplicadosClientes(clientes) {
    var porClave = {};
    (clientes || []).forEach(function (c) {
      var claves = [];
      var tel = String(c.phone || '').replace(/\D/g, '');
      var em = normTxt(c.email);
      if (tel.length >= 7) claves.push('t:' + tel);
      if (em) claves.push('e:' + em);
      claves.forEach(function (k) { (porClave[k] = porClave[k] || []).push(c); });
    });
    var vistos = {}, grupos = [];
    Object.keys(porClave).forEach(function (k) {
      var g = porClave[k];
      if (g.length < 2) return;
      var firma = g.map(function (c) { return c.id; }).sort().join(',');
      if (vistos[firma]) return;
      vistos[firma] = true;
      grupos.push(g);
    });
    return grupos;
  }
  async function pintarClientes(el, api) {
      el.innerHTML = '<div id="cs-cl-main"></div>';
      var main = el.querySelector('#cs-cl-main');
      cargando(main);
      var clientes, citas, avisos;
      try {
        var d = await Promise.all([
          api.select('clients', { order: 'name', limit: 500 }),
          api.select('appointments', { columns: 'code,client_id,client_email', limit: 1000 }),
          api.select('notifications', { columns: 'appointment_code', limit: 1000 })
        ]);
        // v104 — La lista activa NUNCA incluye fichas en la Papelera
        // (deleted_at): la fusión SÍ movía el origen a la papelera en el
        // servidor, pero esta vista lo seguía contando y pintando, así
        // que tras fusionar «todo quedaba igual» (captura del dueño,
        // 2026-12-24). Se filtra al leer: métricas, grupos duplicados y
        // la lista salen de las fichas activas, y el repintado tras
        // fusionar ya refleja la verdad del servidor sin recargar.
        clientes = clientesActivos(d[0]); citas = d[1]; avisos = d[2];
      } catch (e) { main.innerHTML = errBox(api, e, 'No se pudieron leer los clientes.'); return; }
      var codigosConAviso = {};
      avisos.forEach(function (n) { if (n.appointment_code) codigosConAviso[n.appointment_code] = true; });
      function estadoAvisos(c) {
        var suyas = citas.filter(function (a) { return String(a.client_id) === String(c.id); });
        if (!suyas.length) return { texto: 'Sin citas: no puede recibir avisos de cita', tono: 'warn' };
        var conAviso = suyas.filter(function (a) { return codigosConAviso[a.code]; }).length;
        return conAviso > 0
          ? { texto: conAviso + ' aviso(s) de cita registrados', tono: 'ok' }
          : { texto: 'Con citas, sin avisos registrados', tono: 'warn' };
      }
      var grupos = gruposDuplicadosClientes(clientes);
      var html = '<div class="cs-metrics">' + metrica('Fichas de cliente', String(clientes.length)) +
        metrica('Posibles duplicados', String(grupos.length), { cls: grupos.length ? 'warn' : '' }) + '</div>';
      if (grupos.length) {
        html += panel({ icon: 'copy', title: 'Fusionar duplicados', sub: 'Mismo teléfono o mismo correo en varias fichas', body:
          grupos.map(function (g, gi) {
            var radios = g.map(function (c, ci) {
              var nCitas = citas.filter(function (a) { return String(a.client_id) === String(c.id); }).length;
              /* v81: la opción va en UNA columna (nombre en su línea y los
                 datos debajo en <small>), dentro del <span> que el diseño
                 de .cs-check espera. Antes el nombre, los separadores y el
                 correo eran nodos de texto sueltos: en el flex de la
                 etiqueta cada uno era un ítem aparte, el nombre se
                 estrangulaba palabra por palabra y el correo (una sola
                 palabra larga) se salía por la derecha en el móvil. */
              return '<label class="cs-check"><input type="radio" name="cs-fuse-' + gi + '" value="' + escLocal(c.id) + '"' + (ci === 0 ? ' checked' : '') + '>' +
                '<span><strong>' + escLocal(c.name || 'Sin nombre') + '</strong>' +
                '<small>' + escLocal(c.phone || '—') + (c.email ? ' · ' + escLocal(c.email) : '') + ' · ' + nCitas + ' cita(s) — conservar esta</small></span></label>';
            }).join('');
            return '<div class="cs-fuse-group">' + radios +
              '<div class="cs-actions">' + btn('Fusionar este grupo', 'data-cl-fuse="' + gi + '"', 'danger', 'merge') + '</div>' +
              '<p class="cs-muted">Las citas y los memos de soporte de las demás fichas pasan a la conservada; las fichas repetidas van a la papelera (con motivo), nunca se borran de verdad desde aquí.</p></div>';
          }).join('') });
      }
      html += panel({ icon: 'users-round', title: 'Fichas', sub: 'Editar datos, estado de avisos y notas de expediente', flush: true, body:
        '<div class="cs-filters">' + campo('Buscar cliente', '<input class="cs-input" type="search" id="cs-cl-q" placeholder="Nombre, teléfono o correo…">') + '</div>' +
        '<div id="cs-cl-lista"></div>' });
      main.innerHTML = html;
      var lista = main.querySelector('#cs-cl-lista');
      function pintaClientes(q) {
        var arr = clientes.filter(function (c) {
          return !q || normTxt([c.name, c.phone, c.email].join(' ')).indexOf(q) !== -1;
        }).slice(0, 60);
        lista.innerHTML = arr.length ? arr.map(function (c) {
          var ea = estadoAvisos(c);
          /* v81: la fila de cliente va apilada (cs-fila-persona): nombre
             en su línea a ancho completo, contacto debajo (el correo se
             parte, nunca desborda) y la píldora de avisos en SU línea —
             antes iba pegada al final del contacto con un «·» colgando. */
          return filaUI({
            lead: 'user-round', cls: 'cs-fila-persona',
            title: '<strong>' + escLocal(c.name || 'Sin nombre') + '</strong>',
            meta: escLocal(c.phone || 'Sin teléfono') + (c.email ? ' · ' + escLocal(c.email) : ''),
            body: chip(ea.texto, ea.tono),
            actions:
              btn('Editar', 'data-cl-edit="' + escLocal(c.id) + '"', '', 'pencil') +
              btn('Aviso de prueba', 'data-cl-test="' + escLocal(c.id) + '"', '', 'bell-ring') +
              btn('Nota de bloqueo', 'data-cl-block="' + escLocal(c.id) + '"', '', 'shield-alert'),
            after: '<div class="cs-edit-slot" data-cl-slot="' + escLocal(c.id) + '"></div>'
          });
        }).join('') : vacio('users-round', 'Ningún cliente coincide.');
        enlazaClientes();
      }
      function porId(id) { return clientes.filter(function (c) { return String(c.id) === String(id); })[0]; }
      function enlazaClientes() {
        lista.querySelectorAll('[data-cl-edit]').forEach(function (b) {
          b.addEventListener('click', function () {
            var c = porId(b.getAttribute('data-cl-edit')); if (!c) return;
            var slot = lista.querySelector('[data-cl-slot="' + CSS.escape(c.id) + '"]');
            if (!slot) return;
            slot.innerHTML = '<div class="cs-edit-box"><div class="cs-filters">' +
              campo('Nombre', '<input class="cs-input" data-cle-nombre value="' + escLocal(c.name || '') + '">') +
              campo('Teléfono', '<input class="cs-input" data-cle-tel value="' + escLocal(c.phone || '') + '">') +
              campo('Correo', '<input class="cs-input" type="email" data-cle-email value="' + escLocal(c.email || '') + '">') +
              campo('Cumpleaños', '<input class="cs-input" type="date" data-cle-nac value="' + escLocal(c.birth_date || '') + '">') +
              '</div><div class="cs-actions">' + btn('Guardar ficha', 'data-cle-save="1"', 'primary', 'save') + '</div></div>';
            var save = slot.querySelector('[data-cle-save]');
            save.addEventListener('click', function () {
              conCarga(save, async function () {
                var patch = {
                  name: slot.querySelector('[data-cle-nombre]').value.trim(),
                  phone: slot.querySelector('[data-cle-tel]').value.trim(),
                  email: slot.querySelector('[data-cle-email]').value.trim() || null,
                  birth_date: slot.querySelector('[data-cle-nac]').value || null
                };
                var antes = { name: c.name, phone: c.phone, email: c.email, birth_date: c.birth_date };
                await api.update('clients', patch, [['id', c.id]]);
                await auditRico(api, 'clientes.editar', 'clients', c.id, antes, patch);
                api.toast('Ficha actualizada.', 'ok');
                pintarClientes(el, api);
              }).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
            });
          });
        });
        lista.querySelectorAll('[data-cl-test]').forEach(function (b) {
          b.addEventListener('click', function () {
            var c = porId(b.getAttribute('data-cl-test')); if (!c) return;
            conCarga(b, async function () {
              var ok = await api.confirm({ title: 'Aviso de prueba a ' + (c.name || 'el cliente'), confirmText: 'Enviar prueba',
                body: '<p>Se le enviará un aviso de prueba usando el sistema de notificaciones existente (sin modificarlo). Solo llega si el cliente tiene al menos una cita registrada, que es como el sistema identifica a sus dispositivos.</p>' });
              if (!ok) return;
              var r = await avisarAClientes(api, 'Aviso de prueba · GOAT Style Salón', 'Hola ' + (c.name || '') + ', este es un aviso de prueba de GOAT Style Salón. ¡Gracias!', [c.id]);
              await api.audit('clientes.aviso_prueba', c.id + ' · ' + r.enviados + ' envío(s)');
              api.toast(r.enviados > 0 ? 'Prueba enviada (' + r.enviados + ' dispositivo(s)).' : 'Sin entregas confirmadas.' + (r.nota ? ' ' + r.nota : ''), r.enviados > 0 ? 'ok' : 'warn', 9000);
            }).catch(function (e) { api.toast('No se pudo enviar la prueba: ' + (e.message || e), 'error', 8000); });
          });
        });
        lista.querySelectorAll('[data-cl-block]').forEach(function (b) {
          b.addEventListener('click', function () {
            var c = porId(b.getAttribute('data-cl-block')); if (!c) return;
            var slot = lista.querySelector('[data-cl-slot="' + CSS.escape(c.id) + '"]');
            if (!slot) return;
            slot.innerHTML = '<div class="cs-edit-box">' + chipNC() +
              '<p>El bloqueo duro de clientes (que el sistema de reservas lo rechace solo) <strong>no está conectado</strong>: la tabla de clientes no tiene columna de bloqueo en el servidor. La nota SQL está en el documento de pendientes.</p>' +
              '<p>Lo que sí funciona hoy: dejar la decisión <strong>anotada en el expediente</strong> como memo de soporte, visible para todo el equipo.</p>' +
              '<div class="cs-actions">' + btn('Anotar «cliente bloqueado» en su expediente', 'data-clb-note="1"', 'danger', 'shield-alert') + '</div></div>';
            var nb = slot.querySelector('[data-clb-note]');
            nb.addEventListener('click', function () {
              conCarga(nb, async function () {
                var motivo = await motivoModal(api, { title: 'Nota de bloqueo — ' + (c.name || ''), danger: true, confirmText: 'Guardar la nota',
                  body: 'La nota queda en el expediente del cliente (memo de soporte) con tu motivo. El bloqueo automático del sistema de reservas queda pendiente del SQL.' });
                if (!motivo) return;
                await api.insert('support_memos', {
                  id: uid('memo'), client_id: c.id, titulo: 'Cliente marcado como bloqueado (pendiente de bloqueo automático)',
                  tipo: 'Otro', texto: 'Motivo: ' + motivo + '. Bloqueo automático: NO conectado (sin columna en el servidor); esta nota es el registro oficial hasta aplicar el SQL pendiente.',
                  fijado: true, autor: (api.session() && api.session().email) || '', destinatario: '', resuelto: false,
                  created_at: new Date().toISOString(), updated_at: new Date().toISOString()
                });
                await api.audit('clientes.nota_bloqueo', c.id + ' · ' + motivo);
                api.toast('Nota guardada en el expediente del cliente.', 'ok');
              }).catch(function (e) { api.toast('No se pudo guardar la nota: ' + (e.message || e), 'error', 8000); });
            });
          });
        });
      }
      var qIn2 = main.querySelector('#cs-cl-q');
      if (qIn2) qIn2.addEventListener('input', function () { pintaClientes(normTxt(qIn2.value)); });
      pintaClientes('');
      main.querySelectorAll('[data-cl-fuse]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var gi = Number(b.getAttribute('data-cl-fuse'));
            var g = grupos[gi]; if (!g) return;
            var sel = main.querySelector('input[name="cs-fuse-' + gi + '"]:checked');
            var keep = sel ? porId(sel.value) : g[0];
            var otros = g.filter(function (c) { return String(c.id) !== String(keep.id); });
            var nCitas = 0, nMemos = 0;
            var memosSoporte = await api.select('support_memos', { columns: 'id,client_id', limit: 1000 }).catch(function () { return []; });
            otros.forEach(function (c) {
              nCitas += citas.filter(function (a) { return String(a.client_id) === String(c.id); }).length;
              nMemos += memosSoporte.filter(function (m) { return String(m.client_id) === String(c.id); }).length;
            });
            var ok = await api.confirm({ title: 'Fusionar fichas duplicadas', danger: true, confirmText: 'Fusionar ahora',
              body: '<p>Se conserva <strong>' + escLocal(keep.name || '') + '</strong>. Las demás fichas del grupo (' + otros.map(function (c) { return escLocal(c.name || c.id); }).join(', ') + ') pasan a la papelera con motivo.</p>' +
                '<p>Se mueven: <strong>' + nCitas + ' cita(s)</strong> y <strong>' + nMemos + ' memo(s) de soporte</strong>. Los memos de CRM guardan el cliente dentro de su contenido: se actualizan también cuando coinciden.</p>' });
            if (!ok) return;
            var memosCrm = await api.select('memos', { limit: 1000 }).catch(function () { return []; });
            for (var i = 0; i < otros.length; i++) {
              var dup = otros[i];
              var susCitas = citas.filter(function (a) { return String(a.client_id) === String(dup.id); });
              for (var j = 0; j < susCitas.length; j++) await api.update('appointments', { client_id: keep.id }, [['code', susCitas[j].code]]);
              var susMemos = memosSoporte.filter(function (m) { return String(m.client_id) === String(dup.id); });
              for (var k = 0; k < susMemos.length; k++) await api.update('support_memos', { client_id: keep.id }, [['id', susMemos[k].id]]);
              for (var m2 = 0; m2 < memosCrm.length; m2++) {
                var mm = memosCrm[m2];
                if (mm && mm.data && String(mm.data.client_id || '') === String(dup.id)) {
                  var nd = Object.assign({}, mm.data, { client_id: keep.id });
                  await api.update('memos', { data: nd }, [['id', mm.id]]);
                }
              }
              await api.softDelete('clients', dup.id, 'Fusionado con la ficha ' + keep.id + ' (' + (keep.name || '') + ') desde el Centro de Soporte.');
              await auditRico(api, 'clientes.fusionar', 'clients', dup.id, { fusionado_en: null }, { fusionado_en: keep.id });
            }
            api.toast('Fichas fusionadas en ' + (keep.name || 'la ficha conservada') + '.', 'ok');
            pintarClientes(el, api);
          }).catch(function (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'La fusión se detuvo. Revisa el historial antes de reintentar.', esPendienteLocal(e) ? 'info' : 'error', 10000); });
        });
      });
  }

  /* ==================== FASE 4 · Barberos (gestión) ==================== */
  /* ==================== v89 · Alta de barberos desde el Centro ========
     Pedido de Ángel (21 dic 2026): desde el panel de Support debe poder
     AÑADIR barberos y que todo lo demás nazca solo. Lo que nace solo al
     insertar la fila en `barbers` (verificado en esta ronda): la tarjeta
     en la portada, el selector de la reserva, barbers.html, su página
     barber.html, los filtros y promedios de reseñas y esta misma lista —
     TODAS las superficies leen la colección barbers, ninguna trae la
     lista escrita a mano. Su panel también nace solo: staff/panel/ lee
     su id de la URL (staffSignIn manda ahí a quien no tiene carpeta).
     Lo ÚNICO que el Centro no puede crear es su USUARIO de acceso: las
     cuentas viven en Supabase Auth y crearlas exige el panel de Supabase
     (o una llave de servidor que el sitio no guarda). Por eso el alta
     pide el correo y la fila muestra «Vincular cuenta» en cuanto el
     perfil con ese correo exista: vincular SÍ lo hace el Centro
     (profiles.barber_id + staff_roles, con su historial). */
  function idSugeridoBarbero(nombre, alias) {
    return String(alias || nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }
  function filaNuevoBarbero(valores, existentes) {
    valores = valores || {};
    var nombre = String(valores.name || '').trim();
    var email = String(valores.email || '').trim().toLowerCase();
    var id = String(valores.id || '').trim().toLowerCase() || idSugeridoBarbero(nombre, valores.alias);
    if (!nombre) return { ok: false, error: 'El nombre completo es obligatorio.' };
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'El correo no es válido: será su correo de acceso al panel.' };
    if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) return { ok: false, error: 'El identificador solo puede llevar letras minúsculas, números y guiones.' };
    var lista = existentes || [];
    if (lista.some(function (b) { return String(b.id) === id; })) return { ok: false, error: 'Ya existe un barbero con el identificador «' + id + '».' };
    if (lista.some(function (b) { return String(b.email || '').toLowerCase() === email; })) return { ok: false, error: 'Ya hay un barbero registrado con ese correo.' };
    var anios = parseInt(valores.years_experience, 10);
    if (isNaN(anios) || anios < 0) anios = 0;
    var especialidades = String(valores.specialty || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var foto = String(valores.avatar_url || '').trim();
    return { ok: true, fila: {
      id: id, name: nombre, alias: String(valores.alias || '').trim(), email: email,
      phone: String(valores.phone || '').trim(), specialty: especialidades,
      bio: String(valores.bio || '').trim(), avatar_url: foto, is_admin: false,
      active: valores.active !== false && valores.active !== '0' && valores.active !== 0,
      years_experience: anios, vip_clients: 0, schedule: String(valores.schedule || '').trim(),
      socials: {}, certifications: [], before_after: [], gallery: foto ? [foto] : []
    } };
  }

  async function pintarBarberos(el, api) {
      el.innerHTML = '<div id="cs-ba-main"></div><div id="cs-ba-form"></div><div id="cs-ba-trash"></div>';
      var main = el.querySelector('#cs-ba-main'), trash = el.querySelector('#cs-ba-trash'), formSlot = el.querySelector('#cs-ba-form');
      cargando(main);
      var barberos, perfiles, citas, bloqueos;
      try {
        var d = await Promise.all([
          api.select('barbers', { limit: 100 }),
          api.select('profiles', { columns: 'id,email,barber_id,role,estado', limit: 100 }),
          api.select('appointments', { columns: 'code,barber_id,status,date_time,client_id', limit: 1000 }),
          api.select('account_locks', { limit: 100 }).catch(function () { return []; })
        ]);
        barberos = d[0]; perfiles = d[1]; citas = d[2]; bloqueos = d[3];
      } catch (e) { main.innerHTML = errBox(api, e, 'No se pudieron leer los barberos.'); return; }
      var ahora = Date.now();
      function futuras(bid) {
        return citas.filter(function (a) { return String(a.barber_id) === String(bid) && esActiva(a) && a.date_time && new Date(a.date_time).getTime() >= ahora; });
      }
      function perfilDe(bid) { return perfiles.filter(function (p) { return String(p.barber_id) === String(bid); })[0]; }
      function perfilPorCorreo(email) {
        if (!email) return null;
        return perfiles.filter(function (p) { return normTxt(p.email) === normTxt(email); })[0] || null;
      }
      function bloqueoDe(email) { return bloqueos.filter(function (b) { return normTxt(b.email) === normTxt(email); })[0]; }
      main.innerHTML = panel({ icon: 'scissors', title: 'Barberos del salón', flush: true,
        actions: btn('Añadir barbero', 'data-ba-add="1"', 'primary', 'user-plus'),
        body:
        barberos.length ? barberos.map(function (b) {
          var pf = perfilDe(b.id);
          var pfCorreo = !pf ? perfilPorCorreo(b.email) : null;
          var lock = pf ? bloqueoDe(pf.email) : null;
          var fut = futuras(b.id).length;
          return filaUI({
            lead: 'scissors', cls: 'cs-fila-persona', leadTone: b.active === false ? 'error' : 'ok',
            title: '<strong>' + escLocal(b.name || b.id) + '</strong> ' + (b.active === false ? chip('Desactivado', 'error') : chip('Activo', 'ok')),
            meta: (pf ? escLocal(pf.email) + ' · rol ' + escLocal(pf.role || '') + ' · estado ' + escLocal(pf.estado || '')
                : (b.email ? 'Sin cuenta de acceso vinculada · Acceso al panel: pendiente — crea su usuario en Supabase Auth con el correo ' + escLocal(b.email) + ' y después pulsa «Vincular cuenta»'
                  : 'Sin correo registrado: con «Editar perfil» añade su correo para poder darle acceso a su panel')) +
              ' · ' + fut + ' cita(s) futuras' + (lock ? ' · ' + chip('Cuenta bloqueada', 'error') : ''),
            actions:
              (b.active === false
                ? btn('Reactivar', 'data-ba-on="' + escLocal(b.id) + '"', 'primary', 'rotate-ccw')
                : btn('Desactivar (sin borrar)', 'data-ba-off="' + escLocal(b.id) + '"', 'danger', 'ban')) +
              btn('Editar perfil', 'data-ba-edit="' + escLocal(b.id) + '"', '', 'pencil') +
              (pfCorreo ? btn('Vincular cuenta', 'data-ba-link="' + escLocal(b.id) + '"', 'primary', 'link') : '') +
              btn('Transferir citas futuras', 'data-ba-move="' + escLocal(b.id) + '"', '', 'arrow-right-left') +
              (lock ? btn('Desbloquear cuenta', 'data-ba-unlock="' + escLocal(pf.email) + '"', '', 'lock-open') : '') +
              (pf ? btn('Ver su panel', 'data-ba-ver="' + escLocal(b.id) + '"', '', 'eye') : ''),
            after: '<div class="cs-edit-slot" data-ba-slot="' + escLocal(b.id) + '"></div>'
          });
        }).join('') : vacio('scissors', 'Sin barberos registrados.') });
      main.querySelectorAll('[data-ba-on],[data-ba-off]').forEach(function (b) {
        b.addEventListener('click', function () {
          var activar = b.hasAttribute('data-ba-on');
          var id = b.getAttribute(activar ? 'data-ba-on' : 'data-ba-off');
          var barbero = barberos.filter(function (x) { return String(x.id) === String(id); })[0];
          conCarga(b, async function () {
            var ok = await api.confirm({ title: (activar ? 'Reactivar' : 'Desactivar') + ' a ' + (barbero ? barbero.name : id), danger: !activar,
              confirmText: activar ? 'Reactivar barbero' : 'Desactivar (no se borra nada)',
              body: activar ? '<p>El barbero vuelve a aparecer como activo y a recibir citas.</p>'
                : '<p>El barbero deja de aparecer como activo y de recibir citas nuevas. <strong>No se borra nada</strong>: su ficha, sus citas y su historial quedan intactos y se puede reactivar cuando quieras.</p>' });
            if (!ok) return;
            await api.update('barbers', { active: activar }, [['id', id]]);
            await auditRico(api, activar ? 'barberos.reactivar' : 'barberos.desactivar', 'barbers', id, { active: !activar }, { active: activar });
            api.toast(activar ? 'Barbero reactivado.' : 'Barbero desactivado (sin borrar).', 'ok');
            pintarBarberos(el, api);
          }).catch(function (e) { api.toast('No se pudo: ' + (e.message || e), 'error', 8000); });
        });
      });
      /* v80: la Sesión de Soporte (Fase 10) se lanza desde aquí, con el
         botón «Ver su panel» de cada barbero con cuenta: es donde el
         súper admin la busca. Mismo flujo de siempre: confirmación con
         resumen, inicio registrado en el historial y capa de solo
         lectura que se cierra sola a los 15 minutos. */
      main.querySelectorAll('[data-ba-ver]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-ba-ver');
          var barbero = barberos.filter(function (x) { return String(x.id) === String(id); })[0];
          if (!barbero) return;
          conCarga(b, async function () {
            var ok = await api.confirm({ title: 'Sesión de soporte con ' + (barbero.name || ''), confirmText: 'Entrar en solo lectura',
              body: '<p>Vas a ver el panel de <strong>' + escLocal(barbero.name || '') + '</strong> tal como él lo ve, en <strong>solo lectura</strong>. La sesión se cierra sola en 15 minutos y el inicio y el cierre quedan en el historial.</p>' });
            if (!ok) return;
            await api.audit('soporte.sesion_inicio', 'barbero ' + id);
            abrirSesionSoporte(api, barbero);
          }).catch(function (e) { api.toast('No se pudo iniciar: ' + (e.message || e), 'error', 8000); });
        });
      });
      main.querySelectorAll('[data-ba-unlock]').forEach(function (b) {
        b.addEventListener('click', function () {
          var email = b.getAttribute('data-ba-unlock');
          conCarga(b, async function () {
            var ok = await api.confirm({ title: 'Desbloquear ' + email, confirmText: 'Desbloquear la cuenta',
              body: '<p>Se quita el bloqueo por intentos fallidos y la cuenta podrá entrar de nuevo. Queda registrado en Seguridad.</p>' });
            if (!ok) return;
            await api.rpc('unlock_account', { p_email: email });
            await api.audit('barberos.desbloquear_cuenta', email);
            api.toast('Cuenta desbloqueada.', 'ok');
            pintarBarberos(el, api);
          }).catch(function (e) { api.toast('No se pudo desbloquear: ' + (e.message || e), 'error', 8000); });
        });
      });
      main.querySelectorAll('[data-ba-move]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-ba-move');
          var origen = barberos.filter(function (x) { return String(x.id) === String(id); })[0];
          var slot = main.querySelector('[data-ba-slot="' + CSS.escape(id) + '"]');
          if (!slot || !origen) return;
          var fut = futuras(id);
          var destinos = barberos.filter(function (x) { return String(x.id) !== String(id) && x.active !== false; });
          slot.innerHTML = '<div class="cs-edit-box"><p class="cs-subh">Transferir las ' + fut.length + ' cita(s) futuras de ' + escLocal(origen.name || '') + '</p>' +
            (fut.length ? '<div class="cs-filters">' + campo('Nuevo barbero', '<select class="cs-select" data-bam-dest>' +
              destinos.map(function (x) { return '<option value="' + escLocal(x.id) + '">' + escLocal(x.name) + '</option>'; }).join('') + '</select>') + '</div>' +
              '<label class="cs-check"><input type="checkbox" data-bam-avisar checked><span>Avisar a los clientes por la vía existente</span></label>' +
              '<div class="cs-actions">' + btn('Transferir ' + fut.length + ' cita(s)', 'data-bam-go="1"', 'primary', 'arrow-right-left') + '</div>'
              : '<p class="cs-muted">Este barbero no tiene citas futuras activas para transferir.</p>') + '</div>';
          var go = slot.querySelector('[data-bam-go]');
          if (go) go.addEventListener('click', function () {
            conCarga(go, async function () {
              var dest = slot.querySelector('[data-bam-dest]').value;
              var avisar = slot.querySelector('[data-bam-avisar]').checked;
              var destNombre = (barberos.filter(function (x) { return String(x.id) === String(dest); })[0] || {}).name || dest;
              var ok = await api.confirm({ title: 'Confirmar la transferencia', confirmText: 'Transferir las citas',
                body: '<p><strong>' + fut.length + ' cita(s)</strong> futuras pasan de ' + escLocal(origen.name || '') + ' a <strong>' + escLocal(destNombre) + '</strong>.' + (avisar ? ' Se avisará a los clientes con ficha.' : '') + '</p>' });
              if (!ok) return;
              var clientes = await api.select('clients', { columns: 'id,name,phone,email', limit: 500 }).catch(function () { return []; });
              var fichas = {};
              for (var i = 0; i < fut.length; i++) {
                await api.update('appointments', { barber_id: dest }, [['code', fut[i].code]]);
                await auditRico(api, 'barberos.transferir_cita', 'appointments', fut[i].code, { barber_id: id }, { barber_id: dest });
                var f = fichaDeCita(clientes, fut[i]);
                if (f) fichas[f.id] = true;
              }
              var nota = '';
              if (avisar && Object.keys(fichas).length) {
                var r = await avisarAClientes(api, 'Tu cita cambió de barbero', 'Tu cita en GOAT Style Salón ahora será con ' + destNombre + '. ¡Te esperamos!', Object.keys(fichas));
                nota = ' Avisos entregados: ' + r.enviados + '.';
              }
              api.toast(fut.length + ' cita(s) transferidas a ' + destNombre + '.' + nota, 'ok', 9000);
              pintarBarberos(el, api);
            }).catch(function (e) { api.toast('La transferencia se detuvo: ' + (e.message || e), 'error', 9000); });
          });
        });
      });
      /* ---------- v89: alta, edición de perfil y vínculo de cuenta ----------
         El alta crea la fila en `barbers` por la vía del Centro
         (api.insert con la sesión del súper admin; la política
         barbers_super_admin lo permite) y TODO lo demás se propaga solo
         porque cada superficie lee la misma colección. La edición usa la
         misma forma. El vínculo de cuenta conecta el perfil de Auth que
         YA existe (creado por Ángel en Supabase) con esta ficha. */
      function valorForm(clave) { var n = formSlot.querySelector('[data-baf="' + clave + '"]'); return n ? n.value : ''; }
      function abrirFormBarbero(editar) {
        var esNuevo = !editar;
        var b = editar || {};
        formSlot.innerHTML = '<div class="cs-edit-box"><p class="cs-subh">' + (esNuevo ? 'Añadir barbero' : 'Editar perfil de ' + escLocal(b.name || '')) + '</p>' +
          '<div class="cs-filters">' +
          campo('Nombre completo *', '<input class="cs-input" data-baf="name" value="' + escLocal(b.name || '') + '">') +
          campo('Alias', '<input class="cs-input" data-baf="alias" value="' + escLocal(b.alias || '') + '">') +
          (esNuevo ? campo('Identificador *', '<input class="cs-input" data-baf="id" value="" placeholder="Se sugiere del alias o el nombre">', { hint: 'Minúsculas y sin espacios. Es su llave en citas, reseñas y panel: no se cambia después.' }) : '') +
          campo('Correo (su acceso al panel) *', '<input class="cs-input" data-baf="email" type="email" value="' + escLocal(b.email || '') + '">') +
          campo('Teléfono', '<input class="cs-input" data-baf="phone" value="' + escLocal(b.phone || '') + '">') +
          campo('Especialidades (separadas por comas)', '<input class="cs-input" data-baf="specialty" value="' + escLocal((b.specialty || []).join(', ')) + '">') +
          campo('Años de experiencia', '<input class="cs-input" data-baf="years" type="number" min="0" value="' + escLocal(b.years_experience == null ? '' : b.years_experience) + '">') +
          campo('URL de la foto de perfil', '<input class="cs-input" data-baf="avatar" value="' + escLocal(b.avatar_url || '') + '" placeholder="https://…">') +
          campo('Horario (texto visible)', '<input class="cs-input" data-baf="schedule" value="' + escLocal(b.schedule || '') + '">') +
          campo('¿Activo?', '<select class="cs-select" data-baf="active"><option value="1"' + (b.active === false ? '' : ' selected') + '>Activo — aparece y recibe citas</option><option value="0"' + (b.active === false ? ' selected' : '') + '>Desactivado — no aparece ni recibe citas</option></select>') +
          '</div>' +
          campo('Biografía', '<textarea class="cs-input" data-baf="bio" rows="3">' + escLocal(b.bio || '') + '</textarea>') +
          (esNuevo ? '<p class="cs-muted">Al crearlo aparece AL MOMENTO en la portada, en la reserva, en barbers.html, en su página de perfil y en las reseñas: todo sale de esta misma lista, y su panel queda listo (panel genérico). Solo falta su USUARIO de acceso: créalo en Supabase Auth con este mismo correo y una contraseña inicial; cuando exista, su fila aquí te dará el botón «Vincular cuenta» y podrá entrar a su panel.</p>' : '') +
          '<div class="cs-actions">' + btn(esNuevo ? 'Crear barbero' : 'Guardar el perfil', 'data-baf-save="1"', 'primary', 'save') + btn('Cancelar', 'data-baf-cancel="1"', '', 'x') + '</div></div>';
        var idInput = formSlot.querySelector('[data-baf="id"]');
        if (idInput) {
          var sugerir = function () {
            if (idInput.getAttribute('data-tocado')) return;
            idInput.value = idSugeridoBarbero(valorForm('name'), valorForm('alias'));
          };
          ['name', 'alias'].forEach(function (k) {
            var n = formSlot.querySelector('[data-baf="' + k + '"]');
            if (n) n.addEventListener('input', sugerir);
          });
          idInput.addEventListener('input', function () { idInput.setAttribute('data-tocado', '1'); });
        }
        formSlot.querySelector('[data-baf-cancel]').addEventListener('click', function () { formSlot.innerHTML = ''; });
        formSlot.querySelector('[data-baf-save]').addEventListener('click', function (ev) {
          guardarFormBarbero(editar, ev.currentTarget).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
        });
        try { formSlot.scrollIntoView({ block: 'nearest' }); } catch (eS) {}
      }
      async function guardarFormBarbero(editar, boton) {
        var valores = { name: valorForm('name'), alias: valorForm('alias'), email: valorForm('email'), phone: valorForm('phone'),
          specialty: valorForm('specialty'), years_experience: valorForm('years'), avatar_url: valorForm('avatar'),
          schedule: valorForm('schedule'), bio: valorForm('bio'), active: valorForm('active') === '1' };
        if (!editar) {
          valores.id = valorForm('id');
          var r = filaNuevoBarbero(valores, barberos);
          if (!r.ok) { api.toast(r.error, 'error', 8000); return; }
          var okN = await api.confirm({ title: 'Crear a ' + r.fila.name, confirmText: 'Crear barbero',
            body: 'Se crea su ficha con el identificador «' + r.fila.id + '» y el correo ' + r.fila.email + '. Aparece al momento en la página, la reserva y las reseñas, y su panel queda listo. Su acceso se activa al vincular su cuenta (paso aparte, explicado en su fila).' });
          if (!okN) return;
          await conCarga(boton, async function () {
            await api.insert('barbers', r.fila);
            await auditRico(api, 'barberos.crear', 'barbers', r.fila.id, null, { name: r.fila.name, email: r.fila.email, active: r.fila.active });
            api.toast('Barbero creado: ' + r.fila.name + '. Ya aparece en la página. Falta crear su usuario en Supabase Auth con su correo y vincular su cuenta desde esta lista.', 'ok', 10000);
            pintarBarberos(el, api);
          });
          return;
        }
        var aniosE = parseInt(valores.years_experience, 10);
        if (isNaN(aniosE) || aniosE < 0) aniosE = 0;
        var patch = { name: valores.name.trim(), alias: valores.alias.trim(), email: valores.email.trim().toLowerCase(),
          phone: valores.phone.trim(), specialty: String(valores.specialty || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
          bio: valores.bio.trim(), avatar_url: valores.avatar_url.trim(), years_experience: aniosE,
          schedule: valores.schedule.trim(), active: valores.active };
        if (!patch.name) { api.toast('El nombre completo es obligatorio.', 'error', 8000); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) { api.toast('El correo no es válido.', 'error', 8000); return; }
        var okE = await api.confirm({ title: 'Guardar el perfil de ' + (editar.name || ''), confirmText: 'Guardar cambios',
          body: 'Los cambios se ven al momento en la página, la reserva y las reseñas. El identificador («' + editar.id + '») no se cambia: es su llave en citas, reseñas y panel.' });
        if (!okE) return;
        await conCarga(boton, async function () {
          var antes = { name: editar.name, alias: editar.alias, email: editar.email, phone: editar.phone, specialty: editar.specialty, years_experience: editar.years_experience, active: editar.active };
          await api.update('barbers', patch, [['id', editar.id]]);
          await auditRico(api, 'barberos.editar_perfil', 'barbers', editar.id, antes, patch);
          api.toast('Perfil actualizado.', 'ok');
          pintarBarberos(el, api);
        });
      }
      var addBtn = main.querySelector('[data-ba-add]');
      if (addBtn) addBtn.addEventListener('click', function () { abrirFormBarbero(null); });
      main.querySelectorAll('[data-ba-edit]').forEach(function (b) {
        b.addEventListener('click', function () {
          var bb = barberos.filter(function (x) { return String(x.id) === String(b.getAttribute('data-ba-edit')); })[0];
          if (bb) abrirFormBarbero(bb);
        });
      });
      main.querySelectorAll('[data-ba-link]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-ba-link');
          var bb = barberos.filter(function (x) { return String(x.id) === String(id); })[0];
          if (!bb) return;
          conCarga(b, async function () {
            var pf = perfilPorCorreo(bb.email);
            if (!pf) { api.toast('Todavía no existe un perfil con el correo ' + (bb.email || '') + '. Crea primero su usuario en Supabase Auth.', 'warn', 9000); return; }
            var okL = await api.confirm({ title: 'Vincular la cuenta de ' + (bb.name || ''), confirmText: 'Vincular cuenta',
              body: 'La cuenta ' + pf.email + ' queda como la de ' + (bb.name || '') + ' (rol barbero). Desde ese momento puede entrar a su panel con su correo y su contraseña. Queda registrado en el historial.' });
            if (!okL) return;
            var patchP = { barber_id: id };
            if (!pf.role || pf.role === 'cliente') patchP.role = 'barbero';
            await api.update('profiles', patchP, [['id', pf.id]]);
            var avisoRol = '';
            try {
              var previos = await api.select('staff_roles', { columns: 'user_id,barber_id', eq: [['user_id', pf.id]], limit: 1 });
              if (previos && previos.length) {
                if (String(previos[0].barber_id) !== String(id)) await api.update('staff_roles', { barber_id: id }, [['user_id', pf.id]]);
              } else {
                await api.insert('staff_roles', { user_id: pf.id, barber_id: id, is_admin: false });
              }
            } catch (eR) {
              avisoRol = ' OJO: el rol del panel (staff_roles) no se pudo escribir desde aquí (' + (eR.message || eR) + '); se completa con el SQL preparado del informe de esta ronda.';
            }
            await auditRico(api, 'barberos.vincular_cuenta', 'barbers', id, { barber_id: pf.barber_id || null }, { barber_id: id, profile_id: pf.id });
            api.toast('Cuenta vinculada: ' + (bb.name || '') + ' ya puede entrar a su panel.' + avisoRol, avisoRol ? 'warn' : 'ok', 10000);
            pintarBarberos(el, api);
          }).catch(function (e) { api.toast('No se pudo vincular: ' + (e.message || e), 'error', 8000); });
        });
      });
      /* Restaurar barberos desde la papelera (vía Fase 1). */
      try {
        var enPapelera = (await api.select('barbers', { columns: 'id,name,deleted_at', limit: 100 })).filter(function (b) { return b.deleted_at; });
        trash.innerHTML = panel({ icon: 'trash-2', title: 'Barberos en la papelera', sub: 'Restaurar devuelve la ficha tal como estaba', flush: true, body:
          enPapelera.length ? enPapelera.map(function (b) {
            return filaUI({ lead: 'trash-2', leadTone: 'error', title: '<strong>' + escLocal(b.name || b.id) + '</strong>',
              meta: 'En la papelera desde ' + api.fmtFechaHora(b.deleted_at),
              actions: btn('Restaurar', 'data-ba-restore="' + escLocal(b.id) + '"', 'primary', 'rotate-ccw') });
          }).join('') : vacio('trash-2', 'Ningún barbero en la papelera.') });
        trash.querySelectorAll('[data-ba-restore]').forEach(function (b) {
          b.addEventListener('click', function () {
            conCarga(b, async function () {
              await api.rpc('restore_record_v2', { p_table: 'barbers', p_id: b.getAttribute('data-ba-restore') });
              await api.audit('barberos.restaurar', b.getAttribute('data-ba-restore'));
              api.toast('Barbero restaurado.', 'ok');
              pintarBarberos(el, api);
            }).catch(function (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'No se pudo restaurar. Intenta de nuevo.', esPendienteLocal(e) ? 'info' : 'error', 8000); });
          });
        });
      } catch (e) {
        trash.innerHTML = panel({ icon: 'trash-2', title: 'Barberos en la papelera', actions: chipNC(), body:
          '<p>La columna de papelera de barberos llega con el SQL de la Fase 1; mientras no se aplique, esta lista no se puede leer.</p>' + detalles(e) });
      }
  }

  /* ==================== v80 · Personas (Clientes + Barberos) ====================
     Consolidación pedida por Ángel: las dos gestiones de la Fase 4
     dejan de ser secciones sueltas y viven en una sola sección,
     «Personas», con pestañas. Los pintores son los de siempre. */
  REG.register({
    id: 'personas', icon: 'users', title: 'Personas', color: '#4fc3f7',
    async render(el, api) {
      el.innerHTML = tabsDe(api)([
          { key: 'clientes', label: 'Clientes' },
          { key: 'barberos', label: 'Barberos' }
        ], 'clientes') +
        '<div data-cs-pane="clientes"><div data-cs-personas-clientes></div></div>' +
        '<div data-cs-pane="barberos" hidden><div data-cs-personas-barberos></div></div>';
      var cargadas = {};
      function mostrar(key) {
        if (cargadas[key]) return;
        cargadas[key] = true;
        if (key === 'clientes') pintarClientes(el.querySelector('[data-cs-personas-clientes]'), api);
        else pintarBarberos(el.querySelector('[data-cs-personas-barberos]'), api);
      }
      wireDe(api)(el, mostrar);
      mostrar('clientes');
    }
  });

  /* ==================== FASE 5 · Productos e Inventario ==================== */
  async function ajusteStockModal(api, producto, modo) {
    var extra = '<div class="cs-filters">' +
      '<label class="cs-f"><span class="cs-f-label">' + (modo === 'cuadre' ? 'Conteo real en el estante' : 'Nueva cantidad en stock') + '</span>' +
      '<input class="cs-input" type="number" data-cs-extra="nuevo" value="' + escLocal(producto.stock == null ? 0 : producto.stock) + '"></label></div>' +
      '<p class="cs-muted">Stock registrado ahora: <strong>' + escLocal(producto.stock == null ? 0 : producto.stock) + '</strong> · Vendidos: ' + escLocal(producto.sold == null ? 0 : producto.sold) + '</p>';
    var res = await motivoModal(api, { title: (modo === 'cuadre' ? 'Cuadre de inventario — ' : 'Ajuste de stock — ') + (producto.name || ''), danger: false,
      confirmText: 'Guardar el ajuste', extraHtml: extra, withExtra: true,
      body: 'El ajuste queda en el historial del producto con el antes, el después y tu motivo.' });
    if (!res) return null;
    var nuevo = Number(res.extra && res.extra.nuevo);
    if (isNaN(nuevo)) { api.toast('La cantidad no es un número válido.', 'warn'); return null; }
    return { motivo: res.motivo, nuevo: nuevo };
  }
  REG.register({
    id: 'inventario', icon: 'package-search', title: 'Inventario', color: '#ff9f5a',
    async badge(api) {
      try {
        var filas = await api.select('products', { columns: 'id,stock,active', limit: 500 });
        var mal = filas.filter(function (p) { return Number(p.stock) <= 0 && p.active !== false; }).length;
        return mal > 0 ? { count: mal, level: 'warn' } : null;
      } catch (e) { return null; }
    },
    async render(el, api) {
      el.innerHTML = '<div id="cs-inv-main"></div><div id="cs-inv-extra"></div>';
      var main = el.querySelector('#cs-inv-main'), extra = el.querySelector('#cs-inv-extra');
      cargando(main);
      var productos, barberos;
      try {
        var d = await Promise.all([api.select('products', { order: 'name', limit: 500 }), api.select('barbers', { columns: 'id,name', limit: 100 })]);
        productos = d[0]; barberos = d[1];
      } catch (e) { main.innerHTML = errBox(api, e, 'No se pudo leer el inventario.'); return; }
      var negativos = productos.filter(function (p) { return Number(p.stock) < 0; });
      var sinStock = productos.filter(function (p) { return Number(p.stock) === 0 && p.active !== false; });
      var porNombre = {};
      productos.forEach(function (p) { var k = normTxt(p.name); if (k) (porNombre[k] = porNombre[k] || []).push(p); });
      var dupGrupos = Object.keys(porNombre).filter(function (k) { return porNombre[k].length > 1; }).map(function (k) { return porNombre[k]; });
      var html = '<div class="cs-metrics">' +
        metrica('Productos', String(productos.length)) +
        metrica('Unidades en stock', String(productos.reduce(function (s, p) { return s + (Number(p.stock) || 0); }, 0))) +
        metrica('Stock negativo', String(negativos.length), { cls: negativos.length ? 'error' : '' }) +
        metrica('Agotados', String(sinStock.length), { cls: sinStock.length ? 'warn' : '' }) + '</div>';
      if (negativos.length) {
        html += panel({ icon: 'triangle-alert', title: 'Alerta: stock negativo', sub: 'Esto no debería pasar: usa el cuadre para corregirlo con el conteo real', flush: true, body:
          negativos.map(function (p) {
            return filaUI({ lead: 'triangle-alert', leadTone: 'error', title: '<strong>' + escLocal(p.name || '') + '</strong>',
              meta: 'Stock registrado: ' + escLocal(p.stock),
              actions: btn('Cuadrar ahora', 'data-inv-cuadre="' + escLocal(p.id) + '"', 'primary', 'scale') });
          }).join('') });
      }
      html += panel({ icon: 'package', title: 'Productos', sub: 'Ajustes, precio, imagen, visibilidad y movimientos', flush: true, body:
        productos.length ? productos.map(function (p) {
          var st = Number(p.stock) || 0;
          return filaUI({
            lead: 'package', leadTone: st < 0 ? 'error' : (st === 0 ? 'warn' : 'ok'),
            title: '<strong>' + escLocal(p.name || 'Sin nombre') + '</strong> ' + (p.active === false ? chip('Oculto', 'error') : ''),
            meta: escLocal(nombreBarbero(barberos, p.barber_id)) + ' · ' + escLocal(p.price || '—') + ' · Stock: <strong>' + st + '</strong> · Vendidos: ' + escLocal(p.sold == null ? 0 : p.sold),
            actions:
              btn('Ajustar stock', 'data-inv-adj="' + escLocal(p.id) + '"', '', 'package-plus') +
              btn('Cuadre', 'data-inv-cuadre="' + escLocal(p.id) + '"', '', 'scale') +
              btn('Corregir venta duplicada', 'data-inv-venta="' + escLocal(p.id) + '"', '', 'copy-x') +
              btn('Más', 'data-inv-mas="' + escLocal(p.id) + '"', '', 'settings-2'),
            after: '<div class="cs-edit-slot" data-inv-slot="' + escLocal(p.id) + '"></div>'
          });
        }).join('') : vacio('package', 'Sin productos.') });
      if (dupGrupos.length) {
        html += panel({ icon: 'copy', title: 'Productos duplicados (mismo nombre)', body:
          dupGrupos.map(function (g, gi) {
            return '<div class="cs-fuse-group"><p><strong>' + escLocal(g[0].name || '') + '</strong> aparece ' + g.length + ' veces.</p>' +
              g.map(function (p, ci) {
                /* v81: misma estructura en una columna que el fusionar de
                   clientes (span + strong + small); antes el texto iba
                   suelto tras el radio y se desbordaba en el móvil. */
                return '<label class="cs-check"><input type="radio" name="cs-pfuse-' + gi + '" value="' + escLocal(p.id) + '"' + (ci === 0 ? ' checked' : '') + '>' +
                  '<span><strong>Conservar:</strong><small>stock ' + escLocal(p.stock) + ' · ' + escLocal(p.price || '—') + ' · ' + escLocal(nombreBarbero(barberos, p.barber_id)) + '</small></span></label>';
              }).join('') +
              '<div class="cs-actions">' + btn('Fusionar: sumar el stock a la conservada', 'data-inv-fuse="' + gi + '"', 'danger', 'merge') + '</div>' +
              '<p class="cs-muted">Las demás fichas van a la papelera con motivo; el stock se suma a la conservada y todo queda en el historial.</p></div>';
          }).join('') });
      }
      main.innerHTML = html;
      function porId(id) { return productos.filter(function (p) { return String(p.id) === String(id); })[0]; }
      async function guardarAjuste(p, modo, b) {
        var r = await ajusteStockModal(api, p, modo);
        if (!r) return;
        await conCarga(b, async function () {
          var antes = { stock: p.stock };
          await api.update('products', { stock: r.nuevo }, [['id', p.id]]);
          await auditRico(api, modo === 'cuadre' ? 'inventario.cuadre' : 'inventario.ajuste_stock', 'products', p.id, antes, { stock: r.nuevo, motivo: r.motivo });
          api.toast('Stock actualizado: ' + p.stock + ' → ' + r.nuevo + '.', 'ok');
          api.openSection('inventario');
        });
      }
      main.querySelectorAll('[data-inv-adj]').forEach(function (b) {
        b.addEventListener('click', function () { var p = porId(b.getAttribute('data-inv-adj')); if (p) guardarAjuste(p, 'ajuste', b).catch(function (e) { api.toast('No se pudo ajustar: ' + (e.message || e), 'error', 8000); }); });
      });
      main.querySelectorAll('[data-inv-cuadre]').forEach(function (b) {
        b.addEventListener('click', function () { var p = porId(b.getAttribute('data-inv-cuadre')); if (p) guardarAjuste(p, 'cuadre', b).catch(function (e) { api.toast('No se pudo cuadrar: ' + (e.message || e), 'error', 8000); }); });
      });
      main.querySelectorAll('[data-inv-venta]').forEach(function (b) {
        b.addEventListener('click', function () {
          var p = porId(b.getAttribute('data-inv-venta')); if (!p) return;
          conCarga(b, async function () {
            var motivo = await motivoModal(api, { title: 'Corregir venta duplicada — ' + (p.name || ''), confirmText: 'Corregir la venta',
              body: 'Se resta 1 de «vendidos» (' + (p.sold || 0) + ' → ' + Math.max(0, (p.sold || 0) - 1) + ') y se devuelve 1 al stock (' + (p.stock || 0) + ' → ' + ((Number(p.stock) || 0) + 1) + '). Queda en el historial con tu motivo.' });
            if (!motivo) return;
            var antes = { stock: p.stock, sold: p.sold };
            var despues = { stock: (Number(p.stock) || 0) + 1, sold: Math.max(0, (Number(p.sold) || 0) - 1) };
            await api.update('products', despues, [['id', p.id]]);
            await auditRico(api, 'inventario.corregir_venta_duplicada', 'products', p.id, antes, Object.assign({}, despues, { motivo: motivo }));
            api.toast('Venta duplicada corregida.', 'ok');
            api.openSection('inventario');
          }).catch(function (e) { api.toast('No se pudo corregir: ' + (e.message || e), 'error', 8000); });
        });
      });
      main.querySelectorAll('[data-inv-mas]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var p = porId(b.getAttribute('data-inv-mas')); if (!p) return;
          var slot = main.querySelector('[data-inv-slot="' + CSS.escape(p.id) + '"]');
          if (!slot) return;
          var historial = [];
          try {
            historial = await api.select('audit_log', { eq: [['target_type', 'products'], ['target_id', String(p.id)]], order: 'created_at', ascending: false, limit: 30 });
          } catch (e) {}
          var preciosViejos = [];
          historial.forEach(function (f) {
            [f.before_data, f.after_data].forEach(function (d) {
              if (d && d.price != null && String(d.price) !== String(p.price) && preciosViejos.indexOf(String(d.price)) === -1) preciosViejos.push(String(d.price));
            });
          });
          slot.innerHTML = '<div class="cs-edit-box"><div class="cs-filters">' +
            campo('Precio', '<input class="cs-input" data-invm-precio value="' + escLocal(p.price || '') + '">') +
            campo('URL de la imagen', '<input class="cs-input" data-invm-img value="' + escLocal(p.image_url || '') + '" placeholder="https://…">') +
            campo('Visible en la tienda', '<select class="cs-select" data-invm-act><option value="1"' + (p.active !== false ? ' selected' : '') + '>Visible</option><option value="0"' + (p.active === false ? ' selected' : '') + '>Oculto</option></select>') +
            '</div><div class="cs-actions">' + btn('Guardar precio, imagen y visibilidad', 'data-invm-save="1"', 'primary', 'save') + '</div>' +
            (preciosViejos.length ? '<p class="cs-subh">Precios anteriores (del historial)</p><div class="cs-actions">' +
              preciosViejos.map(function (pr) { return btn('Restaurar precio ' + pr, 'data-invm-oldprice="' + escLocal(pr) + '"', '', 'history'); }).join('') + '</div>' : '') +
            '<p class="cs-subh">Movimientos de este producto</p>' +
            (historial.length ? historial.map(function (f) {
              return '<div class="cs-rowline">' + escLocal(api.fmtFechaHora(f.created_at)) + ' · ' + escLocal(f.action || '') +
                (f.after_data && f.after_data.motivo ? ' · ' + escLocal(f.after_data.motivo) : '') +
                (f.actor_email ? ' · ' + escLocal(f.actor_email) : '') + '</div>';
            }).join('') : '<p class="cs-muted">Sin movimientos registrados todavía para este producto. Los ajustes que hagas desde aquí empiezan el historial.</p>') +
            '</div>';
          var save = slot.querySelector('[data-invm-save]');
          save.addEventListener('click', function () {
            conCarga(save, async function () {
              var patch = { price: slot.querySelector('[data-invm-precio]').value.trim(), image_url: slot.querySelector('[data-invm-img]').value.trim() || null, active: slot.querySelector('[data-invm-act]').value === '1' };
              var antes = { price: p.price, image_url: p.image_url, active: p.active };
              await api.update('products', patch, [['id', p.id]]);
              await auditRico(api, 'inventario.editar_producto', 'products', p.id, antes, patch);
              api.toast('Producto actualizado.', 'ok');
              api.openSection('inventario');
            }).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
          });
          slot.querySelectorAll('[data-invm-oldprice]').forEach(function (ob) {
            ob.addEventListener('click', function () {
              conCarga(ob, async function () {
                var pr = ob.getAttribute('data-invm-oldprice');
                var ok = await api.confirm({ title: 'Restaurar el precio anterior', confirmText: 'Poner ' + pr,
                  body: '<p>El precio de <strong>' + escLocal(p.name || '') + '</strong> pasa de ' + escLocal(p.price || '—') + ' a <strong>' + escLocal(pr) + '</strong>. Queda en el historial.</p>' });
                if (!ok) return;
                await api.update('products', { price: pr }, [['id', p.id]]);
                await auditRico(api, 'inventario.restaurar_precio', 'products', p.id, { price: p.price }, { price: pr });
                api.toast('Precio restaurado a ' + pr + '.', 'ok');
                api.openSection('inventario');
              }).catch(function (e) { api.toast('No se pudo restaurar: ' + (e.message || e), 'error', 8000); });
            });
          });
        });
      });
      main.querySelectorAll('[data-inv-fuse]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var gi = Number(b.getAttribute('data-inv-fuse'));
            var g = dupGrupos[gi]; if (!g) return;
            var sel = main.querySelector('input[name="cs-pfuse-' + gi + '"]:checked');
            var keep = sel ? porId(sel.value) : g[0];
            var otros = g.filter(function (p) { return String(p.id) !== String(keep.id); });
            var suma = otros.reduce(function (s, p) { return s + (Number(p.stock) || 0); }, 0);
            var ok = await api.confirm({ title: 'Fusionar productos duplicados', danger: true, confirmText: 'Fusionar',
              body: '<p>Se conserva <strong>' + escLocal(keep.name || '') + '</strong> y su stock pasa de ' + (Number(keep.stock) || 0) + ' a <strong>' + ((Number(keep.stock) || 0) + suma) + '</strong>. Las demás fichas van a la papelera con motivo.</p>' });
            if (!ok) return;
            await api.update('products', { stock: (Number(keep.stock) || 0) + suma }, [['id', keep.id]]);
            for (var i = 0; i < otros.length; i++) {
              await api.softDelete('products', otros[i].id, 'Fusionado con el producto ' + keep.id + ' desde Inventario.');
              await auditRico(api, 'inventario.fusionar', 'products', otros[i].id, { fusionado_en: null }, { fusionado_en: keep.id });
            }
            api.toast('Duplicados fusionados.', 'ok');
            api.openSection('inventario');
          }).catch(function (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'La fusión se detuvo. Intenta de nuevo.', esPendienteLocal(e) ? 'info' : 'error', 9000); });
        });
      });
      /* Papelera de productos + descuentos */
      var extraHtml = '';
      try {
        var papelera = (await api.select('products', { columns: 'id,name,deleted_at', limit: 200 })).filter(function (p) { return p.deleted_at; });
        extraHtml += panel({ icon: 'trash-2', title: 'Productos en la papelera', flush: true, body:
          papelera.length ? papelera.map(function (p) {
            return filaUI({ lead: 'trash-2', leadTone: 'error', title: '<strong>' + escLocal(p.name || p.id) + '</strong>',
              meta: 'En la papelera desde ' + api.fmtFechaHora(p.deleted_at),
              actions: btn('Recuperar', 'data-inv-restore="' + escLocal(p.id) + '"', 'primary', 'rotate-ccw') });
          }).join('') : vacio('trash-2', 'Ningún producto en la papelera.') });
      } catch (e) {
        extraHtml += panel({ icon: 'trash-2', title: 'Productos en la papelera', actions: chipNC(), body:
          '<p>La papelera de productos llega con el SQL de la Fase 1; mientras no se aplique, esta lista no se puede leer.</p>' + detalles(e) });
      }
      try {
        var descuentos = await api.select('discounts', { order: 'created_at', ascending: false, limit: 100 });
        extraHtml += panel({ icon: 'badge-percent', title: 'Descuentos del CRM', sub: 'Editar o desactivar sin borrar', flush: true, body:
          descuentos.length ? descuentos.map(function (ds) {
            var dd = ds.data || {};
            var activo = dd.activo !== false;
            return filaUI({ lead: 'badge-percent', leadTone: activo ? 'ok' : 'error',
              title: '<strong>' + escLocal(dd.descripcion || dd.nombre || dd.tipo || 'Descuento') + '</strong> ' + (activo ? '' : chip('Desactivado', 'error')),
              meta: (dd.valor != null ? 'Valor: ' + escLocal(dd.valor) + (dd.tipo ? ' (' + escLocal(dd.tipo) + ')' : '') + ' · ' : '') + 'Creado ' + api.fmtFecha(ds.created_at),
              actions: btn(activo ? 'Desactivar' : 'Reactivar', 'data-inv-desc="' + escLocal(ds.id) + '" data-inv-desc-on="' + (activo ? '0' : '1') + '"', activo ? 'danger' : 'primary', activo ? 'ban' : 'rotate-ccw'),
              after: '<div class="cs-edit-slot"></div>' });
          }).join('') : vacio('badge-percent', 'Sin descuentos registrados.') });
      } catch (e) {
        extraHtml += panel({ icon: 'badge-percent', title: 'Descuentos del CRM', body: errBox(api, e, 'No se pudieron leer los descuentos.') });
      }
      extra.innerHTML = extraHtml;
      extra.querySelectorAll('[data-inv-restore]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            await api.rpc('restore_record_v2', { p_table: 'products', p_id: b.getAttribute('data-inv-restore') });
            await api.audit('inventario.recuperar', b.getAttribute('data-inv-restore'));
            api.toast('Producto recuperado.', 'ok');
            api.openSection('inventario');
          }).catch(function (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'No se pudo recuperar. Intenta de nuevo.', esPendienteLocal(e) ? 'info' : 'error', 8000); });
        });
      });
      extra.querySelectorAll('[data-inv-desc]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var id = b.getAttribute('data-inv-desc'), activar = b.getAttribute('data-inv-desc-on') === '1';
            var fila = await api.select('discounts', { eq: [['id', id]], limit: 1 });
            if (!fila.length) { api.toast('Ese descuento ya no existe.', 'warn'); return; }
            var nd = Object.assign({}, fila[0].data || {}, { activo: activar });
            await api.update('discounts', { data: nd }, [['id', id]]);
            await auditRico(api, activar ? 'inventario.descuento_reactivar' : 'inventario.descuento_desactivar', 'discounts', id, fila[0].data || {}, nd);
            api.toast(activar ? 'Descuento reactivado.' : 'Descuento desactivado (no borrado).', 'ok');
            api.openSection('inventario');
          }).catch(function (e) { api.toast('No se pudo: ' + (e.message || e), 'error', 8000); });
        });
      });
    }
  });

  /* ==================== FASE 6 · Avisos (solo lectura) ====================
     Centro de consulta del sistema de notificaciones SIN tocarlo:
     lee notifications_log, notifications y push_tokens (conteos). Para
     reenviar una fallida se usa la vía existente (send_mass_notification
     / insert + send-push por id), nunca se modifica el sistema. */
  /* v80: la consulta de avisos ya no es sección propia; la pinta la
     pestaña «Consulta de avisos» de la sección Notificaciones. (Su
     antiguo contador de avisos fallidos desaparece con la tarjeta: la
     sección Notificaciones conserva su propio contador, el de avisos
     programados.) */
  async function pintarAvisos(el, api) {
      el.innerHTML = '<div id="cs-av-main"></div>';
      var main = el.querySelector('#cs-av-main');
      cargando(main);
      var log, avisos, tokens = null, barberos = [];
      try {
        var d = await Promise.all([
          api.select('notifications_log', { order: 'created_at', ascending: false, limit: 200 }),
          api.select('notifications', { columns: 'id,audience,type,title,created_at', order: 'created_at', ascending: false, limit: 100 }),
          api.select('barbers', { columns: 'id,name', limit: 100 }).catch(function () { return []; })
        ]);
        log = d[0]; avisos = d[1]; barberos = d[2];
      } catch (e) { main.innerHTML = errBox(api, e, 'No se pudo leer el registro de avisos.'); return; }
      try {
        tokens = await api.select('push_tokens', { columns: 'id,barber_id', limit: 1000 });
      } catch (e1) {
        try { tokens = await api.select('push_tokens', { columns: 'id', limit: 1000 }); } catch (e2) { tokens = null; }
      }
      var res = resumirAvisos(log);
      var html = '<div class="cs-note cs-note-info"><p><strong>Sección de consulta.</strong> El sistema de notificaciones está congelado por orden expresa: aquí solo se lee su registro y, para reenviar, se llama a las vías que ya existen. Nada de esta sección modifica el sistema.</p></div>';
      html += '<div class="cs-metrics">' +
        metrica('Enviadas (registro)', String(res.enviadas)) +
        metrica('Programadas', String(res.programadas), { cls: res.programadas ? 'warn' : '' }) +
        metrica('Fallidas', String(res.fallidas), { cls: res.fallidas ? 'error' : '' }) +
        metrica('Dispositivos registrados', tokens ? String(tokens.length) : '—') + '</div>';
      var fallidas = log.filter(function (f) { return f.estado === 'fallido'; });
      var programadas = log.filter(function (f) { return f.estado === 'programada'; });
      if (fallidas.length) {
        html += panel({ icon: 'circle-x', title: 'Avisos fallidos', sub: 'Reenviar usa la vía existente; no toca el sistema', flush: true, body:
          fallidas.map(function (f) {
            return filaUI({ lead: 'circle-x', leadTone: 'error', title: '<strong>' + escLocal(f.titulo || 'Aviso') + '</strong>',
              meta: 'Para: ' + escLocal(f.audiencia || '') + (f.destinatario ? ' · ' + escLocal(f.destinatario) : '') + ' · ' + api.fmtFechaHora(f.created_at) + (f.error ? ' · ' + escLocal(f.error) : ''),
              actions: btn('Reenviar', 'data-av-retry="' + escLocal(f.id) + '"', '', 'send') });
          }).join('') });
      }
      if (programadas.length) {
        html += panel({ icon: 'calendar-clock', title: 'Avisos programados', sub: 'Se envían desde la sección Notificaciones al llegar su hora', flush: true, body:
          programadas.map(function (f) {
            return filaUI({ lead: 'calendar-clock', leadTone: 'warn', title: '<strong>' + escLocal(f.titulo || 'Aviso') + '</strong>',
              meta: 'Para: ' + escLocal(f.audiencia || '') + ' · Programado: ' + api.fmtFechaHora(f.programada_para),
              actions: btn('Cancelar envío', 'data-av-cancel="' + escLocal(f.id) + '"', 'danger', 'ban') });
          }).join('') });
      }
      /* Dispositivos por usuario (solo conteos; nunca se muestra un token). */
      if (tokens) {
        var porBarbero = {};
        var sinVinculo = 0;
        tokens.forEach(function (t) {
          if (t.barber_id) porBarbero[t.barber_id] = (porBarbero[t.barber_id] || 0) + 1;
          else sinVinculo++;
        });
        var dispHtml = Object.keys(porBarbero).map(function (bid) {
          return filaUI({ lead: 'smartphone', title: '<strong>' + escLocal(nombreBarbero(barberos, bid)) + '</strong>', meta: porBarbero[bid] + ' dispositivo(s) con notificaciones activas' });
        }).join('');
        if (sinVinculo) dispHtml += filaUI({ lead: 'smartphone', title: '<strong>Clientes / sin vínculo de barbero</strong>', meta: sinVinculo + ' dispositivo(s)' });
        html += panel({ icon: 'smartphone', title: 'Dispositivos por usuario', sub: 'Conteos del registro de dispositivos; los tokens nunca se muestran', flush: true, body: dispHtml || vacio('smartphone', 'Sin dispositivos registrados.') });
      } else {
        html += panelNC('smartphone', 'Dispositivos por usuario', 'El registro de dispositivos no se pudo leer desde el Centro (la política de la tabla solo lo expone a su dueño). Los conteos de dispositivos siguen visibles en la sección Notificaciones existente.');
      }
      html += panel({ icon: 'megaphone', title: 'Enviar avisos y programar', body:
        '<p>Los envíos nuevos a barberos, los avisos a todos y los programados se hacen desde la sección <strong>Notificaciones</strong> que ya existe — es la vía oficial y no se duplica aquí para no tocar el sistema.</p>' +
        '<div class="cs-actions">' + btn('Abrir la sección Notificaciones', 'data-av-goto="1"', 'primary', 'bell') + '</div>' });
      html += panelNC('flame', 'Errores de Firebase',
        'No hay ninguna fuente en el servidor que guarde los errores de entrega de Firebase (FCM): la función de envío no los registra en una tabla consultable. Registrarlos exigiría cambiar la función send-push, que está congelada: queda como pendiente con advertencia en el documento SQL, para decidirlo con Ángel.');
      html += panel({ icon: 'list-checks', title: 'Últimos avisos creados', sub: 'Tabla de avisos del sistema (solo lectura)', flush: true, body:
        avisos.length ? avisos.slice(0, 30).map(function (n) {
          return filaUI({ lead: 'bell', title: '<strong>' + escLocal(n.title || 'Aviso') + '</strong>',
            meta: 'Audiencia: ' + escLocal(n.audience || '') + ' · Tipo: ' + escLocal(n.type || '') + ' · ' + api.fmtFechaHora(n.created_at) });
        }).join('') : vacio('bell', 'Sin avisos en la tabla.') });
      main.innerHTML = html;
      var goto = main.querySelector('[data-av-goto]');
      if (goto) goto.addEventListener('click', function () { api.openSection('notificaciones'); });
      main.querySelectorAll('[data-av-cancel]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var id = b.getAttribute('data-av-cancel');
            var f = programadas.filter(function (x) { return String(x.id) === String(id); })[0];
            var ok = await api.confirm({ title: 'Cancelar el aviso programado', danger: true, confirmText: 'Cancelar el envío',
              body: '<p>«' + escLocal(f ? f.titulo : '') + '» quedará marcado como cancelado en el registro y no se enviará. Esto solo cambia el registro de avisos del Centro, no el sistema de envío.</p>' });
            if (!ok) return;
            await api.update('notifications_log', { estado: 'cancelado' }, [['id', id]]);
            await api.audit('avisos.cancelar_programado', id);
            api.toast('Aviso programado cancelado.', 'ok');
            pintarAvisos(el, api);
          }).catch(function (e) { api.toast('No se pudo cancelar: ' + (e.message || e), 'error', 8000); });
        });
      });
      main.querySelectorAll('[data-av-retry]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var id = b.getAttribute('data-av-retry');
            var f = fallidas.filter(function (x) { return String(x.id) === String(id); })[0];
            if (!f) return;
            var ok = await api.confirm({ title: 'Reenviar aviso fallido', confirmText: 'Reenviar ahora',
              body: '<p>«' + escLocal(f.titulo || '') + '» se vuelve a enviar <strong>por la vía existente</strong> (la misma función de siempre). El registro original queda como estaba y el reenvío crea su propio rastro.</p>' });
            if (!ok) return;
            var enviados = 0, nota = null;
            if (f.audiencia === 'barberos' || f.audiencia === 'staff') {
              var res2 = await api.rpc('send_mass_notification', { p_title: f.titulo || '', p_body: f.cuerpo || '', p_audience: 'staff', p_client_ids: [], p_barber_ids: [] });
              var desde = new Date(Date.now() - 5000).toISOString();
              var filas = await api.select('notifications', { columns: 'id', eq: [['audience', 'staff'], ['type', 'masiva'], ['title', f.titulo || '']], gte: [['created_at', desde]], limit: (res2 && res2.inserted) || 10 });
              for (var i = 0; i < filas.length; i++) { var rp = await pushAviso(api, filas[i].id); if (rp) enviados += rp.sent; }
            } else if (f.audiencia === 'app') {
              var nid = uid('aviso');
              await api.insert('notifications', { id: nid, audience: 'app', type: 'masiva', title: f.titulo || '', body: f.cuerpo || '' });
              var rp2 = await pushAviso(api, nid);
              if (rp2) { enviados = rp2.sent; nota = rp2.note; }
            } else {
              api.toast('Este aviso era para clientes y el registro no guarda a qué clientes iba: no se puede reenviar automáticamente sin inventar destinatarios. Usa la sección Notificaciones para enviarlo de nuevo.', 'warn', 10000);
              return;
            }
            await api.audit('avisos.reenviar_fallido', id + ' · ' + enviados + ' envío(s)');
            api.toast(enviados > 0 ? 'Reenviado (' + enviados + ' envío(s)).' : 'Reintento hecho; entregas confirmadas: 0.' + (nota ? ' ' + nota : ''), enviados > 0 ? 'ok' : 'warn', 9000);
          }).catch(function (e) { api.toast('No se pudo reenviar: ' + (e.message || e), 'error', 9000); });
        });
      });
  }

  /* ============ Cuentas de clientes y notificaciones (solo lectura) ====
     Sección NUEVA pedida por Ángel (2026-12-23): cuántas personas tienen
     cuenta de cliente, cuántas de esas tienen las notificaciones
     activadas, y la lista con nombre y correo de las que NO las tienen,
     para que pueda contactarlas.
     SOLO LECTURA, con las manos fuera del sistema congelado: lee
     client_accounts, appointments y push_tokens (conteos y el vínculo
     por códigos de cita) y NO escribe en ninguna tabla. El botón
     «Escribir» de cada fila es un enlace mailto que abre el correo de
     Ángel fuera del panel: el Centro no envía nada.
     Si alguna fuente no se puede leer, la parte afectada se muestra
     «No conectado» en gris, sin inventar cifras (regla del Centro). */
  REG.register({
    id: 'cuentas-notif', icon: 'bell-ring', title: 'Cuentas y notificaciones', color: '#d4af37',
    async render(el, api) {
      el.innerHTML = '<div id="cs-cn-main"></div>';
      var main = el.querySelector('#cs-cn-main');
      cargando(main);
      var cuentas = null;
      try {
        cuentas = await api.select('client_accounts', { columns: 'id,email,name,client_id,deleted_at', limit: 1000 });
      } catch (e1) {
        try { cuentas = await api.select('client_accounts', { columns: 'id,email,name,client_id', limit: 1000 }); }
        catch (e2) { main.innerHTML = errBox(api, e2, 'No se pudieron leer las cuentas de clientes.'); return; }
      }
      cuentas = cuentas || [];
      var totalCuentas = cuentas.filter(function (c) {
        return c && !c.deleted_at && String(c.email || '').indexOf('@') > 0;
      }).length;
      var html = '<div class="cs-note cs-note-info"><p><strong>Sección de consulta.</strong> Aquí solo se lee quién tiene cuenta y quién tiene las notificaciones activadas. El sistema de notificaciones no se toca y esta sección no envía nada: el botón «Escribir» abre tu correo con la dirección de la persona.</p></div>';
      // v104 — Una lectura que devuelve CERO filas no es una cifra: con
      // los permisos de lectura (RLS) la base puede responder «vacío» sin
      // dar error cuando la sesión no puede ver esas tablas, y la vista
      // enseñaba 0/0/0 con «Todas las cuentas tienen las notificaciones
      // activadas» como si fuera verdad (captura del dueño, 2026-12-24).
      // Regla del Centro: fuente vacía o caída = «No conectado», jamás un
      // cero presentado como dato.
      if (!cuentas.length) {
        html += panelNC('users', 'Cuentas de clientes',
          'La lectura de cuentas devolvió cero filas. Con los permisos de esta sesión no se puede afirmar cuántas cuentas hay (la base responde vacío también cuando la sesión no tiene acceso de lectura), así que no se muestra ninguna cifra sin su fuente.');
        main.innerHTML = html;
        return;
      }
      var citas = null, tokens = null;
      try { citas = await api.select('appointments', { columns: 'code,client_email,client_id', limit: 3000 }); } catch (e3) { citas = null; }
      try { tokens = await api.select('push_tokens', { columns: 'id,appointment_codes,barber_id', limit: 5000 }); } catch (e4) { tokens = null; }
      if (!citas || !tokens || !citas.length || !tokens.length) {
        html += '<div class="cs-metrics">' + metrica('Personas con cuenta', String(totalCuentas)) + '</div>';
        html += panelNC('smartphone', 'Notificaciones por cuenta',
          (!citas || !tokens)
            ? 'No se pudo leer ' + (!tokens && !citas ? 'el registro de dispositivos ni las citas' : (!tokens ? 'el registro de dispositivos' : 'las citas')) +
              ' desde el Centro, así que no se puede afirmar quién tiene las notificaciones activadas. No se muestra ninguna cifra sin su fuente.'
            : 'La lectura de ' + (!citas.length ? 'las citas' : 'los dispositivos registrados') +
              ' devolvió cero filas, así que no se puede afirmar quién tiene las notificaciones activadas. No se muestra ninguna cifra sin su fuente.');
        main.innerHTML = html;
        return;
      }
      var res = resumirCuentasNotif(cuentas, citas, tokens);
      html += '<div class="cs-metrics">' +
        metrica('Personas con cuenta', String(res.total)) +
        metrica('Con notificaciones activadas', String(res.conNotif), { cls: 'ok' }) +
        metrica('Sin notificaciones', String(res.sinNotif.length), { cls: res.sinNotif.length ? 'warn' : 'ok' }) + '</div>';
      html += panel({ icon: 'bell-off', title: 'Sin notificaciones activadas', sub: 'Toca «Escribir» para contactar a la persona por correo y pedirle que las active en la app', flush: true,
        body: res.sinNotif.length ? res.sinNotif.map(function (p) {
          return filaUI({ lead: 'user', title: '<strong>' + escLocal(p.name || p.email) + '</strong>',
            meta: escLocal(p.email),
            actions: '<a class="cs-btn" href="mailto:' + escLocal(p.email) + '">' + ic('mail') + 'Escribir</a>' });
        }).join('') : vacio('bell', 'Todas las cuentas tienen las notificaciones activadas.') });
      html += panel({ icon: 'info', title: 'Cómo se sabe si están activadas', body:
        '<p>Una cuenta cuenta como activada cuando hay un dispositivo registrado con el código de al menos una de sus citas — ese es el vínculo que el propio sistema usa para enviarle los avisos a ese cliente. Quien nunca activó las notificaciones en su teléfono no aparece con ningún dispositivo, y por eso sale en la lista de arriba.</p>' });
      main.innerHTML = html;
    }
  });

  /* ==================== v89 · Servicios y precios ====================
     Brecha del súper admin cerrada en esta ronda: los servicios (precio
     y DURACIÓN) solo se podían editar en el panel de los barberos y
     Ángel pidió poder hacerlo TODO desde el Centro de Soporte. Esta
     sección crea y edita servicios por la vía del Centro (api.insert /
     api.update con su sesión; la política services_super_admin lo
     permite) y cada cambio queda en el historial con antes y después.
     La «Duración (min)» (entero 5–600, la misma regla de la v88) es la
     que manda en la rejilla de horarios de la reserva. Borrar de verdad
     sigue pasando por la Papelera, como en el resto del sistema: aquí
     el servicio se desactiva (deja de ofrecerse) sin borrar nada. */
  /* v91: nombre en español (nameEs) del catálogo sembrado, por id. La
     columna name_es de Supabase llega con la migración preparada
     20261221170000; mientras tanto el formulario lo prellena desde esta
     semilla y el guardado solo manda name_es cuando la columna ya existe
     en las filas leídas (si no, PostgREST rechazaría el guardado entero). */
  var NOMBRES_ES_SV = { 'service-1': 'Corte Clásico', 'service-2': 'Fade Premium', 'service-3': 'Corte Insignia', 'service-4': 'Niños Premium', 'service-5': 'Corte de Bebé', 'service-6': 'Iluminación Capilar', 'service-7': 'Platinado', 'service-8': 'Hidratación Capilar', 'service-9': 'Keratina', 'service-10': 'Limpieza Facial Profunda', 'service-11': 'Experiencia GOAT VIP' };
  function nombreEsSv(s) { return (s && s.name_es != null && String(s.name_es) !== '') ? String(s.name_es) : (NOMBRES_ES_SV[s && s.id] || ''); }
  function filaNuevoServicio(valores, existentes) {
    valores = valores || {};
    var nombre = String(valores.name || '').trim();
    if (!nombre) return { ok: false, error: 'El nombre del servicio es obligatorio.' };
    var minutos = parseInt(valores.minutes, 10);
    if (isNaN(minutos)) minutos = 40;
    if (minutos < 5 || minutos > 600) return { ok: false, error: 'La duración debe estar entre 5 y 600 minutos.' };
    var base = 'service-' + (idSugeridoBarbero(nombre, '') || 'nuevo');
    var ids = (existentes || []).map(function (s) { return String(s.id); });
    var id = base, n = 2;
    while (ids.indexOf(id) !== -1) { id = base + '-' + n; n++; }
    var fila = { id: id, name: nombre, price: String(valores.price || '').trim(),
      duration: String(valores.duration || '').trim(), description: String(valores.description || '').trim(),
      minutes: minutos, category: String(valores.category || 'Cortes').trim() || 'Cortes',
      image_url: '', barber_ids: [], active: valores.active !== false && valores.active !== '0' && valores.active !== 0, requests: 0 };
    if ((existentes || []).some(function (s) { return 'name_es' in s; })) fila.name_es = String(valores.nameEs || '').trim();
    return { ok: true, fila: fila };
  }
  REG.register({
    id: 'servicios', icon: 'scissors', title: 'Servicios', color: '#d4af37',
    async render(el, api) {
      el.innerHTML = '<div id="cs-sv-main"></div><div id="cs-sv-form"></div>';
      var main = el.querySelector('#cs-sv-main'), formSlot = el.querySelector('#cs-sv-form');
      cargando(main);
      var servicios;
      try { servicios = await api.select('services', { order: 'name', limit: 500 }); }
      catch (e) { main.innerHTML = errBox(api, e, 'No se pudieron leer los servicios.'); return; }
      servicios = (servicios || []).filter(function (s) { return !s.deleted_at; });
      main.innerHTML = panel({ icon: 'scissors', title: 'Servicios y precios', sub: 'La duración de cada servicio manda en los espacios que ofrece la reserva', flush: true,
        actions: btn('Añadir servicio', 'data-sv-add="1"', 'primary', 'plus'),
        body: servicios.length ? servicios.map(function (s) {
          return filaUI({ lead: 'scissors', leadTone: s.active === false ? 'error' : 'ok',
            title: '<strong>' + escLocal(s.name || '') + '</strong> ' + (s.active === false ? chip('Oculto', 'error') : ''),
            meta: escLocal(s.price || '—') + ' · Duración: ' + escLocal(s.minutes == null ? 40 : s.minutes) + ' min · ' + escLocal(s.category || 'Cortes') + (s.duration ? ' · ' + escLocal(s.duration) : '') + (nombreEsSv(s) ? ' · Español: ' + escLocal(nombreEsSv(s)) : ''),
            actions: btn('Editar', 'data-sv-edit="' + escLocal(s.id) + '"', '', 'pencil') });
        }).join('') : vacio('scissors', 'Sin servicios registrados.') });
      function valorSv(clave) { var n = formSlot.querySelector('[data-svf="' + clave + '"]'); return n ? n.value : ''; }
      function abrirFormSv(editar) {
        var esNuevo = !editar;
        var s = editar || {};
        formSlot.innerHTML = '<div class="cs-edit-box"><p class="cs-subh">' + (esNuevo ? 'Añadir servicio' : 'Editar ' + escLocal(s.name || '')) + '</p>' +
          '<div class="cs-filters">' +
          campo('Nombre *', '<input class="cs-input" data-svf="name" value="' + escLocal(s.name || '') + '">') +
          campo('Nombre en español', '<input class="cs-input" data-svf="nameEs" value="' + escLocal(nombreEsSv(s)) + '">', { hint: 'Se muestra cuando la app está en español (v91).' }) +
          campo('Precio', '<input class="cs-input" data-svf="price" value="' + escLocal(s.price || '') + '" placeholder="$35">') +
          campo('Duración (min) *', '<input class="cs-input" data-svf="minutes" type="number" min="5" max="600" value="' + escLocal(s.minutes == null ? 40 : s.minutes) + '">', { hint: 'Entre 5 y 600. Es el paso de la rejilla de horarios al reservar este servicio.' }) +
          campo('Categoría', '<input class="cs-input" data-svf="category" value="' + escLocal(s.category || 'Cortes') + '">') +
          campo('Subtítulo (duración escrita)', '<input class="cs-input" data-svf="duration" value="' + escLocal(s.duration || '') + '" placeholder="Incluye bebida y lavado">') +
          campo('¿Se ofrece?', '<select class="cs-select" data-svf="active"><option value="1"' + (s.active === false ? '' : ' selected') + '>Se ofrece en la reserva</option><option value="0"' + (s.active === false ? ' selected' : '') + '>Oculto — no se ofrece</option></select>') +
          '</div>' +
          campo('Descripción', '<textarea class="cs-input" data-svf="description" rows="2">' + escLocal(s.description || '') + '</textarea>') +
          '<div class="cs-actions">' + btn(esNuevo ? 'Crear servicio' : 'Guardar el servicio', 'data-svf-save="1"', 'primary', 'save') + btn('Cancelar', 'data-svf-cancel="1"', '', 'x') + '</div></div>';
        formSlot.querySelector('[data-svf-cancel]').addEventListener('click', function () { formSlot.innerHTML = ''; });
        formSlot.querySelector('[data-svf-save]').addEventListener('click', function (ev) {
          guardarFormSv(editar, ev.currentTarget).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
        });
        try { formSlot.scrollIntoView({ block: 'nearest' }); } catch (eS) {}
      }
      async function guardarFormSv(editar, boton) {
        var valores = { name: valorSv('name'), nameEs: valorSv('nameEs'), price: valorSv('price'), minutes: valorSv('minutes'), category: valorSv('category'),
          duration: valorSv('duration'), description: valorSv('description'), active: valorSv('active') === '1' };
        if (!editar) {
          var r = filaNuevoServicio(valores, servicios);
          if (!r.ok) { api.toast(r.error, 'error', 8000); return; }
          var okN = await api.confirm({ title: 'Crear el servicio ' + r.fila.name, confirmText: 'Crear servicio',
            body: r.fila.name + ' · ' + (r.fila.price || '—') + ' · ' + r.fila.minutes + ' min. Se ofrece en la reserva desde que se crea.' });
          if (!okN) return;
          await conCarga(boton, async function () {
            await api.insert('services', r.fila);
            await auditRico(api, 'servicios.crear', 'services', r.fila.id, null, { name: r.fila.name, price: r.fila.price, minutes: r.fila.minutes });
            api.toast('Servicio creado: ' + r.fila.name + '.', 'ok');
            api.openSection('servicios');
          });
          return;
        }
        var minutosE = parseInt(valores.minutes, 10);
        if (isNaN(minutosE) || minutosE < 5 || minutosE > 600) { api.toast('La duración debe ser un entero entre 5 y 600 minutos.', 'error', 8000); return; }
        if (!valores.name.trim()) { api.toast('El nombre del servicio es obligatorio.', 'error', 8000); return; }
        var patch = { name: valores.name.trim(), price: valores.price.trim(), minutes: minutosE, category: valores.category.trim() || 'Cortes',
          duration: valores.duration.trim(), description: valores.description.trim(), active: valores.active };
        // v91: name_es solo si la columna ya existe en la fila leída.
        if ('name_es' in editar) patch.name_es = valores.nameEs.trim();
        var okE = await api.confirm({ title: 'Guardar ' + (editar.name || ''), confirmText: 'Guardar cambios',
          body: 'Precio ' + (patch.price || '—') + ' · Duración ' + patch.minutes + ' min' + (patch.active ? '' : ' · queda OCULTO en la reserva') + '. La nueva duración cambia los espacios que la reserva ofrece para este servicio.' });
        if (!okE) return;
        await conCarga(boton, async function () {
          var antes = { name: editar.name, price: editar.price, minutes: editar.minutes, category: editar.category, active: editar.active };
          if ('name_es' in editar) antes.name_es = editar.name_es;
          await api.update('services', patch, [['id', editar.id]]);
          await auditRico(api, 'servicios.editar', 'services', editar.id, antes, patch);
          api.toast('Servicio actualizado.', 'ok');
          api.openSection('servicios');
        });
      }
      var addSv = main.querySelector('[data-sv-add]');
      if (addSv) addSv.addEventListener('click', function () { abrirFormSv(null); });
      main.querySelectorAll('[data-sv-edit]').forEach(function (b) {
        b.addEventListener('click', function () {
          var ss = servicios.filter(function (x) { return String(x.id) === String(b.getAttribute('data-sv-edit')); })[0];
          if (ss) abrirFormSv(ss);
        });
      });
    }
  });

  /* ==================== FASE 7 · Estado del sistema ====================
     Pruebas REALES desde el cliente: cada fila corre su comprobación y
     muestra el resultado medido (ms) o el error. Lo que no se puede
     comprobar desde aquí se marca «No conectado», nunca «Operacional». */
  async function pintarEstado(el, api) {
      el.innerHTML = '<div id="cs-es-main"></div>';
      var main = el.querySelector('#cs-es-main');
      var PRUEBAS = [
        { id: 'sitio', nombre: 'Sitio web (esta instalación)', detalle: 'Petición real a la página principal desde este navegador.' },
        { id: 'rest', nombre: 'Base de datos Supabase (REST)', detalle: 'Respuesta del servidor de datos y su tiempo.' },
        { id: 'sesion', nombre: 'Sesión e inicio de sesión', detalle: 'La sesión del Centro sigue viva y válida.' },
        { id: 'lectura', nombre: 'Lectura de datos', detalle: 'Leer una fila real de perfiles con los permisos del panel.' },
        { id: 'reservas', nombre: 'Sistema de reservas', detalle: 'La función de horarios ocupados responde (booking_busy_slots).' },
        { id: 'storage', nombre: 'Almacenamiento (Storage)', detalle: 'Listar el contenedor de archivos de soporte.' },
        { id: 'realtime', nombre: 'Tiempo real (Realtime)', detalle: 'Suscripción temporal de prueba al canal en vivo.' },
        /* v89: la prueba que faltaba — las de arriba son de CONEXIÓN y
           pasaban aunque una sección muriera al dibujarse (así el Estado
           decía «todo bien» con Papelera y Seguridad rotas). Esta lee el
           registro de fallos de dibujo de la sesión (soporte-core) y
           reprueba si cualquier sección falló al abrirse. */
        { id: 'secciones', nombre: 'Secciones del Centro', detalle: 'Ninguna sección del panel ha fallado al dibujarse en esta sesión.' }
      ];
      function filaPrueba(p, estado, dato) {
        var lead = estado === 'ok' ? 'circle-check' : (estado === 'error' ? 'circle-x' : (estado === 'nc' ? 'unplug' : 'loader-circle'));
        var tono = estado === 'ok' ? 'ok' : (estado === 'error' ? 'error' : '');
        return filaUI({ lead: lead, leadTone: tono,
          title: '<strong>' + escLocal(p.nombre) + '</strong>' + (estado === 'nc' ? ' ' + chipNC() : ''),
          meta: escLocal(p.detalle),
          actions: '<span class="cs-test-dato">' + escLocal(dato || (estado === 'run' ? 'Probando…' : '')) + '</span>' });
      }
      function pintaResultados(resultados) {
        var pasaron = PRUEBAS.filter(function (p) { return resultados[p.id] && resultados[p.id].estado === 'ok'; }).length;
        var todas = PRUEBAS.every(function (p) { return resultados[p.id]; });
        var resumen = !todas ? 'Ejecutando las pruebas…'
          : (pasaron === PRUEBAS.length ? 'Las ' + PRUEBAS.length + ' pruebas pasaron en esta corrida.'
            : pasaron + ' de ' + PRUEBAS.length + ' pruebas pasaron. Revisa las marcadas: el sistema NO se declara operativo con fallos.');
        main.innerHTML =
          panel({ icon: 'activity', title: 'Pruebas de conexión', sub: resumen, flush: true, body:
            PRUEBAS.map(function (p) {
              var r = resultados[p.id];
              return filaPrueba(p, r ? r.estado : 'run', r ? r.dato : '');
            }).join('') }) +
          '<div class="cs-actions">' + btn('Repetir las pruebas', 'id="cs-es-again"', 'primary', 'refresh-cw') + '</div>' +
          '<div id="cs-es-errores"></div>';
        var again = main.querySelector('#cs-es-again');
        if (again) again.addEventListener('click', function () { correr(); });
        pintaErrores();
      }
      async function pintaErrores() {
        var box = main.querySelector('#cs-es-errores');
        if (!box) return;
        var col = (typeof window !== 'undefined' && window.GOATErrorCollector) || null;
        var colHtml = col
          ? '<p>El <strong>recolector de errores</strong> está activo en esta página: ha guardado ' + col.enviados + ' error(es)' +
            (col.degradado ? ' y quedó en pausa porque la tabla rechazó un guardado (revisa el SQL pendiente).' : '.') + '</p>'
          : '<p>' + chipNC() + ' El recolector de errores no está cargado en esta página.</p>';
        /* v89: los fallos de dibujo DE ESTA SESIÓN se listan siempre,
           aunque la tabla de errores no responda: viven en el registro
           del núcleo (api.fallosRender) y son la prueba directa de que
           una sección se rompió al abrirla. */
        var fallosSesion = [];
        try { if (api && typeof api.fallosRender === 'function') fallosSesion = api.fallosRender() || []; } catch (eF) {}
        var sesionHtml = fallosSesion.length ? '<p class="cs-subh">Fallos de dibujo en esta sesión: ' + fallosSesion.length + '</p>' + fallosSesion.map(function (f) {
            return filaUI({ lead: 'bug', leadTone: 'error', title: '<strong>Sección «' + escLocal(f.section) + '»</strong>',
              meta: escLocal(f.mensaje) + ' · ' + api.fmtFechaHora(f.at) });
          }).join('') : '<p class="cs-muted">Sin fallos de dibujo en esta sesión.</p>';
        var recientes = '';
        try {
          var errs = await api.select('error_logs', { order: 'created_at', ascending: false, limit: 8 });
          var deHoy = await api.select('error_logs', { columns: 'id', gte: [['created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()]], limit: 500 });
          var hoy = deHoy.length;
          recientes = '<p class="cs-subh">Errores registrados hoy: ' + hoy + '</p>' + (errs.length ? errs.map(function (e2) {
            return filaUI({ lead: 'bug', leadTone: e2.resuelto ? 'ok' : 'error', title: '<strong>' + escLocal(String(e2.mensaje || '').slice(0, 90)) + '</strong>',
              meta: escLocal(e2.pagina || '') + ' · ' + api.fmtFechaHora(e2.created_at) + (e2.resuelto ? ' · Resuelto' : '') });
          }).join('') : '<p class="cs-muted">Sin errores registrados.</p>') +
          '<div class="cs-actions">' + btn('Abrir la sección Errores', 'id="cs-es-goerr"', '', 'bug') + '</div>';
        } catch (e) {
          recientes = '<p>No se pudo leer la tabla de errores desde aquí.</p>' + detalles(e);
        }
        box.innerHTML = panel({ icon: 'bug', title: 'Registro de errores de la página', body: colHtml + sesionHtml + recientes +
          '<p class="cs-muted">El recolector (error-collector.js) ya viene incluido en el Centro. Para que también guarde los errores de las páginas públicas hace falta añadir la misma línea de script en ellas al subir la próxima versión (queda anotado en el informe; no cambia ninguna lógica).</p>' });
        var ge = box.querySelector('#cs-es-goerr');
        if (ge) ge.addEventListener('click', function () { api.openSection('errores'); });
      }
      async function correr() {
        var resultados = {};
        pintaResultados(resultados);
        async function mide(fn) {
          var t0 = performance.now();
          var r = await fn();
          return { ms: Math.round(performance.now() - t0), r: r };
        }
        var jobs = {
          sitio: async function () {
            var url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'index.html';
            var m = await mide(function () { return fetch(url, { method: 'GET', cache: 'no-store' }); });
            if (!m.r.ok) throw new Error('HTTP ' + m.r.status);
            return m.ms + ' ms · HTTP ' + m.r.status;
          },
          rest: async function () {
            var cfg = window.GABY_SUPABASE || {};
            var m = await mide(function () {
              return fetch(String(cfg.url || '') + '/rest/v1/', { headers: { apikey: cfg.anonKey || '' }, cache: 'no-store' });
            });
            if (!m.r.ok) throw new Error('HTTP ' + m.r.status);
            return m.ms + ' ms de respuesta de Supabase';
          },
          sesion: async function () {
            var c = await api.client();
            var s = await c.auth.getSession();
            var ses = s && s.data ? s.data.session : null;
            if (!ses) throw new Error('No hay sesión activa');
            return 'Activa · ' + (ses.user && ses.user.email ? ses.user.email : '');
          },
          lectura: async function () {
            var m = await mide(function () { return api.select('profiles', { columns: 'id', limit: 1 }); });
            return m.ms + ' ms · lectura correcta';
          },
          reservas: async function () {
            var hoyD = new Date(); var f = hoyD.toISOString().slice(0, 10);
            var t = new Date(hoyD.getTime() + 7 * 86400000).toISOString().slice(0, 10);
            var m = await mide(function () { return api.rpc('booking_busy_slots', { p_from: f, p_to: t }); });
            return m.ms + ' ms · ' + (Array.isArray(m.r) ? m.r.length : 0) + ' horario(s) ocupados en 7 días';
          },
          storage: async function () {
            var c = await api.client();
            if (!c.storage) throw new Error('Sin cliente de almacenamiento');
            var m = await mide(function () { return c.storage.from('soporte-pruebas').list('', { limit: 1 }); });
            if (m.r && m.r.error) { var e2 = new Error(m.r.error.message || 'Storage no respondió'); e2.nc = true; throw e2; }
            return m.ms + ' ms · contenedor accesible';
          },
          realtime: async function () {
            var c = await api.client();
            if (!c.channel) throw new Error('Sin cliente de tiempo real');
            return await new Promise(function (resolve, reject) {
              var ch = null, listo = false;
              var to = setTimeout(function () { if (!listo) { try { c.removeChannel(ch); } catch (_) {} reject(new Error('Sin respuesta en 6 segundos')); } }, 6000);
              try {
                ch = c.channel('cs-estado-' + Date.now());
                ch.subscribe(function (status) {
                  if (status === 'SUBSCRIBED') { listo = true; clearTimeout(to); c.removeChannel(ch).catch(function () {}); resolve('Canal en vivo conectado'); }
                  else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(to); reject(new Error('Estado del canal: ' + status)); }
                });
              } catch (e3) { clearTimeout(to); reject(e3); }
            });
          },
          /* v89: reprueba si alguna sección del Centro falló al
             dibujarse en esta sesión (registro del núcleo). Sin el
             registro disponible se marca «No conectado», nunca ok. */
          secciones: async function () {
            var fallos = (api && typeof api.fallosRender === 'function') ? api.fallosRender() : null;
            if (!fallos) { var eNc = new Error('El registro de fallos de dibujo no está disponible'); eNc.nc = true; throw eNc; }
            if (fallos.length) {
              var nombres = fallos.map(function (f) { return f.section; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
              throw new Error(fallos.length + ' fallo(s) al dibujar: ' + nombres.join(', '));
            }
            return 'Sin fallos de dibujo en esta sesión';
          }
        };
        var ids = Object.keys(jobs);
        for (var i = 0; i < ids.length; i++) {
          var id = ids[i];
          try { resultados[id] = { estado: 'ok', dato: await jobs[id]() }; }
          catch (e) { resultados[id] = { estado: e && e.nc ? 'nc' : 'error', dato: e && e.nc ? 'No conectado desde el Centro' : ('Fallo: ' + (e.message || e)) }; }
          pintaResultados(resultados);
        }
      }
      correr();
  }

  /* ==================== FASE 9 · Funciones (interruptores) ====================
     Enganchados al sistema de mantenimiento que YA existe: «apagar» una
     función activa su área de mantenimiento (site-guard la bloquea en el
     sitio público con el mensaje guardado). Las funciones sin área ni
     mecanismo real quedan «No conectado»: el interruptor NO se simula. */
  var FLAGS_F9 = [
    { key: 'reservas', nombre: 'Reservas en línea', area: 'reservas', real: true, msg: 'Las reservaciones en línea están en mantenimiento. Llámanos o escríbenos para reservar.' },
    { key: 'tienda', nombre: 'Venta de productos', area: 'tienda', real: true, msg: 'La tienda está en mantenimiento. Vuelve pronto.' },
    { key: 'pagos', nombre: 'Pagos', area: 'pagos', real: true, msg: 'Los pagos en línea están en mantenimiento.' },
    { key: 'avisos', nombre: 'Notificaciones (avisos)', area: 'avisos', real: true, msg: 'Los avisos están en mantenimiento.' },
    { key: 'resenas', nombre: 'Reseñas', area: 'resenas', real: true, msg: 'La sección de reseñas está en mantenimiento.' },
    { key: 'panel', nombre: 'Panel de barberos', area: '__panel__', real: true, msg: 'El panel está en mantenimiento. Vuelve en unos minutos.' },
    { key: 'global', nombre: 'Acceso público al sitio', area: 'global', real: true, msg: 'Nuestro sitio está en mantenimiento. Vuelve pronto.' },
    { key: 'registro', nombre: 'Registro de clientes', area: null, real: false },
    { key: 'login', nombre: 'Inicio de sesión', area: null, real: false },
    { key: 'galeria', nombre: 'Galería', area: null, real: false }
  ];
  var AREAS_PANEL = ['citas', 'calendario', 'clientes', 'reportes', 'configuracion'];
  window.GOATSupportFases._test.FLAGS_F9 = FLAGS_F9;
  async function pintarFunciones(el, api) {
      el.innerHTML = '<div id="cs-fn-main"></div>';
      var main = el.querySelector('#cs-fn-main');
      cargando(main);
      var filasMant = [];
      try { filasMant = await api.select('maintenance', { limit: 100 }); }
      catch (e) { main.innerHTML = errBox(api, e, 'No se pudo leer el estado de las funciones.'); return; }
      var porArea = {};
      filasMant.forEach(function (f) { porArea[f.area] = f; });
      function estadoFlag(fl) {
        if (!fl.real) return { on: null };
        if (fl.area === '__panel__') {
          var activas = AREAS_PANEL.filter(function (a) { return porArea[a] && porArea[a].activa; });
          return { on: activas.length === 0, parcial: activas.length > 0 && activas.length < AREAS_PANEL.length, areas: activas };
        }
        var f = porArea[fl.area];
        return { on: !(f && f.activa), mensaje: f ? (f.mensaje || '') : '' };
      }
      main.innerHTML = '<div class="cs-note cs-note-info"><p>Estos interruptores usan el <strong>sistema de mantenimiento que ya existe</strong>: apagar una función activa su mantenimiento y el sitio muestra el mensaje guardado. Los 3 botones de emergencia están en esta misma sección, justo arriba. Lo que no tiene mecanismo real queda «No conectado»: ningún interruptor finge funcionar.</p></div>' +
        panel({ icon: 'toggle-left', title: 'Interruptores', flush: true, body:
          FLAGS_F9.map(function (fl) {
            var est = estadoFlag(fl);
            if (!fl.real) {
              return filaUI({ lead: 'toggle-left', title: '<strong>' + escLocal(fl.nombre) + '</strong> ' + chipNC(),
                meta: 'Sin área de mantenimiento ni mecanismo que lo controle hoy. Nota SQL preparada en el documento de pendientes.',
                actions: '<label class="cs-switch"><input type="checkbox" disabled aria-label="' + escLocal(fl.nombre) + ' (no conectado)"><span></span></label>' });
            }
            var sw = '<label class="cs-switch"><input type="checkbox" data-fn-sw="' + fl.key + '"' + (est.on ? ' checked' : '') + ' aria-label="' + escLocal(fl.nombre) + '"><span></span></label>';
            var detalleMsg = fl.area !== '__panel__'
              ? '<div class="cs-flag-msg"><input class="cs-input" data-fn-msg="' + fl.key + '" value="' + escLocal(est.mensaje || fl.msg) + '" aria-label="Mensaje de mantenimiento de ' + escLocal(fl.nombre) + '">' +
                btn('Guardar mensaje', 'data-fn-msgbtn="' + fl.key + '"', '', 'save') + '</div>'
              : '<p class="cs-muted">Controla las áreas del panel: citas, calendario, clientes, reportes y configuración.' + (est.parcial ? ' Ahora mismo hay áreas en mantenimiento parcial: ' + est.areas.join(', ') + '.' : '') + '</p>';
            return filaUI({ lead: 'toggle-left', leadTone: est.on ? 'ok' : 'error',
              title: '<strong>' + escLocal(fl.nombre) + '</strong> ' + (est.on ? chip('Activa', 'ok') : chip('En mantenimiento', 'error')),
              meta: 'Área de mantenimiento: ' + escLocal(fl.area === '__panel__' ? 'panel de barberos' : fl.area),
              actions: sw, after: detalleMsg });
          }).join('') });
      async function setArea(area, activa, mensaje) {
        await api.rpc('set_maintenance', { p_area: area, p_activa: activa, p_mensaje: mensaje || null, p_inicia_at: null, p_termina_at: null });
      }
      main.querySelectorAll('[data-fn-sw]').forEach(function (sw) {
        sw.addEventListener('change', function () {
          var fl = FLAGS_F9.filter(function (x) { return x.key === sw.getAttribute('data-fn-sw'); })[0];
          if (!fl) return;
          var encender = sw.checked;
          (async function () {
            var msgInput = main.querySelector('[data-fn-msg="' + fl.key + '"]');
            var mensaje = msgInput ? msgInput.value.trim() : fl.msg;
            var ok = await api.confirm({ title: (encender ? 'Encender' : 'Apagar') + ': ' + fl.nombre, danger: !encender && fl.area === 'global',
              confirmText: encender ? 'Encender la función' : 'Apagar (activar mantenimiento)',
              body: encender
                ? '<p>La función <strong>' + escLocal(fl.nombre) + '</strong> vuelve a estar disponible para el público.</p>'
                : '<p>La función <strong>' + escLocal(fl.nombre) + '</strong> queda en mantenimiento y el sitio mostrará este mensaje:</p><p class="cs-quote">«' + escLocal(mensaje || fl.msg) + '»</p>' +
                  (fl.area === 'global' ? '<p><strong>Esto bloquea el sitio público completo.</strong> Tú, como súper admin, sigues entrando al Centro.</p>' : '') });
            if (!ok) { sw.checked = !encender; return; }
            try {
              if (fl.area === '__panel__') {
                for (var i = 0; i < AREAS_PANEL.length; i++) await setArea(AREAS_PANEL[i], !encender, mensaje || fl.msg);
              } else {
                await setArea(fl.area, !encender, encender ? null : (mensaje || fl.msg));
              }
              await api.audit('funciones.' + (encender ? 'encender' : 'apagar'), fl.nombre);
              api.toast(fl.nombre + (encender ? ' encendida.' : ' en mantenimiento.'), 'ok');
              pintarFunciones(el, api);
            } catch (e) {
              sw.checked = !encender;
              api.toast('No se pudo cambiar: ' + (e.message || e), 'error', 8000);
            }
          })();
        });
      });
      main.querySelectorAll('[data-fn-msgbtn]').forEach(function (b) {
        b.addEventListener('click', function () {
          conCarga(b, async function () {
            var key = b.getAttribute('data-fn-msgbtn');
            var fl = FLAGS_F9.filter(function (x) { return x.key === key; })[0];
            var input = main.querySelector('[data-fn-msg="' + key + '"]');
            var est = estadoFlag(fl);
            await setArea(fl.area, !est.on, input.value.trim() || fl.msg);
            await api.audit('funciones.mensaje', fl.nombre);
            api.toast('Mensaje guardado para ' + fl.nombre + '.', 'ok');
          }).catch(function (e) { api.toast('No se pudo guardar: ' + (e.message || e), 'error', 8000); });
        });
      });
  }

  /* ==================== FASE 10 · Sesión de Soporte ====================
     Ver el panel de un barbero como él lo ve, en SOLO LECTURA: una capa
     que cubre la pantalla con el banner dorado, los datos del barbero
     pintados sin ningún botón de acción habilitado, cierre automático a
     los ~15 minutos y todo registrado en el historial. Los cambios se
     hacen fuera de la sesión, en las secciones normales. */
  /* v80: la Sesión de Soporte ya no es una sección propia con su
     lista de barberos duplicada: se entra desde la lista de Barberos
     (sección Personas) con el botón «Ver su panel», que es donde el
     súper admin la busca. La capa de solo lectura no cambia. */
  async function abrirSesionSoporte(api, barbero) {
    var DURACION = 15 * 60;
    var restante = DURACION;
    var ov = document.createElement('div');
    ov.className = 'cs-sesion-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Sesión de soporte en solo lectura');
    ov.innerHTML =
      '<div class="cs-sesion-banner"><span class="cs-sesion-badge">SESIÓN DE SOPORTE</span>' +
      '<span>Viendo el panel de <strong>' + escLocal(barbero.name || '') + '</strong> · Solo lectura</span>' +
      '<span class="cs-sesion-count" data-ss-count>15:00</span>' +
      '<button class="cs-btn cs-sesion-end" data-ss-end type="button">Terminar sesión</button></div>' +
      '<div class="cs-sesion-body" data-ss-body><div class="cs-loading">Cargando su panel…</div></div>';
    document.body.appendChild(ov);
    var cuenta = ov.querySelector('[data-ss-count]');
    var cuerpo = ov.querySelector('[data-ss-body]');
    var cerrada = false;
    async function terminar(motivoFin) {
      if (cerrada) return;
      cerrada = true;
      clearInterval(timer);
      document.removeEventListener('keydown', onKey, true);
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      try { await api.audit('soporte.sesion_fin', 'barbero ' + barbero.id + ' · ' + motivoFin); } catch (_) {}
      api.toast('Sesión de soporte terminada (' + motivoFin + ').', 'info');
    }
    function onKey(e) { if (e.key === 'Escape') terminar('cerrada por el admin'); }
    document.addEventListener('keydown', onKey, true);
    ov.querySelector('[data-ss-end]').addEventListener('click', function () { terminar('cerrada por el admin'); });
    var timer = setInterval(function () {
      restante--;
      var mm = String(Math.floor(restante / 60)).padStart(2, '0'), ss = String(restante % 60).padStart(2, '0');
      if (cuenta) cuenta.textContent = mm + ':' + ss;
      var app = document.getElementById('cs-app');
      if (!app || app.hidden) { terminar('sesión del Centro cerrada'); return; }
      if (restante <= 0) terminar('tiempo cumplido (15 min)');
    }, 1000);
    try {
      var ahora = Date.now();
      var datos = await Promise.all([
        api.select('appointments', { eq: [['barber_id', barbero.id]], order: 'date_time', ascending: true, limit: 100 }),
        api.select('notifications', { columns: 'id,title,body,created_at', eq: [['audience', 'staff']], order: 'created_at', ascending: false, limit: 10 }).catch(function () { return []; }),
        api.select('products', { columns: 'id,name,stock', eq: [['barber_id', barbero.id]], limit: 50 }).catch(function () { return []; })
      ]);
      var citas = datos[0], avisos = datos[1], prods = datos[2];
      var deHoy = citas.filter(function (a) { return a.date_time && diaLocal(a.date_time) === diaLocal(new Date().toISOString()) && esActiva(a); });
      var proximas = citas.filter(function (a) { return a.date_time && new Date(a.date_time).getTime() >= ahora && esActiva(a); }).slice(0, 10);
      function tarjetaCita(a) {
        return '<div class="cs-ss-card"><strong>' + escLocal(api.fmtHora(a.date_time)) + '</strong> · ' + escLocal(a.client_name || '') +
          '<br><span class="cs-muted">' + escLocal(window.goatServicioEs ? window.goatServicioEs(a.service || '') : (a.service || '')) + ' · ' + escLocal(a.code || '') + ' · ' + escLocal(String(a.status || '')) + '</span></div>';
      }
      cuerpo.innerHTML =
        '<div class="cs-ss-lock">' + ic('lock') + ' Capa de solo lectura activa: ningún botón dentro de esta vista hace cambios.</div>' +
        '<h3 class="cs-ss-h">Panel de ' + escLocal(barbero.name || '') + ' (así lo ve él)</h3>' +
        '<div class="cs-metrics">' + metrica('Citas de hoy', String(deHoy.length)) + metrica('Próximas citas', String(proximas.length)) + metrica('Sus productos', String(prods.length)) + '</div>' +
        '<p class="cs-subh">Citas de hoy</p>' + (deHoy.length ? deHoy.map(tarjetaCita).join('') : '<p class="cs-muted">Sin citas hoy.</p>') +
        '<p class="cs-subh">Próximas</p>' + (proximas.length ? proximas.map(tarjetaCita).join('') : '<p class="cs-muted">Sin próximas citas.</p>') +
        '<p class="cs-subh">Sus últimos avisos</p>' + (avisos.length ? avisos.slice(0, 5).map(function (n) {
          return '<div class="cs-ss-card"><strong>' + escLocal(n.title || '') + '</strong><br><span class="cs-muted">' + escLocal(String(n.body || '').slice(0, 120)) + '</span></div>';
        }).join('') : '<p class="cs-muted">Sin avisos recientes.</p>') +
        '<div class="cs-note cs-note-warn"><p><strong>¿Necesitas hacer un cambio?</strong> Termina la sesión y hazlo desde las secciones normales (Citas o Personas → Barberos): allí cada cambio pide confirmación y queda registrado con su motivo. Esta vista es solo para mirar.</p></div>' +
        '<div class="cs-actions"><button class="cs-btn" data-ss-gocitas type="button">Terminar y abrir el Centro de Citas</button></div>';
      var go = cuerpo.querySelector('[data-ss-gocitas]');
      if (go) go.addEventListener('click', function () { terminar('cerrada para hacer un cambio'); api.openSection('citas'); });
    } catch (e) {
      cuerpo.innerHTML = errBox(api, e, 'No se pudo cargar el panel del barbero.');
    }
  }
  /* v80: puentes para las secciones anfitrionas de soporte-secciones.js
     (Papelera, Notificaciones, Mantenimiento y Seguridad enganchan
     estos pintores en sus pestañas e interiores). */
  window.GOATSupportFases._test.clasificarAudit = clasificarAudit;
  window.GOATSupportFases._test.eventoDeAudit = eventoDeAudit;
  window.GOATSupportFases._test.histFilasCambios = histFilasCambios;
  window.GOATSupportFases._test.histTituloAmable = histTituloAmable;
  window.GOATSupportFases._test.histNombreSobre = histNombreSobre;
  window.GOATSupportFases._test.histValor = histValor;
  window.GOATSupportFases._test.eventoDeSesion = eventoDeSesion;
  window.GOATSupportFases._test.eventoDeIntento = eventoDeIntento;
  window.GOATSupportFases._test.eventoDeBloqueo = eventoDeBloqueo;
  window.GOATSupportFases._test.eventoDeAviso = eventoDeAviso;
  window.GOATSupportFases._test.unirEventos = unirEventos;
  window.GOATSupportFases._test.HIST_LEYENDA = HIST_LEYENDA;
  window.GOATSupportFases.pintarHistorial = pintarHistorial;
  window.GOATSupportFases.pintarAvisos = pintarAvisos;
  window.GOATSupportFases.pintarEstado = pintarEstado;
  window.GOATSupportFases.pintarFunciones = pintarFunciones;
  window.GOATSupportFases.pintarClientes = pintarClientes;
  window.GOATSupportFases.pintarBarberos = pintarBarberos;
  window.GOATSupportFases.abrirSesionSoporte = abrirSesionSoporte;
  window.GOATSupportFases._test.filaNuevoBarbero = filaNuevoBarbero;
  window.GOATSupportFases._test.idSugeridoBarbero = idSugeridoBarbero;
  window.GOATSupportFases._test.filaNuevoServicio = filaNuevoServicio;
})();
