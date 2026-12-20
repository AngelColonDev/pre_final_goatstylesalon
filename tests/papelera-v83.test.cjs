// Pruebas de la v83 — PAPELERA SIN ERROR CRUDO (reporte de Ángel desde
// su iPhone, 20 dic 2026 16:17 AST): la Papelera pintaba la traza
// «rpc@…soporte-core.js:141:46 @…soporte-secciones.js:1806:36».
// Causa: list_trash_v2 y las RPC _v2 aún no existen en Supabase (la
// migración 20261220110000 no se ha aplicado → PostgREST PGRST202) y
// errorHtml pintaba err.stack completo dentro de la vista.
// Arreglo probado aquí, sin tocar la base viva (jsdom + Supabase falso):
//  1) El núcleo clasifica el error «todavía no existe» (PGRST202/204/205)
//     y errorHtml NUNCA pinta trazas: pendiente = «No conectado — esta
//     parte se activa cuando apliquemos el SQL pendiente»; fallo real =
//     aviso corto y humano.
//  2) La Papelera cae a list_trash() v1 (memos y registro de
//     sincronización) con su panel «No conectado» para el resto, y
//     restaurar de esas filas sigue funcionando por la RPC v1.
//  3) El «Deshacer» del Historial ante restore_record_v2 ausente avisa
//     «No conectado», sin el mensaje técnico del servidor.
//  4) Si ni la v1 existe, la Papelera muestra el estado amable y la
//     pestaña Historial sigue viva.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');
const MSG_NC = 'No conectado — esta parte se activa cuando apliquemos el SQL pendiente.';
const TRAZA = /PGRST202|Could not find|schema cache|soporte-core\.js|soporte-secciones\.js|soporte-fases\.js/;

/* ---------- 1) Código fuente: clasificación y cero trazas ---------- */
test('v83 · código: el núcleo clasifica el error pendiente y errorHtml ya no pinta trazas', () => {
    const core = read('soporte-core.js');
    assert.ok(core.includes('function errorPendiente'), 'Existe el clasificador de errores pendientes');
    ['PGRST202', 'PGRST204', 'PGRST205'].forEach((c) => assert.ok(core.includes(c), 'El clasificador conoce ' + c));
    assert.ok(core.includes('esPendiente: errorPendiente'), 'La api expone esPendiente a las secciones');
    const i = core.indexOf('function errorHtml');
    const cuerpo = core.slice(i, core.indexOf('\n    }', i)).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!cuerpo.includes('.stack'), 'errorHtml ya no toca la traza (err.stack)');
    assert.ok(!cuerpo.includes('<details'), 'errorHtml ya no esconde el error tras un «Ver detalles»');
    assert.ok(cuerpo.includes('MSG_PENDIENTE'), 'errorHtml usa el mensaje amable «No conectado» para lo pendiente');
    // Los wrappers conservan el código del servidor para poder clasificar:
    assert.ok(core.includes('e.code = resError.code'), 'rpc/select enriquecen el error con su código');
});

test('v83 · código: Papelera con caída a la v1 y detalles() amables en secciones y fases', () => {
    const sec = read('soporte-secciones.js');
    assert.ok(sec.includes("filas = await api.rpc('list_trash'); modoV1 = true;"),
        'La Papelera cae a list_trash() v1 cuando la v2 no existe');
    assert.ok(sec.includes("chip('No conectado', 'nc')"), 'La Papelera anuncia «No conectado» para la parte universal');
    assert.ok(!sec.includes('este error es esperado'), 'Fuera el texto técnico de la migración en el catch de Papelera');
    ['soporte-secciones.js', 'soporte-fases.js'].forEach((f) => {
        const src = read(f);
        assert.ok(src.includes('function esPendienteLocal'), f + ': clasificador local de pendientes');
        assert.ok(src.includes('if (esPendienteLocal(err)) return'), f + ': detalles() devuelve el estado amable ante un error pendiente');
    });
    const fases = read('soporte-fases.js');
    assert.ok(!fases.includes('las vías de papelera todavía no existen en el servidor'),
        'El «Deshacer» ya no pega el mensaje técnico del servidor en el toast');
});

test('v83 · congelamiento de notificaciones intacto y SW en v83', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99');
    assert.ok(read('sw.js').includes("const CACHE = 'goat-style-v83'"), 'El SW es v83');
});

/* ---------- 2) El Centro en jsdom con Supabase falso ---------- */
const JSDOM_PATH = (() => {
    try { return require.resolve('jsdom', { paths: [path.join(__dirname, '..')] }); }
    catch (e) {
        const alt = path.join(process.env.HOME, 'workspace', '.pwtest-scratch', 'node_modules', 'jsdom');
        return require.resolve(alt);
    }
})();
const { JSDOM, VirtualConsole, requestInterceptor } = require(JSDOM_PATH);

const HACE = (h) => new Date(Date.now() - h * 3600000).toISOString();
const ERR_202 = (fn) => ({
    message: 'Could not find the function public.' + fn + ' without parameters in the schema cache',
    code: 'PGRST202', details: '', hint: ''
});
const FILAS_V1 = [
    { tabla: 'support_memos', id: '11111111-1111-1111-1111-111111111111', titulo: 'Memo de prueba — para Gabriel', deleted_at: HACE(2), deleted_by: 'admin@test', deleted_role: 'super_admin', deleted_reason: 'Motivo de prueba', created_at: HACE(3) },
    { tabla: 'sync_queue_log', id: '22222222-2222-2222-2222-222222222222', titulo: 'Registro · appointments · ok', deleted_at: HACE(1), deleted_by: 'admin@test', deleted_role: 'super_admin', deleted_reason: 'Era una prueba', created_at: HACE(1) }
];
function filasFalsas(tabla) {
    const datos = {
        audit_log: [
            { id: 'a1', action: 'borrar', target_type: 'appointments', target_id: 'GS-1', actor_email: 'admin@test', created_at: HACE(6), before_data: { code: 'GS-1' }, after_data: null }
        ],
        staff_sessions: [], login_attempts: [], account_locks: [], notifications_log: [],
        profiles: [{ id: 'u1', email: 'admin@test', nombre: 'Admin', barber_id: null, role: 'super_admin', estado: 'activo', ultimo_login_at: HACE(0) }],
        barbers: [], products: [], appointments: [], clients: [], notifications: [],
        push_tokens: [], maintenance: [], discounts: [], memos: [], support_memos: [], error_logs: []
    };
    return (datos[tabla] || []).map((r) => ({ ...r }));
}
function clienteFalso(modo) {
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
            if (modo === 'pendienteV2') {
                if (name === 'list_trash_v2' || name === 'restore_record_v2' || name === 'purge_record_v2' || name === 'soft_delete_record_v2') {
                    return { data: null, error: ERR_202(name) };
                }
                if (name === 'list_trash') return { data: FILAS_V1.map((r) => ({ ...r })), error: null };
                return { data: '11111111-1111-1111-1111-111111111111', error: null };
            }
            if (modo === 'sinFuente') {
                if (name === 'list_trash_v2' || name === 'list_trash') return { data: null, error: ERR_202(name) };
                return { data: { ok: true }, error: null };
            }
            if (modo === 'falloReal') {
                if (name === 'list_trash_v2') return { data: null, error: { message: 'FATAL: simulated raw failure XYZ', code: 'XX000', status: 500 } };
                if (name === 'list_trash') return { data: FILAS_V1.map((r) => ({ ...r })), error: null };
                return { data: { ok: true }, error: null };
            }
            return { data: { ok: true }, error: null };
        },
        channel: () => ({ on() { return this; }, subscribe(cb) { setTimeout(() => cb('SUBSCRIBED'), 5); return this; } }),
        removeChannel: async () => {},
        functions: { invoke: async () => ({ data: { sent: 1 }, error: null }) },
        storage: { from: () => ({ list: async () => ({ data: [], error: null }), upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) }
    };
}
async function bootCentro(modo) {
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
            window.__CSF = clienteFalso(modo);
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
async function abrirPapelera(w) {
    w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
    const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="papelera"]'));
    card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
}
function textoSeccion(w) { return w.document.querySelector('#cs-section-body').textContent; }

test('v83 · DOM: sin la v2, la Papelera muestra la v1 con «No conectado» y sin trazas', async () => {
    const dom = await bootCentro('pendienteV2');
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        // El clasificador expuesto por la api distingue pendiente de fallo real:
        assert.equal(w.GOATSupport.api.esPendiente({ code: 'PGRST202', message: 'x' }), true);
        assert.equal(w.GOATSupport.api.esPendiente(new Error('Could not find the function public.x in the schema cache')), true);
        assert.equal(w.GOATSupport.api.esPendiente(new Error('Failed to fetch')), false);
        // errorHtml jamás pinta la traza, ni siquiera de un error real:
        const errReal = new Error('boom'); errReal.stack = 'TRAZA-SECRETA-123';
        assert.ok(!w.GOATSupport.api.errorHtml(errReal, 'Aviso humano.').textContent.includes('TRAZA-SECRETA-123'),
            'errorHtml no pinta err.stack');
        assert.ok(w.GOATSupport.api.errorHtml({ code: 'PGRST202', message: 'Could not find the function' }, 'otro').textContent.includes(MSG_NC),
            'errorHtml pinta «No conectado» ante un error pendiente');
        await abrirPapelera(w);
        await esperar(() => textoSeccion(w).includes('Memo de prueba'));
        const texto = textoSeccion(w);
        assert.ok(texto.includes('Papelera completa'), 'Se anuncia la parte que falta con su panel');
        assert.ok(texto.includes('No conectado'), 'La parte universal se marca «No conectado»');
        assert.ok(texto.includes('Registro de sincronización'), 'La v1 pinta también el registro de sincronización');
        assert.ok(!TRAZA.test(texto), 'La vista no contiene ni el código ni la traza del error');
        assert.ok(!w.document.querySelector('#cs-section-body .cs-error-box'), 'No hay caja de error: la Papelera cargó con su fuente v1');
    } finally { w.close(); }
});

test('v83 · DOM: restaurar un memo sigue funcionando por la RPC v1', async () => {
    const dom = await bootCentro('pendienteV2');
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        await abrirPapelera(w);
        const btnR = await esperar(() => w.document.querySelector('#cs-section-body [data-trash-restore^="support_memos|"]'));
        btnR.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const btnOk = await esperar(() => {
            const bs = Array.from(w.document.querySelectorAll('#cs-modal-root button'));
            return bs.filter((b) => b.textContent.trim() === 'Restaurar')[0] || null;
        });
        btnOk.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        await esperar(() => {
            const t = Array.from(w.document.querySelectorAll('.cs-toast')).map((x) => x.textContent).join(' ');
            return t.includes('Registro restaurado') ? t : null;
        });
    } finally { w.close(); }
});

test('v83 · DOM: el Historial vive sin la v2 y su «Deshacer» avisa «No conectado» sin mensaje crudo', async () => {
    const dom = await bootCentro('pendienteV2');
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        await abrirPapelera(w);
        const tabH = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="historial"]'));
        tabH.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const undo = await esperar(() => w.document.querySelector('#cs-section-body [data-h-undo]'));
        assert.ok(!TRAZA.test(textoSeccion(w)), 'El Historial tampoco muestra trazas');
        undo.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const btnOk = await esperar(() => {
            const bs = Array.from(w.document.querySelectorAll('#cs-modal-root button'));
            return bs.filter((b) => b.textContent.trim() === 'Restaurar el registro')[0] || null;
        });
        btnOk.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const toast = await esperar(() => {
            const t = Array.from(w.document.querySelectorAll('.cs-toast')).map((x) => x.textContent).join(' ');
            return t.includes('No conectado') ? t : null;
        });
        assert.ok(toast.includes(MSG_NC), 'El toast del Deshacer es el aviso amable completo');
        assert.ok(!TRAZA.test(toast), 'El toast no lleva el mensaje técnico del servidor');
    } finally { w.close(); }
});

test('v83 · DOM: sin ninguna fuente de papelera, el estado es amable y el Historial sigue vivo', async () => {
    const dom = await bootCentro('sinFuente');
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        await abrirPapelera(w);
        await esperar(() => textoSeccion(w).includes(MSG_NC));
        const texto = textoSeccion(w);
        assert.ok(texto.includes('No conectado'), 'La Papelera anuncia «No conectado»');
        assert.ok(!TRAZA.test(texto), 'Sin trazas ni códigos técnicos en pantalla');
        const tabH = await esperar(() => w.document.querySelector('#cs-section-body [data-cs-tab="historial"]'));
        tabH.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        await esperar(() => w.document.querySelector('#cs-section-body [data-h-undo]'));
    } finally { w.close(); }
});

test('v83 · DOM: un fallo real se muestra corto y humano, sin el mensaje del servidor ni traza', async () => {
    const dom = await bootCentro('falloReal');
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        await abrirPapelera(w);
        await esperar(() => textoSeccion(w).includes('No se pudo cargar la papelera.'));
        const texto = textoSeccion(w);
        assert.ok(!texto.includes('FATAL'), 'El mensaje crudo del servidor no llega a la vista');
        assert.ok(!TRAZA.test(texto), 'Sin trazas');
    } finally { w.close(); }
});
