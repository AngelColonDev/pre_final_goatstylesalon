// Pruebas de la ronda v56 (2026-12-11) de GOAT Style Salon.
//
// Orden del dueño: en el panel de los barberos debe haber un botón de
// «Actualizar» (refresh) en CADA sección/vista y en cada sesión, porque la
// web se usa como aplicación instalada (PWA) y ahí refrescar es complicado;
// si un dato no cargó, el barbero debe poder actualizar con un toque.
//
// Implementación probada aquí:
//  1. El botón vive UNA sola vez en el shell compartido (renderShell de
//     staff/shared-admin.js, que cargan los 3 paneles): con texto en la
//     barra superior (escritorio) y compacto en la barra móvil. Como las
//     secciones se pintan dentro de #admin-section-content y el shell no
//     se redibuja al cambiar de sección, el botón está en TODAS las vistas.
//  2. Al tocarlo corre el mecanismo ya existente (data-panel-refresh →
//     refreshPanelFromCloud): pull() desde Supabase y repintado de la
//     sección actual, SIN recargar la página ni cerrar la sesión. El botón
//     del shell muestra el giro («Actualizando…») y VUELVE a su estado
//     normal al terminar (vive fuera del contenido que se repinta).
//  3. El auto-refresco silencioso de 10 segundos sigue intacto.
//  4. sw.js en v56.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------------------------------------------------------------------------
// 1) Fuente: el botón está en el shell, una sola vez, y cubre a los 3 paneles
// ---------------------------------------------------------------------------
test('panel: el shell trae «Actualizar» en la barra superior y en la barra móvil', () => {
    const js = read('staff/shared-admin.js');
    const shellStart = js.indexOf('function renderShell()');
    const shellEnd = js.indexOf('function openPanelsSelector');
    assert.ok(shellStart >= 0 && shellEnd > shellStart, 'renderShell localizado');
    const shell = js.slice(shellStart, shellEnd);
    assert.match(shell, /class="btn btn-ghost panel-refresh-btn"[^>]*data-panel-refresh/, 'Botón con texto «Actualizar» en la barra superior');
    assert.match(shell, /panel-refresh-btn[^>]*aria-label="Actualizar los datos del panel"/, 'El botón de escritorio es accesible (aria-label)');
    assert.match(shell, /class="mobile-bar-refresh"[^>]*data-panel-refresh/, 'Botón compacto en la barra móvil (app instalada)');
    assert.match(shell, /mobile-bar-refresh[^>]*aria-label="Actualizar los datos del panel"/, 'El botón móvil es accesible (aria-label)');
    assert.match(shell, /fa-arrows-rotate/, 'Usa el icono de refresh (Font Awesome), no un emoji');
    // El botón va ANTES del contenido de la sección: vive en el shell, no en
    // ninguna vista, así que ninguna sección puede quedarse sin él.
    assert.ok(shell.indexOf('data-panel-refresh') < shell.indexOf('id="admin-section-content"'), 'El botón vive en el shell, fuera del contenido por sección');
});

test('panel: los 3 paneles cargan el mismo shell (un solo punto de inyección)', () => {
    for (const folder of ['gaby', 'darialex', 'wilo']) {
        assert.match(read(`staff/${folder}/app.js`), /shared-admin\.js/, `${folder}: app.js carga shared-admin.js`);
        assert.match(read(`staff/${folder}/index.html`), /id="admin-app"/, `${folder}: la página monta el panel en #admin-app`);
    }
    // Las secciones «pro» (admin-pro.js) también se pintan dentro del mismo
    // contenido del shell, así que quedan cubiertas por el mismo botón.
    assert.match(read('staff/admin-pro.js'), /getElementById\('admin-section-content'\)/, 'admin-pro pinta dentro de #admin-section-content');
});

test('panel: tocar «Actualizar» descarga de la nube y el botón del shell se restaura', () => {
    const js = read('staff/shared-admin.js');
    assert.match(js, /closest\('\[data-panel-refresh\]'\)/, 'El clic se atiende por delegación (sirve para cualquier botón data-panel-refresh)');
    assert.match(js, /GabyCloud\.pull\(\)/, 'La actualización hace pull() desde Supabase');
    assert.match(js, /button\.isConnected/, 'Si el botón sigue en pantalla (el del shell), se restaura al terminar');
    assert.match(js, /fa-spin/, 'Hay retroalimentación visual mientras actualiza');
    assert.match(js, /Actualizando…/, 'El botón de escritorio muestra «Actualizando…»');
    assert.equal(/location\.reload/.test(js.slice(js.indexOf('async function refreshPanelFromCloud'), js.indexOf('async function refreshPanelFromCloud') + 2200)), false, 'La actualización NO recarga la página (la sesión del barbero no se toca)');
});

test('panel: el auto-refresco silencioso de 10 segundos sigue intacto', () => {
    const js = read('staff/shared-admin.js');
    assert.match(js, /\}, 10000\);/, 'Sigue el intervalo de 10 segundos');
    assert.match(js, /Auto-actualización SILENCIOSA cada 10 segundos/, 'Y su comentario de la ronda del 2026-12-09');
});

test('panel: estilos del botón móvil y de deshabilitado, y sw.js en v56', () => {
    const css = read('staff/shared-admin.css');
    assert.match(css, /\.mobile-bar-refresh\s*\{/, 'Existe el estilo del botón compacto de la barra móvil');
    assert.match(css, /212, 175, 55/, 'El marco es dorado (#d4af37), como el resto del panel');
    assert.match(css, /\.panel-refresh-btn:disabled/, 'El botón se ve atenuado mientras actualiza');
    assert.match(read('sw.js'), /const CACHE = 'goat-style-v56'/, 'Service worker en v56');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom) — mismo patrón que v55-round.test.cjs: «servidor»
// simulado con un stub de Supabase y la página real del panel de Gaby.
// ---------------------------------------------------------------------------
let JSDOM = null, requestInterceptor = null;
try {
    ({ JSDOM, requestInterceptor } = require('jsdom'));
} catch (_) {
    try {
        ({ JSDOM, requestInterceptor } = require('/home/hatch/workspace/.pwtest-scratch/node_modules/jsdom'));
    } catch (_) { /* sin jsdom: las pruebas DOM se saltan */ }
}
const domSkip = !JSDOM;
const BASE = 'http://goat.test';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function stubSupabaseLib() {
    return `
window.supabase = { createClient: function () {
    var okWrite = { data: null, error: null };
    var readFail = { data: null, error: { message: 'stub: lectura deshabilitada' } };
    function query(table) {
        var q = {
            select: function () { return q; }, eq: function () { return q; }, neq: function () { return q; },
            in: function () { return q; }, order: function () { return q; }, limit: function () { return q; },
            maybeSingle: function () {
                if (window.__STAFF_STUB && table === 'staff_roles') return Promise.resolve({ data: { barber_id: 'gabriel', is_admin: true, is_developer: false }, error: null });
                return Promise.resolve(readFail);
            },
            single: function () { return Promise.resolve(readFail); },
            insert: function () { return Promise.resolve(okWrite); },
            update: function () { return { eq: function () { return Promise.resolve(okWrite); } }; },
            upsert: function () { return Promise.resolve(okWrite); },
            delete: function () { return { in: function () { return Promise.resolve(okWrite); }, eq: function () { return Promise.resolve(okWrite); } }; },
            then: function (res, rej) { return Promise.resolve(readFail).then(res, rej); }
        };
        return q;
    }
    return {
        rpc: function () { return Promise.resolve({ data: null, error: { message: 'stub: rpc sin datos' } }); },
        from: function (table) { return query(table); },
        auth: {
            getSession: function () {
                if (window.__STAFF_STUB) return Promise.resolve({ data: { session: { user: { id: 'staff-1', email: 'gaby@goatstylesalon.com' } } }, error: null });
                return Promise.resolve({ data: { session: null }, error: null });
            },
            getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); },
            onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; }
        },
        storage: { from: function () { return { upload: function () { return Promise.resolve({ data: {}, error: null }); }, getPublicUrl: function (p) { return { data: { publicUrl: 'http://goat.test/stub/' + p } }; } }; } },
        functions: { invoke: function () { return Promise.resolve({ data: null, error: null }); } },
        channel: function () { return { on: function () { return this; }, subscribe: function () { return this; } }; },
        removeChannel: function () { return Promise.resolve('ok'); }
    };
} };
`;
}

function makeInterceptor() {
    return requestInterceptor(async request => {
        const url = request.url;
        if (url.includes('cdn.jsdelivr.net/npm/@supabase/supabase-js')) {
            return new Response(stubSupabaseLib(), { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
        }
        if (url.startsWith(BASE + '/')) {
            const file = path.join(ROOT, decodeURIComponent(new URL(url).pathname));
            if (fs.existsSync(file) && fs.statSync(file).isFile()) {
                return new Response(fs.readFileSync(file), { headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' } });
            }
            return new Response('', { status: 404 });
        }
        return new Response('', { status: 200 });
    });
}

async function loadPage(page, seed) {
    const html = read(page);
    return new JSDOM(html, {
        url: `${BASE}/${page}`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            if (seed) seed(window);
        }
    });
}

async function until(fn, tries = 60) {
    for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; await sleep(250); }
    return fn();
}
const click = (window, el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

function seedStaffPanel(window) {
    window.__STAFF_STUB = true;
    window.localStorage.setItem('gs_staff_session', JSON.stringify({
        email: 'gaby@goatstylesalon.com', barberId: 'gabriel', isAdmin: true,
        exp: Date.now() + 8 * 3600 * 1000
    }));
    window.localStorage.setItem('gs_crm', JSON.stringify({ appointments: [], clients: [] }));
    window.__alerts = [];
    window.alert = msg => { window.__alerts.push(String(msg)); };
}

const SECTIONS = ['dashboard', 'appointments', 'transfers', 'calendar', 'clients', 'reviews', 'notifications', 'schedule', 'services', 'profile', 'inventory', 'settings'];

test('panel (DOM): «Actualizar» está visible en TODAS las secciones y funciona sin cerrar la sesión', { skip: domSkip, timeout: 120000 }, async () => {
    const dom = await loadPage('staff/gaby/index.html', seedStaffPanel);
    const { document } = dom.window;
    try {
        const topBtn = await until(() => document.querySelector('.topbar-actions [data-panel-refresh]'));
        assert.ok(topBtn, 'El botón «Actualizar» de la barra superior aparece al entrar al panel');
        assert.match(topBtn.textContent, /Actualizar/, 'El botón de escritorio dice «Actualizar»');
        const mobileBtn = document.querySelector('.mobile-bar [data-panel-refresh]');
        assert.ok(mobileBtn, 'El botón compacto de la barra móvil también está');
        assert.equal(mobileBtn.getAttribute('aria-label'), 'Actualizar los datos del panel', 'El botón móvil tiene su aria-label');

        // Recorrido por todas las secciones del menú: en cada una, los dos
        // botones del shell siguen presentes y activos.
        for (const id of SECTIONS) {
            const navBtn = document.querySelector(`.nav-btn[data-section="${id}"]`);
            assert.ok(navBtn, `La sección ${id} está en el menú`);
            click(dom.window, navBtn);
            await sleep(350);
            const inTop = document.querySelector('.topbar-actions [data-panel-refresh]');
            const inMobile = document.querySelector('.mobile-bar [data-panel-refresh]');
            assert.ok(inTop && !inTop.disabled, `En «${id}» el botón de la barra superior está y está activo`);
            assert.ok(inMobile && !inMobile.disabled, `En «${id}» el botón de la barra móvil está y está activo`);
        }

        // Tocar «Actualizar»: se desactiva mientras descarga y VUELVE a su
        // estado normal (el bug que habría tenido un botón en el shell sin
        // restaurarlo: quedarse girando para siempre).
        const btn = document.querySelector('.topbar-actions [data-panel-refresh]');
        click(dom.window, btn);
        await sleep(150);
        const restored = await until(() => {
            const b = document.querySelector('.topbar-actions [data-panel-refresh]');
            return b && !b.disabled && /Actualizar/.test(b.textContent) && !/Actualizando/.test(b.textContent) ? b : null;
        }, 60);
        assert.ok(restored, 'Tras actualizar, el botón vuelve a decir «Actualizar» y queda activo');

        // La sesión del barbero sigue puesta: actualizar no es recargar ni salir.
        const session = JSON.parse(dom.window.localStorage.getItem('gs_staff_session') || 'null');
        assert.ok(session && session.email === 'gaby@goatstylesalon.com', 'La sesión del barbero sigue intacta tras actualizar');
        assert.ok(document.querySelector('.admin-shell'), 'El panel sigue abierto (no hubo recarga ni salida al login)');

        // El botón móvil también actualiza y se restaura.
        const mBtn = document.querySelector('.mobile-bar [data-panel-refresh]');
        click(dom.window, mBtn);
        await sleep(150);
        const mRestored = await until(() => {
            const b = document.querySelector('.mobile-bar [data-panel-refresh]');
            return b && !b.disabled && !/fa-spin/.test(b.innerHTML) ? b : null;
        }, 60);
        assert.ok(mRestored, 'El botón móvil también se restaura tras actualizar');
    } finally { dom.window.close(); }
});
