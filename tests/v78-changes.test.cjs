// Pruebas de la v78 (2026-12-20): los cinco cambios pedidos por Ángel.
//  1) Barberos HACIA ABAJO en el paso de selección del flujo de reserva.
//  2) Tres botones de emergencia en el Centro de Soporte (mantenimiento /
//     falta de pago / no disponible) sobre la tabla maintenance existente.
//  3) «Soy Ángel» restaurado (cubierto además en v55-round y
//     booking-flow-dom; aquí va la verificación DOM del camino rápido).
//  4) Aviso al reservar con otro nombre u otro correo: eliminar la cuenta
//     actual (borrado suave) o agregar otra; selector en el perfil.
//  5) Bug «Duración: Traditional Hot Towel Shave»: la duración sale de
//     `minutes`, nunca del subtítulo (`duration`).
// jsdom no es un iPhone: lo de DOM prueba lógica y textos, no el tacto.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
const v55 = read('tests/v55-round.test.cjs');
const stubSupabaseLib = eval('(' + v55.slice(v55.indexOf('function stubSupabaseLib()'), v55.indexOf('function makeInterceptor()')) + ')');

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

async function until(fn, tries = 60) {
    for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; await sleep(250); }
    return fn();
}

function loadBooking(seedAccount) {
    return new JSDOM(read('booking.html'), {
        url: `${BASE}/booking.html`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
            if (seedAccount) {
                window.localStorage.setItem('gs_my_account', JSON.stringify(seedAccount));
                window.__ACCOUNTS = { [seedAccount.email]: { email: seedAccount.email, name: seedAccount.name, last_service: seedAccount.lastService, preferred_barber: seedAccount.preferredBarber, photo_url: '', birth_date: seedAccount.birthDate || null } };
            }
        }
    });
}

const ACCOUNT_A = { name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Classic Cut', preferredBarber: 'gabriel', clientId: null, photoUrl: '', birthDate: '1996-05-29', savedAt: new Date().toISOString() };

async function driveToReview(dom, { name, email }) {
    const { document } = dom.window;
    const click = el => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    const ready = await until(() => dom.window.GabyData && dom.window.GabyData.getState && dom.window.GabyData.getState().services.length);
    assert.ok(ready, 'El estado del widget cargó');
    const service = await until(() => document.querySelector('#booking-widget [data-service="Classic Cut"]'));
    service.checked = true;
    service.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    click(document.querySelector('#booking-widget [data-next]'));
    const barberBtn = await until(() => document.querySelector('#booking-widget [data-barber]'));
    click(barberBtn);
    const time = await until(() => document.querySelector('#booking-widget [data-time]:not([disabled])'));
    click(time);
    click(document.querySelector('#booking-widget [data-next]'));
    const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
    const nameInput = await until(() => document.getElementById('bw-name'));
    typeIn(nameInput, name);
    typeIn(document.getElementById('bw-email'), email);
    const agree = document.getElementById('bw-agree');
    agree.checked = true;
    agree.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    click(document.querySelector('#booking-widget [data-confirm]'));
    return { click };
}

/* ---------------- 1) Barberos hacia abajo (fuente) ---------------- */
test('v78-1: el selector de barberos del booking es vertical y sin carrusel', () => {
    const widget = read('booking-widget.js');
    assert.ok(widget.includes('.bw-barbers { display: grid; gap: .6rem; grid-template-columns: 1fr; }'), 'Una sola columna: los barberos van hacia abajo');
    assert.ok(!widget.includes('.bw-barbers { display: flex'), 'Fuera la fila horizontal en móvil');
    assert.ok(!widget.includes('autoRotateWidgetBarbers'), 'Fuera el avance automático horizontal');
    assert.ok(!/\.bw-barbers[\s\S]{0,200}overflow-x: auto/.test(widget), 'Sin scroll horizontal en .bw-barbers');
    assert.ok(widget.includes('.bw-dates { display: flex'), 'La fila de fechas no se tocó');
    assert.ok(widget.includes('data-barber'), 'El selector sigue usando los mismos botones de barbero');
});

/* ---------------- 2) Emergencia: pantallas exactas (DOM) ---------------- */
function guardDom(maintenance) {
    const html = '<!DOCTYPE html><html><head></head><body><main id="contenido">Contenido público</main>' +
        '<script>window.GabyData = { getState: function () { return { settings: { maintenance: ' + JSON.stringify(maintenance) + ' } }; } };</' + 'script>' +
        '<script>' + read('site-guard.js') + '</' + 'script></body></html>';
    return new JSDOM(html, { url: BASE + '/index.html', runScripts: 'dangerously', pretendToBeVisual: true });
}

test('v78-2: la pantalla de FALTA DE PAGO muestra el texto exacto', { skip: domSkip }, async () => {
    const dom = guardDom({ enabled: true, emergency: 'emergencia_falta_pago', allowStaff: true, sections: {} });
    try {
        await sleep(150);
        const overlay = dom.window.document.getElementById('site-maintenance');
        assert.ok(overlay, 'Hay pantalla completa de bloqueo');
        assert.ok(overlay.textContent.includes('Debido a que no se ha pagado el mantenimiento esta página no se puede utilizar. Tan pronto el administrador pague el mantenimiento estará disponible nuevamente.'), 'El texto de falta de pago es EXACTO');
        assert.equal(dom.window.document.getElementById('sm-title').textContent, 'Esta página no se puede utilizar');
    } finally { dom.window.close(); }
});

test('v78-2: las pantallas de MANTENIMIENTO y NO DISPONIBLE muestran su texto exacto', { skip: domSkip }, async () => {
    const domA = guardDom({ enabled: true, emergency: 'emergencia_mantenimiento', allowStaff: true, sections: {} });
    try {
        await sleep(150);
        assert.equal(domA.window.document.getElementById('sm-title').textContent, 'Esta página está en mantenimiento');
    } finally { domA.window.close(); }
    const domB = guardDom({ enabled: true, emergency: 'emergencia_no_disponible', allowStaff: true, sections: {} });
    try {
        await sleep(150);
        assert.equal(domB.window.document.getElementById('sm-title').textContent, 'Esta página no está disponible por el momento.');
    } finally { domB.window.close(); }
});

test('v78-2: sin bloqueo no hay pantalla, y el mantenimiento normal sigue como antes', { skip: domSkip }, async () => {
    const dom = guardDom({ enabled: false, emergency: null, allowStaff: true, sections: {} });
    try {
        await sleep(150);
        assert.equal(dom.window.document.getElementById('site-maintenance'), null, 'Modo normal: sin rastro del bloqueo');
    } finally { dom.window.close(); }
    const domM = guardDom({ enabled: true, emergency: null, title: 'Estamos en mantenimiento', message: 'Vuelve pronto.', allowStaff: true, sections: {} });
    try {
        await sleep(150);
        assert.equal(domM.window.document.getElementById('sm-title').textContent, 'Estamos en mantenimiento', 'El mantenimiento de ops no cambió');
    } finally { domM.window.close(); }
});

/* ---------------- 2) Emergencia: el puente super-admin (vm) ---------------- */
function setupSuperAdmin() {
    const state = { settings: { maintenance: { enabled: false, title: 'Estamos en mantenimiento', message: 'msg', eta: '', allowStaff: true, sections: {}, emergency: null } } };
    const context = vm.createContext({
        console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        document: { readyState: 'complete', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
        addEventListener() {}, setTimeout, clearTimeout
    });
    context.window = context;
    context.GabyData = {
        getState: () => state,
        saveState: s => { state.settings = s.settings; }
    };
    vm.runInContext(read('super-admin.js'), context);
    return { SA: context.GabySuperAdmin, state };
}

test('v78-2: super-admin normaliza las áreas de emergencia y aplica el modo', () => {
    const { SA, state } = setupSuperAdmin();
    assert.ok(SA, 'GabySuperAdmin cargó');
    assert.equal(SA.normalizeArea('emergencia_falta_pago'), 'emergencia_falta_pago');
    assert.equal(SA.normalizeArea('Emergencia No Disponible'), 'emergencia_no_disponible');
    assert.equal(SA.normalizeArea('emergencia_mantenimiento'), 'emergencia_mantenimiento');
    SA.applyMaintenance([{ area: 'emergencia_falta_pago', activa: true, mensaje: 'x' }]);
    assert.equal(state.settings.maintenance.emergency, 'emergencia_falta_pago', 'El modo llega a settings.maintenance.emergency');
    assert.equal(state.settings.maintenance.enabled, true, 'Y el sitio queda bloqueado');
    SA.applyMaintenance([]);
    assert.equal(state.settings.maintenance.emergency, null, 'Al desactivar, el modo se limpia');
    assert.equal(state.settings.maintenance.enabled, false, 'Y el sitio vuelve a la normalidad');
});

test('v78-2: el Centro trae los tres botones sobre set_maintenance y el Centro no lo bloquea el guardia', () => {
    const centro = read('soporte-secciones.js');
    for (const area of ['emergencia_mantenimiento', 'emergencia_falta_pago', 'emergencia_no_disponible']) {
        assert.ok(centro.includes(area), `El Centro conoce el área ${area}`);
    }
    assert.ok(centro.includes('data-emerg-on'), 'Hay botones de activar');
    assert.ok(centro.includes('data-emerg-normal'), 'Hay «Volver a normal»');
    assert.ok(centro.includes('api.confirm'), 'Activar pide confirmación con resumen');
    assert.ok(centro.includes("api.rpc('set_maintenance'"), 'Reutiliza la RPC existente (historial incluido)');
    assert.ok(centro.includes('Debido a que no se ha pagado el mantenimiento esta página no se puede utilizar.'), 'El texto exacto vive en el Centro');
    assert.ok(!read('centro-soporte.html').includes('site-guard'), 'El Centro de Soporte NO carga site-guard: el súper admin siempre puede entrar a desactivar');
});

/* ---------------- 3) Camino rápido «Soy…» de punta a punta (DOM) -------- */
test('v78-3: «Soy Angel» llena servicio, barbero, nombre y correo y salta a fecha y hora', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = loadBooking(ACCOUNT_A);
    const { document } = dom.window;
    const click = el => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    try {
        const quick = await until(() => document.querySelector('#booking-widget [data-quick-book]'));
        assert.ok(quick, 'El botón «Soy …» aparece con cuenta recordada');
        click(quick);
        // Salta al paso 3 (fecha y hora): hay horas para escoger.
        const time = await until(() => document.querySelector('#booking-widget [data-time]:not([disabled])'));
        assert.ok(time, 'Tras el atajo se escoge la hora directamente');
        click(time);
        click(document.querySelector('#booking-widget [data-next]'));
        const nameInput = await until(() => document.getElementById('bw-name'));
        assert.equal(nameInput.value, 'Angel Colon', 'El nombre llega llenado por el atajo');
        assert.equal(document.getElementById('bw-email').value, 'angel@ejemplo.com', 'El correo llega llenado por el atajo');
    } finally { dom.window.close(); }
});

/* ---------------- 4) Cuentas: lista del dispositivo (motor, vm) -------- */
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
        vm.runInContext(read(file), context);
    }
    return { B: context.GabyBooking, storage };
}

test('v78-4: la lista de cuentas conserva, cambia de activa y elimina', () => {
    const { B, storage } = setupEngine();
    B.rememberMyAccount({ name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Classic Cut', preferredBarber: 'gabriel' });
    assert.equal(B.myAccounts().length, 1, 'Una cuenta tras la primera reserva');
    B.rememberMyAccount({ name: 'Otra Persona', email: 'otra@ejemplo.com', lastService: 'Premium Fade', preferredBarber: 'darialex' });
    assert.equal(B.myAccounts().length, 2, '«Agregar otra cuenta» conserva la anterior');
    assert.equal(B.myAccount().email, 'otra@ejemplo.com', 'La activa es la más reciente');
    const back = B.setActiveAccount('angel@ejemplo.com');
    assert.equal(back.email, 'angel@ejemplo.com');
    assert.equal(B.myAccount().email, 'angel@ejemplo.com', 'El selector cambia la cuenta activa');
    B.removeAccount('angel@ejemplo.com');
    assert.equal(B.myAccounts().length, 1, '«Eliminar» quita la cuenta de la lista');
    assert.equal(B.myAccount().email, 'otra@ejemplo.com', 'La activa pasa a la que queda');
    assert.ok(JSON.parse(storage.get('gs_my_accounts')).every(a => a.email !== 'angel@ejemplo.com'), 'La lista guardada ya no la trae');
});

test('v78-4: la lista nace de la cuenta activa en dispositivos de antes de la v78', () => {
    const { B, storage } = setupEngine();
    storage.set('gs_my_account', JSON.stringify({ name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Classic Cut', preferredBarber: 'gabriel', photoUrl: '', birthDate: '', savedAt: null }));
    const list = B.myAccounts();
    assert.equal(list.length, 1);
    assert.equal(list[0].email, 'angel@ejemplo.com');
});

/* ---------------- 4) Cuentas: el aviso en la reserva (DOM) -------------- */
test('v78-4: reservar con otros datos muestra el aviso y «Agregar otra cuenta» conserva las dos', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = loadBooking(ACCOUNT_A);
    const { document } = dom.window;
    try {
        const { click } = await driveToReview(dom, { name: 'Otra Persona', email: 'otra@ejemplo.com' });
        const dialog = await until(() => document.querySelector('#booking-widget .bw-account-change'), 24);
        assert.ok(dialog, 'Aparece el aviso de cambio de cuenta antes de crear la cita');
        assert.ok(dialog.textContent.includes('Eliminar mi cuenta actual y seguir'), 'Opción (a): eliminar la actual');
        assert.ok(dialog.textContent.includes('Agregar otra cuenta y conservar la actual'), 'Opción (b): agregar otra');
        assert.ok(dialog.textContent.includes('papelera'), 'Avisa que la eliminada va a la papelera y se puede recuperar');
        assert.equal(dom.window.GabyData.getState().appointments.length, 0, 'Sin elección no se crea la cita');
        click(dialog.querySelector('[data-account-add]'));
        const again = await until(() => document.querySelector('#booking-widget [data-again]'), 80);
        assert.ok(again, 'Con la elección, la reserva se completa');
        const list = JSON.parse(dom.window.localStorage.getItem('gs_my_accounts') || '[]');
        assert.deepEqual(list.map(a => a.email).sort(), ['angel@ejemplo.com', 'otra@ejemplo.com'], 'El dispositivo conserva las dos cuentas');
    } finally { dom.window.close(); }
});

test('v78-4: «Eliminar mi cuenta actual» la quita de la lista y pide el borrado suave al servidor', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = loadBooking(ACCOUNT_A);
    const { document } = dom.window;
    try {
        await until(() => dom.window.GabyCloud && dom.window.GabyData);
        const { click } = await driveToReview(dom, { name: 'Otra Persona', email: 'otra@ejemplo.com' });
        const dialog = await until(() => document.querySelector('#booking-widget .bw-account-change'), 24);
        assert.ok(dialog, 'Aparece el aviso');
        click(dialog.querySelector('[data-account-delete]'));
        const again = await until(() => document.querySelector('#booking-widget [data-again]'), 80);
        assert.ok(again, 'La reserva se completa tras eliminar');
        const list = JSON.parse(dom.window.localStorage.getItem('gs_my_accounts') || '[]');
        assert.deepEqual(list.map(a => a.email), ['otra@ejemplo.com'], 'Solo queda la cuenta nueva en el dispositivo');
        const rpcCalls = dom.window.__rpcCalls || [];
        assert.ok(rpcCalls.some(c => c.name === 'delete_my_client_account' && c.args && c.args.p_email === 'angel@ejemplo.com'),
            'Se pidió el borrado suave de la cuenta anterior (RPC delete_my_client_account)');
    } finally { dom.window.close(); }
});

test('v78-4: reservar con los MISMOS datos de la cuenta no muestra ningún aviso', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = loadBooking(ACCOUNT_A);
    const { document } = dom.window;
    try {
        await driveToReview(dom, { name: 'Angel Colon', email: 'angel@ejemplo.com' });
        await sleep(400);
        assert.equal(document.querySelector('#booking-widget .bw-account-change'), null, 'Sin aviso: los datos son los de su cuenta');
        const again = await until(() => document.querySelector('#booking-widget [data-again]'), 80);
        assert.ok(again, 'La reserva se completa directa');
    } finally { dom.window.close(); }
});

test('v78-4: el perfil trae el selector «¿Con cuál cuenta quieres entrar?» solo con 2+ cuentas', () => {
    const profile = read('profile.html');
    assert.ok(profile.includes('¿Con cuál cuenta quieres entrar?'), 'La pregunta exacta del selector');
    assert.ok(profile.includes('id="account-switcher"'), 'El selector tiene su bloque');
    assert.ok(profile.includes('accounts.length < 2'), 'Con una sola cuenta no aparece');
    assert.ok(profile.includes('setActiveAccount'), 'Al escoger, esa cuenta pasa a ser la activa');
    const sync = read('supabase-sync.js');
    assert.ok(sync.includes('deleteMyClientAccount'), 'El wrapper del borrado suave existe');
    assert.ok(sync.includes("client.rpc('delete_my_client_account'"), 'Y llama la RPC de la nota de SQL');
    const nota = read('supabase/migrations/20261220120000_cuentas_cliente_borrado_suave.sql');
    assert.ok(nota.includes('NO APLICADA'), 'La nota de SQL está marcada como no aplicada');
    assert.ok(nota.includes('deleted_at'), 'La nota crea el borrado suave en client_accounts');
});

/* ---------------- 5) Duración: nunca el nombre del servicio ------------ */
test('v78-5: los lightbox pintan la duración desde minutes, no desde el subtítulo', () => {
    const index = read('index.html');
    assert.ok(!index.includes('enText?.duration || activeService?.duration'), 'index ya no llena «Duración» con el subtítulo');
    assert.ok(index.includes('Number(activeService?.minutes)'), 'index calcula la duración desde minutes');
    const services = read('services.html');
    assert.ok(!services.includes("getElementById('lightbox-duration').innerText = serviceText(service, 'duration')"), 'services ya no llena su duración con el subtítulo');
    assert.ok(services.includes('Number(service.minutes)'), 'services calcula la duración desde minutes');
    const seed = read('shared-data.js');
    assert.ok(seed.includes("duration: 'Afeitado tradicional con toalla caliente'"), 'El subtítulo sigue existiendo como subtítulo (no se borró el dato)');
    assert.ok(seed.includes("{ id: 'service-3', minutes: 60"), 'Y los minutos reales del servicio siguen en su campo');
    const widget = read('booking-widget.js');
    assert.ok(widget.includes('B().formatDuration(B().serviceMinutes(service))'), 'El widget ya pintaba tiempo + subtítulo: se conserva');
});
