// Pruebas del 2026-12-10: el cliente cancela SU cita desde «Mi cita» y ve su
// cuenta en Configuración (tarjeta «Mi cuenta»).
// - Wrappers de supabase-sync.js en Node (vm): cancelMyAppointment llama a la
//   RPC cancel_my_appointment con el código exacto y el motivo, y degrada a
//   null sin la migración; findClientAccount mapea foto y cumpleaños.
// - Memoria local de la cuenta (motor): la foto y el cumpleaños se conservan.
// - DOM real con jsdom (páginas y scripts del repo, sin red): el botón
//   «Cancelar mi cita» aparece solo en citas cancelables, la confirmación
//   muestra servicio/fecha/hora, al confirmar se llama a la RPC y la tarjeta
//   pasa a CANCELADA sin recargar; sin la RPC se muestra el mensaje de
//   comunicarse con la barbería y la cita no se toca. En settings.html, la
//   tarjeta «Mi cuenta» se pinta con y sin cuenta.
// La parte del servidor (RPC cancel_my_appointment) vive en
// supabase/migrations/20261210000000_cancelar_cita_cliente.sql y se prueba
// contra Supabase cuando la migración esté aplicada.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
// Los objetos creados dentro del contexto VM tienen otro prototipo: se
// normalizan por JSON antes de compararlos con deepEqual.
const plain = value => JSON.parse(JSON.stringify(value));

// ---------------------------------------------------------------------------
// Wrappers de la nube (vm, cliente supabase-js simulado)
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
    context.window.GabyBooking = { rememberMyAccount: () => null };
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'supabase-sync.js'), 'utf8'), context);
    return { cloud: context.window.GabyCloud, rpcCalls };
}

test('cancelMyAppointment llama a cancel_my_appointment con el código exacto y el motivo', async () => {
    const { cloud, rpcCalls } = setupCloud(name => name === 'cancel_my_appointment'
        ? { data: { code: 'GS-123456', status: 'CANCELADA' }, error: null }
        : { data: null, error: null });
    const updated = await cloud.cancelMyAppointment(' gs-123456 ', '  No puedo llegar  ');
    assert.equal(updated.status, 'CANCELADA');
    const mine = rpcCalls.filter(c => c.name === 'cancel_my_appointment');
    assert.deepEqual(plain(mine), [{ name: 'cancel_my_appointment', args: { p_code: 'GS-123456', p_reason: 'No puedo llegar' } }]);
});

test('cancelMyAppointment sin motivo manda p_reason null (el motivo nunca es requerido)', async () => {
    const { cloud, rpcCalls } = setupCloud(() => ({ data: { code: 'GS-123456', status: 'CANCELADA' }, error: null }));
    await cloud.cancelMyAppointment('GS-123456');
    await cloud.cancelMyAppointment('GS-123456', '   ');
    const mine = rpcCalls.filter(c => c.name === 'cancel_my_appointment');
    assert.equal(mine.length, 2);
    assert.equal(mine[0].args.p_reason, null);
    assert.equal(mine[1].args.p_reason, null);
});

test('cancelMyAppointment degrada a null si la RPC no existe (migración sin aplicar)', async () => {
    const { cloud } = setupCloud(() => ({ data: null, error: { message: 'function cancel_my_appointment does not exist' } }));
    assert.equal(await cloud.cancelMyAppointment('GS-123456'), null);
    assert.equal(await cloud.cancelMyAppointment(''), null);
});

test('findClientAccount mapea también la foto de perfil y el cumpleaños', async () => {
    const { cloud } = setupCloud(name => name === 'find_client_account'
        ? { data: { found: true, name: 'Ana', email: 'ana@example.com', last_service: 'Fade', preferred_barber: 'gabriel', photo_url: 'https://fake.supabase.co/foto.jpg', birth_date: '1990-05-17' }, error: null }
        : { data: null, error: null });
    const found = await cloud.findClientAccount('ana@example.com');
    assert.equal(found.photoUrl, 'https://fake.supabase.co/foto.jpg');
    assert.equal(found.birthDate, '1990-05-17');
});

// ---------------------------------------------------------------------------
// Memoria local de la cuenta (motor): foto y cumpleaños
// ---------------------------------------------------------------------------
function setupEngine() {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options && options.detail; } },
        document: { body: null },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context);
    }
    return { B: context.GabyBooking };
}

test('cuenta recordada: guarda la foto y el cumpleaños, y no los borra al volver a reservar', () => {
    const { B } = setupEngine();
    B.rememberMyAccount({ name: 'Ana', email: 'ana@example.com', lastService: 'Fade', preferredBarber: 'gabriel', photoUrl: 'https://x/foto.jpg', birthDate: '1990-05-17' });
    let read = B.myAccount();
    assert.equal(read.photoUrl, 'https://x/foto.jpg');
    assert.equal(read.birthDate, '1990-05-17');
    // Una reserva nueva recuerda la cuenta sin foto ni cumpleaños: se conservan.
    B.rememberMyAccount({ name: 'Ana', email: 'ana@example.com', lastService: 'Classic Cut', preferredBarber: 'gabriel' });
    read = B.myAccount();
    assert.equal(read.lastService, 'Classic Cut');
    assert.equal(read.photoUrl, 'https://x/foto.jpg', 'La foto añadida en Configuración no se pierde');
    assert.equal(read.birthDate, '1990-05-17');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom): booking.html y settings.html con sus scripts del repo
// ---------------------------------------------------------------------------
let JSDOM = null, requestInterceptor = null;
try {
    ({ JSDOM, requestInterceptor } = require('jsdom'));
} catch (_) {
    try {
        ({ JSDOM, requestInterceptor } = require('/home/hatch/workspace/.pwtest-scratch/node_modules/jsdom'));
    } catch (_) { /* sin jsdom: las pruebas DOM se saltan */ }
}

const BASE = 'http://goat.test';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
            if (name === 'cancel_my_appointment') {
                if (window.__CANCEL_MODE === 'error') return Promise.resolve({ data: null, error: { message: 'stub: RPC no disponible' } });
                return Promise.resolve({ data: { code: args.p_code, status: 'CANCELADA' }, error: null });
            }
            if (name === 'find_client_account') {
                return Promise.resolve({ data: window.__FIND_ACCOUNT || { found: false }, error: null });
            }
            if (name === 'update_client_account_profile') {
                return Promise.resolve({ data: { id: 'ca-stub', email: args.p_email }, error: null });
            }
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
    const dom = new JSDOM(html, {
        url: `${BASE}/${page}`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            seed(window);
        }
    });
    return dom;
}

function futureDateTime(days, hour) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return `${key}T${String(hour).padStart(2, '0')}:00`;
}

function seedAppointments(window) {
    window.localStorage.setItem('gs_my_appointments', JSON.stringify([
        { code: 'GS-111111', status: 'PENDIENTE', service: 'Classic Cut', dateTime: futureDateTime(3, 10), barberName: 'Gabriel Andres Ortiz (Gaby)', drink: '', savedAt: new Date().toISOString() },
        { code: 'GS-222222', status: 'APROBADA', service: 'Premium Fade', dateTime: futureDateTime(4, 11), barberName: 'Darialex Rivera', drink: '', savedAt: new Date().toISOString() },
        { code: 'GS-333333', status: 'CANCELADA', service: 'Classic Cut', dateTime: futureDateTime(5, 9), barberName: 'Gabriel Andres Ortiz (Gaby)', drink: '', savedAt: new Date().toISOString() }
    ]));
}

const domSkip = !JSDOM;

test('Mi cita (DOM): el botón «Cancelar mi cita» solo aparece en citas PENDIENTE o APROBADA', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('booking.html', seedAppointments);
    const { document } = dom.window;
    try {
        let cards = [];
        for (let i = 0; i < 40 && cards.length < 3; i++) { await sleep(250); cards = [...document.querySelectorAll('.my-appointment')]; }
        assert.equal(cards.length, 3, 'Se pintan las tres citas guardadas');
        const byCode = code => cards.find(card => card.textContent.includes(code));
        assert.ok(byCode('GS-111111').querySelector('[data-cancel-open]'), 'La PENDIENTE tiene botón de cancelar');
        assert.ok(byCode('GS-222222').querySelector('[data-cancel-open]'), 'La APROBADA tiene botón de cancelar');
        assert.equal(byCode('GS-333333').querySelector('[data-cancel-open]'), null, 'La CANCELADA no tiene botón de cancelar');
    } finally { dom.window.close(); }
});

test('Mi cita (DOM): confirmar la cancelación llama a la RPC con el código exacto y la tarjeta pasa a CANCELADA', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('booking.html', seedAppointments);
    const { window } = dom;
    const { document } = window;
    try {
        let openBtn = null;
        for (let i = 0; i < 40 && !openBtn; i++) { await sleep(250); openBtn = document.querySelector('[data-cancel-open="GS-111111"]'); }
        assert.ok(openBtn, 'Aparece el botón de cancelar');
        openBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const box = document.querySelector('[data-cancel-box="GS-111111"]');
        assert.equal(box.hidden, false, 'Se abre la confirmación');
        assert.match(box.textContent, /Classic Cut/, 'La confirmación muestra el servicio');
        assert.match(box.textContent, /10:00/, 'La confirmación muestra la hora');
        box.querySelector('[data-cancel-reason]').value = 'No puedo llegar';
        box.querySelector('[data-cancel-confirm]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let card = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            card = [...document.querySelectorAll('.my-appointment')].find(c => c.textContent.includes('GS-111111'));
            if (card && /CANCELADA/i.test(card.textContent)) break;
        }
        const calls = (window.__rpcCalls || []).filter(c => c.name === 'cancel_my_appointment');
        assert.equal(calls.length, 1, 'La RPC se llamó una vez');
        assert.deepEqual(plain(calls[0].args), { p_code: 'GS-111111', p_reason: 'No puedo llegar' });
        assert.ok(card && /CANCELADA/i.test(card.textContent), 'La tarjeta muestra CANCELADA sin recargar');
        assert.equal(card.querySelector('[data-cancel-open]'), null, 'El botón de cancelar desaparece');
        const stored = JSON.parse(window.localStorage.getItem('gs_my_appointments'));
        assert.equal(stored.find(a => a.code === 'GS-111111').status, 'CANCELADA', 'La memoria del dispositivo refleja la cancelación');
    } finally { window.close(); }
});

test('Mi cita (DOM): sin la RPC disponible se muestra el mensaje de la barbería y la cita no se toca', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('booking.html', window => { seedAppointments(window); window.__CANCEL_MODE = 'error'; });
    const { window } = dom;
    const { document } = window;
    try {
        let openBtn = null;
        for (let i = 0; i < 40 && !openBtn; i++) { await sleep(250); openBtn = document.querySelector('[data-cancel-open="GS-222222"]'); }
        assert.ok(openBtn);
        openBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        const box = document.querySelector('[data-cancel-box="GS-222222"]');
        box.querySelector('[data-cancel-confirm]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let msg = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            msg = box.querySelector('[data-cancel-msg]');
            if (msg && !msg.hidden && msg.textContent) break;
        }
        assert.ok(msg && !msg.hidden, 'Se muestra el mensaje de respaldo');
        assert.match(msg.textContent, /comunícate con la barbería/);
        const stored = JSON.parse(window.localStorage.getItem('gs_my_appointments'));
        assert.equal(stored.find(a => a.code === 'GS-222222').status, 'APROBADA', 'La cita queda como estaba');
    } finally { window.close(); }
});

test('Configuración (DOM): la tarjeta «Mi cuenta» muestra los datos de la cuenta, su foto y su cumpleaños', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('settings.html', window => {
        window.localStorage.setItem('gs_my_account', JSON.stringify({
            name: 'Carlos Prueba', email: 'carlos@example.com', lastService: 'Classic Cut',
            preferredBarber: 'gabriel', clientId: 'cl-test', photoUrl: '', birthDate: '', savedAt: new Date().toISOString()
        }));
        window.__FIND_ACCOUNT = { found: true, name: 'Carlos Prueba', email: 'carlos@example.com', last_service: 'Classic Cut', preferred_barber: 'gabriel', photo_url: 'http://goat.test/foto-carlos.jpg', birth_date: '1990-05-17' };
    });
    const { document } = dom.window;
    try {
        let root = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            root = document.getElementById('my-account-root');
            if (root && root.querySelector('.account-avatar')) break;
        }
        assert.ok(root, 'La tarjeta de la cuenta se pinta');
        assert.match(root.textContent, /Carlos Prueba/);
        assert.match(root.textContent, /carlos@example\.com/);
        assert.match(root.textContent, /Classic Cut/);
        assert.match(root.textContent, /Gaby|Gabriel/, 'Muestra el barbero preferido');
        const img = root.querySelector('.account-avatar');
        assert.ok(img && img.getAttribute('src') === 'http://goat.test/foto-carlos.jpg', 'Muestra la foto de perfil del servidor');
        assert.match(root.textContent, /1990|mayo|May/, 'Muestra el cumpleaños');
        // Guardar un cumpleaños nuevo llama a update_client_account_profile y actualiza la memoria local.
        const birth = root.querySelector('#acc-birth');
        birth.value = '1991-06-18';
        root.querySelector('[data-acc-save]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        let saved = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            saved = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || 'null');
            if (saved && saved.birthDate === '1991-06-18') break;
        }
        assert.equal(saved && saved.birthDate, '1991-06-18', 'El cumpleaños guardado queda en la cuenta recordada');
        const profileCalls = (dom.window.__rpcCalls || []).filter(c => c.name === 'update_client_account_profile');
        assert.ok(profileCalls.some(c => c.args.p_birth_date === '1991-06-18'), 'La RPC de perfil recibió el cumpleaños nuevo');
    } finally { dom.window.close(); }
});

test('Configuración (DOM): sin cuenta se muestra la nota honesta de cómo se crea', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('settings.html', () => {});
    const { document } = dom.window;
    try {
        let root = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            root = document.getElementById('my-account-root');
            if (root && root.textContent.trim()) break;
        }
        assert.ok(root, 'La sección Mi cuenta se pinta');
        assert.match(root.textContent, /se crea automáticamente cuando reservas en línea/);
        assert.equal(root.querySelector('[data-acc-save]'), null, 'Sin cuenta no hay formulario de edición');
    } finally { dom.window.close(); }
});
