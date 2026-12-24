/* soporte-secciones.js — Centro de Soporte Técnico · GOAT Style Salón
   Las 13 secciones del panel Super Admin. Se carga DESPUÉS de soporte-core.js
   y se registra en window.GOATSupport. Sin core (p. ej. jsdom) solo expone
   window.GOATSupportSections._test con los helpers puros. */
(function () {
  'use strict';

  /* ================= Helpers puros (testeables) ================= */
  function normalizarTexto(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  var NIVELES_VEL = ['Muy lenta', 'Lenta', 'Buena', 'Excelente'];
  function veredictoVelocidad(mbps, latenciaMs) {
    var i = mbps >= 25 ? 3 : mbps >= 10 ? 2 : mbps >= 3 ? 1 : 0;
    if (latenciaMs != null && latenciaMs > 300 && i > 0) i--;
    return NIVELES_VEL[i];
  }
  var TIPOS_MEMO = ['Aviso al cliente', 'Mal uso de la app', 'Pago', 'Deuda', 'Atraso', 'Cancelación', 'No se presentó', 'Otro'];
  var ESTADOS_PAGO_MEMO = ['Pagó', 'Debe', 'Pago parcial', 'No aplica'];
  function tonoTipoMemo(t) {
    if (t === 'Deuda' || t === 'Mal uso de la app' || t === 'No se presentó') return 'error';
    if (t === 'Atraso' || t === 'Cancelación') return 'warn';
    if (t === 'Pago') return 'ok';
    return 'info';
  }
  function tonoPagoMemo(e) {
    if (e === 'Pagó') return 'ok';
    if (e === 'Debe') return 'error';
    if (e === 'Pago parcial') return 'warn';
    return '';
  }
  // Resumen del expediente de un cliente a partir de sus memos: cuánto debe
  // en total (la suma de «cuánto debe» — o del monto si no se anotó cuánto
  // debe — en los memos con estado Debe o Pago parcial), atrasos,
  // cancelaciones y veces que no se presentó.
  function resumenClienteMemos(memos) {
    var r = { debe: 0, atrasos: 0, cancelaciones: 0, noShow: 0, total: (memos || []).length };
    (memos || []).forEach(function (m) {
      if (m.estado_pago === 'Debe' || m.estado_pago === 'Pago parcial') {
        var d = m.monto_debe != null ? Number(m.monto_debe) : (m.monto != null ? Number(m.monto) : 0);
        if (!isNaN(d)) r.debe += d;
      }
      if (m.tipo_registro === 'Atraso') r.atrasos++;
      if (m.tipo_registro === 'Cancelación') r.cancelaciones++;
      if (m.tipo_registro === 'No se presentó') r.noShow++;
    });
    return r;
  }
  function filtrarMemos(memos, f) {
    f = f || {};
    return (memos || []).filter(function (m) {
      if (f.texto) {
        var hay = normalizarTexto((m.titulo || '') + ' ' + (m.mensaje || '') + ' ' + (m._cliente || '') + ' ' + (m.appointment_code || ''));
        if (hay.indexOf(normalizarTexto(f.texto)) === -1) return false;
      }
      var d = m.created_at ? new Date(m.created_at) : null;
      if (f.fechaExacta && d) {
        var iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        if (iso !== f.fechaExacta) return false;
      }
      if (f.desde && d && d < new Date(f.desde + 'T00:00:00')) return false;
      if (f.hasta && d && d > new Date(f.hasta + 'T23:59:59')) return false;
      if (f.diaSemana != null && f.diaSemana !== '' && d && d.getDay() !== Number(f.diaSemana)) return false;
      if (f.mes != null && f.mes !== '' && d && (d.getMonth() + 1) !== Number(f.mes)) return false;
      if (f.anio != null && f.anio !== '' && d && d.getFullYear() !== Number(f.anio)) return false;
      if (f.clienteTexto) {
        if (normalizarTexto(m._cliente || '').indexOf(normalizarTexto(f.clienteTexto)) === -1) return false;
      }
      if (f.clienteId && String(m.client_id || '') !== String(f.clienteId)) return false;
      if (f.tipoRegistro && m.tipo_registro !== f.tipoRegistro) return false;
      if (f.estadoPago && m.estado_pago !== f.estadoPago) return false;
      if (f.soloDeben && !(m.estado_pago === 'Debe' || m.estado_pago === 'Pago parcial')) return false;
      if (f.estado && m.estado !== f.estado) return false;
      if (f.etiqueta) {
        var et = (m.etiquetas || []).map(normalizarTexto);
        if (et.indexOf(normalizarTexto(f.etiqueta)) === -1) return false;
      }
      return true;
    });
  }
  function ordenarMemos(memos, modo) {
    var arr = (memos || []).slice();
    if (modo === 'antiguo') arr.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
    else arr.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    return arr;
  }
  /* Resaltado seguro: busca el término normalizado y envuelve en <mark> el
     tramo equivalente del texto original (mapa índice normalizado→original). */
  function resaltar(texto, termino) {
    var original = String(texto == null ? '' : texto);
    var q = normalizarTexto(termino || '');
    if (!q) return null; // el llamador usa esc() normal
    var norm = '', mapa = [];
    for (var i = 0; i < original.length; i++) {
      var n = normalizarTexto(original[i]);
      for (var j = 0; j < n.length; j++) { norm += n[j]; mapa.push(i); }
    }
    if (norm.indexOf(q) === -1) return null;
    var out = '', pos = 0, idx, cursorOrig = 0;
    while ((idx = norm.indexOf(q, pos)) !== -1) {
      var s = mapa[idx], e = mapa[idx + q.length - 1] + 1;
      out += escLocal(original.slice(cursorOrig, s)) + '<mark>' + escLocal(original.slice(s, e)) + '</mark>';
      cursorOrig = e; pos = idx + q.length;
    }
    out += escLocal(original.slice(cursorOrig));
    return out;
  }
  function escLocal(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid(prefijo) { return (prefijo || 'id') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8); }

  window.GOATSupportSections = { _test: {
    veredictoVelocidad: veredictoVelocidad, normalizarTexto: normalizarTexto,
    filtrarMemos: filtrarMemos, ordenarMemos: ordenarMemos, resaltar: resaltar,
    resumenClienteMemos: resumenClienteMemos, TIPOS_MEMO: TIPOS_MEMO, ESTADOS_PAGO_MEMO: ESTADOS_PAGO_MEMO,
    tabsHTMLLocal: tabsHTMLLocal, wireTabsLocal: wireTabsLocal, tabsDe: tabsDe, wireDe: wireDe
  } };
  if (!window.GOATSupport || typeof window.GOATSupport.register !== 'function') return;
  var REG = window.GOATSupport;

  /* ================= v89 · Pestañas SIN depender del api recibido ======
     CAUSA DEL FALLO QUE VIO ÁNGEL (21 dic 2026): Papelera y Sistema y
     Seguridad morían con «TypeError: api.tabsHTML is not a function».
     Las secciones llaman api.tabsHTML/api.wireTabs confiando en que el
     núcleo cargado es el de la v80+, pero en su teléfono el Centro corrió
     con una MEZCLA de versiones (la traza muestra soporte-secciones.js
     pedido con la caché vieja ?v=20261216i: página/núcleo de otra ronda)
     y el api que recibieron NO traía las pestañas. Defensa: las secciones
     traen su PROPIA copia de las dos piezas (mismo HTML y mismo
     comportamiento que las del núcleo) y la usan cuando el api recibido
     no las expone. Así ninguna sección vuelve a morir por un ayudante
     ausente, cargue la versión que cargue del núcleo. */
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

  /* ================= Piezas reutilizables de UI =================
     Todas devuelven HTML en texto. Los textos que vienen de datos se
     escapan dentro de cada pieza; title/meta/body de filaUI y el valor
     de metrica llegan ya compuestos por quien llama (con E()). */
  function ic(nombre) { return '<i data-lucide="' + nombre + '"></i>'; }
  function capitalizar(s) { s = String(s == null ? '' : s); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function chip(texto, tono) {
    return '<span class="cs-chip' + (tono ? ' t-' + tono : '') + '">' + escLocal(capitalizar(texto)) + '</span>';
  }
  function tonoPrioridad(p) { return p === 'urgente' ? 'error' : p === 'importante' ? 'warn' : ''; }
  function tonoEstado(e) {
    e = String(e == null ? '' : e).toLowerCase();
    if (e === 'enviado' || e === 'activo' || e === 'subido') return 'ok';
    if (e === 'programada') return 'info';
    if (e === 'fallido' || e === 'bloqueado' || e === 'cancelado') return 'error';
    if (e === 'descartado') return 'warn';
    return '';
  }
  function tonoVel(v) {
    if (v === 'Excelente' || v === 'Buena') return 'ok';
    if (v === 'Lenta') return 'warn';
    if (v === 'Muy lenta') return 'error';
    return '';
  }
  function panel(o) {
    o = o || {};
    return '<section class="cs-panel"><div class="cs-panel-head">' +
      '<span class="cs-panel-icon">' + ic(o.icon || 'circle') + '</span>' +
      '<div class="cs-panel-titles"><h3' + (o.titleId ? ' id="' + o.titleId + '"' : '') + '>' + escLocal(o.title || '') + '</h3>' +
      (o.sub ? '<p>' + escLocal(o.sub) + '</p>' : '') + '</div>' +
      (o.actions ? '<div class="cs-panel-actions">' + o.actions + '</div>' : '') +
      '</div><div class="cs-panel-body' + (o.flush ? ' flush' : '') + '">' + (o.body || '') + '</div></section>';
  }
  function vacio(icono, texto) {
    return '<div class="cs-empty">' + ic(icono) + '<p>' + escLocal(texto) + '</p></div>';
  }
  function filaUI(o) {
    o = o || {};
    return '<div class="cs-item' + (o.cls ? ' ' + o.cls : '') + '"' + (o.attrs || '') + '>' +
      '<span class="cs-item-lead' + (o.leadTone ? ' t-' + o.leadTone : '') + '">' + (o.leadHtml || (o.lead ? ic(o.lead) : '')) + '</span>' +
      '<div class="cs-item-main"><div class="cs-item-title">' + (o.title || '') + '</div>' +
      (o.meta ? '<div class="cs-item-meta">' + o.meta + '</div>' : '') +
      (o.body ? '<div class="cs-item-body">' + o.body + '</div>' : '') + '</div>' +
      (o.actions ? '<div class="cs-item-actions">' + o.actions + '</div>' : '') +
      (o.after ? '<div class="cs-item-extra">' + o.after + '</div>' : '') + '</div>';
  }
  function campo(etiqueta, control, o) {
    o = o || {};
    return '<label class="cs-f' + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') +
      (o.hidden ? ' style="display:none"' : '') + '><span class="cs-f-label">' + escLocal(etiqueta) + '</span>' +
      control + (o.hint ? '<small class="cs-f-hint">' + escLocal(o.hint) + '</small>' : '') + '</label>';
  }
  function interruptor(attrs, checked) {
    return '<label class="cs-switch"><input type="checkbox" ' + (attrs || '') + (checked ? ' checked' : '') +
      '><span class="cs-switch-track" aria-hidden="true"></span></label>';
  }
  function metrica(etiqueta, valor, o) {
    o = o || {};
    return '<div class="cs-metric' + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') +
      '><span class="cs-metric-label">' + escLocal(etiqueta) + '</span>' +
      '<span class="cs-metric-value">' + valor + '</span></div>';
  }
  function btn(texto, attrs, tipo, icono) {
    return '<button class="cs-btn' + (tipo ? ' cs-btn-' + tipo : '') + '"' + (attrs ? ' ' + attrs : '') + '>' +
      (icono ? ic(icono) : '') + escLocal(texto) + '</button>';
  }
  function barra(pct, tono) {
    var p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    return '<div class="cs-progress' + (tono ? ' t-' + tono : '') + '"><div style="width:' + p + '%"></div></div>';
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

  /* ================= Utilidades compartidas ================= */
  function cargando(el) { el.innerHTML = '<div class="cs-loading">Cargando…</div>'; }
  function errBox(api, err, msg) {
    if (api && typeof api.errorHtml === 'function') {
      var r = api.errorHtml(err, msg);
      // errorHtml devuelve un ELEMENTO: al meterlo en innerHTML salía
      // "[object HTMLDivElement]". Se serializa a su HTML.
      if (r && typeof r === 'object' && typeof r.outerHTML === 'string') return r.outerHTML;
      return r;
    }
    return '<div class="cs-error-box"><p>' + escLocal(msg || 'Algo salió mal.') + '</p>' + detalles(err) + '</div>';
  }
  async function conCarga(btn, fn) {
    if (!btn) return fn();
    var html = btn.innerHTML; btn.disabled = true;
    btn.innerHTML = '<span class="cs-spin" aria-hidden="true"></span> Trabajando…';
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
  }
  function sesionId(api) { try { var s = api.session(); return s && (s.userId || s.user_id || (s.user && s.user.id)) || null; } catch (e) { return null; } }
  async function pingSupabase(api) {
    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    var cfg = (typeof window !== 'undefined' && window.GABY_SUPABASE) || null;
    if (cfg && cfg.url && typeof fetch === 'function') {
      await fetch(cfg.url + '/rest/v1/', { headers: { apikey: cfg.anonKey || cfg.key || '' } });
    } else {
      await api.select('profiles', { columns: 'id', limit: 1 });
    }
    return Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  }
  function descargar(nombre, contenido, tipo) {
    var blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function copiarTexto(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto);
    return new Promise(function (res) {
      var ta = document.createElement('textarea'); ta.value = texto; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); res();
    });
  }

  /* ================================================================
     1. SEGURIDAD
     ================================================================ */
  function registrarSeguridad() {
    REG.register({
      id: 'seguridad', title: 'Sistema y Seguridad', icon: 'shield', color: '#e05252',
      badge: async function (api) {
        try { var r = await api.select('account_locks', { columns: 'id', eq: [['status', 'BLOQUEADA']], limit: 200 }); return { count: r.length, level: r.length > 0 ? 'error' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var locks = await api.select('account_locks', { eq: [['status', 'BLOQUEADA']], order: 'locked_at', ascending: false, limit: 100 });
          var attempts = await api.select('login_attempts', { order: 'last_at', ascending: false, limit: 100 });
          var sesiones = await api.select('profiles', { columns: 'id,nombre,email,ultimo_login_at', order: 'ultimo_login_at', ascending: false, limit: 50 });
          var auditoria = await api.select('audit_log', { order: 'created_at', ascending: false, limit: 100 });
          /* FASE 8 (v79): sesiones de personal registradas en el servidor,
             roles actuales y reglas de actividad sospechosa. Todo con las
             fuentes reales que ya existen; lo que falte se marca
             «No conectado», nunca se inventa. */
          var staffSes = null, staffSesErr = null;
          try { staffSes = await api.select('staff_sessions', { order: 'signed_in_at', ascending: false, limit: 50 }); }
          catch (eS) { staffSesErr = eS; }
          var perfilesRol = [];
          try { perfilesRol = await api.select('profiles', { columns: 'id,email,role,barber_id,estado', limit: 100 }); } catch (eR) {}
          var alertasSos = [];
          try {
            if (window.GOATSupportFases && window.GOATSupportFases._test && window.GOATSupportFases._test.reglasSospechosas) {
              alertasSos = window.GOATSupportFases._test.reglasSospechosas(attempts, locks);
            }
          } catch (eA) {}
          var cambiosPermisos = auditoria.filter(function (a) { return /rol|permis|role|staff|desbloque|bloque/i.test(String(a.action || '')); });
          var perfilPorId = {};
          sesiones.forEach(function (p) { perfilPorId[p.id] = p; });
          perfilesRol.forEach(function (p) { if (!perfilPorId[p.id]) perfilPorId[p.id] = p; });
          var sesionesActivas = sesiones.filter(function (p) { return p.ultimo_login_at; });
          var totalIntentos = attempts.reduce(function (n, a) { return n + (a.count || 0); }, 0);
          /* v80: el Estado del sistema (Fase 7) vive como pestaña de
             esta misma sección, que pasa a llamarse «Sistema y
             Seguridad»: un solo lugar para salud y seguridad. */
          el.innerHTML = tabsDe(api)([
              { key: 'seguridad', label: 'Seguridad' },
              { key: 'estado', label: 'Estado del sistema' }
            ], 'seguridad') +
            '<div data-cs-pane="seguridad">' +
            '<div class="cs-metrics">' +
            metrica('Cuentas bloqueadas', locks.length, { cls: locks.length ? 'error' : '' }) +
            metrica('Intentos fallidos', totalIntentos, { cls: totalIntentos ? 'warn' : '' }) +
            metrica('Sesiones recientes', sesionesActivas.length) +
            metrica('Acciones auditadas', auditoria.length) +
            '</div>' +
            panel({ icon: 'lock', title: 'Cuentas bloqueadas', flush: true, body:
              locks.length ? locks.map(function (l) {
                return filaUI({ cls: 'cs-row', lead: 'user-x', leadTone: 'error',
                  title: E(l.email),
                  meta: 'Bloqueada: ' + api.fmtFechaHora(l.locked_at) + ' · Intentos: ' + (l.attempts || 0),
                  body: l.user_agent ? E(l.user_agent) : '',
                  actions: btn('Desbloquear', 'data-unlock="' + E(l.email) + '"', 'primary', 'lock-open') });
              }).join('') : vacio('shield-check', 'No hay cuentas bloqueadas.') }) +
            panel({ icon: 'shield-alert', title: 'Intentos fallidos', flush: true, body:
              '<div class="cs-toolbar"><input type="search" id="cs-att-q" placeholder="Buscar por correo…">' +
              '<label class="cs-toolbar-date"><span>Fecha</span><input type="date" id="cs-att-fecha" aria-label="Filtrar intentos por fecha"></label>' + btn('Filtrar', 'id="cs-att-filtrar"', 'ghost', 'filter') + '</div>' +
              '<div id="cs-att-list">' + tablaIntentos(attempts) + '</div>' }) +
            '<div class="cs-split cs-split-2">' +
            panel({ icon: 'monitor-smartphone', title: 'Sesiones recientes', flush: true, body:
              sesionesActivas.length ? sesionesActivas.map(function (p) {
                return filaUI({ cls: 'cs-row', lead: 'monitor-smartphone', leadTone: 'gray',
                  title: E(p.nombre || p.email || ''),
                  meta: E(p.email) + ' · Último acceso: ' + api.fmtFechaHora(p.ultimo_login_at),
                  actions: btn('Cerrar sesión', 'data-close-session="' + E(p.id) + '"', 'ghost') });
              }).join('') : vacio('monitor-smartphone', 'Sin sesiones recientes registradas.') }) +
            panel({ icon: 'key-round', title: 'Restablecer contraseña', body:
              '<div class="cs-form">' +
              campo('Correo de la cuenta', '<input type="email" id="cs-reset-email" placeholder="correo@ejemplo.com">', { cls: 'full' }) +
              '<div class="cs-form-actions">' + btn('Enviar enlace', 'id="cs-reset-btn"', 'primary', 'send') + '</div>' +
              '<p class="cs-f-hint">Se envía un correo con un enlace para crear una contraseña nueva.</p>' +
              '</div>' }) +
            '</div>' +
            panel({ icon: 'scroll-text', title: 'Auditoría', sub: 'Últimas 100 acciones', flush: true, body:
              '<div class="cs-toolbar"><input type="search" id="cs-aud-q" placeholder="Filtrar por texto…"></div>' +
              '<div id="cs-aud-list">' + tablaAuditoria(auditoria) + '</div>' }) +
            /* ===== FASE 8 (v79): actividad sospechosa, sesiones del
               personal, roles y preparación de 2FA ===== */
            panel({ icon: 'siren', title: 'Actividad sospechosa', sub: 'Reglas aplicadas ahora mismo a los intentos y bloqueos reales', flush: true, body:
              alertasSos.length ? alertasSos.map(function (al) {
                return filaUI({ cls: 'cs-row', lead: 'siren', leadTone: al.nivel === 'error' ? 'error' : 'warn', title: E(al.texto) });
              }).join('') : vacio('shield-check', 'Ninguna regla se activó: sin cuentas con 3+ intentos, sin múltiples IP y sin bloqueos nuevos.') }) +
            (staffSes ? panel({ icon: 'monitor-smartphone', title: 'Sesiones del personal (servidor)', sub: 'Registradas por el propio panel al entrar; «Cerrar sesión» marca la cuenta para re-entrar, no es un cierre instantáneo', flush: true, body:
              staffSes.length ? staffSes.map(function (s) {
                var dueno = perfilPorId[s.user_id];
                return filaUI({ cls: 'cs-row', lead: 'monitor-smartphone', leadTone: 'gray',
                  title: E(dueno ? (dueno.nombre || dueno.email || '') : (s.user_id || '')),
                  meta: 'Entrada: ' + api.fmtFechaHora(s.signed_in_at) + (s.barber_id ? ' · Barbero: ' + E(s.barber_id) : ''),
                  body: s.user_agent ? E(s.user_agent) : '',
                  actions: s.user_id ? btn('Cerrar sesión', 'data-close-session="' + E(s.user_id) + '"', 'ghost') : '' });
              }).join('') : vacio('monitor-smartphone', 'Sin sesiones de personal registradas.') })
            : panel({ icon: 'monitor-smartphone', title: 'Sesiones del personal (servidor)', actions: chip('No conectado', 'nc'), body:
              '<p>La tabla de sesiones del personal no se pudo leer desde el Centro con los permisos actuales.</p>' + (staffSesErr ? detalles(staffSesErr) : '') })) +
            '<div class="cs-split cs-split-2">' +
            panel({ icon: 'key-round', title: 'Roles y permisos', sub: 'Lo que cada cuenta es hoy; los cambios de rol se hacen en Usuarios y quedan en la auditoría', flush: true, body:
              perfilesRol.length ? perfilesRol.map(function (p) {
                return filaUI({ cls: 'cs-row', lead: 'key-round', leadTone: p.role === 'super_admin' ? 'gold' : 'gray',
                  title: E(p.email || p.id),
                  meta: 'Rol: ' + E(p.role || '—') + (p.barber_id ? ' · Barbero: ' + E(p.barber_id) : '') + ' · Estado: ' + E(p.estado || '—') });
              }).join('') : vacio('key-round', 'No se pudieron leer los perfiles.') }) +
            panel({ icon: 'history', title: 'Cambios de permisos (historial)', flush: true, body:
              cambiosPermisos.length ? tablaAuditoria(cambiosPermisos) : vacio('history', 'Sin cambios de roles, permisos ni bloqueos en las últimas 100 acciones auditadas.') }) +
            '</div>' +
            panel({ icon: 'smartphone', title: 'Verificación en dos pasos (2FA) para admins', actions: chip('No conectado', 'nc'), body:
              '<p>Preparación visual: el diseño de esta función queda listo, pero el 2FA <strong>no está activado</strong> en el servidor. Supabase Auth lo soporta; encenderlo cambia el inicio de sesión de todas las cuentas admin (hay que enrolar cada teléfono), así que se activa en una sesión con Ángel, no desde un interruptor. Queda anotado en el documento de pendientes.</p>' }) +
            '</div>' +
            '<div data-cs-pane="estado" hidden><div data-cs-estado></div></div>';
          function tablaIntentos(rows) {
            return rows.length ? rows.map(function (a) {
              return filaUI({ lead: 'shield-alert', leadTone: 'warn',
                title: E(a.email),
                meta: 'Último: ' + api.fmtFechaHora(a.last_at) + (a.last_ip ? ' · IP: ' + E(a.last_ip) : '') + (a.last_device ? ' · ' + E(a.last_device) : '') + (a.blocked_until ? ' · Bloqueado hasta: ' + api.fmtFechaHora(a.blocked_until) : ''),
                actions: chip((a.count || 0) + ' intentos', 'warn') });
            }).join('') : vacio('shield-check', 'Sin intentos fallidos registrados.');
          }
          function tablaAuditoria(rows) {
            return rows.length ? '<div class="cs-timeline">' + rows.map(function (a) {
              return '<div class="cs-tl-item"><span class="cs-tl-dot"></span><div class="cs-tl-main"><strong>' + E(a.action) + '</strong>' +
                '<div class="cs-item-meta">' + E(a.actor_email || '') + ' · ' + api.fmtFechaHora(a.created_at) +
                ((a.target_type || a.target_id) ? ' · ' + E(a.target_type || '') + ' ' + E(a.target_id || '') : '') + '</div></div></div>';
            }).join('') + '</div>' : vacio('scroll-text', 'Sin registros de auditoría.');
          }
          el.querySelectorAll('[data-unlock]').forEach(function (b) {
            b.addEventListener('click', function () {
              conCarga(b, async function () {
                try { await api.rpc('unlock_account', { p_email: b.getAttribute('data-unlock') }); await api.audit('security.unlock', { email: b.getAttribute('data-unlock') }); api.toast('Cuenta desbloqueada ✅', 'success'); api.refreshBadges(); if (api.openSection) api.openSection('seguridad'); }
                catch (e) { api.toast('No se pudo desbloquear.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              });
            });
          });
          el.querySelectorAll('[data-close-session]').forEach(function (b) {
            b.addEventListener('click', function () {
              conCarga(b, async function () {
                try {
                  var r = await api.rpc('close_user_sessions', { p_user_id: b.getAttribute('data-close-session') });
                  var msg = (r && r.message) || 'Se marcó la cuenta para que vuelva a iniciar sesión la próxima vez que abra el panel. No es un cierre instantáneo de la sesión.';
                  api.toast(msg, 'info'); await api.audit('security.close_sessions', { user_id: b.getAttribute('data-close-session'), revoked: false });
                } catch (e) { api.toast('No se pudo cerrar la sesión.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              });
            });
          });
          var filtrarBtn = el.querySelector('#cs-att-filtrar');
          if (filtrarBtn) filtrarBtn.addEventListener('click', async function () {
            var q = el.querySelector('#cs-att-q').value.trim(), fecha = el.querySelector('#cs-att-fecha').value;
            var opts = { order: 'last_at', ascending: false, limit: 100 };
            if (fecha) opts.gte = [['last_at', fecha]];
            var rows = await api.select('login_attempts', opts);
            if (q) rows = rows.filter(function (a) { return normalizarTexto(a.email).indexOf(normalizarTexto(q)) !== -1; });
            el.querySelector('#cs-att-list').innerHTML = tablaIntentos(rows);
          });
          var audQ = el.querySelector('#cs-aud-q');
          if (audQ) audQ.addEventListener('input', function () {
            var q = normalizarTexto(audQ.value);
            var rows = auditoria.filter(function (a) { return normalizarTexto([a.actor_email, a.action, a.target_type, a.target_id].join(' ')).indexOf(q) !== -1; });
            el.querySelector('#cs-aud-list').innerHTML = tablaAuditoria(rows);
          });
          var resetBtn = el.querySelector('#cs-reset-btn');
          if (resetBtn) resetBtn.addEventListener('click', function () {
            conCarga(resetBtn, async function () {
              var email = el.querySelector('#cs-reset-email').value.trim();
              if (!email) { api.toast('Escribe el correo primero.', 'warning'); return; }
              try {
                var res = await api.client().auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
                if (res && res.error) throw res.error;
                api.toast('Enlace enviado a ' + email + ' ✅', 'success'); await api.audit('security.password_reset', { email: email });
              } catch (e) { api.toast('No se pudo enviar el enlace.', 'error'); resetBtn.insertAdjacentHTML('afterend', detalles(e)); }
            });
          });
          /* v80: la pestaña Estado carga el pintor de la Fase 7
             (soporte-fases.js) la primera vez que se abre. */
          var estadoCargado = false;
          wireDe(api)(el, function (key) {
            if (key !== 'estado' || estadoCargado) return;
            estadoCargado = true;
            var hostEstado = el.querySelector('[data-cs-estado]');
            if (hostEstado && window.GOATSupportFases && typeof GOATSupportFases.pintarEstado === 'function') {
              hostEstado.innerHTML = '<p class="cs-loading">Cargando el estado del sistema…</p>';
              GOATSupportFases.pintarEstado(hostEstado, api);
            } else if (hostEstado) {
              hostEstado.innerHTML = errBox(api, new Error('El módulo de estado no cargó.'), 'No se pudo cargar el estado del sistema.');
            }
          });
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la sección de seguridad.'); }
      }
    });
  }

  /* ================================================================
     2. INTERNET
     ================================================================ */
  var internetTimer = null, caidas = [];
  function registrarInternet() {
    REG.register({
      id: 'internet', title: 'Internet', icon: 'wifi', color: '#4da3ff',
      render: function (el, api) {
        if (internetTimer) { clearInterval(internetTimer); internetTimer = null; }
        function pintar() {
          var on = navigator.onLine;
          el.innerHTML =
            '<div class="cs-hero ' + (on ? 'ok' : 'error') + '"><span class="cs-hero-icon">' + ic(on ? 'wifi' : 'wifi-off') + '</span>' +
            '<div class="cs-hero-text"><strong>' + (on ? 'Conectado' : 'Sin conexión') + '</strong>' +
            '<span>' + (on ? 'La conexión a internet de este dispositivo está activa.' : 'Este dispositivo no tiene conexión a internet.') + '</span></div></div>' +
            '<div class="cs-metrics">' +
            metrica('Tipo de conexión', escLocal((navigator.connection && navigator.connection.effectiveType) || 'No disponible')) +
            metrica('Respuesta de la base de datos', '<span id="cs-ping">midiendo…</span>') +
            metrica('Caídas en esta sesión', caidas.length) +
            '</div>' +
            panel({ icon: 'activity', title: 'Caídas en esta sesión', flush: true, body:
              caidas.length ? caidas.map(function (c) {
                return filaUI({ lead: 'wifi-off', leadTone: 'error',
                  title: 'Cayó: ' + api.fmtHora(c.caida),
                  meta: c.regreso ? 'Volvió: ' + api.fmtHora(c.regreso) : 'Aún sin conexión',
                  actions: chip(c.regreso ? 'Recuperada' : 'Sin conexión', c.regreso ? 'ok' : 'error') });
              }).join('') : vacio('activity', 'Sin caídas registradas en esta sesión.') });
        }
        pintar();
        async function medir() { try { var ms = await pingSupabase(api); var n = el.querySelector('#cs-ping'); if (n && el.isConnected) n.textContent = ms + ' ms'; } catch (e) { var n2 = el.querySelector('#cs-ping'); if (n2 && el.isConnected) n2.textContent = 'sin respuesta'; } }
        medir();
        internetTimer = setInterval(function () { if (!el.isConnected) { clearInterval(internetTimer); internetTimer = null; return; } medir(); }, 10000);
        function onOff() { if (!navigator.onLine) caidas.push({ caida: new Date().toISOString(), regreso: null }); else if (caidas.length && !caidas[caidas.length - 1].regreso) caidas[caidas.length - 1].regreso = new Date().toISOString(); if (el.isConnected) pintar(); }
        window.addEventListener('online', onOff); window.addEventListener('offline', onOff);
        if (typeof MutationObserver !== 'undefined') {
          var obs = new MutationObserver(function () { if (!el.isConnected) { window.removeEventListener('online', onOff); window.removeEventListener('offline', onOff); obs.disconnect(); } });
          if (document.body) obs.observe(document.body, { childList: true, subtree: true });
        }
      }
    });
  }

  /* ================================================================
     3. VELOCIDAD
     ================================================================ */
  function registrarVelocidad() {
    REG.register({
      id: 'velocidad', title: 'Velocidad', icon: 'gauge', color: '#b388ff',
      render: async function (el, api) {
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        el.innerHTML =
          panel({ icon: 'gauge', title: 'Prueba de velocidad',
            actions: btn('Probar internet', 'id="cs-speed-btn"', 'primary', 'gauge'),
            body: '<div id="cs-speed-result" class="cs-speed-box"></div>' }) +
          '<div id="cs-speed-hist"><div class="cs-loading">Cargando historial…</div></div>';
        async function historial() {
          try {
            var rows = await api.select('speed_tests', { order: 'created_at', ascending: false, limit: 10 });
            el.querySelector('#cs-speed-hist').innerHTML = panel({ icon: 'history', title: 'Historial', sub: 'Últimas 10 pruebas', flush: true, body:
              rows.length ? '<table class="cs-table"><thead><tr><th>Fecha</th><th>Descarga</th><th>Ping</th><th>Resultado</th></tr></thead><tbody>' +
                rows.map(function (r) {
                  return '<tr><td>' + api.fmtFechaHora(r.created_at) + '</td><td><strong>' + r.descarga_mbps + ' Mbps</strong></td><td>' + (r.latencia_ms || '—') + ' ms</td><td>' + (r.veredicto ? chip(r.veredicto, tonoVel(r.veredicto)) : '—') + '</td></tr>';
                }).join('') + '</tbody></table>' : vacio('gauge', 'Todavía no hay pruebas guardadas.') });
          } catch (e) { el.querySelector('#cs-speed-hist').innerHTML = errBox(api, e, 'No se pudo cargar el historial.'); }
        }
        historial();
        el.querySelector('#cs-speed-btn').addEventListener('click', function (ev) {
          conCarga(ev.currentTarget, async function () {
            var box = el.querySelector('#cs-speed-result'); box.innerHTML = '<span class="cs-spin" aria-hidden="true"></span> Midiendo…';
            try {
              var t0 = performance.now();
              var resp = await fetch('index.html?cs_speed=' + Date.now(), { cache: 'no-store' });
              var blob = await resp.blob();
              var seg = (performance.now() - t0) / 1000;
              var mbps = Math.round((blob.size * 8 / seg / 1e6) * 100) / 100;
              var latencia = await pingSupabase(api);
              var estabilidad = [];
              for (var i = 0; i < 5; i++) estabilidad.push(await pingSupabase(api));
              var veredicto = veredictoVelocidad(mbps, latencia);
              var pct = Math.min(100, mbps / 50 * 100);
              var dispersion = Math.max.apply(null, estabilidad) - Math.min.apply(null, estabilidad);
              box.innerHTML = '<div class="cs-speed">' +
                '<div class="cs-speed-num">' + mbps + ' <span>Mbps</span></div>' +
                chip(veredicto, tonoVel(veredicto)) +
                barra(pct, tonoVel(veredicto)) +
                '<div class="cs-metrics">' + metrica('Ping', latencia + ' ms') + metrica('Estabilidad', dispersion + ' ms') + '</div>' +
                '<p class="cs-speed-note">' + ic('info') + '<span>25 Mbps o más es excelente para el panel. Si sale “Muy lenta”, revisa el wifi antes de culpar a la aplicación.</span></p>' +
                '<p class="cs-item-meta">Mediciones de ping: ' + estabilidad.join(', ') + ' ms</p></div>';
              var fila = { descarga_mbps: mbps, latencia_ms: latencia, estabilidad_ms: estabilidad, veredicto: veredicto, created_by: sesionId(api) };
              try { await api.insert('speed_tests', fila); historial(); }
              catch (e2) { api.queue.add({ tipo: 'speed_test', tabla: 'speed_tests', operacion: 'insert', payload: fila }); api.toast('No se pudo guardar la prueba ahora; quedó en la cola para subirla luego. ⚠️', 'warning'); }
            } catch (e) { box.innerHTML = errBox(api, e, 'La prueba falló. Revisa tu conexión e inténtalo de nuevo.'); }
          });
        });
      }
    });
  }

  /* ================================================================
     4. DIAGNÓSTICO
     ================================================================ */
  function registrarDiagnostico() {
    REG.register({
      id: 'diagnostico', title: 'Diagnóstico', icon: 'stethoscope', color: '#ffd54f',
      render: function (el, api) {
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        var resultados = [];
        var PRUEBAS = [
          { id: 'internet', nombre: 'Internet', explicacion: 'Este dispositivo no tiene conexión a internet.', solucion: null,
            run: async function () { if (!navigator.onLine) throw new Error('navigator.onLine = false'); return 'Conectado'; } },
          { id: 'db', nombre: 'Base de datos', explicacion: 'No se pudo leer ni escribir en la base de datos.', solucion: null,
            run: async function () {
              await api.select('profiles', { columns: 'id', limit: 1 });
              var ins = await api.insert('sync_queue_log', { tipo: 'diagnostico', resultado: 'prueba' });
              var id = ins && ins[0] && ins[0].id;
              // Fase 1: ni la fila de prueba se borra de verdad; va a la
              // Papelera con su motivo (api.remove ya lo prohíbe).
              if (id) await api.softDelete('sync_queue_log', id, 'Era una prueba del sistema');
              return 'Lectura y escritura correctas';
            } },
          { id: 'auth', nombre: 'Sesión (Auth)', explicacion: 'No hay una sesión válida; vuelve a iniciar sesión.', solucion: null,
            run: async function () { var r = await api.client().auth.getSession(); if (r && r.error) throw r.error; if (!r || !r.data || !r.data.session) throw new Error('Sin sesión activa'); return 'Sesión activa'; } },
          { id: 'storage', nombre: 'Archivos (Storage)', explicacion: 'No se pudieron subir archivos. Puede faltar el contenedor “soporte-pruebas” o sus permisos.', solucion: null,
            run: async function () {
              var nombre = 'prueba-' + Date.now() + '.txt';
              var up = await api.client().storage.from('soporte-pruebas').upload(nombre, new Blob(['ok'], { type: 'text/plain' }));
              if (up && up.error) throw up.error;
              await api.client().storage.from('soporte-pruebas').remove([nombre]);
              return 'Subida y borrado correctos';
            } },
          { id: 'realtime', nombre: 'Tiempo real (Realtime)', explicacion: 'El canal en tiempo real no respondió en 6 segundos.', solucion: null,
            run: async function () {
              var client = api.client();
              return await new Promise(function (resolve, reject) {
                var canal = null, listo = false;
                var to = setTimeout(function () { limpiar(); reject(new Error('Tiempo de espera agotado (6 s)')); }, 6000);
                function limpiar() { clearTimeout(to); try { if (canal && client.removeChannel) client.removeChannel(canal); else if (canal && canal.unsubscribe) canal.unsubscribe(); } catch (e) {} }
                try {
                  canal = client.channel('cs-diag-' + Date.now());
                  canal.subscribe(function (status) { if (listo) return; if (status === 'SUBSCRIBED') { listo = true; limpiar(); resolve('Canal conectado'); } });
                } catch (e) { limpiar(); reject(e); }
              });
            } },
          { id: 'push', nombre: 'Notificaciones push', explicacion: 'No se pudo revisar los dispositivos registrados.', solucion: null,
            run: async function () { var rows = await api.select('push_tokens', { columns: 'id', limit: 1 }); if (!rows.length) return { warn: 'Sin dispositivos registrados' }; return rows.length + ' dispositivo(s) registrado(s)'; } },
          { id: 'sw', nombre: 'Service Worker', explicacion: 'La aplicación no tiene su trabajador de fondo activo; eso afecta la instalación y el modo sin conexión.', solucion: 'sw',
            run: async function () { if (!('serviceWorker' in navigator)) throw new Error('Service Worker no soportado'); var reg = await navigator.serviceWorker.getRegistration(); if (!reg) throw new Error('Sin registro de Service Worker'); return 'Registrado'; } },
          { id: 'notif', nombre: 'Permiso de notificaciones', explicacion: 'El navegador no ha dado permiso para mostrar notificaciones en este dispositivo.', solucion: null,
            run: async function () { if (typeof Notification === 'undefined') throw new Error('Notificaciones no soportadas'); if (Notification.permission === 'denied') throw new Error('Permiso denegado'); if (Notification.permission !== 'granted') return { warn: 'Permiso aún no concedido (' + Notification.permission + ')' }; return 'Permiso concedido'; } },
          { id: 'cache', nombre: 'Caché', explicacion: 'No se pudo revisar la caché de la aplicación.', solucion: 'cache',
            run: async function () { if (typeof caches === 'undefined') throw new Error('API de caché no disponible'); var ks = await caches.keys(); return ks.length + ' caché(s)'; } }
        ];
        el.innerHTML = panel({ icon: 'stethoscope', title: 'Diagnóstico completo',
          actions: btn('Copiar reporte', 'id="cs-diag-copy"', 'ghost', 'copy') + btn('Revisar todo', 'id="cs-diag-run"', 'primary', 'stethoscope'),
          body: '<div id="cs-diag-list"></div>' });
        function pintar() {
          var list = el.querySelector('#cs-diag-list');
          if (!resultados.length) { list.innerHTML = vacio('stethoscope', 'Pulsa “Revisar todo” para empezar.'); return; }
          var nOk = resultados.filter(function (r) { return r.estado === 'ok'; }).length;
          var nWarn = resultados.filter(function (r) { return r.estado === 'warn'; }).length;
          var nErr = resultados.filter(function (r) { return r.estado === 'error'; }).length;
          var hechas = nOk + nWarn + nErr;
          var tono = nErr ? 'error' : nWarn ? 'warn' : 'ok';
          var iconos = { ok: ['circle-check', 'ok'], warn: ['triangle-alert', 'warn'], error: ['circle-x', 'error'], run: ['loader-circle', 'spin'] };
          list.innerHTML =
            '<div class="cs-diag-summary">' + barra(PRUEBAS.length ? hechas / PRUEBAS.length * 100 : 0, tono) +
            '<div class="cs-diag-chips">' + chip(hechas + ' de ' + PRUEBAS.length + ' pruebas', '') + chip(nOk + ' bien', 'ok') +
            chip(nWarn + ' con aviso', 'warn') + chip(nErr + ' con error', 'error') + '</div></div>' +
            resultados.map(function (r, i) {
              var par = iconos[r.estado] || iconos.error;
              return filaUI({ cls: 'cs-diag-row', attrs: ' data-prueba="' + r.id + '"', lead: par[0], leadTone: par[1],
                title: E(r.nombre),
                meta: (r.ms != null ? '<span class="cs-mono">' + r.ms + ' ms</span>' : '') + (r.detalle ? (r.ms != null ? ' · ' : '') + E(r.detalle) : ''),
                actions: r.estado === 'error' ? btn(r.solucion === 'cache' ? 'Limpiar caché' : r.solucion === 'sw' ? 'Re-registrar Service Worker' : 'Reintentar', 'data-solucion="' + i + '"', 'ghost') : '',
                after: r.estado === 'error' ? '<p class="cs-item-meta">' + E(r.explicacion || '') + '</p>' + detalles(r.error) : '' });
            }).join('');
          el.querySelectorAll('[data-solucion]').forEach(function (b) {
            b.addEventListener('click', async function () {
              var r = resultados[Number(b.getAttribute('data-solucion'))];
              await conCarga(b, async function () {
                try {
                  if (r.solucion === 'cache' && typeof caches !== 'undefined') { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); api.toast('Caché limpiada ✅', 'success'); }
                  else if (r.solucion === 'sw' && 'serviceWorker' in navigator) { var reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.unregister(); await navigator.serviceWorker.register('sw.js'); api.toast('Service Worker registrado de nuevo ✅', 'success'); }
                } catch (e) { api.toast('La solución falló.', 'error'); }
                await correrUna(r.id);
              });
            });
          });
        }
        async function correrUna(id) {
          var p = PRUEBAS.filter(function (x) { return x.id === id; })[0]; if (!p) return;
          var r = resultados.filter(function (x) { return x.id === id; })[0];
          if (!r) { r = { id: p.id, nombre: p.nombre, explicacion: p.explicacion, solucion: p.solucion }; resultados.push(r); }
          r.estado = 'run'; r.detalle = ''; pintar();
          var t0 = performance.now();
          try { var d = await p.run(); r.ms = Math.round(performance.now() - t0); if (d && typeof d === 'object' && d.warn) { r.estado = 'warn'; r.detalle = d.warn; } else { r.estado = 'ok'; r.detalle = String(d || 'Correcto'); } }
          catch (e) { r.ms = Math.round(performance.now() - t0); r.estado = 'error'; r.error = e; r.detalle = 'Falló la prueba.'; }
          pintar();
        }
        pintar();
        el.querySelector('#cs-diag-run').addEventListener('click', function (ev) {
          conCarga(ev.currentTarget, async function () { resultados = []; for (var i = 0; i < PRUEBAS.length; i++) await correrUna(PRUEBAS[i].id); });
        });
        el.querySelector('#cs-diag-copy').addEventListener('click', async function () {
          if (!resultados.length) { api.toast('Primero corre la revisión.', 'warning'); return; }
          var lineas = ['🩺 Reporte del Centro de Soporte — GOAT Style Salón', 'Fecha: ' + api.fmtFechaHora(new Date().toISOString()), ''];
          resultados.forEach(function (r) { lineas.push((r.estado === 'ok' ? '✓' : r.estado === 'warn' ? '⚠' : '✗') + ' ' + r.nombre + (r.ms != null ? ' (' + r.ms + ' ms)' : '') + (r.detalle ? ' — ' + r.detalle : '') + (r.error ? ' — Error: ' + (r.error.message || r.error) : '')); });
          await copiarTexto(lineas.join('\n'));
          api.toast('Reporte copiado, listo para enviar por WhatsApp ✅', 'success');
        });
      }
    });
  }

  /* ================================================================
     5. SINCRONIZACIÓN
     ================================================================ */
  function registrarSincronizacion() {
    var abierta = false;
    REG.register({
      id: 'sincronizacion', title: 'Sincronización', icon: 'refresh-cw', color: '#4db6ac',
      badge: async function (api) { try { var n = await api.queue.count(); return { count: n, level: n > 0 ? 'warn' : null }; } catch (e) { return { count: 0, level: null }; } },
      render: async function (el, api) {
        abierta = true;
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        async function pintar() {
          if (!el.isConnected && document.body) { /* jsdom: isConnected puede ser false tras innerHTML */ }
          var items = await api.queue.list();
          var hist = [];
          try { hist = await api.select('sync_queue_log', { order: 'created_at', ascending: false, limit: 20 }); } catch (e) {}
          el.innerHTML =
            panel({ icon: 'cloud-upload', title: 'Cola de subida',
              actions: btn('Subir todo ahora', 'id="cs-q-flush"', 'primary', 'cloud-upload'),
              flush: true, body:
              '<div id="cs-q-progress" class="cs-q-progress"></div>' +
              (items.length ? items.map(function (it) {
                return filaUI({ cls: 'cs-q-row', lead: 'file-up', leadTone: 'info',
                  title: E(it.tipo || it.tabla || '—'),
                  meta: api.fmtFechaHora(it.created_at || it.queued_at || Date.now()) + (it.error ? '<br>Error: ' + E(typeof it.error === 'string' ? it.error : (it.error.message || '')) : ''),
                  actions: btn('Reintentar', 'data-q-retry="' + E(it.id) + '"', 'ghost') + btn('Descartar', 'data-q-drop="' + E(it.id) + '"', 'danger-ghost') });
              }).join('') : vacio('cloud-upload', 'La cola está vacía. Todo está subido.')) }) +
            panel({ icon: 'history', title: 'Historial', sub: 'Últimos 20 movimientos', flush: true, body:
              hist.length ? '<table class="cs-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Tabla</th><th>Resultado</th></tr></thead><tbody>' +
                hist.map(function (hh) {
                  return '<tr><td>' + api.fmtFechaHora(hh.created_at) + '</td><td>' + E(hh.tipo || '') + '</td><td>' + E(hh.tabla || '') + '</td><td>' + chip(hh.resultado || '', tonoEstado(hh.resultado)) + (hh.motivo ? '<br><small>' + E(hh.motivo) + '</small>' : '') + '</td></tr>';
                }).join('') + '</tbody></table>' : vacio('history', 'Sin historial todavía.') });
          async function ejecutarItem(it) {
            var op = it.operacion || 'insert';
            if (op === 'insert') await api.insert(it.tabla, it.payload);
            else if (op === 'update') await api.update(it.tabla, it.payload, it.eq || []);
            else if (op === 'remove' || op === 'delete') await api.remove(it.tabla, it.eq || []);
            else if (op === 'rpc') await api.rpc(it.tabla, it.payload);
            else await api.insert(it.tabla, it.payload);
          }
          el.querySelectorAll('[data-q-retry]').forEach(function (b) {
            b.addEventListener('click', function () {
              conCarga(b, async function () {
                var it = (await api.queue.list()).filter(function (x) { return String(x.id) === b.getAttribute('data-q-retry'); })[0];
                if (!it) return;
                try { await ejecutarItem(it); await api.queue.remove(it.id); try { await api.insert('sync_queue_log', { queue_id: String(it.id), tipo: it.tipo || '', tabla: it.tabla || '', resultado: 'subido' }); } catch (e) {} api.toast('Elemento subido ✅', 'success'); }
                catch (e) { try { await api.insert('sync_queue_log', { queue_id: String(it.id), tipo: it.tipo || '', tabla: it.tabla || '', resultado: 'fallido', motivo: e.message || String(e) }); } catch (e2) {} api.toast('Ese elemento volvió a fallar.', 'error'); }
                pintar();
              });
            });
          });
          el.querySelectorAll('[data-q-drop]').forEach(function (b) {
            b.addEventListener('click', async function () {
              var ok = await api.confirm({ title: 'Descartar elemento', body: 'Este elemento pendiente se eliminará de la cola y NO se subirá. ¿Seguro?', confirmText: 'Descartar', danger: true });
              if (!ok) return;
              var it = (await api.queue.list()).filter(function (x) { return String(x.id) === b.getAttribute('data-q-drop'); })[0];
              await api.queue.remove(b.getAttribute('data-q-drop'));
              try { await api.insert('sync_queue_log', { queue_id: b.getAttribute('data-q-drop'), tipo: (it && it.tipo) || '', tabla: (it && it.tabla) || '', resultado: 'descartado' }); } catch (e) {}
              api.toast('Elemento descartado.', 'info'); pintar();
            });
          });
          var flushBtn = el.querySelector('#cs-q-flush');
          if (flushBtn) flushBtn.addEventListener('click', function () {
            conCarga(flushBtn, async function () {
              var antes = await api.queue.count();
              var prog = el.querySelector('#cs-q-progress');
              try { await api.queue.flush(function (p, totalArg) { var done, total; if (p && typeof p === 'object') { done = (p.subidos || 0) + (p.fallidos || 0) + (p.descartados || 0); total = p.total; } else { done = p; total = totalArg; } if (prog) prog.innerHTML = barra(total ? done / total * 100 : 100, 'ok') + '<small>Subiendo ' + done + ' de ' + total + '…</small>'; }); }
              catch (e) { api.toast('La subida se interrumpió.', 'error'); }
              var despues = await api.queue.count();
              if (prog) prog.innerHTML = chip('Subidos: ' + (antes - despues), 'ok') + chip('Fallidos: ' + despues, despues ? 'error' : '');
              api.refreshBadges(); pintar();
            });
          });
        }
        await pintar();
        if (api.queue && typeof api.queue.onChange === 'function') {
          try { api.queue.onChange(function () { if (abierta && el.isConnected) pintar(); }); } catch (e) {}
        }
      }
    });
  }

  /* ============ Envío push de la sección Notificaciones ============ */
  // (Los memos NO usan nada de esto: son registro interno del cliente.)
  async function pushNtf(api, nid) {
    // OJO: api.client() es asíncrono — hay que esperarlo con await. Sin el
    // await, .functions cae sobre la promesa y el envío NUNCA ocurre (bug
    // corregido: los avisos salían en la campana pero el push no sonaba).
    // Devuelve el resultado REAL de la función ({sent, note}) o null si la
    // invocación falló: send-push responde 200 aunque no haya dispositivos
    // ({sent:0, note:'Sin dispositivos registrados para este aviso.'}), así
    // que «la llamada no reventó» NO significa «el aviso llegó». Quien envía
    // usa este resultado para anotar el historial y avisar al usuario.
    try {
      var c = await api.client();
      if (c && c.functions && typeof c.functions.invoke === 'function') {
        var r = await c.functions.invoke('send-push', { body: { mode: 'send', notificationId: nid } });
        if (r && !r.error && r.data) {
          return {
            sent: typeof r.data.sent === 'number' ? r.data.sent : 0,
            note: r.data.note || (r.data.skipped === 'preference' ? 'Omitido por las preferencias del destinatario.' : null)
          };
        }
      }
    } catch (e) {}
    return null;
  }
  // Aviso a clientes por su código de cita: la RPC send_mass_notification
  // busca en la base de datos el código de cita de cada cliente y guarda el
  // aviso con ese código, que es la única llave que la app y el teléfono del
  // cliente reconocen como suya (antes el aviso se guardaba solo con el id
  // de la ficha y no le llegaba a ese cliente). Después se buscan los avisos
  // recién creados para disparar el push de cada uno, como con el personal.
  async function enviarAClientes(api, titulo, cuerpo, ids) {
    if (!ids.length) return { enviados: 0, nota: null };
    var desde = new Date(Date.now() - 5000).toISOString();
    var res = await api.rpc('send_mass_notification', { p_title: titulo, p_body: cuerpo, p_audience: 'client', p_client_ids: ids, p_barber_ids: [] });
    var n = (res && res.inserted) ? res.inserted : 0;
    var saltados = (res && res.skipped) ? res.skipped : 0;
    var enviados = 0, nota = null;
    if (n > 0) {
      var filas = await api.select('notifications', { columns: 'id', eq: [['audience', 'client'], ['type', 'masiva'], ['title', titulo]], gte: [['created_at', desde]], order: 'created_at', ascending: false, limit: n });
      for (var i = 0; i < filas.length; i++) {
        var rp = await pushNtf(api, filas[i].id);
        if (rp) { enviados += rp.sent; if (!nota && rp.note) nota = rp.note; }
      }
    }
    if (saltados > 0 && api.toast) api.toast('⚠️ ' + saltados + ' cliente(s) sin ninguna cita registrada no pueden recibir avisos en la app: sin código de cita no hay cómo identificar su teléfono.', 'warning');
    return { enviados: enviados, nota: nota };
  }
  async function enviarPushMasivo(api, titulo, cuerpo, audiencia, persona) {
    // audiencia: 'barberos' | 'clientes' | 'todos' | 'persona' | 'app'
    // persona: {tipo:'barber'|'client'|'profile', id, nombre}
    // Devuelve {enviados, nota}: cuántos dispositivos recibieron el push de
    // verdad (la suma de los «sent» que reporta send-push) y la nota de la
    // función cuando alguien se quedó sin recibirlo. El historial y los
    // avisos al usuario se escriben con ESTE resultado, no con que la
    // llamada «no reventara» (send-push responde 200 con sent:0 cuando no
    // hay dispositivos, y el panel anotaba «enviado» igual).
    if (audiencia === 'todos' || audiencia === 'app') {
      // TODOS = TODA LA APP (regla del dueño, 2026-12-16): un solo aviso de
      // audiencia 'app' y una sola invocación — send-push lo resuelve
      // contra TODOS los tokens registrados en push_tokens, tenga o no
      // tenga cita quien instaló la app. El camino viejo («todos» = filas
      // del personal una por barbero + filas por cliente con cita) dejaba
      // fuera a quien nunca ha reservado y a los barberos no les llegaba
      // nada: sus filas se resuelven por el barber_id del token y los
      // tokens casi nunca lo traen. «Todos» y «Toda la app» son el mismo
      // envío; el formulario ya ofrece una sola opción para esto.
      var idApp = uid('nt');
      await api.insert('notifications', { id: idApp, audience: 'app', type: 'masiva', title: titulo, body: cuerpo });
      var rApp = await pushNtf(api, idApp);
      return { enviados: rApp ? rApp.sent : 0, nota: rApp ? rApp.note : 'No se pudo contactar la función de envío.' };
    }
    var total = { enviados: 0, nota: null };
    function sumar(r) { if (r) { total.enviados += r.sent; if (!total.nota && r.note) total.nota = r.note; } }
    if (audiencia === 'barberos') {
      var resM = await api.rpc('send_mass_notification', { p_title: titulo, p_body: cuerpo, p_audience: 'staff', p_client_ids: [], p_barber_ids: [] });
      // La RPC crea los avisos del personal pero no devuelve sus ids: se
      // buscan los recién creados para disparar el push de cada uno.
      var nEsp = (resM && resM.inserted) ? resM.inserted : 0;
      if (nEsp > 0) {
        var desde = new Date(Date.now() - 3 * 60 * 1000).toISOString();
        var filasStaff = await api.select('notifications', { columns: 'id', eq: [['audience', 'staff'], ['type', 'masiva'], ['title', titulo]], gte: [['created_at', desde]], order: 'created_at', ascending: false, limit: nEsp });
        for (var s = 0; s < filasStaff.length; s++) sumar(await pushNtf(api, filasStaff[s].id));
      }
    }
    if (audiencia === 'clientes') {
      var clientes = await api.select('clients', { columns: 'id', limit: 1000 });
      var rCli = await enviarAClientes(api, titulo, cuerpo, clientes.map(function (c) { return c.id; }));
      total.enviados += rCli.enviados; if (!total.nota && rCli.nota) total.nota = rCli.nota;
    }
    if (audiencia === 'persona' && persona) {
      if (persona.tipo === 'barber') {
        var id2 = uid('nt');
        await api.insert('notifications', { id: id2, audience: 'staff', barber_id: persona.id, type: 'masiva', title: titulo, body: cuerpo });
        sumar(await pushNtf(api, id2));
      } else {
        var rPer = await enviarAClientes(api, titulo, cuerpo, [persona.id]);
        total.enviados += rPer.enviados; if (!total.nota && rPer.nota) total.nota = rPer.nota;
      }
    }
    return total;
  }

  /* ================================================================
     6. MEMOS — REGISTRO INTERNO DEL CLIENTE (decisión de Ángel,
     2026-12-16). Los memos NO se envían a nadie: son el expediente de
     lo que pasa con cada cliente (avisos que se le dieron, mal uso de
     la app, pagos, deudas, atrasos, cancelaciones, no-shows). No hay
     «Enviar a», ni casilla de push, ni botón Enviar, ni lecturas: un
     memo se GUARDA y queda en el expediente. Nada de esta sección crea
     filas en notifications ni llama a send-push.
     Seguridad: support_memos solo tiene política para super_admin
     (is_super_admin()); los clientes no tienen ninguna política y no
     pueden leer ni un memo.
     ================================================================ */
  function registrarMemos() {
    REG.register({
      id: 'memos', title: 'Memos', icon: 'notebook-pen', color: '#d4af37',
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var profiles = await api.select('profiles', { columns: 'id,nombre,email,role,barber_id', limit: 200 });
          var clientes = await api.select('clients', { columns: 'id,name,phone,email', limit: 500 });
          var editando = null;
          var clienteSel = null;   // cliente escogido en el formulario
          var histCliente = '';    // cliente abierto en el historial
          var autorDe = function (m) {
            var p = profiles.filter(function (x) { return String(x.id) === String(m.created_by || ''); })[0];
            return p ? (p.nombre || p.email || 'Soporte') : 'Soporte';
          };
          var nombreCliente = function (m) {
            var c = clientes.filter(function (x) { return String(x.id) === String(m.client_id || ''); })[0];
            return c ? c.name : (m.destinatario_nombre || 'Sin cliente asignado');
          };
          var dinero = function (v) { return v == null || v === '' ? null : '$' + Number(v).toFixed(2); };
          var fechaDe = function (m) { return m.fecha_hecho || (m.created_at ? String(m.created_at).slice(0, 10) : ''); };
          function filaMemo(m, conHistorial) {
            var partes = [];
            var montoTxt = dinero(m.monto);
            if (montoTxt) partes.push('Monto: ' + montoTxt);
            if ((m.estado_pago === 'Debe' || m.estado_pago === 'Pago parcial') && m.monto_debe != null) partes.push('Debe: ' + dinero(m.monto_debe));
            if (m.appointment_code) partes.push('Cita ' + m.appointment_code);
            return filaUI({ cls: 'cs-memo-row', lead: 'notebook-pen', leadTone: m.tipo_registro ? tonoTipoMemo(m.tipo_registro) : '',
              title: E(nombreCliente(m)) + ' ' + (m.tipo_registro ? chip(m.tipo_registro, tonoTipoMemo(m.tipo_registro)) : chip('Registro anterior', '')) + ' ' + (m.estado_pago ? chip(m.estado_pago, tonoPagoMemo(m.estado_pago)) : '') + (m.estado === 'archivado' ? ' ' + chip('Archivado', '') : ''),
              meta: E(fechaDe(m)) + ' · Escrito por ' + E(autorDe(m)) + ' · ' + api.fmtFechaHora(m.created_at),
              body: E(m.mensaje || m.titulo || '') + (partes.length ? '<div class="cs-tags">' + partes.map(function (t) { return '<span class="cs-tag">' + E(t) + '</span>'; }).join(' ') + '</div>' : ''),
              actions: (conHistorial && m.client_id ? btn('Historial', 'data-memo-hist="' + E(m.client_id) + '"', 'ghost', 'history') : '') +
                btn('Editar', 'data-memo-edit="' + E(m.id) + '"', 'ghost', 'pencil') +
                (m.estado !== 'archivado' ? btn('Archivar', 'data-memo-arch="' + E(m.id) + '"', 'ghost', 'archive') : '') +
                btn('Eliminar', 'data-memo-del="' + E(m.id) + '"', 'danger-ghost', 'trash-2') });
          }
          var memosCache = [];
          async function pintarLista() {
            memosCache = (await api.select('support_memos', { order: 'created_at', ascending: false, limit: 200 }))
              .filter(function (m) { return !m.deleted_at; });
            var count = el.querySelector('#cs-memo-count');
            if (count) count.textContent = memosCache.length + (memosCache.length === 1 ? ' memo' : ' memos');
            var box = el.querySelector('#cs-memo-list');
            box.innerHTML = memosCache.length ? memosCache.map(function (m) { return filaMemo(m, true); }).join('') : vacio('notebook-pen', 'No hay memos todavía.');
            function buscarMemo(id) { return memosCache.filter(function (x) { return String(x.id) === String(id); })[0]; }
            box.querySelectorAll('[data-memo-edit]').forEach(function (b) { b.addEventListener('click', function () { var m = buscarMemo(b.getAttribute('data-memo-edit')); if (m) rellenar(m); }); });
            box.querySelectorAll('[data-memo-hist]').forEach(function (b) { b.addEventListener('click', function () { histCliente = b.getAttribute('data-memo-hist'); var sel = el.querySelector('#cs-memo-hist-cliente'); if (sel) sel.value = histCliente; pintarHistorial(); var h = el.querySelector('#cs-memo-hist'); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
            box.querySelectorAll('[data-memo-arch]').forEach(function (b) { b.addEventListener('click', async function () { await conCarga(b, async function () { await api.update('support_memos', { estado: 'archivado', updated_at: new Date().toISOString() }, [['id', b.getAttribute('data-memo-arch')]]); api.toast('Memo archivado.', 'info'); pintarLista(); }); }); });
            box.querySelectorAll('[data-memo-del]').forEach(function (b) { b.addEventListener('click', async function () {
              var id = b.getAttribute('data-memo-del');
              var motivo = await api.softDeleteReason({ title: 'Enviar memo a la papelera', confirmText: 'Enviar a la papelera' });
              if (!motivo) return;
              await conCarga(b, async function () {
                try {
                  await api.softDelete('support_memos', id, motivo);
                  await api.audit('trash.soft_delete', { tabla: 'support_memos', id: id, motivo: motivo });
                  api.toast('Memo enviado a la papelera. Puedes restaurarlo en la sección Papelera.', 'info');
                  pintarLista();
                } catch (e) { api.toast('No se pudo enviar el memo a la papelera.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              });
            }); });
            pintarHistorial();
          }
          function pintarHistorial() {
            var box = el.querySelector('#cs-memo-hist');
            if (!box) return;
            if (!histCliente) { box.innerHTML = vacio('history', 'Escoge un cliente para ver su historial de memos.'); return; }
            var c = clientes.filter(function (x) { return String(x.id) === String(histCliente); })[0];
            var suyos = memosCache.filter(function (m) { return String(m.client_id || '') === String(histCliente); })
              .sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
            var r = resumenClienteMemos(suyos);
            box.innerHTML =
              '<div class="cs-metrics">' +
              metrica('Cliente', E(c ? c.name : histCliente)) +
              metrica('Debe en total', r.debe ? '$' + r.debe.toFixed(2) : '$0.00', { cls: r.debe ? 'error' : '' }) +
              metrica('Atrasos', r.atrasos) +
              metrica('Cancelaciones', r.cancelaciones) +
              metrica('No se presentó', r.noShow) +
              '</div>' +
              (suyos.length ? suyos.map(function (m) { return filaMemo(m, false); }).join('') : vacio('notebook-pen', 'Este cliente no tiene memos todavía.'));
          }
          function hoyLocal() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
          function pintarResultadosCliente(q) {
            var box = el.querySelector('#cs-memo-cliente-resultados');
            if (!box) return;
            var nq = normalizarTexto(q || '');
            if (!nq) { box.innerHTML = ''; return; }
            var hallados = clientes.filter(function (c) {
              return normalizarTexto(c.name || '').indexOf(nq) !== -1 || normalizarTexto(c.phone || '').indexOf(nq) !== -1 || normalizarTexto(c.email || '').indexOf(nq) !== -1;
            }).slice(0, 8);
            box.innerHTML = hallados.length ? hallados.map(function (c) {
              return '<button type="button" class="cs-cliente-op" data-cliente-pick="' + E(c.id) + '">👤 ' + E(c.name) + ' <small>' + E(c.phone || c.email || '') + '</small></button>';
            }).join('') : '<p><small>Sin clientes con ese dato. Revisa el nombre, el teléfono o el correo.</small></p>';
            box.querySelectorAll('[data-cliente-pick]').forEach(function (b) { b.addEventListener('click', function () {
              var c = clientes.filter(function (x) { return String(x.id) === String(b.getAttribute('data-cliente-pick')); })[0];
              if (!c) return;
              clienteSel = c;
              el.querySelector('#cs-memo-cliente').value = c.name;
              box.innerHTML = '<p><small>Cliente: <strong>' + E(c.name) + '</strong> ✔</small></p>';
            }); });
          }
          function toggleDebe() {
            var ep = el.querySelector('#cs-memo-estado-pago').value;
            el.querySelector('#cs-memo-debe-wrap').style.display = (ep === 'Debe' || ep === 'Pago parcial') ? '' : 'none';
          }
          function rellenar(m) {
            editando = m.id;
            clienteSel = clientes.filter(function (x) { return String(x.id) === String(m.client_id || ''); })[0] || null;
            el.querySelector('#cs-memo-cliente').value = clienteSel ? clienteSel.name : '';
            el.querySelector('#cs-memo-cliente-resultados').innerHTML = clienteSel ? '<p><small>Cliente: <strong>' + E(clienteSel.name) + '</strong> ✔</small></p>' : '';
            el.querySelector('#cs-memo-tipo-registro').value = m.tipo_registro || 'Otro';
            el.querySelector('#cs-memo-estado-pago').value = m.estado_pago || 'No aplica';
            el.querySelector('#cs-memo-monto').value = m.monto != null ? m.monto : '';
            el.querySelector('#cs-memo-debe').value = m.monto_debe != null ? m.monto_debe : '';
            el.querySelector('#cs-memo-cita').value = m.appointment_code || '';
            el.querySelector('#cs-memo-fecha').value = m.fecha_hecho || hoyLocal();
            el.querySelector('#cs-memo-nota').value = m.mensaje || '';
            el.querySelector('#cs-memo-form-title').textContent = 'Editando memo';
            el.querySelector('#cs-memo-guardar').textContent = 'Guardar cambios';
            toggleDebe();
            window.scrollTo(0, 0);
          }
          function limpiarForm() {
            editando = null; clienteSel = null;
            ['#cs-memo-cliente', '#cs-memo-monto', '#cs-memo-debe', '#cs-memo-cita', '#cs-memo-nota'].forEach(function (s) { var n = el.querySelector(s); if (n) n.value = ''; });
            el.querySelector('#cs-memo-cliente-resultados').innerHTML = '';
            el.querySelector('#cs-memo-tipo-registro').value = 'Aviso al cliente';
            el.querySelector('#cs-memo-estado-pago').value = 'No aplica';
            el.querySelector('#cs-memo-fecha').value = hoyLocal();
            el.querySelector('#cs-memo-form-title').textContent = 'Nuevo memo';
            el.querySelector('#cs-memo-guardar').textContent = 'Guardar memo';
            toggleDebe();
          }
          el.innerHTML = '<div class="cs-split">' +
            panel({ icon: 'square-pen', title: 'Nuevo memo', titleId: 'cs-memo-form-title', body:
              '<p class="cs-memo-note">Registro interno del cliente: <strong>no se le envía a nadie</strong>. Queda en su expediente del panel.</p>' +
              '<div class="cs-form">' +
              campo('Cliente *', '<input id="cs-memo-cliente" placeholder="Busca por nombre, teléfono o correo…" autocomplete="off"><div id="cs-memo-cliente-resultados"></div>', { cls: 'full' }) +
              campo('Tipo', '<select id="cs-memo-tipo-registro">' + TIPOS_MEMO.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('') + '</select>') +
              campo('Estado de pago', '<select id="cs-memo-estado-pago">' + ESTADOS_PAGO_MEMO.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('') + '</select>') +
              campo('Monto ($)', '<input id="cs-memo-monto" type="number" min="0" step="0.01" placeholder="0.00">') +
              campo('Cuánto debe ($)', '<input id="cs-memo-debe" type="number" min="0" step="0.01" placeholder="0.00">', { id: 'cs-memo-debe-wrap', hidden: true }) +
              campo('Cita relacionada (opcional)', '<input id="cs-memo-cita" placeholder="GS-000000" maxlength="12">') +
              campo('Fecha del hecho', '<input id="cs-memo-fecha" type="date">') +
              campo('Nota', '<textarea id="cs-memo-nota" rows="4" placeholder="Qué pasó con este cliente…"></textarea>', { cls: 'full' }) +
              '<div class="cs-form-actions">' + btn('Guardar memo', 'id="cs-memo-guardar"', 'primary', 'save') + btn('Limpiar', 'id="cs-memo-limpiar"', 'ghost', 'eraser') + '</div>' +
              '</div>' }) +
            panel({ icon: 'notebook-pen', title: 'Memos', actions: '<span id="cs-memo-count" class="cs-panel-count"></span>', flush: true, body: '<div id="cs-memo-list"></div>' }) +
            '</div>' +
            panel({ icon: 'history', title: 'Historial por cliente', body:
              campo('Cliente', '<select id="cs-memo-hist-cliente"><option value="">— Escoge un cliente —</option>' + clientes.map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + '</option>'; }).join('') + '</select>', { cls: 'full' }) +
              '<div id="cs-memo-hist"></div>' }) +
            '<div id="cs-memo-buscar"></div>';
          el.querySelector('#cs-memo-fecha').value = hoyLocal();
          el.querySelector('#cs-memo-cliente').addEventListener('input', function (ev) { clienteSel = null; pintarResultadosCliente(ev.target.value); });
          el.querySelector('#cs-memo-estado-pago').addEventListener('change', toggleDebe);
          el.querySelector('#cs-memo-limpiar').addEventListener('click', limpiarForm);
          el.querySelector('#cs-memo-hist-cliente').addEventListener('change', function (ev) { histCliente = ev.target.value; pintarHistorial(); });
          el.querySelector('#cs-memo-guardar').addEventListener('click', async function (ev) {
            var btnEl = ev.currentTarget;
            await conCarga(btnEl, async function () {
              if (!clienteSel) { api.toast('Escoge el cliente del memo (es obligatorio).', 'warning'); return; }
              var nota = el.querySelector('#cs-memo-nota').value.trim();
              if (!nota) { api.toast('Escribe la nota del memo.', 'warning'); return; }
              var tipo = el.querySelector('#cs-memo-tipo-registro').value;
              var estadoPago = el.querySelector('#cs-memo-estado-pago').value;
              var montoTxt = el.querySelector('#cs-memo-monto').value.trim();
              var debeTxt = el.querySelector('#cs-memo-debe').value.trim();
              var conDeuda = estadoPago === 'Debe' || estadoPago === 'Pago parcial';
              var fila = {
                titulo: tipo + ' — ' + clienteSel.name,
                mensaje: nota,
                client_id: clienteSel.id,
                tipo_registro: tipo,
                estado_pago: estadoPago,
                monto: montoTxt === '' ? null : Number(montoTxt),
                monto_debe: conDeuda ? (debeTxt === '' ? (montoTxt === '' ? null : Number(montoTxt)) : Number(debeTxt)) : null,
                appointment_code: el.querySelector('#cs-memo-cita').value.trim().toUpperCase() || null,
                fecha_hecho: el.querySelector('#cs-memo-fecha').value || hoyLocal(),
                updated_at: new Date().toISOString()
              };
              var id;
              if (editando) { id = editando; await api.update('support_memos', fila, [['id', editando]]); }
              else {
                fila.estado = 'registrado';
                fila.created_by = sesionId(api);
                var creada = await api.insert('support_memos', fila);
                id = creada && creada[0] ? creada[0].id : null;
              }
              await api.audit(editando ? 'memo.update' : 'memo.save', { id: id, cliente: clienteSel.id, tipo: tipo });
              api.toast('Memo guardado en el expediente ✅', 'success');
              limpiarForm();
              pintarLista();
            }).catch(function (e) { api.toast('No se pudo guardar el memo.', 'error'); });
          });
          await pintarLista();
          // El buscador vive dentro de esta misma sección, con la lista ya
          // cargada y los nombres de cliente resueltos.
          var memosBuscador = (await api.select('support_memos', { order: 'created_at', ascending: false, limit: 500 }))
            .filter(function (m) { return !m.deleted_at; });
          memosBuscador.forEach(function (m) { m._cliente = nombreCliente(m); });
          montarBuscadorMemos(el.querySelector('#cs-memo-buscar'), api, memosBuscador);
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la sección de memos.'); }
      }
    });
  }

  /* ================================================================
     7. BUSCAR MEMOS — vive DENTRO de la sección Memos.
     Filtros del registro del cliente: Cliente, Tipo y Estado de pago,
     más «Solo los que deben» (reemplazan los viejos filtros «Para»).
     Se conservan los ids cs-bm-* y la exportación CSV/PDF.
     ================================================================ */
  function montarBuscadorMemos(contenedor, api, memos) {
    var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
    var q0 = ''; try { q0 = api.takeSectionQuery('memos') || api.takeSectionQuery('buscar-memos') || ''; } catch (e) {}
    contenedor.innerHTML =
      panel({ icon: 'search', title: 'Buscar memos', flush: true,
        actions: btn('Limpiar', 'id="cs-bm-limpiar"', 'ghost', 'eraser') + btn('CSV', 'id="cs-bm-csv"', 'ghost', 'file-text') + btn('PDF', 'id="cs-bm-pdf"', 'ghost', 'file-down'),
        body:
        '<div class="cs-toolbar">' +
        '<div class="cs-field-search">' + ic('search') + '<input type="search" id="cs-bm-texto" placeholder="Buscar por texto (sin importar acentos)…" value="' + E(q0) + '"></div>' +
        '<span id="cs-bm-count" class="cs-panel-count"></span>' +
        '</div>' +
        '<div class="cs-panel-body">' +
        '<details class="cs-details" open><summary>Filtros</summary><div class="cs-form-4">' +
        campo('Fecha exacta', '<input type="date" id="cs-bm-fecha">') +
        campo('Desde', '<input type="date" id="cs-bm-desde">') +
        campo('Hasta', '<input type="date" id="cs-bm-hasta">') +
        campo('Año', '<input type="number" id="cs-bm-anio" placeholder="2026">') +
        campo('Día', '<select id="cs-bm-dia"><option value="">Cualquiera</option><option value="0">Domingo</option><option value="1">Lunes</option><option value="2">Martes</option><option value="3">Miércoles</option><option value="4">Jueves</option><option value="5">Viernes</option><option value="6">Sábado</option></select>') +
        campo('Mes', '<select id="cs-bm-mes"><option value="">Cualquiera</option>' + ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map(function (mn, i) { return '<option value="' + (i + 1) + '">' + mn + '</option>'; }).join('') + '</select>') +
        campo('Cliente', '<input id="cs-bm-cliente" placeholder="Nombre del cliente">') +
        campo('Tipo', '<select id="cs-bm-tipo-registro"><option value="">Todos</option>' + TIPOS_MEMO.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('') + '</select>') +
        campo('Estado de pago', '<select id="cs-bm-estado-pago"><option value="">Todos</option>' + ESTADOS_PAGO_MEMO.map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('') + '</select>') +
        campo('Solo los que deben', '<input type="checkbox" id="cs-bm-solo-deben">') +
        campo('Orden', '<select id="cs-bm-orden"><option value="reciente">Más reciente</option><option value="antiguo">Más antiguo</option></select>') +
        campo('Etiqueta', '<input id="cs-bm-etiqueta" placeholder="Etiqueta (ej.: pagos)">', { cls: 'full' }) +
        '</div></details>' +
        '</div>' +
        '<div id="cs-bm-list"></div>' });
          var ultimos = [];
          function filtros() {
            return { texto: contenedor.querySelector('#cs-bm-texto').value.trim(), fechaExacta: contenedor.querySelector('#cs-bm-fecha').value || undefined,
              desde: contenedor.querySelector('#cs-bm-desde').value || undefined, hasta: contenedor.querySelector('#cs-bm-hasta').value || undefined,
              diaSemana: contenedor.querySelector('#cs-bm-dia').value, mes: contenedor.querySelector('#cs-bm-mes').value,
              anio: contenedor.querySelector('#cs-bm-anio').value || undefined,
              clienteTexto: contenedor.querySelector('#cs-bm-cliente').value.trim() || undefined,
              tipoRegistro: contenedor.querySelector('#cs-bm-tipo-registro').value || undefined,
              estadoPago: contenedor.querySelector('#cs-bm-estado-pago').value || undefined,
              soloDeben: contenedor.querySelector('#cs-bm-solo-deben').checked,
              etiqueta: contenedor.querySelector('#cs-bm-etiqueta').value.trim() || undefined };
          }
          function pintar() {
            var f = filtros();
            ultimos = ordenarMemos(filtrarMemos(memos, f), contenedor.querySelector('#cs-bm-orden').value);
            contenedor.querySelector('#cs-bm-count').textContent = ultimos.length + ' resultado' + (ultimos.length === 1 ? '' : 's');
            contenedor.querySelector('#cs-bm-list').innerHTML = ultimos.length ? ultimos.map(function (m) {
              var tit = resaltar(m._cliente || '', f.texto); var msg = resaltar(m.mensaje, f.texto);
              var partes = [];
              if (m.monto != null) partes.push('Monto: $' + Number(m.monto).toFixed(2));
              if ((m.estado_pago === 'Debe' || m.estado_pago === 'Pago parcial') && m.monto_debe != null) partes.push('Debe: $' + Number(m.monto_debe).toFixed(2));
              if (m.appointment_code) partes.push('Cita ' + m.appointment_code);
              return filaUI({ cls: 'cs-bm-row', lead: 'notebook-pen', leadTone: m.tipo_registro ? tonoTipoMemo(m.tipo_registro) : 'gray',
                title: (tit || E(m._cliente || 'Sin cliente asignado')) + ' ' + (m.tipo_registro ? chip(m.tipo_registro, tonoTipoMemo(m.tipo_registro)) : chip('Registro anterior', '')) + ' ' + (m.estado_pago ? chip(m.estado_pago, tonoPagoMemo(m.estado_pago)) : ''),
                meta: (m.fecha_hecho || (m.created_at ? String(m.created_at).slice(0, 10) : '')) + ' · ' + api.fmtFechaHora(m.created_at),
                body: (msg || E(m.mensaje || '')) + (partes.length ? '<div class="cs-tags">' + partes.map(function (t) { return '<span class="cs-tag">' + E(t) + '</span>'; }).join(' ') + '</div>' : '') });
            }).join('') : vacio('search', 'No se encontraron memos con esos filtros.');
          }
          ['#cs-bm-texto','#cs-bm-fecha','#cs-bm-desde','#cs-bm-hasta','#cs-bm-dia','#cs-bm-mes','#cs-bm-anio','#cs-bm-cliente','#cs-bm-tipo-registro','#cs-bm-estado-pago','#cs-bm-solo-deben','#cs-bm-orden','#cs-bm-etiqueta'].forEach(function (sel) {
            var n = contenedor.querySelector(sel); if (n) { n.addEventListener('input', pintar); n.addEventListener('change', pintar); }
          });
          contenedor.querySelector('#cs-bm-limpiar').addEventListener('click', function () {
            contenedor.querySelectorAll('input').forEach(function (i) { i.value = ''; i.checked = false; });
            contenedor.querySelectorAll('select').forEach(function (s) { s.value = s.id === 'cs-bm-orden' ? 'reciente' : ''; });
            pintar();
          });
          contenedor.querySelector('#cs-bm-csv').addEventListener('click', function () {
            var csv = 'cliente,tipo,estado_pago,monto,debe,cita,fecha_hecho,nota,creado\n' + ultimos.map(function (m) {
              return [m._cliente || '', m.tipo_registro || '', m.estado_pago || '', m.monto == null ? '' : m.monto, m.monto_debe == null ? '' : m.monto_debe, m.appointment_code || '', m.fecha_hecho || '', m.mensaje || '', m.created_at].map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
            }).join('\n');
            descargar('memos.csv', '﻿' + csv, 'text/csv;charset=utf-8'); api.toast('CSV descargado ✅', 'success');
          });
          contenedor.querySelector('#cs-bm-pdf').addEventListener('click', function () {
            var w = window.open('', '_blank');
            if (!w) { api.toast('El navegador bloqueó la ventana del PDF.', 'warning'); return; }
            w.document.write('<html><head><title>Memos — GOAT Style Salón</title></head><body><h1>Memos (registro interno de clientes)</h1>' + ultimos.map(function (m) { return '<h3>' + E(m._cliente || 'Sin cliente asignado') + ' — ' + E(m.tipo_registro || 'Registro anterior') + '</h3><p>' + E(m.mensaje || '') + '</p><p><small>' + E(m.estado_pago || '') + (m.monto != null ? ' · Monto $' + Number(m.monto).toFixed(2) : '') + (m.monto_debe != null ? ' · Debe $' + Number(m.monto_debe).toFixed(2) : '') + (m.appointment_code ? ' · Cita ' + E(m.appointment_code) : '') + ' · ' + api.fmtFechaHora(m.created_at) + '</small></p><hr>'; }).join('') + '<script>window.print()<\/script></body></html>');
            w.document.close();
          });
    pintar();
  }

  /* ================================================================
     8. NOTIFICACIONES
     ================================================================ */
  function registrarNotificaciones() {
    REG.register({
      id: 'notificaciones', title: 'Notificaciones', icon: 'bell', color: '#f48fb1',
      badge: async function (api) {
        try { var rows = await api.select('notifications_log', { columns: 'id,programada_at', eq: [['estado', 'programada']], limit: 200 }); var futuras = rows.filter(function (r) { return r.programada_at && new Date(r.programada_at) > new Date(); }); return { count: futuras.length, level: futuras.length > 0 ? 'warn' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var barberos = await api.select('barbers', { columns: 'id,name', limit: 100 });
          var clientes = await api.select('clients', { columns: 'id,name', limit: 500 });
          async function registrarLog(titulo, cuerpo, audiencia, destinatario, estado, programadaAt) {
            var fila = { titulo: titulo, cuerpo: cuerpo, audiencia: audiencia, destinatario: destinatario || '', estado: estado, programada_at: programadaAt || null, enviado_at: estado === 'enviado' ? new Date().toISOString() : null, created_by: sesionId(api) };
            try { await api.insert('notifications_log', fila); }
            catch (e) {
              // El fallo ya NO se traga en silencio ni se re-encola a ciegas:
              // si el servidor RECHAZÓ el registro (p. ej. la audiencia «app»
              // contra el CHECK viejo de la tabla), re-encolarlo solo repetía
              // el mismo 400 en cada subida de la cola. Solo se encola para
              // reintentar cuando el fallo parece de conexión (sin red o
              // error de fetch), que es lo único que puede sanar solo.
              var msg = (e && e.message) || String(e || 'Error desconocido');
              var ses = null;
              try { ses = typeof api.sessionInfo === 'function' ? api.sessionInfo() : (typeof api.session === 'function' ? api.session() : null); } catch (eSes) {}
              try {
                await api.insert('error_logs', {
                  mensaje: 'No se pudo guardar en el historial de notificaciones: ' + msg,
                  stack: 'audiencia=' + audiencia + ' · estado=' + estado + ' · título=' + titulo,
                  pagina: 'centro-soporte.html · Notificaciones',
                  usuario: (ses || {}).email || ''
                });
              } catch (eLog) {}
              var esConexion = (typeof navigator !== 'undefined' && navigator.onLine === false) ||
                (typeof TypeError !== 'undefined' && e instanceof TypeError) ||
                /failed to fetch|network|fetch/i.test(msg);
              if (esConexion) {
                api.queue.add({ tipo: 'notifications_log', tabla: 'notifications_log', operacion: 'insert', payload: fila });
                api.toast('Sin conexión: el registro del historial quedó en la cola y se reintentará al volver la red.', 'warning');
              } else {
                api.toast('El servidor rechazó el registro del historial: ' + msg, 'error');
              }
            }
          }
          async function enviarAhora(titulo, cuerpo, audiencia, persona) {
            var res = await enviarPushMasivo(api, titulo, cuerpo, audiencia, persona);
            // El historial dice la verdad del envío: «enviado» solo si el
            // push llegó a algún dispositivo; si send-push reportó 0 (sin
            // dispositivos para la audiencia), queda «fallido» y el
            // destinatario guarda el porqué (la nota de la función) o el
            // conteo de dispositivos alcanzados. Antes se anotaba
            // «enviado» siempre, aunque nadie lo hubiera recibido.
            var esBroadcast = audiencia === 'todos' || audiencia === 'app';
            var audLog = esBroadcast ? 'app' : (audiencia === 'persona' ? 'persona' : audiencia);
            var destLog = persona ? persona.nombre
              : res.enviados > 0 ? res.enviados + (res.enviados === 1 ? ' dispositivo' : ' dispositivos')
              : (res.nota || 'Sin dispositivos');
            await registrarLog(titulo, cuerpo, audLog, destLog, res.enviados > 0 ? 'enviado' : 'fallido', null);
            await api.audit('notification.send', { titulo: titulo, audiencia: audiencia, dispositivos: res.enviados });
            return res;
          }
          async function enviarProgramadas() {
            var vencidas = [];
            try { vencidas = await api.select('notifications_log', { eq: [['estado', 'programada']], lte: [['programada_at', new Date().toISOString()]], limit: 50 }); } catch (e) {}
            for (var i = 0; i < vencidas.length; i++) {
              var v = vencidas[i];
              try {
                var aud = v.audiencia === 'todos' ? 'todos' : v.audiencia === 'barberos' ? 'barberos' : v.audiencia === 'clientes' ? 'clientes' : v.audiencia === 'app' ? 'app' : 'persona';
                var resP = await enviarPushMasivo(api, v.titulo, v.cuerpo, aud, null);
                if (resP.enviados > 0) {
                  await api.update('notifications_log', { estado: 'enviado', enviado_at: new Date().toISOString() }, [['id', v.id]]);
                  api.toast('Notificación programada enviada: ' + v.titulo + ' ✅ Llegó a ' + resP.enviados + (resP.enviados === 1 ? ' dispositivo.' : ' dispositivos.'), 'success');
                } else {
                  await api.update('notifications_log', { estado: 'fallido' }, [['id', v.id]]);
                  api.toast('⚠️ La programada «' + v.titulo + '» no llegó a ningún teléfono: ' + (resP.nota || 'sin dispositivos registrados para esta audiencia.'), 'warning');
                }
              } catch (e) { await api.update('notifications_log', { estado: 'fallido' }, [['id', v.id]]).catch(function () {}); }
            }
            if (vencidas.length) api.refreshBadges();
          }
          await enviarProgramadas();
          var hist = await api.select('notifications_log', { order: 'created_at', ascending: false, limit: 30 });
          var opcionesPersona = '';
          barberos.forEach(function (b) { opcionesPersona += '<option value="barber:' + E(b.id) + '|' + E(b.name) + '">💈 ' + E(b.name) + '</option>'; });
          clientes.forEach(function (c) { opcionesPersona += '<option value="client:' + E(c.id) + '|' + E(c.name) + '">👤 ' + E(c.name) + '</option>'; });
          /* v80: la consulta de avisos (Fase 6, solo lectura) vive como
             pestaña de ESTA sección, por orden de Ángel. Solo se integra
             la VISTA: el sistema de envío no se toca (notifications.js,
             send-push y las tablas siguen congelados). */
          el.innerHTML = tabsDe(api)([
              { key: 'enviar', label: 'Enviar y programar' },
              { key: 'consulta', label: 'Consulta de avisos' }
            ], 'enviar') +
            '<div data-cs-pane="enviar"><div class="cs-split">' +
            panel({ icon: 'send', title: 'Enviar notificación', body:
              '<div class="cs-form">' +
              campo('Título', '<input id="cs-nt-titulo" placeholder="Título">', { cls: 'full' }) +
              campo('Mensaje', '<textarea id="cs-nt-cuerpo" rows="3" placeholder="Mensaje…"></textarea>', { cls: 'full' }) +
              campo('Audiencia', '<select id="cs-nt-aud"><option value="app">Todos (toda la app)</option><option value="barberos">Barberos</option><option value="clientes">Clientes</option><option value="persona">Una persona</option></select>', { cls: 'full' }) +
              campo('Persona', '<select id="cs-nt-persona">' + opcionesPersona + '</select>', { cls: 'full', id: 'cs-nt-persona-wrap', hidden: true }) +
              '<label class="cs-check"><input type="checkbox" id="cs-nt-prog"><span>Programar envío<small>El envío programado se envía cuando el panel está abierto a esa hora.</small></span></label>' +
              campo('Fecha y hora', '<input type="datetime-local" id="cs-nt-fecha">', { cls: 'full', id: 'cs-nt-fecha-wrap', hidden: true }) +
              '<div class="cs-form-actions">' + btn('Enviar / Programar', 'id="cs-nt-enviar"', 'primary', 'send') + '</div>' +
              '</div>' }) +
            panel({ icon: 'history', title: 'Historial', sub: 'Últimas 30', flush: true, body:
              hist.length ? hist.map(function (hh) {
                var esProg = hh.estado === 'programada', esFall = hh.estado === 'fallido';
                return filaUI({ lead: esProg ? 'calendar-clock' : esFall ? 'bell-off' : 'bell', leadTone: esProg ? 'info' : esFall ? 'error' : 'ok',
                  title: E(hh.titulo) + ' ' + chip(hh.estado, tonoEstado(hh.estado)),
                  body: E(hh.cuerpo),
                  meta: 'Audiencia: ' + E(hh.audiencia) + (hh.destinatario ? ' · ' + E(hh.destinatario) : '') + ' · ' + api.fmtFechaHora(hh.enviado_at || hh.programada_at || hh.created_at) });
              }).join('') : vacio('bell', 'Sin notificaciones registradas todavía.') }) +
            '</div></div>' +
            '<div data-cs-pane="consulta" hidden><div data-cs-avisos></div></div>';
          function toggle() { var a = el.querySelector('#cs-nt-aud').value; el.querySelector('#cs-nt-persona-wrap').style.display = a === 'persona' ? '' : 'none'; el.querySelector('#cs-nt-fecha-wrap').style.display = el.querySelector('#cs-nt-prog').checked ? '' : 'none'; }
          el.querySelector('#cs-nt-aud').addEventListener('change', toggle);
          el.querySelector('#cs-nt-prog').addEventListener('change', toggle);
          el.querySelector('#cs-nt-enviar').addEventListener('click', function (ev) {
            conCarga(ev.currentTarget, async function () {
              var titulo = el.querySelector('#cs-nt-titulo').value.trim(), cuerpo = el.querySelector('#cs-nt-cuerpo').value.trim();
              var aud = el.querySelector('#cs-nt-aud').value;
              if (!titulo || !cuerpo) { api.toast('Escribe el título y el mensaje.', 'warning'); return; }
              var persona = null;
              if (aud === 'persona') { var partes = el.querySelector('#cs-nt-persona').value.split('|'); var idp = partes[0].split(':'); persona = { tipo: idp[0], id: idp.slice(1).join(':'), nombre: partes.slice(1).join('|') }; }
              try {
                if (el.querySelector('#cs-nt-prog').checked) {
                  var fecha = el.querySelector('#cs-nt-fecha').value;
                  if (!fecha) { api.toast('Elige la fecha y hora del envío programado.', 'warning'); return; }
                  await registrarLog(titulo, cuerpo, aud === 'persona' ? 'persona' : aud, persona ? persona.nombre : null, 'programada', new Date(fecha).toISOString());
                  api.toast('Notificación programada ✅ Se enviará cuando el panel esté abierto a esa hora.', 'success'); api.refreshBadges();
                } else {
                  var resEnv = await enviarAhora(titulo, cuerpo, aud, persona);
                  if (resEnv && resEnv.enviados > 0) {
                    api.toast('Notificación enviada ✅ Llegó a ' + resEnv.enviados + (resEnv.enviados === 1 ? ' dispositivo.' : ' dispositivos.'), 'success');
                  } else {
                    api.toast('⚠️ El aviso se creó, pero ningún teléfono lo recibió: ' + ((resEnv && resEnv.nota) || 'sin dispositivos registrados para esta audiencia.'), 'warning');
                  }
                }
                if (api.openSection) api.openSection('notificaciones');
              } catch (e) { api.toast('No se pudo completar el envío.', 'error'); ev.currentTarget.insertAdjacentHTML('afterend', detalles(e)); }
            });
          });
          /* v80: la pestaña Consulta carga el pintor de solo lectura de
             la Fase 6 (soporte-fases.js) la primera vez que se abre. */
          var avisosCargados = false;
          wireDe(api)(el, function (key) {
            if (key !== 'consulta' || avisosCargados) return;
            avisosCargados = true;
            var hostAvisos = el.querySelector('[data-cs-avisos]');
            if (hostAvisos && window.GOATSupportFases && typeof GOATSupportFases.pintarAvisos === 'function') {
              hostAvisos.innerHTML = '<p class="cs-loading">Cargando la consulta de avisos…</p>';
              GOATSupportFases.pintarAvisos(hostAvisos, api);
            } else if (hostAvisos) {
              hostAvisos.innerHTML = errBox(api, new Error('El módulo de consulta no cargó.'), 'No se pudo cargar la consulta de avisos.');
            }
          });
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la sección de notificaciones.'); }
      }
    });
  }

  /* ================================================================
     9. USUARIOS
     ================================================================ */
  var AREAS_PERMISOS = ['citas', 'calendario', 'clientes', 'servicios', 'pagos', 'reportes', 'notificaciones', 'configuracion'];
  function registrarUsuarios() {
    REG.register({
      id: 'usuarios', title: 'Usuarios', icon: 'users', color: '#81c784',
      badge: async function (api) {
        try { var r = await api.select('profiles', { columns: 'id', eq: [['estado', 'bloqueado']], limit: 200 }); return { count: r.length, level: r.length > 0 ? 'warn' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var q0 = ''; try { q0 = api.takeSectionQuery('usuarios') || ''; } catch (e) {}
          var profiles = await api.select('profiles', { order: 'created_at', ascending: false, limit: 300 });
          var barberos = await api.select('barbers', { limit: 100 });
          var barberPorId = {}; barberos.forEach(function (b) { barberPorId[b.id] = b; });
          el.innerHTML =
            '<div class="cs-metrics">' +
            metrica('Cuentas', profiles.length) +
            metrica('Activas', profiles.filter(function (p) { return p.estado === 'activo'; }).length, { cls: 'ok' }) +
            metrica('Bloqueadas', profiles.filter(function (p) { return p.estado === 'bloqueado'; }).length, { cls: profiles.some(function (p) { return p.estado === 'bloqueado'; }) ? 'error' : '' }) +
            metrica('Barberos', barberos.length) +
            '</div>' +
            panel({ icon: 'users', title: 'Usuarios', flush: true, body:
              '<div class="cs-toolbar"><input type="search" id="cs-us-q" placeholder="Buscar por nombre o correo…" value="' + E(q0) + '">' +
              '<span id="cs-us-count" class="cs-panel-count"></span></div>' +
              '<div id="cs-us-list"></div>' }) +
            '<div id="cs-us-modal"></div>';
          function inicialesDe(p) {
            var fuente = String(p.nombre || p.email || '?').trim();
            var partes = fuente.split(/[\s@.]+/).filter(Boolean);
            return ((partes[0] || '?').charAt(0) + (partes[1] ? partes[1].charAt(0) : '')).toUpperCase();
          }
          function pintar() {
            var q = normalizarTexto(el.querySelector('#cs-us-q').value);
            var rows = profiles.filter(function (p) { return !q || normalizarTexto((p.nombre || '') + ' ' + (p.email || '')).indexOf(q) !== -1; });
            var count = el.querySelector('#cs-us-count');
            if (count) count.textContent = rows.length + ' de ' + profiles.length;
            el.querySelector('#cs-us-list').innerHTML = rows.length ? rows.map(function (p) {
              var b = p.barber_id ? barberPorId[p.barber_id] : null;
              var esAdmin = p.role === 'admin' || p.role === 'super_admin';
              return filaUI({ cls: 'cs-us-row' + (p.estado !== 'activo' ? ' is-off' : ''), leadTone: 'avatar',
                leadHtml: '<span class="cs-initials">' + E(inicialesDe(p)) + '</span>',
                title: E(p.nombre || '(sin nombre)') + ' ' + chip(String(p.role || '').replace(/_/g, ' '), esAdmin ? 'gold' : '') + ' ' + chip(p.estado, tonoEstado(p.estado)),
                meta: E(p.email) + (b ? ' · Barbero: ' + E(b.name) : ''),
                actions: btn('Perfil', 'data-us-ver="' + E(p.id) + '"', 'ghost') +
                  (p.barber_id ? btn('Permisos', 'data-us-perms="' + E(p.id) + '"', 'ghost') : '') +
                  ((p.role === 'admin' || p.role === 'barbero') ? btn('Entrar como', 'data-us-support="' + E(p.id) + '"', 'ghost') : '') +
                  (p.estado === 'activo' ? btn('Desactivar', 'data-us-estado="bloqueado|' + E(p.id) + '"', 'ghost') : btn('Activar', 'data-us-estado="activo|' + E(p.id) + '"', 'ghost')) +
                  btn('Cancelar', 'data-us-cancel="' + E(p.id) + '"', 'danger-ghost'),
                after: '<div data-us-extra="' + E(p.id) + '"></div>' });
            }).join('') : vacio('users', 'No se encontraron usuarios.');
            enlazar();
          }
          function buscarP(id) { return profiles.filter(function (x) { return String(x.id) === String(id); })[0]; }
          function extra(id) { return el.querySelector('[data-us-extra="' + id + '"]'); }
          function enlazar() {
            el.querySelectorAll('[data-us-ver]').forEach(function (b) { b.addEventListener('click', function () {
              var p = buscarP(b.getAttribute('data-us-ver')); if (!p) return;
              var bb = p.barber_id ? barberPorId[p.barber_id] : null;
              extra(p.id).innerHTML = '<div class="cs-subpanel"><div class="cs-kv">' +
                Object.keys(p).map(function (k) { return '<div class="cs-kv-cell"><span>' + E(k) + '</span><strong>' + E(typeof p[k] === 'object' ? JSON.stringify(p[k]) : String(p[k])) + '</strong></div>'; }).join('') +
                (bb ? '<div class="cs-kv-cell"><span>Barbero</span><strong>' + E(bb.name) + ' · ' + E(bb.email || '') + ' · ' + E(bb.phone || '') + '</strong></div>' : '') +
                '<div class="cs-kv-cell"><span>Último acceso</span><strong>' + (p.ultimo_login_at ? api.fmtFechaHora(p.ultimo_login_at) : 'nunca registrado') + '</strong></div>' +
                '</div></div>';
            }); });
            el.querySelectorAll('[data-us-estado]').forEach(function (b) { b.addEventListener('click', async function () {
              var partes = b.getAttribute('data-us-estado').split('|'); var estado = partes[0], id = partes.slice(1).join('|');
              var p = buscarP(id);
              var ok = await api.confirm({ title: estado === 'activo' ? 'Activar cuenta' : 'Desactivar cuenta', body: '¿Seguro que quieres poner la cuenta de ' + (p ? p.email : id) + ' como “' + estado + '”?', confirmText: estado === 'activo' ? 'Activar' : 'Desactivar', danger: estado !== 'activo' });
              if (!ok) return;
              await conCarga(b, async function () {
                try { await api.rpc('set_account_status', { p_user_id: id, p_estado: estado, p_motivo: null, p_suspendido_hasta: null }); await api.audit('user.status', { user_id: id, estado: estado }); api.toast('Cuenta actualizada ✅', 'success'); if (p) p.estado = estado; pintar(); api.refreshBadges(); }
                catch (e) { api.toast('No se pudo cambiar el estado.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              });
            }); });
            el.querySelectorAll('[data-us-cancel]').forEach(function (b) { b.addEventListener('click', async function () {
              var id = b.getAttribute('data-us-cancel'); var p = buscarP(id);
              var ok1 = await api.confirm({ title: 'Cancelar cuenta', body: 'Vas a cancelar la cuenta de ' + (p ? p.email : id) + '. Esta acción es seria.', confirmText: 'Continuar', danger: true });
              if (!ok1) return;
              var modal = el.querySelector('#cs-us-modal');
              modal.innerHTML = '<div class="cs-ov"><div class="cs-dialog">' +
                '<div class="cs-dialog-icon error">' + ic('triangle-alert') + '</div>' +
                '<h3>Confirmación final</h3><p>Escribe <strong>CANCELAR</strong> para confirmar la cancelación de la cuenta de <strong>' + E(p ? p.email : id) + '</strong> y el motivo (obligatorio):</p>' +
                '<div class="cs-form">' +
                campo('Confirmación', '<input id="cs-cancel-word" placeholder="CANCELAR">', { cls: 'full' }) +
                campo('Motivo', '<input id="cs-cancel-motivo" placeholder="Motivo (obligatorio)">', { cls: 'full' }) +
                '</div>' +
                '<div class="cs-dialog-actions">' + btn('Volver', 'id="cs-cancel-no"', 'ghost') + btn('Cancelar cuenta', 'id="cs-cancel-si"', 'danger') + '</div>' +
                '</div></div>';
              modal.querySelector('#cs-cancel-no').addEventListener('click', function () { modal.innerHTML = ''; });
              modal.querySelector('#cs-cancel-si').addEventListener('click', async function () {
                var palabra = modal.querySelector('#cs-cancel-word').value.trim(), motivo = modal.querySelector('#cs-cancel-motivo').value.trim();
                if (palabra !== 'CANCELAR') { api.toast('Debes escribir CANCELAR exactamente.', 'warning'); return; }
                if (!motivo) { api.toast('El motivo es obligatorio.', 'warning'); return; }
                try { await api.rpc('set_account_status', { p_user_id: id, p_estado: 'cancelado', p_motivo: motivo, p_suspendido_hasta: null }); await api.audit('user.cancel', { user_id: id, motivo: motivo }); api.toast('Cuenta cancelada.', 'info'); modal.innerHTML = ''; if (p) p.estado = 'cancelado'; pintar(); }
                catch (e) { api.toast('No se pudo cancelar la cuenta.', 'error'); }
              });
            }); });
            el.querySelectorAll('[data-us-perms]').forEach(function (b) { b.addEventListener('click', async function () {
              var p = buscarP(b.getAttribute('data-us-perms')); if (!p || !p.barber_id) return;
              var box = extra(p.id); box.innerHTML = '<p>Cargando permisos…</p>';
              try {
                var perms = await api.select('area_permissions', { eq: [['barber_id', p.barber_id]], limit: 100 });
                var mapa = {}; perms.forEach(function (x) { mapa[x.area] = !!x.permitido; });
                // v104 — Acceso EFECTIVO (igual que super-admin.js
                // canAccess): sin fila guardada para el área — o para su
                // equivalente citas↔reservas, avisos↔notificaciones — el
                // acceso está PERMITIDO por defecto. Antes la vista
                // enseñaba «sin fila = apagado» y todos los interruptores
                // salían en OFF aunque el barbero sí tenía acceso. Solo
                // cambia la representación; los permisos no se tocan.
                var EQUIV_P = { citas: 'reservas', reservas: 'citas', avisos: 'notificaciones', notificaciones: 'avisos' };
                var efectivo = function (a) {
                  if (a in mapa) return { on: mapa[a], implicito: false };
                  if (EQUIV_P[a] && (EQUIV_P[a] in mapa)) return { on: mapa[EQUIV_P[a]], implicito: false };
                  return { on: true, implicito: true };
                };
                box.innerHTML = '<div class="cs-subpanel"><strong>Permisos por área de ' + E(p.nombre || p.email) + '</strong>' +
                  '<p class="cs-muted">El sistema permite el acceso a un área mientras no exista un «no» guardado para este barbero. Los marcados «por defecto» están permitidos porque aún no hay fila guardada para esa área.</p>' +
                  '<div class="cs-perm-grid">' +
                  AREAS_PERMISOS.map(function (a) { var ef = efectivo(a); return '<div class="cs-perm"><span>' + E(a) + (ef.implicito ? ' <span class="cs-muted">(por defecto)</span>' : '') + '</span>' + interruptor('data-perm-area="' + E(a) + '"', ef.on) + '</div>'; }).join('') +
                  '</div></div>';
                box.querySelectorAll('[data-perm-area]').forEach(function (sw) { sw.addEventListener('change', async function () {
                  try { await api.rpc('set_area_permission', { p_barber_id: p.barber_id, p_area: sw.getAttribute('data-perm-area'), p_permitido: sw.checked }); api.toast('Permiso actualizado ✅', 'success'); }
                  catch (e) { sw.checked = !sw.checked; api.toast('No se pudo guardar el permiso.', 'error'); }
                }); });
              } catch (e) { box.innerHTML = errBox(api, e, 'No se pudieron cargar los permisos.'); }
            }); });
            el.querySelectorAll('[data-us-support]').forEach(function (b) { b.addEventListener('click', async function () {
              var p = buscarP(b.getAttribute('data-us-support')); if (!p) return;
              await api.audit('support.view', { email: p.email });
              var modal = el.querySelector('#cs-us-modal'); modal.innerHTML = '<p>Cargando vista de soporte…</p>';
              try {
                var citas = p.barber_id ? await api.select('appointments', { eq: [['barber_id', p.barber_id]], order: 'created_at', ascending: false, limit: 30 }) : [];
                var notifs = p.barber_id ? await api.select('notifications', { eq: [['barber_id', p.barber_id]], order: 'created_at', ascending: false, limit: 30 }) : [];
                modal.innerHTML = '<div class="cs-ov"><div class="cs-dialog cs-dialog-lg">' +
                  '<div class="cs-support-strip">Modo soporte · ' + E(p.nombre || p.email) + ' (solo lectura)</div>' +
                  '<div class="cs-dialog-body"><p><small>Esto NO es la sesión real de esta persona: es una vista de solo lectura para ayudarle.</small></p>' +
                  '<h4>Sus citas</h4>' + (citas.length ? '<table class="cs-table"><thead><tr><th>Cliente</th><th>Servicio</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>' +
                    citas.map(function (c) { return '<tr><td>' + E(c.client_name || '') + '</td><td>' + E(window.goatServicioEs ? window.goatServicioEs(c.service || '') : (c.service || '')) + '</td><td>' + E(c.status || '') + '</td><td>' + (c.date_time ? api.fmtFechaHora(c.date_time) : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p>Sin citas.</p>') +
                  '<h4>Sus notificaciones</h4>' + (notifs.length ? '<div class="cs-list">' + notifs.map(function (n) {
                    return filaUI({ lead: 'bell', leadTone: 'gray', title: E(n.title), body: E(n.body), meta: api.fmtFechaHora(n.created_at) });
                  }).join('') + '</div>' : '<p>Sin notificaciones.</p>') +
                  '<div class="cs-dialog-actions">' + btn('Cerrar vista de soporte', 'id="cs-support-close"', 'primary') + '</div>' +
                  '</div></div></div>';
                modal.querySelector('#cs-support-close').addEventListener('click', function () { modal.innerHTML = ''; });
              } catch (e) { modal.innerHTML = errBox(api, e, 'No se pudo abrir la vista de soporte.'); }
            }); });
          }
          el.querySelector('#cs-us-q').addEventListener('input', pintar);
          pintar();
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la lista de usuarios.'); }
      }
    });
  }

  /* ================================================================
     10. MANTENIMIENTO
     ================================================================ */
  var AREAS_MANT = ['global', 'reservas', 'pagos', 'avisos', 'panel', 'clientes'];
  /* v78: los TRES botones de emergencia. Reutilizan la MISMA tabla
     maintenance y la MISMA RPC set_maintenance del mantenimiento por
     áreas (la tabla no tiene CHECK de área: no hace falta SQL nuevo) y
     quedan en el historial porque la RPC llama log_audit. El puente
     super-admin.js lleva el modo a settings.maintenance.emergency y
     site-guard.js pinta la pantalla completa exacta de cada modo.
     `screen` es el texto que el visitante ve (y el que se guarda como
     mensaje de la fila). Se activan de forma excluyente: encender uno
     apaga los otros dos. El Centro de Soporte NO lo bloquea el guardia
     (no carga site-guard.js): el súper admin siempre puede entrar aquí
     a desactivar. */
  var EMERG_MANT = [
    { area: 'emergencia_mantenimiento', label: 'Mantenimiento', icon: 'wrench', desc: 'Bloquea TODO el sitio público con la pantalla de mantenimiento.', screen: 'Esta página está en mantenimiento' },
    { area: 'emergencia_falta_pago', label: 'Falta de pago de mantenimiento', icon: 'circle-dollar-sign', desc: 'Bloquea TODO el sitio público avisando que no se ha pagado el mantenimiento.', screen: 'Debido a que no se ha pagado el mantenimiento esta página no se puede utilizar. Tan pronto el administrador pague el mantenimiento estará disponible nuevamente.' },
    { area: 'emergencia_no_disponible', label: 'No disponible', icon: 'ban', desc: 'Bloquea TODO el sitio público con el aviso de no disponible.', screen: 'Esta página no está disponible por el momento.' }
  ];
  var EMERG_AREAS = {}; EMERG_MANT.forEach(function (m) { EMERG_AREAS[m.area] = m; });
  function registrarMantenimiento() {
    REG.register({
      id: 'mantenimiento', title: 'Mantenimiento', icon: 'wrench', color: '#ffb74d',
      badge: async function (api) {
        try { var r = await api.select('maintenance', { columns: 'area', eq: [['activa', true]], limit: 50 }); return { count: r.length, level: r.length > 0 ? 'warn' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var rows = await api.select('maintenance', { limit: 50 });
          var porArea = {}; rows.forEach(function (r) { porArea[r.area] = r; });
          var areas = AREAS_MANT.slice();
          rows.forEach(function (r) { if (areas.indexOf(r.area) === -1) areas.push(r.area); });
          // Las áreas de emergencia tienen su propio bloque (abajo): no
          // salen como tarjetas genéricas en la rejilla de áreas.
          areas = areas.filter(function (a) { return !EMERG_AREAS[a]; });
          var activas = areas.filter(function (a) { return porArea[a] && porArea[a].activa; });
          var emergActiva = null;
          EMERG_MANT.forEach(function (m) { if (!emergActiva && porArea[m.area] && porArea[m.area].activa) emergActiva = m; });
          var emergHtml = panel({ icon: 'siren', title: 'Botones de emergencia', sub: 'Bloquean TODO el sitio público con una sola pantalla. Solo el súper admin los activa y los quita; cada cambio queda en el historial.', actions: emergActiva ? btn('Volver a normal', 'data-emerg-normal', 'primary', 'rotate-ccw') : '', body:
            EMERG_MANT.map(function (m) {
              var activa = !!(porArea[m.area] && porArea[m.area].activa);
              return filaUI({ cls: 'cs-emerg-row' + (activa ? ' is-on' : ''), lead: m.icon, leadTone: activa ? 'error' : '',
                title: E(m.label) + ' ' + chip(activa ? 'Activo' : 'Inactivo', activa ? 'error' : ''),
                meta: E(m.desc),
                body: '<span class="cs-emerg-screen">El visitante ve: «' + E(m.screen) + '»</span>',
                actions: activa ? btn('Desactivar', 'data-emerg-off="' + m.area + '"', 'ghost') : btn('Activar', 'data-emerg-on="' + m.area + '"', 'danger') });
            }).join('') });
          el.innerHTML =
            '<div class="cs-hero ' + (emergActiva ? 'warn' : (activas.length ? 'warn' : 'ok')) + '"><span class="cs-hero-icon">' + ic(emergActiva ? 'siren' : (activas.length ? 'wrench' : 'circle-check')) + '</span>' +
            '<div class="cs-hero-text"><strong>' + (emergActiva ? 'Bloqueo de emergencia activo: ' + E(emergActiva.label) : (activas.length ? 'En mantenimiento: ' + E(activas.join(', ')) : 'Ningún área en mantenimiento')) + '</strong>' +
            '<span>' + (emergActiva ? 'El sitio público completo está bloqueado con esa pantalla. Desactívalo con «Volver a normal».' : (activas.length ? 'Esas áreas están cerradas para los usuarios hasta que se desactiven.' : 'Todas las áreas están abiertas y funcionando.')) + '</span></div></div>' +
            emergHtml +
            '<div class="cs-mant-grid">' +
            areas.map(function (a) {
              var r = porArea[a] || { area: a, activa: false, mensaje: '', termina_at: null };
              var terminaVal = r.termina_at ? new Date(r.termina_at).toISOString().slice(0, 16) : '';
              return '<div class="cs-mant-card" data-area="' + E(a) + '">' +
                '<div class="cs-mant-head"><strong>' + E(a) + '</strong>' + chip(r.activa ? 'Activo' : 'Inactivo', r.activa ? 'warn' : '') + interruptor('data-mant-activa', r.activa) + '</div>' +
                '<div class="cs-form">' +
                campo('Mensaje', '<input data-mant-mensaje placeholder="Mensaje para los usuarios…" value="' + E(r.mensaje || '') + '">', { cls: 'full' }) +
                campo('Termina', '<input type="datetime-local" data-mant-termina value="' + terminaVal + '">', { cls: 'full' }) +
                '<div class="cs-form-actions">' + btn('Guardar', 'data-mant-save', 'ghost') + '</div>' +
                '</div></div>';
            }).join('') + '</div>' +
            /* v80: las Funciones del sitio (Fase 9) se pintan aquí dentro
               (soporte-fases.js), debajo de las áreas: interruptores,
               emergencias y modo de mantenimiento en una sola casa. */
            '<div data-cs-funciones></div>';
          el.querySelectorAll('[data-mant-save]').forEach(function (b) { b.addEventListener('click', function () {
            var row = b.closest('[data-area]'); var area = row.getAttribute('data-area');
            conCarga(b, async function () {
              try {
                var termina = row.querySelector('[data-mant-termina]').value;
                await api.rpc('set_maintenance', { p_area: area, p_activa: row.querySelector('[data-mant-activa]').checked, p_mensaje: row.querySelector('[data-mant-mensaje]').value, p_inicia_at: null, p_termina_at: termina ? new Date(termina).toISOString() : null });
                api.toast('Mantenimiento de “' + area + '” guardado ✅', 'success'); api.refreshBadges(); if (api.openSection) api.openSection('mantenimiento');
              } catch (e) { api.toast('No se pudo guardar.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
            });
          }); });
          /* v78: handlers de los botones de emergencia. Activar pide
             confirmación con resumen (afecta a TODOS los visitantes) y
             apaga los otros dos modos; desactivar y «Volver a normal»
             también confirman. Todo pasa por set_maintenance → la RPC lo
             deja en audit_log. */
          async function activarEmergencia(b, modo) {
            var ok = await api.confirm({ title: 'Activar bloqueo: ' + modo.label, body: 'El sitio público COMPLETO mostrará solo esta pantalla y nadie podrá entrar: «' + modo.screen + '». Los demás bloqueos de emergencia se apagan. Tú sigues entrando a este Centro de Soporte para desactivarlo cuando quieras. La activación queda registrada en el historial.', confirmText: 'Activar bloqueo', danger: true });
            if (!ok) return;
            await conCarga(b, async function () {
              try {
                for (var i = 0; i < EMERG_MANT.length; i++) {
                  var otro = EMERG_MANT[i];
                  if (otro.area !== modo.area && porArea[otro.area] && porArea[otro.area].activa) {
                    await api.rpc('set_maintenance', { p_area: otro.area, p_activa: false, p_mensaje: otro.screen, p_inicia_at: null, p_termina_at: null });
                  }
                }
                await api.rpc('set_maintenance', { p_area: modo.area, p_activa: true, p_mensaje: modo.screen, p_inicia_at: null, p_termina_at: null });
                api.toast('Bloqueo de emergencia activado: ' + modo.label + ' ⛔', 'success'); api.refreshBadges(); if (api.openSection) api.openSection('mantenimiento');
              } catch (e) { api.toast('No se pudo activar el bloqueo.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
            });
          }
          async function apagarEmergencia(b, modos, titulo) {
            var ok = await api.confirm({ title: titulo, body: 'Se quita el bloqueo de emergencia y el sitio público vuelve a abrir con normalidad. Queda registrado en el historial.', confirmText: 'Volver a normal' });
            if (!ok) return;
            await conCarga(b, async function () {
              try {
                for (var i = 0; i < modos.length; i++) {
                  if (porArea[modos[i].area] && porArea[modos[i].area].activa) {
                    await api.rpc('set_maintenance', { p_area: modos[i].area, p_activa: false, p_mensaje: modos[i].screen, p_inicia_at: null, p_termina_at: null });
                  }
                }
                api.toast('Sitio de vuelta a la normalidad ✅', 'success'); api.refreshBadges(); if (api.openSection) api.openSection('mantenimiento');
              } catch (e) { api.toast('No se pudo quitar el bloqueo.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
            });
          }
          el.querySelectorAll('[data-emerg-on]').forEach(function (b) { b.addEventListener('click', function () { activarEmergencia(b, EMERG_AREAS[b.getAttribute('data-emerg-on')]); }); });
          el.querySelectorAll('[data-emerg-off]').forEach(function (b) { b.addEventListener('click', function () { var m = EMERG_AREAS[b.getAttribute('data-emerg-off')]; apagarEmergencia(b, [m], 'Desactivar: ' + m.label); }); });
          var btnNormal = el.querySelector('[data-emerg-normal]');
          if (btnNormal) btnNormal.addEventListener('click', function () { apagarEmergencia(btnNormal, EMERG_MANT, 'Volver a normal'); });
          /* v80: pintar las Funciones del sitio dentro de Mantenimiento. */
          var hostFunciones = el.querySelector('[data-cs-funciones]');
          if (hostFunciones && window.GOATSupportFases && typeof GOATSupportFases.pintarFunciones === 'function') {
            hostFunciones.innerHTML = '<p class="cs-loading">Cargando los interruptores del sitio…</p>';
            try { await GOATSupportFases.pintarFunciones(hostFunciones, api); }
            catch (eFn) { hostFunciones.innerHTML = errBox(api, eFn, 'No se pudieron cargar los interruptores del sitio.'); }
          }
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar el mantenimiento.'); }
      }
    });
  }

  /* ================================================================
     11. ERRORES
     ================================================================ */
  function registrarErrores() {
    REG.register({
      id: 'errores', title: 'Errores', icon: 'bug', color: '#e57373',
      badge: async function (api) {
        try { var r = await api.select('error_logs', { columns: 'id', eq: [['resuelto', false]], limit: 200 }); return { count: r.length, level: r.length > 0 ? 'error' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var todos = await api.select('error_logs', { order: 'created_at', ascending: false, limit: 200 });
          var sinResolver = todos.filter(function (r) { return !r.resuelto; }).length;
          el.innerHTML =
            '<div class="cs-metrics">' +
            metrica('Sin resolver', sinResolver, { cls: sinResolver ? 'error' : '' }) +
            metrica('Resueltos', todos.length - sinResolver, { cls: 'ok' }) +
            metrica('Total', todos.length) +
            '</div>' +
            panel({ icon: 'bug', title: 'Registro de errores', flush: true, body:
              '<div class="cs-toolbar"><label class="cs-toolbar-date"><span>Desde</span><input type="date" id="cs-err-desde" aria-label="Errores desde esta fecha"></label><input type="search" id="cs-err-q" placeholder="Buscar en mensaje o usuario…">' +
              btn('Filtrar', 'id="cs-err-filtrar"', 'ghost', 'filter') + '</div>' +
              '<div id="cs-err-list"></div>' });
          function pintar(rows) {
            el.querySelector('#cs-err-list').innerHTML = rows.length ? rows.map(function (r) {
              return filaUI({ cls: 'cs-err-row' + (r.resuelto ? ' is-off' : ''), lead: 'bug', leadTone: r.resuelto ? 'ok' : 'error',
                title: '<span class="cs-err-msg">' + E(r.mensaje) + '</span> ' + chip(r.resuelto ? 'Resuelto' : 'Abierto', r.resuelto ? 'ok' : 'error'),
                meta: api.fmtFechaHora(r.created_at) + ' · ' + E(r.usuario || '—') + ' · ' + E(r.pagina || '—'),
                actions: btn(r.resuelto ? 'Reabrir' : 'Marcar resuelto', 'data-err-toggle="' + E(r.id) + '" data-resuelto="' + (r.resuelto ? '1' : '0') + '"', 'ghost'),
                after: r.stack ? detalles({ message: r.stack }) : '' });
            }).join('') : vacio('bug', 'No hay errores con esos filtros.');
            el.querySelectorAll('[data-err-toggle]').forEach(function (b) { b.addEventListener('click', async function () {
              var nuevo = b.getAttribute('data-resuelto') !== '1';
              await conCarga(b, async function () {
                try { await api.update('error_logs', { resuelto: nuevo }, [['id', b.getAttribute('data-err-toggle')]]); var fila = todos.filter(function (x) { return String(x.id) === b.getAttribute('data-err-toggle'); })[0]; if (fila) fila.resuelto = nuevo; api.toast(nuevo ? 'Error marcado como resuelto ✅' : 'Error reabierto.', 'success'); api.refreshBadges(); aplicar(); }
                catch (e) { api.toast('No se pudo actualizar.', 'error'); }
              });
            }); });
          }
          function aplicar() {
            var desde = el.querySelector('#cs-err-desde').value, q = normalizarTexto(el.querySelector('#cs-err-q').value);
            var rows = todos.filter(function (r) {
              if (desde && new Date(r.created_at) < new Date(desde + 'T00:00:00')) return false;
              if (q && normalizarTexto((r.mensaje || '') + ' ' + (r.usuario || '')).indexOf(q) === -1) return false;
              return true;
            });
            pintar(rows);
          }
          el.querySelector('#cs-err-filtrar').addEventListener('click', aplicar);
          pintar(todos);
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar el registro de errores.'); }
      }
    });
  }

  /* ================================================================
     12. HERRAMIENTAS
     ================================================================ */
  var TABLAS_EXPORT = ['clients', 'appointments', 'notifications', 'profiles', 'tickets', 'error_logs', 'audit_log', 'login_attempts', 'barbers', 'services', 'reviews'];
  function registrarHerramientas() {
    REG.register({
      id: 'herramientas', title: 'Herramientas', icon: 'hammer', color: '#a1887f',
      render: function (el, api) {
        function herramienta(icono, titulo, desc, botonHtml) {
          return '<div class="cs-item cs-tool"><span class="cs-item-lead">' + ic(icono) + '</span>' +
            '<div class="cs-item-main"><div class="cs-item-title">' + titulo + '</div>' +
            '<div class="cs-item-meta">' + desc + '</div></div>' +
            '<div class="cs-item-actions">' + botonHtml + '</div></div>';
        }
        el.innerHTML = panel({ icon: 'hammer', title: 'Herramientas', body:
          '<div class="cs-tools">' +
          herramienta('eraser', 'Limpiar caché de la aplicación', 'Borra la caché local de la aplicación en este dispositivo.', btn('Ejecutar', 'id="cs-h-cache"', 'ghost')) +
          herramienta('circle-arrow-up', 'Forzar actualización', 'Busca una versión nueva del panel y recarga la página.', btn('Ejecutar', 'id="cs-h-update"', 'ghost')) +
          herramienta('hash', 'Ver versión instalada', 'Muestra la versión del Service Worker que está corriendo.', btn('Ejecutar', 'id="cs-h-version"', 'ghost')) +
          '<div id="cs-h-version-out"></div>' +
          herramienta('bell-ring', 'Probar notificación en este dispositivo', 'La prueba de notificación es local: solo se ve en este dispositivo.', btn('Ejecutar', 'id="cs-h-notif"', 'ghost')) +
          herramienta('database-backup', 'Exportar respaldo (JSON)', 'Descarga un respaldo con las tablas principales del sistema.', btn('Ejecutar', 'id="cs-h-export"', 'primary')) +
          '<div id="cs-h-export-out"></div>' +
          '</div>' });
        el.querySelector('#cs-h-cache').addEventListener('click', function (ev) {
          conCarga(ev.currentTarget, async function () {
            try { if (typeof caches !== 'undefined') { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); } api.toast('Caché limpiada ✅', 'success'); await api.audit('tools.clear_cache', {}); }
            catch (e) { api.toast('No se pudo limpiar la caché.', 'error'); }
          });
        });
        el.querySelector('#cs-h-update').addEventListener('click', async function () {
          try { if ('serviceWorker' in navigator) { var reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } } catch (e) {}
          location.reload();
        });
        el.querySelector('#cs-h-version').addEventListener('click', function (ev) {
          conCarga(ev.currentTarget, async function () {
            var out = el.querySelector('#cs-h-version-out');
            try { var r = await fetch('sw.js', { cache: 'no-store' }); var txt = await r.text(); var m = txt.match(/goat-style-v(\d+)/); out.innerHTML = '<p>Versión instalada: <strong>' + (m ? 'goat-style-v' + m[1] : 'No detectada') + '</strong></p>'; }
            catch (e) { out.innerHTML = errBox(api, e, 'No se pudo leer la versión.'); }
          });
        });
        el.querySelector('#cs-h-notif').addEventListener('click', async function () {
          try {
            if (typeof Notification === 'undefined') { api.toast('Este navegador no soporta notificaciones.', 'warning'); return; }
            var perm = Notification.permission;
            if (perm !== 'granted') perm = await Notification.requestPermission();
            if (perm !== 'granted') { api.toast('No se dio permiso de notificaciones.', 'warning'); return; }
            var reg = ('serviceWorker' in navigator) ? await navigator.serviceWorker.getRegistration() : null;
            if (reg && reg.showNotification) await reg.showNotification('GOAT Style Salon', { body: 'Notificación de prueba del Centro de Soporte' });
            else new Notification('GOAT Style Salon', { body: 'Notificación de prueba del Centro de Soporte' });
            api.toast('Prueba enviada a este dispositivo ✅', 'success');
          } catch (e) { api.toast('La prueba falló.', 'error'); }
        });
        el.querySelector('#cs-h-export').addEventListener('click', function (ev) {
          conCarga(ev.currentTarget, async function () {
            var out = el.querySelector('#cs-h-export-out'); var respaldo = {}; var fallos = [];
            for (var i = 0; i < TABLAS_EXPORT.length; i++) {
              try { respaldo[TABLAS_EXPORT[i]] = await api.rpc('export_data', { p_table: TABLAS_EXPORT[i] }); }
              catch (e) { fallos.push(TABLAS_EXPORT[i]); }
            }
            descargar('respaldo-goat-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(respaldo, null, 2), 'application/json');
            out.innerHTML = '<p>Respaldo descargado con ' + Object.keys(respaldo).length + ' tablas.' + (fallos.length ? ' No se pudieron exportar: ' + fallos.join(', ') + '.' : '') + '</p>';
            await api.audit('tools.export', { tablas: Object.keys(respaldo) });
          });
        });
      }
    });
  }

  /* ================================================================
     13. LEGAL
     ================================================================ */
  function registrarLegal() {
    REG.register({
      id: 'legal', title: 'Términos y políticas', icon: 'scale', color: '#dce775',
      badge: async function (api) {
        try { var s = await api.select('legal_settings', { eq: [['id', 1]], limit: 1 }); return { count: 0, level: s.length && s[0].require_reaccept ? 'warn' : null }; }
        catch (e) { return { count: 0, level: null }; }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var docs = await api.select('legal_documents', { order: 'titulo', ascending: true, limit: 100 });
          var settings = await api.select('legal_settings', { eq: [['id', 1]], limit: 1 });
          var acept = await api.select('legal_acceptances', { order: 'created_at', ascending: false, limit: 20 });
          var requireReaccept = settings.length ? !!settings[0].require_reaccept : false;
          el.innerHTML =
            '<div class="cs-setting"><div class="cs-setting-text"><strong>Exigir que todos acepten de nuevo</strong>' +
            '<small>Si está activo, todos los usuarios tendrán que aceptar los documentos de nuevo la próxima vez que entren.</small></div>' +
            interruptor('id="cs-legal-reaccept"', requireReaccept) + '</div>' +
            panel({ icon: 'file-text', title: 'Documentos', flush: true, body:
              docs.length ? docs.map(function (d) {
                return filaUI({ cls: 'cs-legal-row', lead: 'file-text', leadTone: 'gold',
                  title: E(d.titulo) + ' ' + chip('V' + d.version, 'gold'),
                  meta: '<span class="cs-mono">/' + E(d.slug) + '</span> · Actualizado: ' + api.fmtFechaHora(d.updated_at),
                  actions: btn('Editar', 'data-legal-edit="' + E(d.slug) + '"', 'ghost', 'pencil'),
                  after: '<div data-legal-editor="' + E(d.slug) + '"></div>' });
              }).join('') : vacio('file-text', 'No hay documentos legales todavía.') }) +
            panel({ icon: 'file-check', title: 'Aceptaciones recientes', flush: true, body:
              acept.length ? '<table class="cs-table"><thead><tr><th>Versión</th><th>Fecha</th><th>Dispositivo</th></tr></thead><tbody>' +
                acept.map(function (a) {
                  return '<tr><td>' + E(a.version) + '</td><td>' + api.fmtFechaHora(a.created_at) + '</td><td>' + E(String(a.user_agent || '').slice(0, 60)) + '</td></tr>';
                }).join('') + '</tbody></table>' : vacio('file-check', 'Sin aceptaciones registradas.') });
          var sw = el.querySelector('#cs-legal-reaccept');
          if (sw) sw.addEventListener('change', async function () {
            try { await api.update('legal_settings', { require_reaccept: sw.checked, updated_at: new Date().toISOString() }, [['id', 1]]); await api.audit('legal.require_reaccept', { activo: sw.checked }); api.toast(sw.checked ? 'Se exigirá aceptar de nuevo ✅' : 'Ya no se exigirá aceptar de nuevo.', 'success'); api.refreshBadges(); }
            catch (e) { sw.checked = !sw.checked; api.toast('No se pudo guardar el ajuste.', 'error'); }
          });
          el.querySelectorAll('[data-legal-edit]').forEach(function (b) { b.addEventListener('click', function () {
            var slug = b.getAttribute('data-legal-edit');
            var doc = docs.filter(function (x) { return x.slug === slug; })[0]; if (!doc) return;
            var box = el.querySelector('[data-legal-editor="' + slug + '"]');
            box.innerHTML = '<div class="cs-subpanel"><div class="cs-form">' +
              campo('Título', '<input data-legal-titulo value="' + E(doc.titulo) + '">', { cls: 'full' }) +
              campo('Contenido', '<textarea data-legal-contenido rows="14" class="cs-tall">' + E(doc.contenido || '') + '</textarea>', { cls: 'full' }) +
              '<div class="cs-form-actions">' + btn('Guardar y publicar', 'data-legal-save', 'primary') + '</div>' +
              '</div></div>';
            box.querySelector('[data-legal-save]').addEventListener('click', function (ev) {
              conCarga(ev.currentTarget, async function () {
                var nuevaVersion = (doc.version || 1) + 1;
                try {
                  await api.update('legal_documents', { titulo: box.querySelector('[data-legal-titulo]').value, contenido: box.querySelector('[data-legal-contenido]').value, version: nuevaVersion, updated_at: new Date().toISOString(), updated_by: sesionId(api) }, [['slug', slug]]);
                  await api.audit('legal.publish', { slug: slug, version: nuevaVersion });
                  api.toast('Versión ' + nuevaVersion + ' publicada ✅', 'success'); if (api.openSection) api.openSection('legal');
                } catch (e) { api.toast('No se pudo guardar el documento.', 'error'); ev.currentTarget.insertAdjacentHTML('afterend', detalles(e)); }
              });
            });
          }); });
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la sección legal.'); }
      }
    });
  }

  /* ================================================================
     14. PAPELERA (Fase 1: borrado suave)
     Todo lo que se «borra» en el panel llega aquí con quién lo borró,
     cuándo y por qué. Restaurar lo devuelve a su sitio; eliminar para
     siempre es SOLO del super administrador y exige escribir ELIMINAR
     (la RPC purge vuelve a exigir rol y palabra en el servidor).
     La lista sale de list_trash_v2, que cubre las 8 tablas en UNA sola
     Papelera. Restaurar y purgar se enrutan por tabla: las del negocio
     (ids de texto) van por las RPC _v2 de la migración 20261220110000;
     support_memos y sync_queue_log siguen con las v1 de siempre (ids
     uuid), probadas en vivo desde el 16 dic.
     ================================================================ */
  var TABLAS_PAPELERA = {
    appointments: 'Citas', clients: 'Clientes', barbers: 'Barberos',
    services: 'Servicios', products: 'Productos', memos: 'Memos de clientes',
    support_memos: 'Memos', sync_queue_log: 'Registro de sincronización'
  };
  var TABLAS_PAPELERA_V1 = { support_memos: true, sync_queue_log: true };
  function registrarPapelera() {
    REG.register({
      id: 'papelera', title: 'Papelera', icon: 'trash-2', color: '#d4af37',
      badge: async function (api) {
        try { var filas = await api.rpc('list_trash_v2'); return { count: filas.length, level: filas.length > 0 ? 'warn' : null }; }
        catch (e) {
          /* v83: si la v2 aún no existe (SQL pendiente), el contador cae a
             la v1 de siempre (memos y registro de sincronización). */
          if (esPendienteLocal(e)) {
            try { var f1 = await api.rpc('list_trash'); return { count: (f1 || []).length, level: (f1 || []).length > 0 ? 'warn' : null }; }
            catch (e1) { return { count: 0, level: null }; }
          }
          return { count: 0, level: null };
        }
      },
      render: async function (el, api) {
        cargando(el);
        var E = function (s) { return api.esc ? api.esc(s) : escLocal(s); };
        try {
          var filas = null, modoV1 = false, sinFuente = false;
          try { filas = await api.rpc('list_trash_v2'); }
          catch (eV2) {
            if (!esPendienteLocal(eV2)) throw eV2;
            /* v83: la Papelera universal (v2) todavía no existe en el
               servidor porque la migración de la Fase 1 no se ha aplicado
               (PostgREST: PGRST202). En vez del error crudo con traza que
               veía Ángel, se cae a la v1 de siempre — memos y registro de
               sincronización, en vivo desde el 16 dic — y la vista sigue
               usable, con su aviso «No conectado» para el resto. Si la v1
               tampoco respondiera, la lista muestra el mismo estado amable
               y la pestaña Historial sigue funcionando. */
            try { filas = await api.rpc('list_trash'); modoV1 = true; }
            catch (eV1) {
              if (!esPendienteLocal(eV1)) throw eV1;
              filas = []; modoV1 = true; sinFuente = true;
            }
          }
          var grupos = {};
          (filas || []).forEach(function (f) { (grupos[f.tabla] = grupos[f.tabla] || []).push(f); });
          var orden = Object.keys(TABLAS_PAPELERA).filter(function (t) { return grupos[t]; })
            .concat(Object.keys(grupos).filter(function (t) { return !TABLAS_PAPELERA[t]; }));
          /* v80: el Historial y Deshacer (Fase 2) vive como pestaña de
             esta misma sección, por orden de Ángel: una sola casa para
             lo borrado y para deshacer acciones. */
          el.innerHTML = tabsDe(api)([
              { key: 'papelera', label: 'Papelera' },
              { key: 'historial', label: 'Historial y Deshacer' }
            ], 'papelera') +
            '<div data-cs-pane="papelera">' +
            '<p class="cs-trash-note"><small>Nada de esto está borrado de verdad todavía. Restaurar lo devuelve a su sitio; eliminar para siempre es solo del super administrador.</small></p>' +
            (modoV1 ? panel({ icon: 'database', title: 'Papelera completa', actions: chip('No conectado', 'nc'), body: '<p class="cs-nc-text">Por ahora aquí ves los memos y el registro de sincronización, que ya funcionan. Las citas, clientes, barberos, servicios y productos se suman a esta misma Papelera cuando apliquemos el SQL pendiente.</p>' }) : '') +
            (filas && filas.length ? orden.map(function (t) {
              return panel({ icon: 'trash-2', title: TABLAS_PAPELERA[t] || t, flush: true, body:
                grupos[t].map(function (f) {
                  return filaUI({ cls: 'cs-trash-row', lead: 'trash-2', leadTone: 'error',
                    title: E(f.titulo || '(sin título)'),
                    meta: 'Eliminado por ' + E(f.deleted_by || '—') + (f.deleted_role ? ' (' + E(f.deleted_role) + ')' : '') + ' · ' + api.fmtFechaHora(f.deleted_at),
                    body: 'Motivo: ' + E(f.deleted_reason || '—'),
                    actions: btn('Restaurar', 'data-trash-restore="' + E(f.tabla) + '|' + E(f.id) + '"', 'ghost', 'undo-2') +
                      (f.tabla === 'barbers' ? btn('Restaurar con sus registros', 'data-trash-cascade="' + E(f.id) + '"', 'ghost', 'layers') : '') +
                      btn('Eliminar para siempre', 'data-trash-purge="' + E(f.tabla) + '|' + E(f.id) + '"', 'danger') });
                }).join('') });
            }).join('') : vacio('trash-2', sinFuente ? MSG_PENDIENTE_LOCAL : 'La papelera está vacía.')) +
            '<div id="cs-trash-modal"></div>' +
            '</div>' +
            '<div data-cs-pane="historial" hidden><div data-cs-historial></div></div>';
          function partir(b, attr) { var p = String(b.getAttribute(attr) || '').split('|'); return { tabla: p[0], id: p.slice(1).join('|') }; }
          el.querySelectorAll('[data-trash-restore]').forEach(function (b) { b.addEventListener('click', async function () {
            var d = partir(b, 'data-trash-restore');
            var ok = await api.confirm({ title: 'Restaurar registro', body: 'El registro volverá a aparecer en su sección, como si no se hubiera borrado.', confirmText: 'Restaurar' });
            if (!ok) return;
            await conCarga(b, async function () {
              try {
                if (TABLAS_PAPELERA_V1[d.tabla]) await api.rpc('restore_record', { p_table: d.tabla, p_id: d.id });
                else await api.rpc('restore_record_v2', { p_table: d.tabla, p_id: String(d.id) });
                await api.audit('trash.restore', { tabla: d.tabla, id: d.id });
                api.toast('Registro restaurado ✅', 'success'); api.refreshBadges(); if (api.openSection) api.openSection('papelera');
              } catch (e) {
                if (esPendienteLocal(e)) api.toast(MSG_PENDIENTE_LOCAL, 'info');
                else { api.toast('No se pudo restaurar.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              }
            });
          }); });
          /* FASE 2 (v79): restaurar en cascada. Al devolver a un barbero se
             ofrece recuperar también SUS registros que sigan en la papelera
             (citas y productos llevan barber_id en el servidor). Servicios y
             memos de CRM no tienen vínculo directo con el barbero en el
             esquema actual: se restauran desde su propio grupo. */
          el.querySelectorAll('[data-trash-cascade]').forEach(function (b) { b.addEventListener('click', async function () {
            var bid = b.getAttribute('data-trash-cascade');
            await conCarga(b, async function () {
              try {
                var relCitas = (await api.select('appointments', { columns: 'code,deleted_at', eq: [['barber_id', bid]], limit: 200 })).filter(function (r) { return r.deleted_at; });
                var relProds = (await api.select('products', { columns: 'id,deleted_at', eq: [['barber_id', bid]], limit: 200 })).filter(function (r) { return r.deleted_at; });
                var ok = await api.confirm({ title: 'Restaurar barbero con sus registros', confirmText: 'Restaurar todo',
                  body: 'Además del barbero, volverán de la papelera: <strong>' + relCitas.length + ' cita(s)</strong> y <strong>' + relProds.length + ' producto(s)</strong> suyos que están en la papelera. Los servicios y los memos de CRM no guardan un vínculo directo con el barbero en el servidor: si alguno es suyo, se restaura desde su propio grupo de la papelera.' });
                if (!ok) return;
                await api.rpc('restore_record_v2', { p_table: 'barbers', p_id: String(bid) });
                for (var i = 0; i < relCitas.length; i++) await api.rpc('restore_record_v2', { p_table: 'appointments', p_id: String(relCitas[i].code) });
                for (var j = 0; j < relProds.length; j++) await api.rpc('restore_record_v2', { p_table: 'products', p_id: String(relProds[j].id) });
                await api.audit('trash.restore_cascade', { barbero: bid, citas: relCitas.length, productos: relProds.length });
                api.toast('Barbero restaurado con ' + relCitas.length + ' cita(s) y ' + relProds.length + ' producto(s). ✅', 'success');
                api.refreshBadges(); if (api.openSection) api.openSection('papelera');
              } catch (e) {
                if (esPendienteLocal(e)) api.toast(MSG_PENDIENTE_LOCAL, 'info');
                else { api.toast('No se pudo restaurar en cascada.', 'error'); b.insertAdjacentHTML('afterend', detalles(e)); }
              }
            });
          }); });
          el.querySelectorAll('[data-trash-purge]').forEach(function (b) { b.addEventListener('click', function () {
            var d = partir(b, 'data-trash-purge');
            var modal = el.querySelector('#cs-trash-modal');
            modal.innerHTML = '<div class="cs-ov"><div class="cs-dialog">' +
              '<div class="cs-dialog-icon error">' + ic('triangle-alert') + '</div>' +
              '<h3>Eliminar para siempre</h3><p>Esto NO se puede deshacer. Escribe <strong>ELIMINAR</strong> para confirmar:</p>' +
              '<input id="cs-purge-word" placeholder="ELIMINAR">' +
              '<div class="cs-dialog-actions">' + btn('Volver', 'id="cs-purge-no"', 'ghost') + btn('Eliminar para siempre', 'id="cs-purge-si" disabled', 'danger') + '</div>' +
              '</div></div>';
            var input = modal.querySelector('#cs-purge-word'), si = modal.querySelector('#cs-purge-si');
            input.addEventListener('input', function () { si.disabled = input.value.trim() !== 'ELIMINAR'; });
            modal.querySelector('#cs-purge-no').addEventListener('click', function () { modal.innerHTML = ''; });
            si.addEventListener('click', async function () {
              if (input.value.trim() !== 'ELIMINAR') { api.toast('Debes escribir ELIMINAR exactamente.', 'warning'); return; }
              await conCarga(si, async function () {
                try {
                  if (TABLAS_PAPELERA_V1[d.tabla]) await api.rpc('purge_record', { p_table: d.tabla, p_id: d.id, p_confirm: 'ELIMINAR' });
                  else await api.rpc('purge_record_v2', { p_table: d.tabla, p_id: String(d.id), p_confirm: 'ELIMINAR' });
                  await api.audit('trash.purge', { tabla: d.tabla, id: d.id });
                  api.toast('Registro eliminado para siempre.', 'info'); modal.innerHTML = ''; api.refreshBadges(); if (api.openSection) api.openSection('papelera');
                } catch (e) { api.toast(esPendienteLocal(e) ? MSG_PENDIENTE_LOCAL : 'No se pudo eliminar para siempre.', esPendienteLocal(e) ? 'info' : 'error'); }
              });
            });
            try { input.focus(); } catch (e) {}
          }); });
          /* v80: la pestaña Historial carga el pintor de la Fase 2
             (soporte-fases.js) la primera vez que se abre. */
          var historialCargado = false;
          wireDe(api)(el, function (key) {
            if (key !== 'historial' || historialCargado) return;
            historialCargado = true;
            var hostHist = el.querySelector('[data-cs-historial]');
            if (hostHist && window.GOATSupportFases && typeof GOATSupportFases.pintarHistorial === 'function') {
              hostHist.innerHTML = '<p class="cs-loading">Cargando el historial…</p>';
              GOATSupportFases.pintarHistorial(hostHist, api);
            } else if (hostHist) {
              hostHist.innerHTML = errBox(api, new Error('El módulo de historial no cargó.'), 'No se pudo cargar el historial.');
            }
          });
        } catch (e) { el.innerHTML = errBox(api, e, 'No se pudo cargar la papelera.'); }
      }
    });
  }

  /* ================= Registro de las 13 secciones ================= */
  registrarSeguridad(); registrarInternet(); registrarVelocidad(); registrarDiagnostico();
  registrarSincronizacion(); registrarMemos(); registrarNotificaciones();
  registrarUsuarios(); registrarMantenimiento(); registrarErrores(); registrarHerramientas(); registrarLegal();
  registrarPapelera();
})();
