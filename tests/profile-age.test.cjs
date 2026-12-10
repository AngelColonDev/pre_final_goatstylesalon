// Pruebas de la ronda v54 (2026-12-10): mayor/menor de edad en «Mi perfil».
//
// Requisito del dueño: cuando el cliente coloca su cumpleaños en profile.html
// debe aparecer si es MENOR o MAYOR de edad, calculado desde su fecha de
// nacimiento (18 cumplidos = mayor; quien cumple 18 hoy ya es mayor). La edad
// se calcula en el cliente (sin migración: birth_date ya se guardaba), se
// actualiza EN VIVO al cambiar el input y al cargar el perfil con el
// birth_date que devuelve find_client_account. Sin fecha no se muestra nada;
// una fecha futura (o absurda) tampoco muestra etiqueta.
//
// El «servidor» se simula con el mismo patrón de profile-save-fix.test.cjs:
// la cuenta vive en window.__ACCOUNTS y find_client_account la lee de ahí.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Fechas relativas a HOY: la edad esperada no depende del día en que corra la
// suite (salvo el borde del 29 de febrero, irrelevante para estas edades).
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yearsAgo = (years, dayShift = 0) => {
    const now = new Date();
    return ymd(new Date(now.getFullYear() - years, now.getMonth(), now.getDate() + dayShift));
};
const daysFromNow = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

// ---------------------------------------------------------------------------
// Estructural: claves i18n y el elemento de la línea de edad existen
// ---------------------------------------------------------------------------
test('estructural: profile.html trae la línea de edad, sus claves ES/EN y el cálculo con umbral de 18', () => {
    const html = read('profile.html');
    assert.match(html, /data-pf-age/, 'Existe la línea de edad junto al campo de cumpleaños');
    assert.match(html, /ageAdult: 'Mayor de edad'/);
    assert.match(html, /ageMinor: 'Menor de edad'/);
    assert.match(html, /ageAdult: 'Of legal age'/);
    assert.match(html, /ageMinor: 'Underage'/);
    assert.match(html, /ageMany: '\{n\} años'/);
    assert.match(html, /ageMany: '\{n\} years old'/);
    assert.match(html, /adult: age >= 18/, 'El umbral es 18 años cumplidos');
    assert.match(html, /addEventListener\('input', updateAgeLine\)/, 'La línea se actualiza en vivo con el input');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom)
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
                if (!row) return Promise.resolve({ data: null, error: { code: 'P0001', message: 'No encontramos una cuenta con ese correo.' } });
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

async function loadPage(seed) {
    const html = read('profile.html');
    return new JSDOM(html, {
        url: `${BASE}/profile.html`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            seed(window);
        }
    });
}

function seedLocal(window, { birthDate = '', lang = null, serverBirth = undefined } = {}) {
    window.localStorage.setItem('gs_my_account', JSON.stringify({
        name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Platinado',
        preferredBarber: 'gabriel', clientId: null, photoUrl: '', birthDate, savedAt: new Date().toISOString()
    }));
    if (lang) window.localStorage.setItem('gs_crm', JSON.stringify({ settings: { defaultLanguage: lang } }));
    window.__ACCOUNTS = serverBirth === undefined ? {} : {
        'angel@ejemplo.com': { email: 'angel@ejemplo.com', name: 'Angel Colon', last_service: 'Platinado', preferred_barber: 'gabriel', photo_url: '', birth_date: serverBirth }
    };
}

async function until(fn, tries = 40) {
    for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; await sleep(250); }
    return fn();
}
const rootText = document => (document.getElementById('profile-root') || {}).textContent || '';
const ageLine = document => document.querySelector('[data-pf-age]');

test('perfil (DOM): cumpleaños guardado de un MENOR muestra su edad y «Menor de edad» (vista y línea del campo)', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage(w => seedLocal(w, { serverBirth: yearsAgo(15) }));
    const { document } = dom.window;
    try {
        const ok = await until(() => /Menor de edad/.test(rootText(document)) && /15 años/.test(rootText(document)));
        assert.ok(ok, 'La vista guardada muestra «15 años · Menor de edad» junto a la fecha');
        const line = ageLine(document);
        assert.ok(line && !line.hidden, 'La línea de edad junto al input está visible');
        assert.match(line.textContent, /15 años/);
        assert.match(line.textContent, /Menor de edad/);
        assert.equal(document.getElementById('pf-birth').value, yearsAgo(15), 'El campo trae la fecha del servidor');
    } finally { dom.window.close(); }
});

test('perfil (DOM): cumpleaños guardado de un MAYOR muestra su edad y «Mayor de edad»', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage(w => seedLocal(w, { serverBirth: yearsAgo(30) }));
    const { document } = dom.window;
    try {
        const ok = await until(() => /Mayor de edad/.test(rootText(document)) && /30 años/.test(rootText(document)));
        assert.ok(ok, 'La vista guardada muestra «30 años · Mayor de edad»');
        const line = ageLine(document);
        assert.ok(line && !line.hidden);
        assert.match(line.textContent, /Mayor de edad/);
    } finally { dom.window.close(); }
});

test('perfil (DOM): quien cumple 18 HOY ya es «Mayor de edad»; quien los cumple mañana todavía es menor (17)', { skip: domSkip, timeout: 60000 }, async () => {
    const domHoy = await loadPage(w => seedLocal(w, { birthDate: yearsAgo(18) }));
    try {
        const ok = await until(() => /Mayor de edad/.test(rootText(domHoy.window.document)) && /18 años/.test(rootText(domHoy.window.document)));
        assert.ok(ok, 'Cumplir 18 hoy = mayor de edad con 18 años');
    } finally { domHoy.window.close(); }

    const domManana = await loadPage(w => seedLocal(w, { birthDate: yearsAgo(18, 1) }));
    try {
        const ok = await until(() => /Menor de edad/.test(rootText(domManana.window.document)) && /17 años/.test(rootText(domManana.window.document)));
        assert.ok(ok, 'Cumplir 18 mañana = todavía menor, con 17 años');
        assert.doesNotMatch(rootText(domManana.window.document), /Mayor de edad/);
    } finally { domManana.window.close(); }
});

test('perfil (DOM): sin cumpleaños no se muestra ni edad ni etiqueta', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage(w => seedLocal(w, {}));
    const { document } = dom.window;
    try {
        const saveBtn = await until(() => document.querySelector('[data-pf-save]'));
        assert.ok(saveBtn, 'El perfil se pinta');
        await sleep(600); // deja que find_client_account resuelva (found:false)
        assert.doesNotMatch(rootText(document), /Mayor de edad|Menor de edad/);
        assert.doesNotMatch(rootText(document), /\d+ años/, 'Sin fecha no se inventa ninguna edad (el «años» de «Cumpleaños» no cuenta: va sin número)');
        const line = ageLine(document);
        assert.ok(line && line.hidden, 'La línea de edad queda oculta');
    } finally { dom.window.close(); }
});

test('perfil (DOM): cambiar la fecha en el campo actualiza la etiqueta EN VIVO, sin guardar', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage(w => seedLocal(w, {}));
    const { document } = dom.window;
    try {
        const birth = await until(() => document.getElementById('pf-birth'));
        assert.ok(birth, 'Existe el campo de cumpleaños');
        const line = ageLine(document);
        const setDate = value => {
            birth.value = value;
            birth.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        };
        setDate(yearsAgo(16));
        assert.equal(line.hidden, false, 'La línea aparece al escribir la fecha');
        assert.match(line.textContent, /16 años/);
        assert.match(line.textContent, /Menor de edad/);

        setDate(yearsAgo(40));
        assert.match(line.textContent, /40 años/);
        assert.match(line.textContent, /Mayor de edad/);

        setDate('');
        assert.equal(line.hidden, true, 'Al borrar la fecha, la línea se oculta');
        assert.equal(line.textContent, '');
    } finally { dom.window.close(); }
});

test('perfil (DOM): una fecha futura no muestra etiqueta ni rompe el perfil', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage(w => seedLocal(w, {}));
    const { document } = dom.window;
    try {
        const birth = await until(() => document.getElementById('pf-birth'));
        assert.ok(birth);
        birth.value = daysFromNow(30);
        birth.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        const line = ageLine(document);
        assert.equal(line.hidden, true, 'Fecha futura: sin etiqueta de mayor/menor');
        assert.doesNotMatch(rootText(document), /Mayor de edad|Menor de edad/);
        assert.ok(document.querySelector('[data-pf-save]'), 'El perfil sigue entero, con su botón de guardar');
    } finally { dom.window.close(); }
});

test('perfil (DOM): en inglés la etiqueta sale «Of legal age» / «Underage» con «years old»', { skip: domSkip, timeout: 60000 }, async () => {
    const domAdult = await loadPage(w => seedLocal(w, { birthDate: yearsAgo(21), lang: 'en' }));
    try {
        const ok = await until(() => /Of legal age/.test(rootText(domAdult.window.document)));
        assert.ok(ok, 'Mayor en inglés: «Of legal age»');
        assert.match(rootText(domAdult.window.document), /21 years old/);
    } finally { domAdult.window.close(); }

    const domMinor = await loadPage(w => seedLocal(w, { birthDate: yearsAgo(12), lang: 'en' }));
    try {
        const ok = await until(() => /Underage/.test(rootText(domMinor.window.document)));
        assert.ok(ok, 'Menor en inglés: «Underage»');
        assert.match(rootText(domMinor.window.document), /12 years old/);
    } finally { domMinor.window.close(); }
});
