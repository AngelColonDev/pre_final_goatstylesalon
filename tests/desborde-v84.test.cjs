// Pruebas de la v84 — DESBORDE HORIZONTAL EN FORMULARIOS del Centro
// de Soporte. Reporte de Ángel (20 dic 2026, captura de su iPhone): en
// «Centro de Citas → Editar cita» el campo «Fecha y hora»
// (datetime-local, «Dec 17, 2026 at 4:00 PM») era MÁS ANCHO que su
// tarjeta, se salía por la derecha y corría TODA la página (franja
// negra a la izquierda, barra superior cortada).
//
// Causa raíz: el input nativo de fecha/hora de iOS Safari impone su
// ancho intrínseco mínimo y no se deja encoger ni con width:100% y
// min-width:0; sin una guardia global, un solo campo ancho empuja el
// ancho del documento entero.
//
// Se comprueba: (1) las reglas CSS de contención existen en las clases
// comunes (appearance en fecha/hora, guardia overflow-x:clip, campos
// a 16px contra el zoom de iOS, rejillas que no imponen su mínimo);
// (2) el DOM real (jsdom, Supabase falso) pinta el editor de citas con
// el campo contenido en su cadena de contenedores (.cs-f → .cs-filters
// → .cs-edit-box → .cs-item-extra) y con los estilos computados clave.
//
// HONESTIDAD: jsdom no hace layout real — no puede medir si un píxel
// se sale en un iPhone. Lo que sí verifica es la estructura y las
// declaraciones que en Safari producen la contención; la confirmación
// visual final es el iPhone de Ángel sobre la vista previa.
const { test } = require('node:test');
const assert = require('node:assert/strict');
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
// Para selectores que viven dentro de una regla agrupada (seguidos de
// coma): localiza el selector, salta a la llave que abre su regla y
// devuelve el cuerpo compartido.
function cuerpoGrupo(css, selector) {
    const i = css.indexOf(selector);
    assert.ok(i >= 0, 'Falta el selector ' + selector);
    const abre = css.indexOf('{', i);
    return css.slice(abre, css.indexOf('}', abre));
}

/* ---------- 1) Las garantías CSS existen en las clases comunes ---------- */
test('v84 · CSS: guardia global anti-desborde sin romper sticky ni el panel fijo', () => {
    const css = read('centro-soporte.css');
    assert.ok(css.includes('html,body{overflow-x:clip}'), 'Falta el recorte horizontal en html/body');
    assert.ok(cuerpoRegla(css, '.cs-app').includes('overflow-x:clip') || css.includes('.cs-app{overflow-x:clip}'),
        'Falta el recorte horizontal en .cs-app');
    assert.ok(css.includes('.cs-main{min-width:0}'), '.cs-main debe poder encogerse');
    assert.ok(css.includes('.cs-section-body{min-width:0}'), '.cs-section-body debe poder encogerse');
    // La guardia es «clip», nunca «hidden» en el contenedor: hidden
    // crearía un contenedor de scroll y rompería el sticky.
    assert.ok(!/\.cs-app\{[^}]*overflow-x:hidden/.test(css), '.cs-app no debe usar overflow-x:hidden');
});

test('v84 · CSS: los controles de fecha/hora obedecen a la tarjeta (bloque de la consulta a Claude)', () => {
    const css = read('centro-soporte.css');
    const bloque = cuerpoGrupo(css, '.cs-section-body input[type="datetime-local"],.cs-section-body input[type="month"]');
    for (const tipo of ['date', 'time', 'datetime-local', 'month']) {
        assert.ok(css.includes('input[type="' + tipo + '"]'), 'El bloque debe cubrir input[type=' + tipo + ']');
    }
    // El bloque de Claude, completo: sin apariencia nativa, en bloque,
    // obedeciendo a la tarjeta y sin aplastarse cuando está vacío.
    assert.ok(bloque.includes('appearance:none'), 'Sin la apariencia nativa que impone el ancho intrínseco');
    assert.ok(bloque.includes('display:block'), 'El control de fecha/hora va en bloque');
    assert.ok(bloque.includes('width:100%') && bloque.includes('max-width:100%') && bloque.includes('min-width:0'),
        'El control obedece al ancho de la tarjeta');
    assert.ok(bloque.includes('min-height:2.75rem'), 'El campo vacío no se aplasta (min-height de Claude)');
    assert.ok(bloque.includes('font-size:16px') && bloque.includes('text-align:left'), '16px y valor a la izquierda');
    const valor = cuerpoGrupo(css, '.cs-section-body input[type="datetime-local"]::-webkit-date-and-time-value');
    assert.ok(valor.includes('min-width:0') && valor.includes('margin:0') && valor.includes('text-align:left'),
        'El valor de fecha/hora no debe imponer ancho ni margen interno');
    const edicion = cuerpoGrupo(css, '.cs-section-body input[type="datetime-local"]::-webkit-datetime-edit');
    assert.ok(edicion.includes('padding:0'), 'La zona editable interna no añade relleno que empuje');
});

test('v84 · CSS: lista de Claude — rejillas sin mínimos que empujen, sin break-word, selects y medios contenidos', () => {
    const css = read('centro-soporte.css');
    // Punto 6: nada de word-break:break-word/break-all (no reduce el
    // min-content dentro de flex/grid); el corte es overflow-wrap:anywhere.
    assert.ok(!css.includes('word-break:break-word'), 'Queda un word-break:break-word en el Centro');
    assert.ok(!css.includes('word-break:break-all'), 'Queda un word-break:break-all en el Centro');
    // Puntos 1 y 8: ninguna rejilla del Centro con 1fr pelado en varias
    // columnas ni con mínimo fijo en px sin la guarda min(…,100%).
    assert.ok(!css.includes('grid-template-columns:1fr 1fr'), 'Queda una rejilla con 1fr pelado');
    assert.ok(!css.includes('repeat(4,1fr)') && !css.includes('repeat(2,1fr)'), 'Quedan rejillas repeat con 1fr pelado');
    assert.ok(!css.includes('minmax(300px,1fr)') && !css.includes('minmax(200px,1fr)') && !css.includes('minmax(170px,1fr)'),
        'Quedan mínimos fijos en px sin la guarda min(…,100%)');
    assert.ok(css.includes('.cs-stats>*,.cs-kv>*,.cs-split>*'), 'Los hijos de las demás rejillas también llevan min-width:0');
    // Punto 7: los selects van en bloque y recortan su opción larga con ellipsis.
    assert.ok(cuerpoRegla(css, '\n.cs-select').includes('display:block'), '.cs-select en bloque');
    assert.ok(cuerpoRegla(css, '\n.cs-select').includes('text-overflow:ellipsis'), '.cs-select recorta la opción larga');
    assert.ok(cuerpoRegla(css, '.cs-section-body select').includes('text-overflow:ellipsis'), 'Los selects de sección recortan la opción larga');
    // Punto 11: ningún medio incrustado supera su contenedor.
    assert.ok(css.includes('video,canvas,iframe{max-width:100%;height:auto}'), 'Falta la contención de video/canvas/iframe');
    assert.ok(css.includes('svg{max-width:100%}'), 'Falta la contención de svg');
    // Punto 4: el box-sizing global del Centro sigue en su sitio.
    assert.ok(css.includes('*{box-sizing:border-box}'), 'Falta el box-sizing:border-box global');
});

test('v84 · CSS: todos los campos del Centro van a 16px (sin zoom de iOS al enfocar)', () => {
    const css = read('centro-soporte.css');
    assert.ok(cuerpoRegla(css, '.cs-input,.cs-select').includes('font-size:16px'), '.cs-input/.cs-select a 16px');
    const grupo = cuerpoGrupo(css, '.cs-section-body input[type="text"]');
    assert.ok(grupo.includes('font-size:16px'), 'El grupo de campos de .cs-section-body a 16px');
    assert.ok(cuerpoRegla(css, '.cs-field input').includes('font-size:16px'), '.cs-field input (login y modales) a 16px');
    assert.ok(cuerpoRegla(css, '.cs-field input').includes('min-width:0'), '.cs-field input debe poder encogerse');
    assert.ok(cuerpoRegla(css, '.cs-search-wrap input').includes('font-size:16px'), 'El buscador de la barra superior a 16px');
});

test('v84 · CSS: las rejillas de formulario no imponen su mínimo al contenedor', () => {
    const css = read('centro-soporte.css');
    assert.ok(cuerpoRegla(css, '.cs-filters').includes('minmax(min(210px,100%),1fr)'),
        'Las pistas de .cs-filters nunca superan el ancho del contenedor');
    assert.ok(css.includes('.cs-form>*,.cs-form-4>*,.cs-filters>*{min-width:0}'),
        'Ningún hijo de rejilla de formulario impone su tamaño mínimo');
    assert.ok(cuerpoRegla(css, '.cs-grid').includes('minmax(min(250px,100%),1fr)'),
        'Las pistas de .cs-grid nunca superan el ancho del contenedor');
});

/* ---------- 2) El DOM del editor de citas contiene el campo ---------- */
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
    const datos = {
        audit_log: [],
        appointments: [
            { code: 'GS-1', client_name: 'Ángel A. Colón Negrón', client_email: 'angelcolonnegron@gmail.com', client_id: 'c1', barber_id: 'gabriel', service: 'Classic Cut', price: '$35', status: 'APROBADA', date_time: futuro, duration: 40, deleted_at: null }
        ],
        barbers: [{ id: 'gabriel', name: 'Gabriel Andrés Ortiz Rivera del Valle de la Concepción', active: true, schedule: 'Lun a Sáb · 9:00 AM – 6:00 PM', deleted_at: null }],
        clients: [
            { id: 'c1', name: 'Ángel A. Colón Negrón', phone: '', email: 'angelcolonnegron@gmail.com', birth_date: null, deleted_at: null }
        ],
        profiles: [
            { id: 'u1', email: 'admin@test', nombre: 'Admin', barber_id: null, role: 'super_admin', estado: 'activo', ultimo_login_at: ahora }
        ],
        notifications_log: [], notifications: [], push_tokens: [], maintenance: [],
        products: [], discounts: [], memos: [], support_memos: [], error_logs: [],
        login_attempts: [], account_locks: [], staff_sessions: []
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
        rpc: async () => ({ data: { ok: true }, error: null }),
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

test('v84 · DOM: el editor de citas pinta «Fecha y hora» contenido en su tarjeta', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="citas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const btnEditar = await esperar(() => w.document.querySelector('[data-c-edit="GS-1"]'));
        btnEditar.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const input = await esperar(() => w.document.querySelector('input[data-ce-fecha]'));
        assert.equal(input.type, 'datetime-local', 'El campo sigue siendo datetime-local');
        assert.ok(input.classList.contains('cs-input'), 'El campo usa la clase común .cs-input');
        // Cadena de contención completa: etiqueta → rejilla → caja → ranura de la fila.
        const etiqueta = input.closest('label.cs-f');
        assert.ok(etiqueta, 'El campo vive en su etiqueta .cs-f');
        const rejilla = input.closest('.cs-filters');
        assert.ok(rejilla, 'El campo vive en la rejilla .cs-filters del editor');
        const caja = input.closest('.cs-edit-box');
        assert.ok(caja, 'El campo vive dentro de la caja de edición');
        assert.ok(caja.closest('.cs-item-extra'), 'La caja vive en la ranura a ancho completo de la fila');
        assert.ok(caja.closest('.cs-item'), 'La caja vive dentro de la fila de la cita');
        // Estilos computados que en Safari producen la contención.
        const cs = w.getComputedStyle(input);
        assert.equal(cs.minWidth, '0px', 'El campo puede encogerse (min-width:0)');
        assert.equal(cs.width, '100%', 'El campo ocupa el ancho de su etiqueta, ni un píxel más');
        assert.equal(cs.fontSize, '16px', 'El campo va a 16px: sin zoom automático de iOS');
        // Ningún ancestro del campo impone un ancho fijo mayor que un móvil (~390px).
        let nodo = input;
        while (nodo && nodo !== w.document.body) {
            const estilo = nodo.getAttribute && nodo.getAttribute('style');
            assert.ok(!estilo || !/width:\s*([4-9]\d\d|\d{4,})px/.test(estilo),
                'Ningún ancestro del campo lleva un ancho fijo en línea mayor que el móvil');
            nodo = nodo.parentElement;
        }
        // Peor caso de Claude (punto 13): el select de barbero con una
        // opción larguísima (55 caracteres) tampoco puede empujar.
        const sel = w.document.querySelector('select[data-ce-barbero]');
        assert.ok(sel, 'El editor trae el select de barbero');
        const masLarga = Math.max(...Array.from(sel.options).map((o) => o.textContent.length));
        assert.ok(masLarga >= 50, 'La opción de prueba es realmente larga (' + masLarga + ' caracteres)');
        const csSel = w.getComputedStyle(sel);
        assert.equal(csSel.minWidth, '0px', 'El select puede encogerse (min-width:0)');
        assert.equal(csSel.width, '100%', 'El select ocupa el ancho de su etiqueta');
    } finally { w.close(); }
});

test('v84 · DOM: una fecha VACÍA también queda contenida (Cumpleaños en Personas)', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="personas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const btnEditar = await esperar(() => w.document.querySelector('[data-cl-edit="c1"]'));
        btnEditar.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const input = await esperar(() => w.document.querySelector('input[data-cle-nac]'));
        assert.equal(input.type, 'date', 'El campo de cumpleaños es de tipo fecha');
        assert.equal(input.value, '', 'La fecha de la prueba está vacía (el otro peor caso)');
        assert.ok(input.classList.contains('cs-input'), 'El campo usa la clase común .cs-input');
        assert.ok(input.closest('.cs-edit-box'), 'El campo vive dentro de su caja de edición');
        const cs = w.getComputedStyle(input);
        assert.equal(cs.minWidth, '0px', 'La fecha vacía puede encogerse (min-width:0)');
        assert.equal(cs.width, '100%', 'La fecha vacía ocupa el ancho de su etiqueta');
        assert.equal(cs.fontSize, '16px', 'La fecha vacía va a 16px: sin zoom de iOS');
    } finally { w.close(); }
});

/* ---------- 3) Congelamiento de notificaciones ---------- */
test('v84 · notificaciones intactas (md5) y SW en v84', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f', 'notifications.js cambió');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99', 'send-push cambió');
    assert.ok(read('sw.js').includes("const CACHE = 'goat-style-v84'"), 'El SW es v84');
    assert.ok(read('centro-soporte.html').includes('centro-soporte.css?v=20261220i'), 'El CSS del Centro lleva el bust de la v84');
});
