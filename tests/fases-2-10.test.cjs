// Pruebas de las FASES 2 a 10 del Centro de Soporte (frontend), con la
// estructura CONSOLIDADA de la v80: los pintores de las fases ya no son
// secciones sueltas — viven como pestañas o interiores de las secciones
// existentes (Historial en Papelera, Avisos en Notificaciones, Funciones
// en Mantenimiento, Estado en «Sistema y Seguridad», Clientes y Barberos
// en «Personas», Sesión de Soporte desde la lista de barberos).
// Honestidad de la ronda: NADA de esto se prueba contra la base de datos
// viva (la vista previa comparte el Supabase de producción). Se prueba:
//  1) Los helpers puros de soporte-fases.js (duplicados, choques,
//     huérfanas, diagnóstico, resumen de avisos, reglas sospechosas).
//  2) La estructura: soporte-fases.js solo registra citas, personas e
//     inventario y EXPORTA los demás pintores; las secciones anfitrionas
//     los enganchan con pestañas; el SW es v80; la Papelera trae la
//     restauración en cascada y Seguridad las piezas de la Fase 8.
//  3) El Centro arrancado en jsdom con un Supabase FALSO (memoria): la
//     rejilla muestra 16 secciones (22 en la v79) y las vistas
//     consolidadas abren y pintan con datos simulados, incluidos los
//     «No conectado» donde toca.
//  4) El congelamiento: md5 de notifications.js y send-push intactos, y
//     soporte-fases.js no escribe en push_tokens ni registra la sección
//     de notificaciones existente (solo aporta su vista de consulta).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');

/* ---------- 1) Helpers puros ---------- */
function cargarHelpers() {
    const context = vm.createContext({ console });
    context.window = context;
    // Un GOATSupport falso que acepta registros: así el archivo corre
    // entero (incluida la tabla de interruptores de la Fase 9).
    context.GOATSupport = { register: function () {}, sections: {} };
    vm.runInContext(read('soporte-fases.js'), context, { filename: 'soporte-fases.js' });
    return context.window.GOATSupportFases._test;
}
const J = (v) => JSON.stringify(v);
const H = cargarHelpers();
const FUT = new Date(Date.now() + 86400000).toISOString();
const FUT2 = new Date(Date.now() + 86400000 + 3600000).toISOString();

test('Fases 2-10 · duplicados: mismo barbero, cliente y día (activas)', () => {
    const citas = [
        { code: 'A', barber_id: 'g', client_email: 'x@t', date_time: FUT, duration: 40, status: 'PENDIENTE' },
        { code: 'B', barber_id: 'g', client_email: 'x@t', date_time: FUT2, duration: 40, status: 'APROBADA' },
        { code: 'C', barber_id: 'g', client_email: 'x@t', date_time: FUT, duration: 40, status: 'CANCELADA' },
        { code: 'D', barber_id: 'w', client_email: 'x@t', date_time: FUT, duration: 40, status: 'PENDIENTE' }
    ];
    const grupos = H.detectarDuplicadosCitas(citas);
    assert.equal(grupos.length, 1);
    assert.equal(J(grupos[0].map((a) => a.code).sort()), J(['A', 'B']));
});

test('Fases 2-10 · choques: rangos que se cruzan con el mismo barbero', () => {
    const citas = [
        { code: 'A', barber_id: 'g', date_time: FUT, duration: 60, status: 'PENDIENTE' },
        { code: 'B', barber_id: 'g', date_time: new Date(new Date(FUT).getTime() + 30 * 60000).toISOString(), duration: 40, status: 'PENDIENTE' },
        { code: 'C', barber_id: 'g', date_time: new Date(new Date(FUT).getTime() + 3 * 3600000).toISOString(), duration: 40, status: 'PENDIENTE' },
        { code: 'D', barber_id: 'w', date_time: FUT, duration: 60, status: 'PENDIENTE' }
    ];
    const pares = H.detectarChoquesCitas(citas);
    assert.equal(pares.length, 1);
    assert.equal(J(pares[0].map((a) => a.code).sort()), J(['A', 'B']));
});

test('Fases 2-10 · huérfanas: barbero inexistente, sin nombre, sin ficha', () => {
    const citas = [
        { code: 'OK', barber_id: 'g', client_name: 'Ana', client_id: 'c1', date_time: FUT },
        { code: 'H1', barber_id: 'fantasma', client_name: 'Ana', client_id: 'c1', date_time: FUT },
        { code: 'H2', barber_id: 'g', client_name: '', client_id: 'c1', date_time: FUT },
        { code: 'H3', barber_id: 'g', client_name: 'Ana', client_id: null, date_time: FUT }
    ];
    const huerfanas = H.detectarHuerfanas(citas, ['g', 'w']).map((a) => a.code).sort();
    assert.equal(J(huerfanas), J(['H1', 'H2', 'H3']));
});

test('Fases 2-10 · diagnóstico «por qué no ve la cita»', () => {
    const barbero = { id: 'g', name: 'Gabriel', active: true };
    assert.equal(H.problemasDeCita({ barber_id: 'g', client_name: 'Ana', client_id: 'c1', status: 'PENDIENTE', date_time: FUT }, barbero).length, 0);
    const enPapelera = H.problemasDeCita({ barber_id: 'g', client_name: 'Ana', client_id: 'c1', status: 'PENDIENTE', date_time: FUT, deleted_at: FUT }, barbero);
    assert.ok(enPapelera.some((p) => p.includes('papelera')));
    const sinBarbero = H.problemasDeCita({ barber_id: 'x', client_name: 'Ana', client_id: 'c1', status: 'PENDIENTE', date_time: FUT }, undefined);
    assert.ok(sinBarbero.some((p) => p.includes('ya no existe')));
    const cancelada = H.problemasDeCita({ barber_id: 'g', client_name: 'Ana', client_id: 'c1', status: 'CANCELADA', date_time: FUT }, barbero);
    assert.ok(cancelada.some((p) => p.includes('cancelada')));
});

test('Fases 2-10 · resumen de avisos y reglas sospechosas', () => {
    const r = H.resumirAvisos([{ estado: 'enviado' }, { estado: 'enviado' }, { estado: 'fallido' }, { estado: 'programada' }, { estado: 'cancelado' }]);
    assert.equal(J([r.enviadas, r.fallidas, r.programadas, r.canceladas]), J([2, 1, 1, 1]));
    const alertas = H.reglasSospechosas(
        [{ email: 'a@t', count: 6, last_ip: '1.1.1.1' }, { email: 'b@t', count: 1, last_ip: '2.2.2.2' }],
        [{ email: 'c@t', locked_at: '2026-12-20' }]);
    assert.ok(alertas.some((a) => a.texto.includes('a@t') && a.nivel === 'error'));
    assert.ok(alertas.some((a) => a.texto.includes('c@t')));
    assert.ok(!alertas.some((a) => a.texto.includes('b@t')));
});

test('Fases 2-10 · los interruptores sin mecanismo real quedan marcados', () => {
    const flags = H.FLAGS_F9;
    const porKey = Object.fromEntries(flags.map((f) => [f.key, f]));
    // Las 10 funciones de la especificación están:
    ['reservas', 'registro', 'login', 'tienda', 'pagos', 'avisos', 'resenas', 'panel', 'global', 'galeria']
        .forEach((k) => assert.ok(porKey[k], 'Falta el interruptor ' + k));
    // Sin mecanismo real → real:false (la UI los pinta «No conectado»):
    assert.equal(porKey.registro.real, false);
    assert.equal(porKey.login.real, false);
    assert.equal(porKey.galeria.real, false);
    // Con área de mantenimiento existente → real:true:
    assert.equal(porKey.reservas.area, 'reservas');
    assert.equal(porKey.tienda.area, 'tienda');
    assert.equal(porKey.global.area, 'global');
});

/* ---------- 2) Estructura ---------- */
test('Fases 2-10 · estructura: secciones, scripts, SW y piezas clave', () => {
    const fases = read('soporte-fases.js');
    // v80: soporte-fases.js solo registra TRES secciones propias…
    ['citas', 'personas', 'inventario']
        .forEach((id) => assert.ok(fases.includes("id: '" + id + "'"), 'Falta la sección ' + id));
    // …y las antiguas secciones sueltas ya NO se registran:
    ['historial', 'clientes-cs', 'barberos-cs', 'avisos', 'estado', 'funciones', 'sesion-soporte']
        .forEach((id) => assert.ok(!fases.includes("id: '" + id + "'"), 'La sección suelta ' + id + ' no debió registrarse en la v80'));
    // Los pintores consolidados existen y se exportan a las anfitrionas:
    ['pintarHistorial', 'pintarAvisos', 'pintarEstado', 'pintarFunciones', 'pintarClientes', 'pintarBarberos', 'abrirSesionSoporte']
        .forEach((fn) => assert.ok(fases.includes('GOATSupportFases.' + fn + ' ='), 'Falta exportar ' + fn));
    assert.ok(fases.includes('Ver su panel'), 'La Sesión de Soporte se lanza desde la lista de barberos (Fase 10)');
    assert.ok(fases.includes('No conectado'), 'La regla de honestidad está presente');
    const html = read('centro-soporte.html');
    assert.ok(html.includes('soporte-fases.js'), 'El Centro carga soporte-fases.js');
    assert.ok(html.includes('error-collector.js'), 'El Centro carga el recolector de errores');
    assert.ok(read('sw.js').includes("const CACHE = 'goat-style-v85'"), 'El SW es v84');
    const core = read('soporte-core.js');
    assert.ok(core.includes('tabsHTML') && core.includes('wireTabs'), 'El núcleo trae el componente de pestañas de la v80');
    const secciones = read('soporte-secciones.js');
    assert.ok(secciones.includes('data-trash-cascade'), 'La Papelera trae la restauración en cascada (Fase 2)');
    assert.ok(secciones.includes('pintarHistorial'), 'Papelera engancha el Historial como pestaña (v80)');
    assert.ok(secciones.includes('pintarAvisos'), 'Notificaciones engancha la consulta de avisos como pestaña (v80)');
    assert.ok(secciones.includes('pintarFunciones'), 'Mantenimiento pinta las Funciones del sitio dentro (v80)');
    assert.ok(secciones.includes('pintarEstado'), 'Seguridad engancha el Estado del sistema como pestaña (v80)');
    assert.ok(secciones.includes('Sistema y Seguridad'), 'La sección se llama «Sistema y Seguridad» (v80)');
    assert.ok(secciones.includes('staff_sessions'), 'Seguridad lee las sesiones del personal (Fase 8)');
    assert.ok(secciones.includes('reglasSospechosas'), 'Seguridad aplica las reglas de actividad sospechosa (Fase 8)');
    assert.ok(secciones.includes('Verificación en dos pasos'), 'Seguridad trae la preparación de 2FA (Fase 8)');
    const css = read('centro-soporte.css');
    ['.cs-tabs', '.cs-tab', '.cs-filters', '.cs-input', '.cs-select', '.cs-cols', '.cs-actions', '.cs-note-info', '.cs-note-warn']
        .forEach((cls) => assert.ok(css.includes(cls), 'Falta la regla CSS ' + cls + ' (pulido v80)'));
    const sql = read('supabase/migrations/20261220130000_fases_2_a_10_pendientes.sql');
    assert.ok(sql.includes('NO APLICAR') && sql.includes('barber_blocked_days') && sql.includes('feature_flags'),
        'El documento SQL consolidado existe y está marcado como no aplicado');
});

test('Fases 2-10 · congelamiento de notificaciones intacto', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f', 'notifications.js cambió');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99', 'send-push cambió');
    const fases = read('soporte-fases.js');
    assert.ok(!fases.includes("REG.register('notificaciones'"), 'La Fase 6 NO registra ni pisa la sección Notificaciones existente');
    assert.ok(!fases.includes('register_push_token'), 'La Fase 6 no registra tokens');
    assert.ok(!/insert\('push_tokens'\)|update\('push_tokens'\)|remove\('push_tokens'\)/.test(fases),
        'La Fase 6 no escribe en push_tokens (solo lee conteos)');
    assert.ok(!fases.includes("src=\"notifications.js\"") && !fases.includes('notifications.js?v'),
        'soporte-fases.js no carga el archivo congelado (solo lo menciona en un comentario)');
});

/* ---------- 3) El Centro en jsdom con Supabase falso ---------- */
const JSDOM_PATH = (() => {
    try { return require.resolve('jsdom', { paths: [path.join(__dirname, '..')] }); }
    catch (e) {
        const alt = path.join(process.env.HOME, 'workspace', '.pwtest-scratch', 'node_modules', 'jsdom');
        return require.resolve(alt);
    }
})();
const { JSDOM, VirtualConsole, requestInterceptor } = require(JSDOM_PATH);

function filasFalsas(tabla) {
    const ahora = new Date().toISOString();
    const futuro = new Date(Date.now() + 86400000).toISOString();
    const futuro2 = new Date(Date.now() + 86400000 + 2 * 3600000).toISOString();
    const datos = {
        audit_log: [{ id: 'a1', action: 'borrar', target_type: 'appointments', target_id: 'GS-1', actor_email: 'admin@test', created_at: ahora, before_data: { code: 'GS-1' }, after_data: null }],
        appointments: [
            { code: 'GS-1', client_name: 'Juan Prueba', client_email: 'juan@test', client_id: 'c1', barber_id: 'gabriel', service: 'Corte', price: '$25', status: 'PENDIENTE', date_time: futuro, duration: 40, deleted_at: null },
            { code: 'GS-2', client_name: 'Juan Prueba', client_email: 'juan@test', client_id: 'c1', barber_id: 'gabriel', service: 'Corte', price: '$25', status: 'PENDIENTE', date_time: futuro2, duration: 40, deleted_at: null },
            { code: 'GS-3', client_name: 'Ana Sola', client_email: '', client_id: null, barber_id: 'fantasma', service: 'Corte', price: '$25', status: 'PENDIENTE', date_time: futuro, duration: 40, deleted_at: null }
        ],
        barbers: [{ id: 'gabriel', name: 'Gabriel Ortiz', active: true, schedule: 'Lun a Sáb · 9:00 AM – 6:00 PM', deleted_at: null }],
        clients: [{ id: 'c1', name: 'Juan Prueba', phone: '787-000-0000', email: 'juan@test', birth_date: null, deleted_at: null }],
        profiles: [
            { id: 'u1', email: 'admin@test', nombre: 'Admin', barber_id: null, role: 'super_admin', estado: 'activo', ultimo_login_at: ahora },
            { id: 'u2', email: 'gaby@test', nombre: 'Gabriel', barber_id: 'gabriel', role: 'admin', estado: 'activo', ultimo_login_at: ahora }
        ],
        notifications_log: [{ id: 'l1', audiencia: 'barberos', destinatario: '', titulo: 'Aviso que falló', cuerpo: 'cuerpo', estado: 'fallido', error: 'error simulado', created_at: ahora, programada_para: null }],
        notifications: [{ id: 'n1', audience: 'staff', type: 'masiva', title: 'Hola equipo', created_at: ahora, appointment_code: null }],
        push_tokens: [{ id: 't1', barber_id: 'gabriel' }],
        maintenance: [],
        products: [{ id: 'p1', name: 'Pomada X', price: '$15', stock: -2, sold: 3, barber_id: 'gabriel', active: true, image_url: '', deleted_at: null }],
        discounts: [], memos: [], support_memos: [], error_logs: [],
        login_attempts: [], account_locks: [], staff_sessions: [{ user_id: 'u1', barber_id: null, user_agent: 'jsdom', signed_in_at: ahora }]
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
            if (name === 'send_mass_notification') return { data: { inserted: 1 }, error: null };
            if (name === 'booking_busy_slots') return { data: [], error: null };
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

test('Fases 2-10 · el Centro arranca y la rejilla muestra las 16 secciones consolidadas', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const texto = await esperar(() => {
            const t = w.document.querySelector('#cs-grid').textContent;
            return t.includes('Personas') ? t : null;
        });
        // Las vistas de las fases viven DENTRO de estas tarjetas:
        ['Personas', 'Centro de Citas', 'Inventario', 'Sistema y Seguridad', 'Papelera', 'Notificaciones', 'Mantenimiento']
            .forEach((t) => assert.ok(texto.includes(t), 'La rejilla no muestra «' + t + '»'));
        // …y ya no existen como tarjetas sueltas (eran 22; ahora 16):
        ['Historial y Deshacer', 'Avisos (consulta)', 'Estado del sistema', 'Funciones del sitio',
         'Clientes (gestión)', 'Barberos (gestión)', 'Sesión de Soporte']
            .forEach((t) => assert.ok(!texto.includes(t), 'La rejilla no debió mostrar la tarjeta suelta «' + t + '»'));
        const tarjetas = w.document.querySelectorAll('#cs-grid [data-section]');
        assert.equal(tarjetas.length, 16, 'El Centro consolidado tiene 16 secciones');
    } finally { w.close(); }
});

test('Fases 2-10 · Citas pinta duplicados y huérfanas; las Funciones viven en Mantenimiento', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('[data-section="citas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const cuerpo = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Revisión automática') ? t : null;
        });
        assert.ok(cuerpo.includes('Posibles duplicados'), 'No se detectó el duplicado simulado');
        assert.ok(cuerpo.includes('huérfanas'), 'No se detectó la cita huérfana simulada');
        assert.ok(cuerpo.includes('Días bloqueados'), 'Falta el panel de días bloqueados');
        const volver = w.document.querySelector('#cs-section-back');
        if (volver) volver.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const cardM = await esperar(() => w.document.querySelector('#cs-grid [data-section="mantenimiento"]'));
        cardM.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const fn = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Interruptores') ? t : null;
        });
        assert.ok(fn.includes('Botones de emergencia'), 'Las emergencias de la v78 siguen en Mantenimiento');
        assert.ok(fn.includes('Reservas en línea'), 'Falta el interruptor de reservas');
        assert.ok(fn.includes('No conectado'), 'Los interruptores sin mecanismo deben decir «No conectado»');
    } finally { w.close(); }
});

test('Fases 2-10 · Historial (pestaña de Papelera) ofrece Deshacer y la consulta de Avisos (pestaña de Notificaciones) es de solo lectura', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const cardP = await esperar(() => w.document.querySelector('#cs-grid [data-section="papelera"]'));
        cardP.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const tabH = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="historial"]'));
        tabH.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const hist = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Historial del sistema') ? t : null;
        });
        assert.ok(hist.includes('Deshacer'), 'El borrado simulado debe ofrecer Deshacer');
        const volver = w.document.querySelector('#cs-section-back');
        if (volver) volver.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const cardN = await esperar(() => w.document.querySelector('#cs-grid [data-section="notificaciones"]'));
        cardN.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const tabC = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="consulta"]'));
        tabC.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const av = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Avisos fallidos') ? t : null;
        });
        assert.ok(av.includes('Errores de Firebase') && av.includes('No conectado'),
            'El panel de Firebase debe estar presente y marcado «No conectado»');
        assert.ok(av.includes('Dispositivos por usuario'), 'Falta el conteo de dispositivos');
    } finally { w.close(); }
});

test('Fases 2-10 · Personas: Clientes y Barberos en pestañas, con «Ver su panel» en el barbero con cuenta', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="personas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const cli = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Juan Prueba') ? t : null;
        });
        assert.ok(cli.includes('Clientes'), 'La pestaña de Clientes no pintó');
        const tabB = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="barberos"]'));
        tabB.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const bar = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Gabriel Ortiz') ? t : null;
        });
        assert.ok(bar.includes('Ver su panel'), 'El barbero con cuenta debe ofrecer «Ver su panel» (Sesión de Soporte)');
    } finally { w.close(); }
});

test('Fases 2-10 · el Estado del sistema vive como pestaña de «Sistema y Seguridad»', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="seguridad"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const tabE = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="estado"]'));
        tabE.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const est = await esperar(() => {
            const t = w.document.querySelector('#cs-section-body').textContent;
            return t.includes('Pruebas de conexión') ? t : null;
        });
        assert.ok(est.includes('Base de datos Supabase'), 'Falta la prueba real de la base de datos');
    } finally { w.close(); }
});
