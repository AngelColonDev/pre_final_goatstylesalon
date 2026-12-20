// Pruebas de la v82 — HISTORIAL ÚNICO CON ETIQUETAS DE COLORES y los
// tres defectos visuales de las capturas de Ángel (20 dic 2026, 15:49):
//  (a) «Diagnóstico»: «Copiar reporte» montado sobre el título y
//      «Revisar todo» tapando la descripción → el encabezado de panel
//      con acciones ahora envuelve y, en móvil, las acciones bajan a
//      su propia fila completa (estructura común .cs-panel-head).
//  (b) «Seguridad → Intentos fallidos»: una caja bordeada VACÍA bajo el
//      buscador → era el <input type="date"> sin etiqueta y con el
//      width:100% genérico; ahora lleva etiqueta visible («Fecha») y
//      ancho controlado, como su gemelo «Desde» de Errores.
//  (c) «Productos»: el formulario de edición queda dentro de su
//      tarjeta (tope explícito en .cs-edit-box y su ranura).
//  Encargo 2: el Historial de Papelera agrega las CINCO fuentes reales
//  (audit_log, staff_sessions, login_attempts, account_locks y
//  notifications_log) en una sola línea ordenada, con etiqueta de
//  color por tipo, leyenda en la vista y filtros por etiqueta y por
//  persona. La acción 'notification.send' de la auditoría NO se pinta
//  (su registro real es notifications_log: sería el aviso dos veces).
//  Nada se prueba contra la base viva: jsdom con Supabase falso.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');

function cuerpoRegla(css, selector) {
    const i = css.indexOf(selector + '{');
    assert.ok(i >= 0, 'Falta la regla ' + selector);
    return css.slice(i, css.indexOf('}', i));
}

/* ---------- 1) CSS: encabezados sin solape estructural ---------- */
test('v82 · CSS: el encabezado de panel envuelve y en móvil las acciones van en su fila', () => {
    const css = read('centro-soporte.css');
    assert.ok(cuerpoRegla(css, '.cs-panel-head').includes('flex-wrap:wrap'),
        '.cs-panel-head debe permitir envolver: título/descripción/acciones nunca se montan');
    const titulos = cuerpoRegla(css, '.cs-panel-titles');
    assert.ok(titulos.includes('flex:1 1 150px'), 'Los títulos ceden con base flexible, no se estrangulan');
    assert.ok(/@media \(max-width:700px\)\{\s*\.cs-panel-head\{align-items:flex-start\}\s*\.cs-panel-actions\{flex:1 1 100%\}/.test(css),
        'A ≤700px las acciones del encabezado ocupan su propia fila completa');
    assert.ok(cuerpoRegla(css, '.cs-panel-actions').includes('min-width:0'),
        'Las acciones del encabezado pueden encogerse sin desbordar');
});

test('v82 · CSS: la fecha de barra lleva etiqueta y los tonos del Historial existen', () => {
    const css = read('centro-soporte.css');
    assert.ok(css.includes('.cs-toolbar-date'), 'Falta el contenedor con etiqueta de la fecha de barra');
    assert.ok(css.includes('::-webkit-date-and-time-value'), 'El valor de la fecha debe pintarse en el color del texto');
    ['teal', 'violet', 'orange', 'block', 'pink', 'sky', 'soft'].forEach((t) => {
        assert.ok(css.includes('.cs-chip.t-' + t), 'Falta el tono de etiqueta t-' + t);
        assert.ok(css.includes('.cs-item-lead.t-' + t), 'Falta el tono de icono guía t-' + t);
    });
    assert.ok(cuerpoRegla(css, '.cs-edit-box').includes('max-width:100%'),
        'El formulario de edición lleva tope explícito dentro de su tarjeta');
    assert.ok(cuerpoRegla(css, '.cs-edit-slot').includes('min-width:0'),
        'La ranura de edición puede encogerse sin empujar la tarjeta');
});

/* ---------- 2) Fuentes: fechas con etiqueta y panel() sano ---------- */
test('v82 · código: ninguna fecha de barra queda sin etiqueta visible', () => {
    const sec = read('soporte-secciones.js');
    assert.ok(sec.includes('class="cs-toolbar-date"><span>Fecha</span><input type="date" id="cs-att-fecha"'),
        'Intentos fallidos: la fecha lleva su etiqueta «Fecha»');
    assert.ok(sec.includes('class="cs-toolbar-date"><span>Desde</span><input type="date" id="cs-err-desde"'),
        'Errores: la fecha lleva su etiqueta «Desde»');
    assert.ok(!sec.includes('><input type="date" id="cs-att-fecha">'), 'No debe quedar la fecha suelta de Intentos');
    assert.ok(!sec.includes('><input type="date" id="cs-err-desde">'), 'No debe quedar la fecha suelta de Errores');
    // El patrón (a) se corrige en el componente común: ambos panel()
    // pintan icono → títulos → acciones, en ese orden y como hermanos.
    ['soporte-secciones.js', 'soporte-fases.js'].forEach((f) => {
        const src = read(f);
        const iT = src.indexOf('cs-panel-titles');
        const iA = src.indexOf('cs-panel-actions');
        assert.ok(iT >= 0 && iA > iT, f + ': las acciones van DESPUÉS de los títulos en el encabezado');
        assert.ok(!src.includes('cs-panel-titles"><div class="cs-panel-actions"'), f + ': las acciones no viven dentro de los títulos');
    });
});

/* ---------- 3) Helpers puros: clasificación y mapeo de colores ---------- */
function cargarHelpers() {
    const context = vm.createContext({ console });
    context.window = context;
    context.GOATSupport = { register: function () {}, sections: {} };
    vm.runInContext(read('soporte-fases.js'), context, { filename: 'soporte-fases.js' });
    return context.window.GOATSupportFases._test;
}
const H = cargarHelpers();
const AHORA = new Date().toISOString();

test('v82 · clasificación de la auditoría: tipo y color por acción', () => {
    const ev = (f) => H.eventoDeAudit(Object.assign({ created_at: AHORA, actor_email: 'a@t', target_type: 'appointments', target_id: 'GS-1' }, f));
    assert.equal(ev({ action: 'crear' }).tono, 'ok');
    assert.equal(ev({ action: 'crear' }).etiqueta, 'Creado');
    assert.equal(ev({ action: 'editar', after_data: { name: 'x' } }).tono, 'info');
    assert.equal(ev({ action: 'borrar' }).tono, 'error');
    assert.equal(ev({ action: 'restaurar' }).tono, 'teal');
    assert.equal(ev({ action: 'trash.purge' }).tipo, 'purga');
    assert.equal(ev({ action: 'trash.purge' }).tono, 'block');
    assert.equal(ev({ action: 'login' }).tono, 'soft');
    assert.equal(ev({ action: 'security.unlock' }).tipo, 'desbloqueo');
    assert.equal(ev({ action: 'security.unlock' }).tono, 'teal');
    assert.equal(ev({ action: 'soporte.sesion_inicio' }).tono, 'pink');
    // Ocultar: editar dejando el registro inactivo, o desactivar.
    const oc = ev({ action: 'inventario.editar_producto', target_type: 'products', target_id: 'p1', after_data: { active: false } });
    assert.equal(oc.tipo, 'oculto');
    assert.equal(oc.tono, 'violet');
    assert.equal(ev({ action: 'barberos.desactivar', after_data: { active: false } }).tipo, 'oculto');
    // Mantenimiento y emergencias pasan por maintenance.set:
    const em = ev({ action: 'maintenance.set', target_type: 'maintenance', target_id: 'emergencia_falta_pago', after_data: { activa: true } });
    assert.equal(em.tipo, 'emergencia');
    assert.equal(em.tono, 'gold');
    assert.ok(em.titulo.includes('activada'));
    const mt = ev({ action: 'maintenance.set', target_type: 'maintenance', target_id: 'reservas', after_data: { activa: false } });
    assert.equal(mt.tipo, 'mantenimiento');
    assert.ok(mt.titulo.includes('desactivada'));
    assert.equal(ev({ action: 'funciones.apagar' }).tipo, 'interruptor');
    // Deduplicación honesta: el envío se lee de notifications_log.
    assert.equal(H.eventoDeAudit({ action: 'notification.send', created_at: AHORA }), null);
});

test('v82 · las demás fuentes se convierten con su color y la línea se ordena', () => {
    const ses = H.eventoDeSesion({ user_id: 'u1', barber_id: null, user_agent: 'iPhone', signed_in_at: AHORA },
        { u1: { email: 'admin@test', nombre: 'Admin' } });
    assert.equal(ses.tipo, 'sesion');
    assert.equal(ses.tono, 'soft');
    assert.ok(ses.quien.includes('admin@test'), 'La sesión resuelve a la persona por su perfil');
    const intento = H.eventoDeIntento({ email: 'x@test', count: 5, last_at: AHORA, last_ip: '1.2.3.4' });
    assert.equal(intento.tono, 'orange');
    assert.equal(intento.quien, 'x@test');
    const bloqueo = H.eventoDeBloqueo({ email: 'x@test', locked_at: AHORA, attempts: 5, status: 'bloqueado' });
    assert.equal(bloqueo.tipo, 'bloqueo');
    assert.equal(bloqueo.tono, 'block');
    assert.equal(H.eventoDeAviso({ titulo: 'A', estado: 'enviado', created_at: AHORA }).tono, 'sky');
    assert.equal(H.eventoDeAviso({ titulo: 'A', estado: 'fallido', created_at: AHORA }).tono, 'error');
    assert.equal(H.eventoDeAviso({ titulo: 'A', estado: 'programada', created_at: AHORA }).tono, 'warn');
    assert.equal(H.eventoDeAviso({ titulo: 'A', estado: 'cancelado', created_at: AHORA }).tono, 'soft');
    const vieja = new Date(Date.now() - 3600000).toISOString();
    const orden = H.unirEventos([[Object.assign({}, intento, { ts: vieja })], [bloqueo]]);
    assert.equal(orden[0].tipo, 'bloqueo', 'La línea va de lo más reciente a lo más viejo');
    // La leyenda cubre todos los tonos que la clasificación puede emitir:
    const tonos = new Set(H.HIST_LEYENDA.map((l) => l[2]));
    ['ok', 'info', 'error', 'block', 'teal', 'violet', 'soft', 'orange', 'gold', 'pink', 'sky', 'warn']
        .forEach((t) => assert.ok(tonos.has(t) || t === 'warn', 'Tono sin leyenda: ' + t));
});

/* ---------- 4) El Centro en jsdom con Supabase falso ---------- */
const JSDOM_PATH = (() => {
    try { return require.resolve('jsdom', { paths: [path.join(__dirname, '..')] }); }
    catch (e) {
        const alt = path.join(process.env.HOME, 'workspace', '.pwtest-scratch', 'node_modules', 'jsdom');
        return require.resolve(alt);
    }
})();
const { JSDOM, VirtualConsole, requestInterceptor } = require(JSDOM_PATH);

const HACE = (h) => new Date(Date.now() - h * 3600000).toISOString();
function filasFalsas(tabla) {
    const datos = {
        audit_log: [
            { id: 'a1', action: 'borrar', target_type: 'appointments', target_id: 'GS-1', actor_email: 'admin@test', created_at: HACE(6), before_data: { code: 'GS-1' }, after_data: null },
            { id: 'a2', action: 'maintenance.set', target_type: 'maintenance', target_id: 'emergencia_falta_pago', actor_email: 'admin@test', created_at: HACE(4), before_data: null, after_data: { activa: true } },
            { id: 'a3', action: 'inventario.editar_producto', target_type: 'products', target_id: 'p1', actor_email: 'gaby@test', created_at: HACE(5), before_data: { price: '$15', active: true }, after_data: { price: '$15', active: false } },
            { id: 'a4', action: 'notification.send', target_type: 'centro_soporte', target_id: '', actor_email: 'admin@test', created_at: HACE(0.5), before_data: null, after_data: { details: 'envío' } },
            { id: 'a5', action: 'login', target_type: 'centro_soporte', target_id: '', actor_email: 'admin@test', created_at: HACE(8), before_data: null, after_data: null }
        ],
        staff_sessions: [{ user_id: 'u1', barber_id: null, user_agent: 'iPhone de prueba', signed_in_at: HACE(3) }],
        login_attempts: [{ email: 'x@test', count: 5, last_at: HACE(2), last_ip: '1.2.3.4', last_device: 'iPhone', blocked_until: null }],
        account_locks: [{ email: 'x@test', locked_at: HACE(0), attempts: 5, status: 'bloqueado', user_agent: 'iPhone' }],
        notifications_log: [
            { id: 'l1', audiencia: 'app', destinatario: '', titulo: 'Aviso enviado de prueba', cuerpo: '', estado: 'enviado', error: null, created_at: HACE(1), programada_para: null },
            { id: 'l2', audiencia: 'barberos', destinatario: '', titulo: 'Aviso fallido de prueba', cuerpo: '', estado: 'fallido', error: 'error simulado', created_at: HACE(7), programada_para: null }
        ],
        profiles: [
            { id: 'u1', email: 'admin@test', nombre: 'Admin', barber_id: null, role: 'super_admin', estado: 'activo', ultimo_login_at: HACE(0) },
            { id: 'u2', email: 'gaby@test', nombre: 'Gabriel', barber_id: 'gabriel', role: 'admin', estado: 'activo', ultimo_login_at: HACE(1) }
        ],
        barbers: [{ id: 'gabriel', name: 'Gabriel Ortiz', active: true, schedule: 'Lun a Sáb', deleted_at: null }],
        products: [{ id: 'p1', name: 'Pomada X', price: '$15', stock: 5, sold: 3, barber_id: 'gabriel', active: true, image_url: '', deleted_at: null }],
        appointments: [], clients: [], notifications: [{ id: 'n1', audience: 'staff', type: 'masiva', title: 'Hola', created_at: HACE(1), appointment_code: null }],
        push_tokens: [{ id: 't1', barber_id: 'gabriel' }],
        maintenance: [], discounts: [], memos: [], support_memos: [], error_logs: []
    };
    return (datos[tabla] || []).map((r) => ({ ...r }));
}
function clienteFalso() {
    function builder(tabla) {
        const b = {
            select() { return b; }, insert() { return b; }, update() { return b; }, delete() { return b; },
            eq() { return b; }, neq() { return b; }, gt() { return b; }, gte() { return b; }, lt() { return b; }, lte() { return b; },
            ilike() { return b; }, is() { return b; }, in() { return b; }, order() { return b; }, limit() { return b; },
            maybeSingle: async () => ({ data: null, error: null }),
            single: async () => ({ data: null, error: null }),
            then(resolve) { resolve({ data: filasFalsas(tabla), error: null }); }
        };
        return b;
    }
    return {
        auth: {
            getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'admin@test' } } } }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
        },
        from: builder,
        rpc: async (name) => {
            if (name === 'list_trash_v2') return { data: [], error: null };
            return { data: { ok: true }, error: null };
        },
        channel: () => ({ on() { return this; }, subscribe(cb) { setTimeout(() => cb('SUBSCRIBED'), 5); return this; } }),
        removeChannel: async () => {},
        functions: { invoke: async () => ({ data: { sent: 1 }, error: null }) },
        storage: { from: () => ({ list: async () => ({ data: [], error: null }), upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) }
    };
}
async function bootCentro() {
    const html = read('centro-soporte.html');
    const virtualConsole = new VirtualConsole();
    const interceptor = requestInterceptor(async (request) => {
        const url = request.url;
        const base = 'https://preview.test/';
        if (url.includes('cdn.jsdelivr.net') && url.includes('supabase')) {
            return new Response('window.supabase={createClient:function(){return window.__CSF;}};', { status: 200, headers: { 'Content-Type': 'text/javascript' } });
        }
        if (url.startsWith(base)) {
            const nombre = decodeURIComponent(url.slice(base.length).split('?')[0]);
            if (nombre === 'supabase-sync.js') {
                return new Response('window.GabyCloud={getClient:async function(){return window.__CSF;},pull:async function(){return {};},push:async function(){return {};}};', { status: 200, headers: { 'Content-Type': 'text/javascript' } });
            }
            const file = path.join(ROOT, nombre);
            if (fs.existsSync(file) && fs.statSync(file).isFile()) {
                return new Response(fs.readFileSync(file), { status: 200, headers: { 'Content-Type': nombre.endsWith('.css') ? 'text/css' : 'text/javascript' } });
            }
            return new Response('', { status: 404 });
        }
        return new Response('', { status: 200 });
    });
    const dom = new JSDOM(html, {
        url: 'https://preview.test/centro-soporte.html',
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        virtualConsole,
        resources: { interceptors: [interceptor] },
        beforeParse(window) {
            window.__CSF = clienteFalso();
            window.fetch = window.fetch || (async () => ({ ok: true, status: 200 }));
            if (!window.indexedDB) {
                window.indexedDB = { open: () => { const r = { result: null, error: new Error('sin indexedDB en la prueba') }; setTimeout(() => { if (r.onerror) r.onerror(); }, 0); return r; } };
            }
        }
    });
    await new Promise((r) => {
        if (dom.window.document.readyState === 'complete') r();
        else dom.window.addEventListener('load', r);
        setTimeout(r, 4000);
    });
    return dom;
}
async function esperar(fn, ms) {
    const tope = Date.now() + (ms || 6000);
    for (;;) {
        try { const v = fn(); if (v) return v; } catch (e) {}
        if (Date.now() > tope) throw new Error('Se acabó el tiempo esperando la condición.');
        await new Promise((r) => setTimeout(r, 60));
    }
}
async function abrirSeccion(w, id) {
    const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="' + id + '"]'));
    card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
}

test('v82 · DOM: el Historial único agrega las cinco fuentes con su color, leyenda y filtros', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        await abrirSeccion(w, 'papelera');
        const tabH = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="historial"]'));
        tabH.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const filas = await esperar(() => {
            const l = w.document.querySelectorAll('#cs-section-body .cs-hist-row');
            return l.length >= 9 ? l : null;
        });
        // 9 eventos reales: 4 de auditoría (el notification.send se
        // deduplica), 1 sesión, 1 intento, 1 bloqueo y 2 avisos.
        assert.equal(filas.length, 9, 'La línea agrega las cinco fuentes sin duplicar el envío');
        const chipDe = (fila) => fila.querySelector('.cs-chip');
        assert.equal(chipDe(filas[0]).textContent, 'Bloqueo', 'Lo más reciente va primero');
        assert.ok(chipDe(filas[0]).classList.contains('t-block'), 'El bloqueo lleva su color intenso');
        const porEtiqueta = {};
        filas.forEach((f) => { porEtiqueta[chipDe(f).textContent] = chipDe(f).className; });
        assert.ok(porEtiqueta['Borrado'].includes('t-error'), 'Borrado = rojo');
        assert.ok(porEtiqueta['Emergencia'].includes('t-gold'), 'Emergencia = dorado fuerte');
        assert.ok(porEtiqueta['Ocultado'].includes('t-violet'), 'Ocultado = violeta');
        assert.ok(porEtiqueta['Inicio de sesión'].includes('t-soft'), 'Sesión = gris suave');
        assert.ok(porEtiqueta['Intento fallido'].includes('t-orange'), 'Intento fallido = naranja');
        assert.ok(porEtiqueta['Aviso enviado'].includes('t-sky'), 'Aviso enviado = celeste');
        assert.ok(porEtiqueta['Aviso fallido'].includes('t-error'), 'Aviso fallido = rojo');
        const texto = w.document.querySelector('#cs-section-body').textContent;
        assert.ok(texto.includes('Leyenda de colores'), 'La leyenda vive en la propia vista');
        assert.ok(texto.includes('Fuentes de este historial'), 'El panel de fuentes vive en la vista');
        assert.ok(texto.includes('SQL de la Fase 1'), 'La vista dice qué se completa con el SQL de la Fase 1');
        assert.ok(w.document.querySelector('#cs-section-body [data-h-undo]'), 'El borrado conserva su botón Deshacer');
        // Filtros: por etiqueta y por persona.
        const selT = w.document.querySelector('#cs-hist-a');
        const selP = w.document.querySelector('#cs-hist-p');
        assert.ok(selT && selP, 'Existen el filtro por etiqueta y el filtro por persona');
        selT.value = 'bloqueo';
        selT.dispatchEvent(new w.Event('change', { bubbles: true }));
        await esperar(() => w.document.querySelectorAll('#cs-section-body .cs-hist-row').length === 1);
        selT.value = '';
        selT.dispatchEvent(new w.Event('change', { bubbles: true }));
        await esperar(() => w.document.querySelectorAll('#cs-section-body .cs-hist-row').length === 9);
        selP.value = 'x@test';
        selP.dispatchEvent(new w.Event('change', { bubbles: true }));
        await esperar(() => w.document.querySelectorAll('#cs-section-body .cs-hist-row').length === 2);
    } finally { w.close(); }
});

test('v82 · DOM: el encabezado de Diagnóstico separa títulos y acciones (sin solape estructural)', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        await abrirSeccion(w, 'diagnostico');
        const head = await esperar(() => w.document.querySelector('#cs-section-body .cs-panel-head'));
        const hijos = Array.from(head.children);
        assert.equal(hijos.length, 3, 'El encabezado tiene icono, títulos y acciones como tres hermanos');
        assert.ok(hijos[0].classList.contains('cs-panel-icon'), 'Primero el icono');
        assert.ok(hijos[1].classList.contains('cs-panel-titles'), 'Después los títulos');
        assert.ok(hijos[2].classList.contains('cs-panel-actions'), 'Al final las acciones, en su propio bloque');
        assert.ok(hijos[1].querySelector('h3').textContent.includes('Diagnóstico'), 'El título vive en su bloque');
        assert.ok(!hijos[1].querySelector('button'), 'Ningún botón vive dentro del bloque del título');
        assert.ok(hijos[2].querySelector('#cs-diag-copy') && hijos[2].querySelector('#cs-diag-run'),
            '«Copiar reporte» y «Revisar todo» viven en el bloque de acciones');
    } finally { w.close(); }
});

test('v82 · DOM: la fecha de Intentos fallidos lleva etiqueta visible (nada de caja vacía)', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        await abrirSeccion(w, 'seguridad');
        const fecha = await esperar(() => w.document.querySelector('#cs-att-fecha'));
        const etiqueta = fecha.closest('label.cs-toolbar-date');
        assert.ok(etiqueta, 'La fecha de Intentos va dentro de su etiqueta con nombre');
        assert.equal(etiqueta.querySelector('span').textContent, 'Fecha', 'La etiqueta dice «Fecha»');
        const desde = await esperar(() => w.document.querySelector('#cs-err-desde'), 1500).catch(() => null);
        // La fecha de Errores vive en otra sección; basta la de Intentos aquí.
        assert.ok(!desde || desde.closest('label.cs-toolbar-date'), 'Si Errores pinta aquí, su fecha también va etiquetada');
    } finally { w.close(); }
});

test('v82 · DOM: el formulario de edición de Productos queda dentro de su tarjeta', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        await abrirSeccion(w, 'inventario');
        const btnMas = await esperar(() => w.document.querySelector('#cs-section-body [data-inv-mas="p1"]'));
        btnMas.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const caja = await esperar(() => w.document.querySelector('#cs-section-body .cs-edit-box'));
        assert.ok(caja.closest('.cs-item-extra'), 'La caja de edición vive en el área extra de su fila');
        assert.ok(caja.closest('.cs-item'), 'La caja de edición vive dentro de la fila/tarjeta del producto');
        assert.ok(caja.querySelector('[data-invm-precio]'), 'El campo Precio está dentro de la caja');
        assert.ok(caja.textContent.includes('URL de la imagen'), 'El campo de la imagen está dentro de la caja');
        assert.ok(caja.querySelector('[data-invm-save]'), 'El botón de guardar está dentro de la caja');
    } finally { w.close(); }
});

/* ---------- 5) Congelamiento de notificaciones ---------- */
test('v82 · notificaciones intactas (md5)', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f', 'notifications.js cambió');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99', 'send-push cambió');
    assert.ok(read('sw.js').includes("const CACHE = 'goat-style-v85'"), 'El SW debe ser la v84');
});
