// Pruebas de la ronda v76 (2026-12-20) de GOAT Style Salon.
//
// Orden de Ángel (a petición de los barberos): el calendario del panel de
// administración pasa a ser como el de Booksy — franja de días de la semana
// arriba (LUN a DOM, con hoy marcado) y las citas del día como bloques en
// una columna vertical de horas que se recorre hacia abajo, cada bloque con
// hora de inicio–fin, cliente y servicio. LOS COLORES NO CAMBIAN: son las
// mismas clases por estado (ap-s-*) y el mismo tema dorado/oscuro.
//
// Se prueba: la estructura nueva en el panel real (DOM/jsdom con el
// «servidor» simulado), que los bloques llevan los datos y el color de su
// estado, que tocar otro día de la franja repinta ese día, y que la vista
// vieja (chips Día/Semana/Mes y rejilla mensual) ya no existe.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------------------------------------------------------------------------
// 1) Fuente: la forma nueva está y la vieja se fue; los colores quedan
// ---------------------------------------------------------------------------
test('calendario: fuente con franja semanal y línea de tiempo; sin vista Día/Semana/Mes', () => {
    const js = read('staff/admin-pro.js');
    assert.match(js, /ap-weekstrip/, 'Existe la franja de días de la semana');
    assert.match(js, /ap-wday/, 'Cada día de la franja es un botón');
    assert.match(js, /ap-tl-event/, 'Las citas se pintan como bloques en la línea de tiempo');
    assert.match(js, /\['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'\]/, 'La semana va de lunes a domingo');
    assert.ok(!js.includes('data-view'), 'Ya no quedan los chips Día/Semana/Mes');
    assert.ok(!js.includes('ap-month-cell'), 'Ya no queda la rejilla mensual');
    const css = read('staff/shared-admin.css');
    assert.match(css, /\.ap-weekstrip\s*\{/, 'CSS de la franja semanal');
    assert.match(css, /\.ap-tl\s*\{/, 'CSS de la columna vertical de horas');
    assert.match(css, /\.ap-event\.ap-s-APROBADA \{ color: #3fb950/, 'El color de APROBADA es el de siempre');
    assert.match(css, /\.ap-event\.ap-s-PENDIENTE \{ color: #f1be5d/, 'El color de PENDIENTE es el de siempre');
    assert.match(css, /\.ap-event\.ap-s-CANCELADA \{ color: #ff6b6b/, 'El color de CANCELADA es el de siempre');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom) — mismo patrón que staff-refresh-button.test.cjs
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
    const todayKey = ymd(new Date());
    window.localStorage.setItem('gs_crm', JSON.stringify({
        appointments: [
            { code: 'GS-CAL-1', clientId: 'cl-1', client: 'Cliente Calendario', clientEmail: 'uno@example.test', clientPhone: '7875550101', service: 'Classic Cut', services: ['Classic Cut'], duration: 40, price: '$35', barber: 'gabriel', barberName: 'Gabriel Andrés Ortiz', status: 'APROBADA', dateTime: `${todayKey}T10:00`, source: 'online', createdAt: new Date().toISOString(), history: [] },
            { code: 'GS-CAL-2', clientId: 'cl-2', client: 'Segundo Cliente', clientEmail: 'dos@example.test', clientPhone: '7875550102', service: 'Barba', services: ['Barba'], duration: 30, price: '$20', barber: 'gabriel', barberName: 'Gabriel Andrés Ortiz', status: 'PENDIENTE', dateTime: `${todayKey}T11:30`, source: 'online', createdAt: new Date().toISOString(), history: [] }
        ],
        clients: [
            { id: 'cl-1', name: 'Cliente Calendario', email: 'uno@example.test', phone: '', birthDate: '', status: 'Activo' },
            { id: 'cl-2', name: 'Segundo Cliente', email: 'dos@example.test', phone: '', birthDate: '', status: 'Activo' }
        ],
        timeBlocks: []
    }));
    window.__alerts = [];
    window.alert = msg => { window.__alerts.push(String(msg)); };
}

test('panel (DOM): el Calendario es tipo Booksy — franja semanal y bloques hacia abajo', { skip: domSkip, timeout: 120000 }, async () => {
    const dom = await loadPage('staff/gaby/index.html', seedStaffPanel);
    const { document } = dom.window;
    try {
        const navBtn = await until(() => document.querySelector('.nav-btn[data-section="calendar"]'));
        assert.ok(navBtn, 'La sección Calendario está en el menú');
        click(dom.window, navBtn);

        const strip = await until(() => document.querySelector('.ap-weekstrip'));
        assert.ok(strip, 'Arriba va la franja de días de la semana');
        const days = strip.querySelectorAll('.ap-wday');
        assert.equal(days.length, 7, 'La franja trae los 7 días (LUN a DOM)');
        const todayKey = ymd(new Date());
        const todayBtn = strip.querySelector(`.ap-wday[data-wday="${todayKey}"]`);
        assert.ok(todayBtn, 'La franja incluye hoy');
        assert.ok(todayBtn.classList.contains('today'), 'Hoy va marcado en la franja');
        assert.ok(todayBtn.classList.contains('selected'), 'El día seleccionado al entrar es hoy');

        const tl = await until(() => document.querySelector('.ap-tl'));
        assert.ok(tl, 'Las citas van en una columna vertical de horas');
        assert.ok(tl.querySelectorAll('.ap-tl-hour').length >= 10, 'La columna trae las etiquetas de las horas');

        const events = await until(() => tl.querySelectorAll('.ap-tl-event').length === 2 ? tl.querySelectorAll('.ap-tl-event') : null);
        assert.ok(events, 'Las dos citas de hoy salen como bloques');
        const [first, second] = events;
        assert.match(first.textContent, /Cliente Calendario/, 'El bloque trae el nombre del cliente');
        assert.match(first.textContent, /Classic Cut/, 'El bloque trae el servicio');
        assert.match(first.textContent, /10:00/, 'El bloque trae su hora de inicio');
        assert.match(first.textContent, /10:40/, 'El bloque trae su hora de fin (10:00 + 40 min)');
        assert.ok(first.classList.contains('ap-s-APROBADA'), 'El bloque conserva el color de su estado (APROBADA)');
        assert.ok(second.classList.contains('ap-s-PENDIENTE'), 'El segundo bloque conserva su color (PENDIENTE)');
        assert.match(second.textContent, /Segundo Cliente/, 'El segundo bloque trae su cliente');
        assert.ok(parseFloat(first.style.top) < parseFloat(second.style.top), 'Los bloques van ordenados hacia abajo por hora');

        // Tocar otro día de la franja repinta ese día (sin citas).
        const other = [...days].find(d => d.dataset.wday !== todayKey);
        click(dom.window, other);
        const empty = await until(() => document.querySelector('#admin-section-content .empty'));
        assert.ok(empty && /Sin citas este día/.test(empty.textContent), 'El otro día se pinta vacío, sin citas');
        assert.ok(document.querySelector(`.ap-wday[data-wday="${other.dataset.wday}"]`).classList.contains('selected'), 'La franja marca el día tocado');
    } finally { dom.window.close(); }
});
