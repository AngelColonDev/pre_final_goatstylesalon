// Pruebas de la ronda v51 (2026-12-10): perfil del cliente en su pantalla
// propia (profile.html), lista «Mi cita» solo con citas activas, «Eliminar de
// esta sesión», historial completo (RPC my_appointments con degradación a la
// memoria local), recordatorio ÚNICO de 3 horas y políticas en inglés cuando
// el idioma de la app es inglés.
//
// Sin tocar Supabase de verdad: el servidor se simula con el mismo patrón de
// las demás suites (vm para el motor y la nube; jsdom para el DOM real).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function futureDateTime(days, hour) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return `${key}T${String(hour).padStart(2, '0')}:00`;
}
function pastDateTime(days, hour) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return `${key}T${String(hour).padStart(2, '0')}:00`;
}

// ---------------------------------------------------------------------------
// Motor (vm): lista activa, historial y «eliminar de esta sesión»
// ---------------------------------------------------------------------------
function setupEngine() {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
        document: { body: null },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context);
    }
    return { B: context.GabyBooking, storage };
}

function seedFive(B) {
    const list = [
        { code: 'GS-A1', status: 'PENDIENTE', service: 'Classic Cut', dateTime: futureDateTime(2, 10), barberName: 'Gaby', savedAt: new Date().toISOString() },
        { code: 'GS-A2', status: 'APROBADA', service: 'Fade', dateTime: futureDateTime(3, 11), barberName: 'Gaby', savedAt: new Date().toISOString() },
        { code: 'GS-A3', status: 'CANCELADA', service: 'Fade', dateTime: futureDateTime(4, 11), barberName: 'Gaby', savedAt: new Date().toISOString() },
        { code: 'GS-A4', status: 'COMPLETADA', service: 'Fade', dateTime: pastDateTime(2, 11), barberName: 'Gaby', savedAt: new Date().toISOString() },
        { code: 'GS-A5', status: 'APROBADA', service: 'Fade', dateTime: pastDateTime(1, 11), barberName: 'Gaby', savedAt: new Date().toISOString() }
    ];
    list.forEach(a => B.rememberMyAppointment(a));
    return list;
}

test('motor: myActiveAppointments solo devuelve citas futuras PENDIENTE/APROBADA', () => {
    const { B } = setupEngine();
    seedFive(B);
    const active = B.myActiveAppointments();
    assert.deepEqual(plain(active.map(a => a.code)).sort(), ['GS-A1', 'GS-A2']);
});

test('motor: las canceladas/completadas quedan en el historial y salen de la memoria principal', () => {
    const { B, storage } = setupEngine();
    seedFive(B);
    B.refreshMyAppointments();
    const main = JSON.parse(storage.get('gs_my_appointments') || '[]');
    assert.equal(main.some(a => a.code === 'GS-A3'), false, 'La CANCELADA sale de la memoria principal');
    assert.equal(main.some(a => a.code === 'GS-A4'), false, 'La COMPLETADA sale de la memoria principal');
    const history = B.myAppointmentsHistory();
    const codes = history.map(a => a.code);
    assert.ok(codes.includes('GS-A3') && codes.includes('GS-A4'), 'El historial conserva canceladas y completadas');
    assert.equal(history.find(a => a.code === 'GS-A3').status, 'CANCELADA');
    assert.equal(history.find(a => a.code === 'GS-A4').status, 'COMPLETADA');
});

test('motor: forgetMyAppointment quita la cita de esta sesión pero queda en el historial (sin cancelarla)', () => {
    const { B, storage } = setupEngine();
    seedFive(B);
    const removed = B.forgetMyAppointment('GS-A2');
    assert.ok(removed && removed.status === 'APROBADA', 'Devuelve la cita retirada, con su estado intacto');
    assert.equal(B.myActiveAppointments().some(a => a.code === 'GS-A2'), false, 'Ya no está en la lista activa');
    const main = JSON.parse(storage.get('gs_my_appointments') || '[]');
    assert.equal(main.some(a => a.code === 'GS-A2'), false, 'Sale de la memoria principal de este dispositivo');
    const history = B.myAppointmentsHistory();
    assert.ok(history.some(a => a.code === 'GS-A2' && a.status === 'APROBADA'), 'Sigue existiendo en el historial como APROBADA (no se canceló)');
    assert.equal(B.forgetMyAppointment('GS-XXXXXX'), null, 'Un código desconocido devuelve null');
});

// ---------------------------------------------------------------------------
// Nube (vm): wrapper myAppointments de la RPC my_appointments
// ---------------------------------------------------------------------------
function setupCloud(rpcResponder) {
    const rpcCalls = [];
    const storage = new Map();
    const state = {
        appointments: [], clients: [], notifications: [], reviews: [], barbers: [],
        services: [], products: [], faqs: [], gallery: [], settings: {}, audit: [],
        supportTickets: [], staff: []
    };
    const fakeClient = {
        rpc: async (name, args) => { rpcCalls.push({ name, args }); return rpcResponder(name, args); },
        storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), getPublicUrl: p => ({ data: { publicUrl: 'https://fake.supabase.co/' + p } }) }) },
        auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }
    };
    const context = vm.createContext({
        console, URL, URLSearchParams, Blob, FormData, Headers, Request, Response, AbortController, setTimeout, clearTimeout, fetch: globalThis.fetch,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
        document: { readyState: 'complete', addEventListener() {}, createElement: () => ({ style: {} }), head: { appendChild() {} }, querySelector: () => null, querySelectorAll: () => [] },
        addEventListener() {}, dispatchEvent() { return true; },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options && options.detail; } },
        navigator: { userAgent: 'node-test' }
    });
    context.window = context;
    context.window.GABY_SUPABASE = { url: 'https://fake.supabase.co', anonKey: 'anon-key' };
    context.window.supabase = { createClient: () => fakeClient };
    context.window.GabyData = {
        readState: () => JSON.parse(JSON.stringify(state)),
        writeState: () => {},
        updateState: mutator => { mutator(state); },
        getState: () => state,
        addCommitHook: () => {}
    };
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'supabase-sync.js'), 'utf8'), context);
    return { cloud: context.GabyCloud, rpcCalls };
}

test('nube: myAppointments llama a my_appointments con el correo y mapea las filas', async () => {
    const { cloud, rpcCalls } = setupCloud(async () => ({
        data: [
            { code: 'GS-900', service: 'Classic Cut', status: 'COMPLETADA', date_time: '2026-11-20T15:00:00.000Z', barber_name: 'Gabriel (Gaby)', drink: '' },
            { code: 'GS-901', service: 'Fade', status: 'CANCELADA', date_time: '2026-12-01T15:00:00.000Z', barber_name: 'Darialex', drink: 'Coca-Cola' }
        ],
        error: null
    }));
    await cloud.ready;
    const rows = await cloud.myAppointments('Cliente@Example.com');
    assert.equal(rpcCalls.filter(c => c.name === 'my_appointments').length, 1);
    assert.deepEqual(plain(rpcCalls.find(c => c.name === 'my_appointments').args), { p_email: 'cliente@example.com' });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].dateTime, '2026-11-20T15:00:00.000Z');
    assert.equal(rows[0].barberName, 'Gabriel (Gaby)');
    assert.equal(rows[1].status, 'CANCELADA');
});

test('nube: myAppointments degrada a null si la RPC aún no existe (migración sin aplicar)', async () => {
    const { cloud } = setupCloud(async () => ({ data: null, error: { code: 'PGRST202', message: 'function not found' } }));
    await cloud.ready;
    assert.equal(await cloud.myAppointments('cliente@example.com'), null);
});

test('nube: myAppointments sin correo devuelve null sin llamar a la RPC', async () => {
    const { cloud, rpcCalls } = setupCloud(async () => ({ data: [], error: null }));
    await cloud.ready;
    assert.equal(await cloud.myAppointments(''), null);
    assert.equal(rpcCalls.filter(c => c.name === 'my_appointments').length, 0);
});

// ---------------------------------------------------------------------------
// Recordatorios (vm): UN solo recordatorio, 3 horas antes
// ---------------------------------------------------------------------------
function setupReminders({ appointments, codes, notifPrefs }) {
    const storage = new Map();
    storage.set('gs_my_appointments', JSON.stringify(codes.map(code => ({ code }))));
    const state = {
        appointments, notifications: [], notificationPreferences: [],
        settings: { defaultLanguage: 'es', notifications: notifPrefs || {} },
        barbers: [], services: [], clients: [], reviews: []
    };
    let counter = 0;
    const context = vm.createContext({
        console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
        document: { readyState: 'loading', addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, currentScript: null },
        addEventListener() {},
        navigator: { userAgent: 'node-test' }
    });
    context.window = context;
    context.window.GabyData = {
        getState: () => state,
        updateState: mutator => { mutator(state); },
        makeId: prefix => `${prefix}-test-${++counter}`
    };
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'notifications.js'), 'utf8'), context);
    return { N: context.GabyNotifications, state };
}

function apptIn(hours, code) {
    return {
        code, status: 'APROBADA', service: 'Classic Cut', barberName: 'Gabriel (Gaby)', barber: 'gabriel',
        dateTime: new Date(Date.now() + hours * 3600000).toISOString(), clientId: null, reminderSentAt: null
    };
}

test('recordatorios: cita en 2 horas genera UN recordatorio-3h y ninguno de 24 h ni de 1 h', () => {
    const { N, state } = setupReminders({ appointments: [apptIn(2, 'GS-R1')], codes: ['GS-R1'] });
    N.checkReminders();
    const mine = state.notifications.filter(n => n.appointmentCode === 'GS-R1');
    assert.equal(mine.length, 1, 'Se crea exactamente un aviso');
    assert.equal(mine[0].type, 'recordatorio-3h');
    assert.equal(mine[0].audience, 'client');
    assert.equal(state.notifications.some(n => ['recordatorio-24h', 'recordatorio-1h'].includes(n.type)), false, 'No existen tipos de 24 h ni de 1 h');
    assert.ok(state.appointments[0].reminderSentAt, 'La cita queda marcada como avisada');
    N.checkReminders();
    assert.equal(state.notifications.filter(n => n.appointmentCode === 'GS-R1').length, 1, 'Un segundo barrido no duplica el recordatorio');
});

test('recordatorios: cita en 20 horas no genera nada todavía; cita en 30 minutos solo genera el de 3 h', () => {
    const { N, state } = setupReminders({ appointments: [apptIn(20, 'GS-R2'), apptIn(0.5, 'GS-R3')], codes: ['GS-R2', 'GS-R3'] });
    N.checkReminders();
    assert.equal(state.notifications.filter(n => n.appointmentCode === 'GS-R2').length, 0, 'A 20 horas no toca aviso');
    const soon = state.notifications.filter(n => n.appointmentCode === 'GS-R3');
    assert.equal(soon.length, 1);
    assert.equal(soon[0].type, 'recordatorio-3h', 'A 30 minutos el único aviso es el de 3 h (no hay aviso de 1 h)');
});

test('recordatorios: con los recordatorios desactivados en los ajustes no se envía nada', () => {
    const { N, state } = setupReminders({ appointments: [apptIn(2, 'GS-R4')], codes: ['GS-R4'], notifPrefs: { reminders: false } });
    N.checkReminders();
    assert.equal(state.notifications.length, 0);
});

// ---------------------------------------------------------------------------
// DOM real (jsdom): profile.html, «eliminar de esta sesión» y políticas en EN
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
            maybeSingle: function () { return Promise.resolve(readFail); },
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
        rpc: function (name, args) {
            (window.__rpcCalls = window.__rpcCalls || []).push({ name: name, args: args });
            if (name === 'booking_busy_slots') return Promise.resolve({ data: [], error: null });
            if (name === 'find_client_account') return Promise.resolve({ data: window.__FIND_ACCOUNT || { found: false }, error: null });
            if (name === 'my_appointments') {
                if (window.__MY_APPTS_MODE === 'error') return Promise.resolve({ data: null, error: { message: 'stub: RPC no disponible' } });
                return Promise.resolve({ data: window.__MY_APPOINTMENTS || [], error: null });
            }
            if (name === 'update_client_account_profile') return Promise.resolve({ data: { id: 'ca-stub', email: args.p_email }, error: null });
            return Promise.resolve({ data: null, error: { message: 'stub: rpc sin datos' } });
        },
        from: function (table) { return query(table); },
        auth: {
            getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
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
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    return new JSDOM(html, {
        url: `${BASE}/${page}`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            seed(window);
        }
    });
}

function seedAccount(window) {
    window.localStorage.setItem('gs_my_account', JSON.stringify({
        name: 'Carlos Prueba', email: 'carlos@example.com', lastService: 'Classic Cut',
        preferredBarber: 'gabriel', clientId: 'cl-test', photoUrl: '', birthDate: '', savedAt: new Date().toISOString()
    }));
    window.__FIND_ACCOUNT = { found: true, name: 'Carlos Prueba', email: 'carlos@example.com', last_service: 'Classic Cut', preferred_barber: 'gabriel', photo_url: 'http://goat.test/foto-carlos.jpg', birth_date: '1990-05-17' };
}

test('perfil (DOM): con cuenta muestra nombre, correo, servicio, barbero, foto y cumpleaños; y la nota de borrado por support@', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', seedAccount);
    const { document } = dom.window;
    try {
        let root = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            root = document.getElementById('profile-root');
            if (root && root.querySelector('.profile-avatar')) break;
        }
        assert.ok(root, 'La tarjeta de perfil se pinta');
        assert.match(root.textContent, /Carlos Prueba/);
        assert.match(root.textContent, /carlos@example\.com/);
        assert.match(root.textContent, /Classic Cut/);
        assert.match(root.textContent, /Gaby|Gabriel/, 'Muestra el barbero preferido');
        const img = root.querySelector('.profile-avatar');
        assert.ok(img && img.getAttribute('src') === 'http://goat.test/foto-carlos.jpg', 'El avatar muestra la foto del servidor');
        assert.match(root.textContent, /1990|mayo|May/, 'Muestra el cumpleaños');
        const del = document.querySelector('a[href="mailto:support@goatstylesalon.com"]');
        assert.ok(del, 'La nota de borrado enlaza por correo a support@goatstylesalon.com');
    } finally { dom.window.close(); }
});

test('perfil (DOM): «Ver todas mis citas» muestra el historial del servidor (activas, canceladas y completadas)', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', window => {
        seedAccount(window);
        window.__MY_APPOINTMENTS = [
            { code: 'GS-H1', service: 'Classic Cut', status: 'COMPLETADA', date_time: pastDateTime(3, 10) + ':00.000Z', barber_name: 'Gabriel (Gaby)', drink: '' },
            { code: 'GS-H2', service: 'Fade', status: 'CANCELADA', date_time: pastDateTime(1, 10) + ':00.000Z', barber_name: 'Darialex', drink: '' },
            { code: 'GS-H3', service: 'Fade', status: 'APROBADA', date_time: futureDateTime(2, 10) + ':00.000Z', barber_name: 'Gabriel (Gaby)', drink: '' }
        ];
    });
    const { document } = dom.window;
    try {
        let toggle = null;
        for (let i = 0; i < 40 && !toggle; i++) { await sleep(250); toggle = document.getElementById('history-toggle'); }
        assert.ok(toggle, 'Existe el botón «Ver todas mis citas»');
        toggle.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let items = [];
        for (let i = 0; i < 40 && items.length < 3; i++) { await sleep(250); items = [...document.querySelectorAll('.history-item')]; }
        assert.equal(items.length, 3, 'El historial muestra las tres citas del servidor');
        const text = items.map(el => el.textContent).join(' ');
        assert.match(text, /GS-H1/); assert.match(text, /GS-H2/); assert.match(text, /GS-H3/);
        assert.match(text, /Completada/);
        assert.match(text, /Cancelada/);
        const calls = (dom.window.__rpcCalls || []).filter(c => c.name === 'my_appointments');
        assert.ok(calls.some(c => c.args.p_email === 'carlos@example.com'), 'La RPC se llamó con el correo de la cuenta');
    } finally { dom.window.close(); }
});

test('perfil (DOM): sin la RPC my_appointments, el historial degrada a la memoria local', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', window => {
        seedAccount(window);
        window.__MY_APPTS_MODE = 'error';
        window.localStorage.setItem('gs_my_appointments_history', JSON.stringify([
            { code: 'GS-L1', status: 'CANCELADA', service: 'Classic Cut', dateTime: pastDateTime(2, 9), barberName: 'Gaby', savedAt: new Date().toISOString() }
        ]));
    });
    const { document } = dom.window;
    try {
        let toggle = null;
        for (let i = 0; i < 40 && !toggle; i++) { await sleep(250); toggle = document.getElementById('history-toggle'); }
        toggle.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let items = [];
        for (let i = 0; i < 40 && items.length < 1; i++) { await sleep(250); items = [...document.querySelectorAll('.history-item')]; }
        assert.equal(items.length, 1, 'Sin RPC, el historial sale de la memoria local');
        assert.match(items[0].textContent, /GS-L1/);
        assert.match(items[0].textContent, /Cancelada/);
    } finally { dom.window.close(); }
});

test('perfil (DOM): sin cuenta se muestra la nota honesta y el botón de reservar', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', () => {});
    const { document } = dom.window;
    try {
        let root = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            root = document.getElementById('profile-root');
            if (root && root.textContent.trim()) break;
        }
        assert.ok(root, 'El perfil se pinta también sin cuenta');
        assert.match(root.textContent, /se crea automáticamente cuando reservas en línea/);
        assert.ok(document.getElementById('history-toggle'), 'El historial local sigue disponible aunque no haya cuenta recordada');
    } finally { dom.window.close(); }
});

test('Mi cita (DOM): «Eliminar de esta sesión» avisa, quita la tarjeta y la cita queda en el historial', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('booking.html', window => {
        window.localStorage.setItem('gs_my_appointments', JSON.stringify([
            { code: 'GS-D1', status: 'APROBADA', service: 'Classic Cut', dateTime: futureDateTime(3, 10), barberName: 'Gabriel (Gaby)', drink: '', savedAt: new Date().toISOString() }
        ]));
    });
    const { document } = dom.window;
    try {
        let openBtn = null;
        for (let i = 0; i < 40 && !openBtn; i++) { await sleep(250); openBtn = document.querySelector('[data-remove-open="GS-D1"]'); }
        assert.ok(openBtn, 'La tarjeta activa tiene «Eliminar de esta sesión»');
        openBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const box = document.querySelector('[data-remove-box="GS-D1"]');
        assert.equal(box.hidden, false, 'Se abre la confirmación');
        assert.match(box.textContent, /NO cancela tu cita/, 'El aviso dice que esto NO cancela la cita');
        assert.match(box.textContent, /perfil/i, 'El aviso dice que seguirá en el perfil');
        box.querySelector('[data-remove-confirm]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let card = document.querySelector('.my-appointment');
        for (let i = 0; i < 40 && card; i++) { await sleep(250); card = document.querySelector('.my-appointment'); }
        assert.equal(card, null, 'La tarjeta desaparece de la lista de este dispositivo');
        const main = JSON.parse(dom.window.localStorage.getItem('gs_my_appointments') || '[]');
        assert.equal(main.some(a => a.code === 'GS-D1'), false, 'Sale de la memoria principal');
        const history = JSON.parse(dom.window.localStorage.getItem('gs_my_appointments_history') || '[]');
        assert.ok(history.some(a => a.code === 'GS-D1' && a.status === 'APROBADA'), 'La cita sigue existiendo en el historial, sin cancelarse');
    } finally { dom.window.close(); }
});

test('políticas (DOM): con el idioma en inglés, privacidad.html sale en inglés', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('privacidad.html', window => {
        window.localStorage.setItem('gs_crm', JSON.stringify({ settings: { defaultLanguage: 'en' } }));
    });
    const { document } = dom.window;
    try {
        await sleep(1500);
        assert.equal(document.title, 'Privacy Policy | Goat Style Salon');
        assert.match(document.querySelector('h1').textContent, /Privacy Policy/);
        const body = document.body.textContent;
        assert.match(body, /What information we collect/);
        assert.match(body, /Deleting your data/);
        assert.match(body, /support@goatstylesalon\.com/, 'El correo de borrado de cuenta se rellena también en inglés');
        assert.equal(/Política de Privacidad/.test(document.querySelector('h1').textContent), false, 'El título ya no está en español');
    } finally { dom.window.close(); }
});

test('políticas (DOM): con el idioma en español, privacidad.html se queda en español', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('privacidad.html', () => {});
    const { document } = dom.window;
    try {
        await sleep(1500);
        assert.match(document.querySelector('h1').textContent, /Política de Privacidad/);
        assert.match(document.body.textContent, /support@goatstylesalon\.com/);
    } finally { dom.window.close(); }
});
