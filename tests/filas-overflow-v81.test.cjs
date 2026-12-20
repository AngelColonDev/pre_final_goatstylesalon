// Pruebas de la v81 — ARREGLO VISUAL DE FILAS del Centro de Soporte.
// Reporte de Ángel (20 dic 2026, con capturas de su iPhone): en
// «Personas → Clientes» y en «Fusionar duplicados» las filas se rompían
// en el móvil: el nombre se partía palabra por palabra en una columna
// estrecha, el correo se salía por la derecha y los separadores «· — ·»
// flotaban entre columnas.
//
// Causa raíz que estas pruebas vigilan para que no vuelva:
//  · Las opciones de fusionar pintaban nombre, separadores y correo
//    como NODOS DE TEXTO SUELTOS dentro del flex de .cs-check: cada
//    texto era un ítem flex aparte, el nombre se estrangulaba a su
//    palabra más larga y el correo (una palabra larga sin cortes)
//    desbordaba la tarjeta. La estructura sana es la del contrato del
//    componente: <input> + <span> en columna (<strong> en su línea y
//    <small> con los datos debajo), con min-width:0 y overflow-wrap.
//  · La fila de cliente pegaba la píldora de avisos al final de la
//    línea de contacto; ahora va en su propia línea (.cs-item-body)
//    y la fila usa .cs-fila-persona (botones en fila propia ≤700px).
//
// Se comprueba: (1) las reglas CSS clave existen; (2) ningún pintor
// vuelve al patrón de texto suelto; (3) el DOM real (jsdom, Supabase
// falso, sin tocar la base viva) pinta la estructura sana con datos
// como los de la captura: nombre largo y correo largo compartido.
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

/* ---------- 1) Las reglas CSS clave existen ---------- */
test('v81 · CSS: la columna de texto de .cs-check puede encogerse y partir palabras largas', () => {
    const css = read('centro-soporte.css');
    const span = cuerpoRegla(css, '.cs-check span');
    assert.ok(span.includes('min-width:0'), '.cs-check span necesita min-width:0');
    assert.ok(span.includes('flex:1'), '.cs-check span debe ocupar el resto de la etiqueta');
    const small = cuerpoRegla(css, '.cs-check small');
    assert.ok(small.includes('overflow-wrap:anywhere'), 'Los datos de .cs-check (correos) deben poder partirse');
    const input = cuerpoRegla(css, '.cs-check input');
    assert.ok(input.includes('flex:none'), 'El radio/checkbox de .cs-check no debe encogerse');
    const grupo = cuerpoRegla(css, '.cs-fuse-group');
    assert.ok(grupo.includes('min-width:0'), '.cs-fuse-group necesita min-width:0');
});

test('v81 · CSS: las filas .cs-item y la fila de persona no desbordan a ~390px', () => {
    const css = read('centro-soporte.css');
    assert.ok(cuerpoRegla(css, '.cs-item-actions').includes('min-width:0'), '.cs-item-actions necesita min-width:0');
    assert.ok(css.includes('.cs-item-title>*{min-width:0}'), 'Los hijos del título deben poder encogerse');
    assert.ok(cuerpoRegla(css, '.cs-rowline').includes('overflow-wrap:anywhere'), '.cs-rowline debe partir textos largos');
    assert.ok(css.includes('.cs-fila-persona .cs-item-body'), 'Falta el bloque de la fila de persona');
    assert.ok(/@media \(max-width:700px\)\{\s*\.cs-fila-persona \.cs-item-actions\{flex:1 1 100%\}/.test(css),
        'En móvil los botones de la fila de persona van en su propia fila completa');
    const op = cuerpoRegla(css, '.cs-cliente-op');
    assert.ok(op.includes('min-width:0'), '.cs-cliente-op necesita min-width:0');
});

/* ---------- 2) Ningún pintor vuelve al patrón roto ---------- */
test('v81 · pintores: las opciones de fusionar usan span+strong+small, sin texto suelto', () => {
    const fases = read('soporte-fases.js');
    // El patrón roto de la v79/v80 no debe reaparecer:
    assert.ok(!fases.includes("'</strong> · ' + escLocal(c.phone"), 'Volvió el patrón roto del fusionar de clientes');
    assert.ok(!fases.includes("'> Conservar: stock '"), 'Volvió el patrón roto del fusionar de inventario');
    // La estructura sana está en su sitio:
    assert.ok(fases.includes("'<span><strong>' + escLocal(c.name || 'Sin nombre') + '</strong>'"),
        'El fusionar de clientes pinta el nombre dentro del span');
    assert.ok(fases.includes('cita(s) — conservar esta</small></span></label>'),
        'El fusionar de clientes deja «— conservar esta» como texto secundario dentro del small');
    assert.ok(fases.includes("'<span><strong>Conservar:</strong><small>stock '"),
        'El fusionar de inventario pinta su opción dentro del span');
    // Ninguna etiqueta cs-check de las fases lleva texto suelto tras el input:
    assert.ok(!/class="cs-check"><input[^>]*>\s+[A-ZÁÉÍÓÚ]/.test(fases),
        'Hay una etiqueta cs-check con el texto suelto tras el input');
    assert.ok(!/class="cs-check"><input[^>]*>' \+\s*'<strong>/.test(fases),
        'Hay una etiqueta cs-check con el nombre suelto tras el input');
});

test('v81 · pintores: la fila de cliente lleva la píldora en su línea, no pegada al contacto', () => {
    const fases = read('soporte-fases.js');
    const ini = fases.indexOf('function pintaClientes');
    const fin = fases.indexOf('function porId', ini);
    assert.ok(ini >= 0 && fin > ini, 'No se encontró el pintor de la lista de clientes');
    const bloque = fases.slice(ini, fin);
    assert.ok(bloque.includes("cls: 'cs-fila-persona'"), 'La fila de cliente usa la clase apilada');
    assert.ok(bloque.includes('body: chip(ea.texto, ea.tono)'), 'La píldora de avisos va en su propia línea (body)');
    const meta = bloque.match(/meta: escLocal\(c\.phone[^,]+,/);
    assert.ok(meta && !meta[0].includes('chip('), 'La línea de contacto ya no lleva la píldora pegada');
    // La fila de barbero comparte la clase (mismas garantías en «Personas»):
    assert.ok(fases.includes("lead: 'scissors', cls: 'cs-fila-persona'"), 'La fila de barbero usa la misma clase');
});

/* ---------- 3) El DOM pinta la estructura sana (jsdom) ---------- */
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
            { code: 'GS-1', client_name: 'Ángel A. Colón Negrón', client_email: 'angelcolonnegron@gmail.com', client_id: 'c1', barber_id: 'gabriel', service: 'Corte', price: '$25', status: 'APROBADA', date_time: futuro, duration: 40, deleted_at: null }
        ],
        barbers: [{ id: 'gabriel', name: 'Gabriel Ortiz', active: true, schedule: 'Lun a Sáb · 9:00 AM – 6:00 PM', deleted_at: null }],
        clients: [
            { id: 'c1', name: 'Ángel A. Colón Negrón', phone: '', email: 'angelcolonnegron@gmail.com', birth_date: null, deleted_at: null },
            { id: 'c2', name: 'Angel', phone: '', email: 'angelcolonnegron@gmail.com', birth_date: null, deleted_at: null },
            { id: 'c3', name: 'Bruno', phone: '', email: 'angelcolonnegron@gmail.com', birth_date: null, deleted_at: null }
        ],
        profiles: [
            { id: 'u1', email: 'admin@test', nombre: 'Admin', barber_id: null, role: 'super_admin', estado: 'activo', ultimo_login_at: ahora },
            { id: 'u2', email: 'gaby@test', nombre: 'Gabriel', barber_id: 'gabriel', role: 'admin', estado: 'activo', ultimo_login_at: ahora }
        ],
        notifications_log: [],
        notifications: [{ id: 'n1', audience: 'client', type: 'cita', title: 'Aviso', created_at: ahora, appointment_code: 'GS-1' }],
        push_tokens: [{ id: 't1', barber_id: 'gabriel' }],
        maintenance: [],
        products: [
            { id: 'p1', name: 'Pomada X', price: '$15', stock: 5, sold: 3, barber_id: 'gabriel', active: true, image_url: '', deleted_at: null },
            { id: 'p2', name: 'Pomada X', price: '$15', stock: 2, sold: 1, barber_id: 'gabriel', active: true, image_url: '', deleted_at: null }
        ],
        discounts: [], memos: [], support_memos: [], error_logs: [],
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
function sinTextoSuelto(label) {
    return Array.from(label.childNodes).every((n) => n.nodeType !== 3 || !n.textContent.trim());
}

test('v81 · DOM: Fusionar duplicados pinta cada opción en una columna (span+strong+small)', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="personas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const etiquetas = await esperar(() => {
            const l = w.document.querySelectorAll('.cs-fuse-group label.cs-check');
            return l.length >= 3 ? l : null;
        });
        etiquetas.forEach((label) => {
            assert.ok(sinTextoSuelto(label), 'La opción de fusionar no debe llevar texto suelto junto al radio');
            const span = label.querySelector(':scope > span');
            assert.ok(span, 'La opción de fusionar lleva su columna de texto en un <span>');
            assert.ok(label.querySelector(':scope > input[type="radio"]'), 'La opción conserva su radio');
            const fuerte = span.querySelector('strong');
            const pequeno = span.querySelector('small');
            assert.ok(fuerte && pequeno, 'La opción lleva nombre en <strong> y datos en <small>');
            assert.ok(pequeno.textContent.includes('angelcolonnegron@gmail.com'), 'El correo largo va dentro del <small>');
            assert.ok(pequeno.textContent.includes('— conservar esta'), '«— conservar esta» queda como texto secundario');
        });
        const nombres = Array.from(etiquetas).map((l) => l.querySelector('span strong').textContent);
        assert.ok(nombres.includes('Ángel A. Colón Negrón'), 'El nombre largo va entero en su línea');
    } finally { w.close(); }
});

test('v81 · DOM: la fila de cliente apila nombre, contacto y píldora (sin píldora pegada al contacto)', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="personas"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const fila = await esperar(() => w.document.querySelector('.cs-item.cs-fila-persona'));
        assert.ok(fila.classList.contains('cs-item'), 'La fila de cliente sigue siendo una fila del sistema');
        const titulo = fila.querySelector('.cs-item-title');
        assert.equal(titulo.textContent.trim(), 'Ángel A. Colón Negrón', 'El nombre va entero en el título');
        const meta = fila.querySelector('.cs-item-meta');
        assert.ok(meta.textContent.includes('angelcolonnegron@gmail.com'), 'El contacto lleva el correo');
        assert.ok(!meta.querySelector('.cs-chip'), 'La píldora ya NO va pegada dentro de la línea de contacto');
        assert.ok(!meta.textContent.trim().endsWith('·'), 'La línea de contacto no termina en un separador colgando');
        const pildora = fila.querySelector('.cs-item-body .cs-chip');
        assert.ok(pildora && pildora.textContent.includes('aviso(s) de cita registrados'),
            'La píldora de avisos va en su propia línea (body)');
        const acciones = fila.querySelector('.cs-item-actions');
        assert.ok(acciones && acciones.querySelectorAll('.cs-btn').length === 3, 'Los tres botones de la fila siguen presentes');
    } finally { w.close(); }
});

test('v81 · DOM: el fusionar de Inventario usa la misma estructura en una columna', async () => {
    const dom = await bootCentro();
    const w = dom.window;
    try {
        await esperar(() => w.GOATSupport && w.GOATSupport._test);
        w.GOATSupport._test.startSession('admin@test', 'u1', 'Admin');
        const card = await esperar(() => w.document.querySelector('#cs-grid [data-section="inventario"]'));
        card.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        const etiquetas = await esperar(() => {
            const l = w.document.querySelectorAll('.cs-fuse-group label.cs-check');
            return l.length >= 2 ? l : null;
        });
        etiquetas.forEach((label) => {
            assert.ok(sinTextoSuelto(label), 'La opción de fusionar productos no lleva texto suelto');
            const span = label.querySelector(':scope > span');
            assert.ok(span && span.querySelector('strong') && span.querySelector('small'),
                'La opción de producto lleva strong+small dentro del span');
            assert.ok(span.querySelector('small').textContent.includes('Gabriel Ortiz'),
                'Los datos del producto van en el <small>');
        });
    } finally { w.close(); }
});

/* ---------- 4) Congelamiento de notificaciones ---------- */
test('v81 · notificaciones intactas (md5)', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f', 'notifications.js cambió');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99', 'send-push cambió');
});
