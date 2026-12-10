// Pruebas del arreglo del guardado del perfil (2026-12-10, bug EN VIVO).
//
// El dueño, en «Mi perfil», ponía su cumpleaños y la app respondía siempre
// «No se pudo guardar en este momento. Inténtalo de nuevo.». Causa raíz
// verificada en vivo contra el proyecto: su cuenta NO existía en el servidor
// (find_client_account devolvía {found:false}) porque el registro automático
// al reservar (register_client_account) es silencioso y sin reintentos, y
// update_client_account_profile rebotaba con «No encontramos una cuenta con
// ese correo.». La RPC y el cast de la fecha están correctos (probados en
// vivo y en un Postgres real).
//
// Arreglo: la RPC acepta p_name y crea la cuenta en el acto si no existe
// (migración 20261210040000); el wrapper manda el nombre y, si la RPC aún es
// la vieja (no conoce p_name), reintenta con la firma de siempre.
//
// Aquí el «servidor» se simula en dos sabores fieles a PostgREST:
//   - 'old': la función de 3 parámetros; una llamada con p_name rebota con
//     PGRST202 y, sin cuenta, la de 3 parámetros lanza el P0001 de siempre.
//   - 'new': la función de la migración 20261210040000 (auto-reparable).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Servidor simulado (PostgREST + la RPC, en sus dos versiones)
// ---------------------------------------------------------------------------
function makeServer(flavor, accounts) {
    return async (name, args) => {
        if (name !== 'update_client_account_profile') return { data: null, error: { message: 'rpc inesperada: ' + name } };
        if (flavor === 'old' && 'p_name' in args) {
            return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.update_client_account_profile(p_email, p_photo_url, p_birth_date, p_name) in the schema cache' } };
        }
        const row = accounts.get(args.p_email);
        if (row) {
            if (args.p_photo_url !== null && args.p_photo_url !== undefined) row.photo_url = args.p_photo_url;
            if (args.p_birth_date !== null && args.p_birth_date !== undefined) row.birth_date = args.p_birth_date;
            return { data: { ...row }, error: null };
        }
        if (flavor === 'new' && args.p_name && String(args.p_name).trim().length >= 2) {
            const created = { email: args.p_email, name: String(args.p_name).trim(), photo_url: args.p_photo_url || '', birth_date: args.p_birth_date || null };
            accounts.set(args.p_email, created);
            return { data: { ...created }, error: null };
        }
        return { data: null, error: { code: 'P0001', message: 'No encontramos una cuenta con ese correo.' } };
    };
}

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

const OWNER = { email: 'angel@ejemplo.com', name: 'Angel Colon', birthDate: '2008-05-29' };

test('reproducción del bug: sin cuenta en el servidor y con la RPC vieja, guardar el cumpleaños rebota (lo que vivió el dueño)', async () => {
    const accounts = new Map(); // el servidor NO tiene su cuenta: su caso real
    const { cloud, rpcCalls } = setupCloud(makeServer('old', accounts));
    await cloud.ready;
    const saved = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, birthDate: OWNER.birthDate });
    assert.equal(saved, null, 'Sin la migración, el guardado no puede prosperar: la app muestra «No se pudo guardar»');
    const calls = rpcCalls.filter(c => c.name === 'update_client_account_profile');
    assert.equal(calls.length, 2, 'Se intentó con p_name y se reintentó con la firma vieja');
    assert.equal(calls[0].args.p_name, OWNER.name);
    assert.equal(calls[0].args.p_birth_date, OWNER.birthDate);
    assert.ok(!('p_name' in calls[1].args), 'El reintento va sin p_name');
    assert.equal(accounts.size, 0, 'La RPC vieja no crea cuentas');
});

test('caso del dueño, arreglado: sin cuenta en el servidor, guardar SOLO el cumpleaños la crea y lo guarda (RPC nueva)', async () => {
    const accounts = new Map();
    const { cloud, rpcCalls } = setupCloud(makeServer('new', accounts));
    await cloud.ready;
    const saved = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, birthDate: OWNER.birthDate });
    assert.ok(saved, 'El guardado prospera');
    assert.equal(saved.birth_date, OWNER.birthDate, 'La cuenta creada trae el cumpleaños guardado');
    assert.equal(saved.photo_url, '', 'Sin foto: queda vacía, no inventa nada');
    const calls = rpcCalls.filter(c => c.name === 'update_client_account_profile');
    assert.equal(calls.length, 1, 'Con la RPC nueva basta una llamada, sin reintento');
    assert.deepEqual(
        { p_email: calls[0].args.p_email, p_photo_url: calls[0].args.p_photo_url, p_birth_date: calls[0].args.p_birth_date, p_name: calls[0].args.p_name },
        { p_email: OWNER.email, p_photo_url: null, p_birth_date: OWNER.birthDate, p_name: OWNER.name },
        'La llamada lleva el correo limpio, la fecha como YYYY-MM-DD, foto en null y el nombre'
    );
    assert.equal(accounts.get(OWNER.email).birth_date, OWNER.birthDate, 'El servidor conserva el cumpleaños');
});

test('compatibilidad: con cuenta existente y la RPC TODAVÍA vieja, el wrapper reintenta sin p_name y guarda', async () => {
    const accounts = new Map([[OWNER.email, { email: OWNER.email, name: OWNER.name, photo_url: '', birth_date: null }]]);
    const { cloud, rpcCalls } = setupCloud(makeServer('old', accounts));
    await cloud.ready;
    const saved = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, birthDate: OWNER.birthDate });
    assert.ok(saved, 'Guardar sigue funcionando mientras la migración no se aplica');
    assert.equal(saved.birth_date, OWNER.birthDate);
    const calls = rpcCalls.filter(c => c.name === 'update_client_account_profile');
    assert.equal(calls.length, 2, 'Hubo reintento tras el PGRST202');
    assert.ok(!('p_name' in calls[1].args));
});

test('tres caminos felices con cuenta existente (RPC nueva): solo foto, solo cumpleaños y ambos', async () => {
    const accounts = new Map([[OWNER.email, { email: OWNER.email, name: OWNER.name, photo_url: '', birth_date: null }]]);
    const { cloud } = setupCloud(makeServer('new', accounts));
    await cloud.ready;
    const photoUrl = 'https://fake.supabase.co/client-photos/perfiles/foto.jpg';

    const onlyPhoto = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, photoUrl });
    assert.equal(onlyPhoto.photo_url, photoUrl, 'Solo foto: se guarda la foto');
    assert.equal(onlyPhoto.birth_date, null, 'Solo foto: el cumpleaños no se toca');

    const onlyBirth = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, birthDate: OWNER.birthDate });
    assert.equal(onlyBirth.birth_date, OWNER.birthDate, 'Solo cumpleaños: se guarda la fecha');
    assert.equal(onlyBirth.photo_url, photoUrl, 'Solo cumpleaños: la foto se conserva');

    const both = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, photoUrl: 'https://fake.supabase.co/client-photos/perfiles/otra.jpg', birthDate: '2008-06-01' });
    assert.equal(both.photo_url, 'https://fake.supabase.co/client-photos/perfiles/otra.jpg', 'Ambos: foto nueva');
    assert.equal(both.birth_date, '2008-06-01', 'Ambos: fecha nueva');
});

test('sin nombre no se crean cuentas: la RPC nueva sigue rebotando y el wrapper devuelve null', async () => {
    const accounts = new Map();
    const { cloud } = setupCloud(makeServer('new', accounts));
    await cloud.ready;
    const saved = await cloud.updateClientAccountProfile('fantasma@ejemplo.com', { birthDate: '2000-01-01' });
    assert.equal(saved, null);
    assert.equal(accounts.size, 0, 'No nació ninguna cuenta sin nombre');
});

test('fallo real (red caída): el wrapper devuelve null y la app conserva su mensaje genérico', async () => {
    const { cloud } = setupCloud(async () => ({ data: null, error: { message: 'Failed to fetch' } }));
    await cloud.ready;
    const saved = await cloud.updateClientAccountProfile(OWNER.email, { name: OWNER.name, birthDate: OWNER.birthDate });
    assert.equal(saved, null, 'Un fallo de verdad sigue siendo fallo: nada de éxitos falsos');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom): el caso del dueño de principio a fin en profile.html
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

// La librería de Supabase simulada con la RPC NUEVA y memoria: la cuenta del
// cliente vive en window.__ACCOUNTS (correo -> fila) y find/update la leen.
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
            var accounts = window.__ACCOUNTS || (window.__ACCOUNTS = {});
            if (name === 'booking_busy_slots') return Promise.resolve({ data: [], error: null });
            if (name === 'my_appointments') return Promise.resolve({ data: [], error: null });
            if (name === 'find_client_account') {
                var found = accounts[args.p_email];
                if (!found) return Promise.resolve({ data: { found: false }, error: null });
                return Promise.resolve({ data: { found: true, name: found.name, email: found.email, last_service: found.last_service || '', preferred_barber: found.preferred_barber || null, photo_url: found.photo_url || '', birth_date: found.birth_date || null }, error: null });
            }
            if (name === 'update_client_account_profile') {
                var row = accounts[args.p_email];
                if (!row) {
                    if (args.p_name && String(args.p_name).trim().length >= 2) {
                        row = accounts[args.p_email] = { email: args.p_email, name: String(args.p_name).trim(), last_service: '', preferred_barber: null, photo_url: '', birth_date: null };
                    } else {
                        return Promise.resolve({ data: null, error: { code: 'P0001', message: 'No encontramos una cuenta con ese correo.' } });
                    }
                }
                if (args.p_photo_url) row.photo_url = args.p_photo_url;
                if (args.p_birth_date) row.birth_date = args.p_birth_date;
                return Promise.resolve({ data: { id: 'ca-stub', email: row.email, name: row.name, photo_url: row.photo_url, birth_date: row.birth_date }, error: null });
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

function seedOwnerLocal(window) {
    window.localStorage.setItem('gs_my_account', JSON.stringify({
        name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Platinado',
        preferredBarber: 'gabriel', clientId: null, photoUrl: '', birthDate: '', savedAt: new Date().toISOString()
    }));
    window.__ACCOUNTS = {}; // el servidor NO tiene su cuenta: el caso real del dueño
}

test('perfil (DOM): el dueño sin cuenta en el servidor pone su cumpleaños y GUARDA (antes rebotaba)', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', seedOwnerLocal);
    const { document } = dom.window;
    try {
        let saveBtn = null;
        for (let i = 0; i < 40 && !saveBtn; i++) { await sleep(250); saveBtn = document.querySelector('[data-pf-save]'); }
        assert.ok(saveBtn, 'El perfil se pinta con su botón de guardar');
        const birth = document.getElementById('pf-birth');
        assert.ok(birth, 'Existe el campo de cumpleaños');
        birth.value = '2008-05-29';
        saveBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));

        let root = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            root = document.getElementById('profile-root');
            if (root && /29 de mayo de 2008/.test(root.textContent)) break;
        }
        assert.ok(root, 'El perfil se repinta');
        assert.match(root.textContent, /29 de mayo de 2008/, 'El cumpleaños guardado se refleja en el perfil');
        assert.doesNotMatch(root.textContent, /No se pudo guardar/, 'Ya no sale el mensaje de error');
        const accounts = dom.window.__ACCOUNTS || {};
        assert.ok(accounts['angel@ejemplo.com'], 'La cuenta nació en el servidor con el guardado');
        assert.equal(accounts['angel@ejemplo.com'].birth_date, '2008-05-29');
        const stored = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || 'null');
        assert.equal(stored.birthDate, '2008-05-29', 'La memoria local también queda actualizada');
        const calls = (dom.window.__rpcCalls || []).filter(c => c.name === 'update_client_account_profile');
        assert.ok(calls.some(c => c.args.p_name === 'Angel Colon' && c.args.p_birth_date === '2008-05-29'), 'La RPC recibió el nombre y la fecha');
    } finally { dom.window.close(); }
});

test('perfil (DOM): al recargar, el cumpleaños que vuelve de find_client_account se muestra en el campo de fecha', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', window => {
        seedOwnerLocal(window);
        // Ahora el servidor SÍ tiene la cuenta con el cumpleaños ya guardado,
        // y la memoria local de este dispositivo aún no lo conoce.
        window.__ACCOUNTS = {
            'angel@ejemplo.com': { email: 'angel@ejemplo.com', name: 'Angel Colon', last_service: 'Platinado', preferred_barber: 'gabriel', photo_url: '', birth_date: '2008-05-29' }
        };
    });
    const { document } = dom.window;
    try {
        let birth = null;
        for (let i = 0; i < 40; i++) {
            await sleep(250);
            birth = document.getElementById('pf-birth');
            if (birth && birth.value === '2008-05-29') break;
        }
        assert.ok(birth, 'Existe el campo de cumpleaños');
        assert.equal(birth.value, '2008-05-29', 'El campo muestra la fecha que trajo el servidor');
        const root = document.getElementById('profile-root');
        assert.match(root.textContent, /29 de mayo de 2008/, 'La lista de datos muestra el cumpleaños');
    } finally { dom.window.close(); }
});
