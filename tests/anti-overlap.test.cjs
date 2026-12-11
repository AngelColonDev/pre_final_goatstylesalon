'use strict';

// Ronda v52 (2026-12-10) — órdenes del dueño:
//   1) El Cumpleaños del perfil (y cualquier input de fecha/hora) NO se sale
//      de su tarjeta en iOS: reglas estructurales + DOM.
//   2) Botón «← Volver» a Configuración en cada subpantalla de Configuración.
//   3) Anti-doble-reserva: la hora de un barbero queda bloqueada (con la
//      duración del servicio) mientras la cita esté activa; otro barbero a
//      la misma hora sí puede; cancelar libera; el servidor rechaza la
//      segunda reserva simultánea y el cliente lee el mensaje claro.
//   4) Formularios: cada aviso de reserva va a SU barbero (Formspark);
//      support@ se añade solo desde el panel de Formspark (documentado).
//   5) Políticas: los textos de hora bloqueada y de formularios coinciden
//      con el funcionamiento real (ES/EN).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// ---------------------------------------------------------------------------
// Motor de reservas (mismo arnés que tests/booking-engine.test.cjs)
// ---------------------------------------------------------------------------
function setupEngine() {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: {
            getItem: key => storage.get(key) || null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key)
        },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options && options.detail; } },
        document: { body: null },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(read(file), context, { filename: file });
    }
    const state = context.window.GabyData.getState();
    state.clients = [
        { id: 'client-ana', name: 'Ana Prueba', email: 'ana@example.com', phone: '787-555-0101' },
        { id: 'client-luis', name: 'Luis Prueba', email: 'luis@example.com', phone: '787-555-0102' }
    ];
    return { B: () => context.window.GabyBooking, state };
}

function dateKey(offset) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function workingDateKey() {
    for (let offset = 3; offset < 10; offset++) {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        if (d.getDay() !== 0 && d.getDay() !== 1) return dateKey(offset);
    }
    throw new Error('sin día laborable');
}
const CLASSIC = ['Classic Cut'];
const VIP2H = ['GOAT VIP Experience']; // 120 minutos en los datos por defecto

function seedBusy(state, key, overrides = {}) {
    state.appointments.push({
        code: 'GS-OCUPADA', client: 'Cliente Ocupante', barber: 'gabriel',
        dateTime: `${key}T10:00`, services: VIP2H, duration: 120, status: 'APROBADA',
        source: 'online', ...overrides
    });
}

// ---------------------------------------------------------------------------
// 3a. La lista de horas ofrecidas excluye las ocupadas (contando duración)
// ---------------------------------------------------------------------------
test('anti-solape: un servicio de 2 h a las 10:00 bloquea 10:00–12:00 para ese barbero', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    seedBusy(state, key); // Gabriel, 10:00, GOAT VIP Experience (120 min)
    const slots = B().getSlots('gabriel', key, 40, { state, staff: true });
    for (const taken of ['10:00', '10:40', '11:20']) {
        assert.ok(!slots.includes(taken), `${taken} no debe ofrecerse: cae dentro de 10:00–12:00`);
    }
    assert.ok(slots.includes('13:00'), 'a las 13:00 (tras el almuerzo) Gabriel vuelve a estar libre');
    assert.equal(
        B().validateBooking({ barberId: 'gabriel', services: CLASSIC, date: key, time: '11:00', staff: true }, state),
        'Ese horario ya no está disponible. Escoge otra hora.'
    );
    assert.equal(
        B().validateBooking({ barberId: 'gabriel', services: CLASSIC, date: key, time: '13:00', staff: true }, state),
        null
    );
});

test('anti-solape: otro barbero a la misma hora SÍ puede reservar', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    seedBusy(state, key);
    assert.equal(
        B().validateBooking({ barberId: 'darialex', services: CLASSIC, date: key, time: '10:30', staff: true }, state),
        null
    );
    const slotsDarialex = B().getSlots('darialex', key, 40, { state, staff: true });
    assert.ok(slotsDarialex.includes('10:00'), 'Darialex sigue ofreciendo las 10:00 aunque Gabriel esté ocupado');
});

test('anti-solape: la ocupación que trae el servidor (booking_busy_slots) también bloquea', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    state.appointments = [];
    state.busySlots = [{ barber: 'gabriel', dateTime: `${key}T10:00`, duration: 120, code: null }];
    const slots = B().getSlots('gabriel', key, 40, { state, staff: true });
    assert.ok(!slots.includes('10:00') && !slots.includes('11:00'), 'las horas del servidor ocupado no se ofrecen');
    assert.equal(
        B().validateBooking({ barberId: 'gabriel', services: CLASSIC, date: key, time: '10:30', staff: true }, state),
        'Ese horario ya no está disponible. Escoge otra hora.'
    );
});

test('anti-solape: al cancelarse la cita, su hora vuelve a estar disponible', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    seedBusy(state, key, { status: 'CANCELADA' });
    const slots = B().getSlots('gabriel', key, 40, { state, staff: true });
    assert.ok(slots.includes('10:00'), 'la hora de una cita CANCELADA se ofrece de nuevo');
    assert.equal(
        B().validateBooking({ barberId: 'gabriel', services: CLASSIC, date: key, time: '10:00', staff: true }, state),
        null
    );
});

// ---------------------------------------------------------------------------
// 3b. Dos reservas «a la vez» por el motor: la segunda se rechaza
// ---------------------------------------------------------------------------
test('anti-solape: la segunda reserva simultánea con el mismo barbero falla y no se duplica', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    const classic = B().findServices(CLASSIC, state);
    const first = B().createAppointment(state, {
        walkIn: { name: 'Ana Prueba', email: 'ana@example.com' }, barberId: 'gabriel',
        services: classic, date: key, time: '10:00', source: 'online'
    });
    assert.ok(first && first.code, 'la primera reserva se crea');
    assert.throws(
        () => B().createAppointment(state, {
            walkIn: { name: 'Luis Prueba', email: 'luis@example.com' }, barberId: 'gabriel',
            services: classic, date: key, time: '10:00', source: 'online'
        }),
        error => error.userMessage === 'Ese horario ya no está disponible. Escoge otra hora.'
    );
    const atTen = state.appointments.filter(a => a.barber === 'gabriel' && a.dateTime === `${key}T10:00`);
    assert.equal(atTen.length, 1, 'no queda ninguna cita duplicada');
    // Y el mismo instante con otro barbero pasa sin problema.
    const other = B().createAppointment(state, {
        walkIn: { name: 'Luis Prueba', email: 'luis@example.com' }, barberId: 'darialex',
        services: classic, date: key, time: '10:00', source: 'online'
    });
    assert.ok(other && other.code, 'otro barbero a la misma hora sí reserva');
});

test('anti-solape: crear una cita que solapa por duración se rechaza; justo al terminar, pasa', () => {
    const { B, state } = setupEngine();
    const key = workingDateKey();
    const classic = B().findServices(CLASSIC, state);
    const vip = B().findServices(VIP2H, state);
    B().createAppointment(state, {
        walkIn: { name: 'Ana Prueba', email: 'ana@example.com' }, barberId: 'gabriel',
        services: classic, date: key, time: '10:00', source: 'online'
    }); // ocupa 10:00–10:40
    assert.throws(
        () => B().createAppointment(state, {
            walkIn: { name: 'Luis Prueba', email: 'luis@example.com' }, barberId: 'gabriel',
            services: vip, date: key, time: '10:00', source: 'online'
        }),
        error => /ya no está disponible/.test(error.userMessage || '')
    );
    const after = B().createAppointment(state, {
        walkIn: { name: 'Luis Prueba', email: 'luis@example.com' }, barberId: 'gabriel',
        services: classic, date: key, time: '10:40', source: 'online'
    });
    assert.ok(after && after.code, 'a las 10:40, cuando termina la anterior, sí se puede');
});

// ---------------------------------------------------------------------------
// 3c. El servidor rechaza (23P01) → mensaje claro para el cliente
// ---------------------------------------------------------------------------
function setupCloud(insertError) {
    let capturedHook = null;
    const query = table => ({
        select() { return this; }, eq() { return this; }, neq() { return this; },
        in() { return this; }, order() { return this; }, limit() { return this; },
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ data: null, error: null }),
        insert: async () => ({ error: table === 'appointments' ? insertError : null }),
        update: () => ({ eq: async () => ({ error: null }) }),
        upsert: async () => ({ error: null }),
        delete: () => ({ in: async () => ({ error: null }), eq: async () => ({ error: null }) }),
        then: (resolve, reject) => Promise.resolve({ data: null, error: { message: 'stub: lectura deshabilitada' } }).then(resolve, reject)
    });
    const fakeClient = {
        rpc: async () => ({ data: [], error: null }),
        from: query,
        auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
        },
        storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), getPublicUrl: p => ({ data: { publicUrl: `http://goat.test/${p}` } }) }) },
        channel: () => ({ on() { return this; }, subscribe() { return this; } }),
        removeChannel: async () => 'ok'
    };
    const context = vm.createContext({
        console, setTimeout, clearTimeout, setInterval, clearInterval, URL,
        fetch: async () => { throw new Error('sin red en pruebas'); },
        // supabase-sync toca el DOM en su arranque (pull/realtime): stubs mínimos.
        document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: null },
        addEventListener() {}
    });
    context.window = context;
    context.window.GABY_SUPABASE = { url: 'https://fake.supabase.co', anonKey: 'fake-key', enabled: true };
    context.window.supabase = { createClient: () => fakeClient };
    context.window.GabyData = {
        getState: () => ({ settings: {} }),
        readState: () => ({ settings: {} }),
        saveState: () => {},
        addCommitHook: hook => { capturedHook = hook; }
    };
    vm.runInContext(read('supabase-sync.js'), context, { filename: 'supabase-sync.js' });
    return { hook: () => capturedHook };
}

function emptyState() {
    return {
        barbers: [], services: [], products: [], gallery: [], news: [], providers: [],
        clients: [], appointments: [], reviews: [], activity: [], barberApplications: [],
        memos: [], payments: [], discounts: [], notifications: [], pushTokens: [],
        notificationPreferences: [], settings: { name: 'Goat Style Salon' }
    };
}
function newAppointment() {
    return {
        code: 'GS-PRUEBA1', clientId: null, client: 'Ana Prueba', clientEmail: 'ana@example.com',
        service: 'Classic Cut', price: '$35', barber: 'gabriel', status: 'PENDIENTE',
        dateTime: '2026-12-22T10:00', vipDetails: null, policyAcceptance: null,
        canceledByClient: false, canceledAt: null, cancellationAlertSeenBy: [],
        createdAt: new Date().toISOString()
    };
}

test('anti-solape: si el servidor rechaza por la restricción (23P01), el cliente lee el mensaje claro', async () => {
    const { hook } = setupCloud({ code: '23P01', message: 'conflicting key value violates exclusion constraint "appointments_no_overlap"' });
    assert.equal(typeof hook(), 'function', 'supabase-sync registró su hook de guardado');
    const previous = emptyState();
    const next = emptyState();
    next.appointments.push(newAppointment());
    await assert.rejects(
        hook()(previous, next),
        error => error.userMessage === 'Esa hora ya fue ocupada. Escoge otra hora, por favor.'
    );
});

test('anti-solape: un error de guardado distinto NO se disfraza de hora ocupada', async () => {
    const { hook } = setupCloud({ code: '42501', message: 'permission denied for table appointments' });
    const previous = emptyState();
    const next = emptyState();
    next.appointments.push(newAppointment());
    await assert.rejects(
        hook()(previous, next),
        // friendly() sí traduce este error, pero a SU mensaje, no al de la hora ocupada.
        error => Boolean(error.userMessage)
            && error.userMessage !== 'Esa hora ya fue ocupada. Escoge otra hora, por favor.'
    );
});

// ---------------------------------------------------------------------------
// 3d. La garantía vive en la cadena de migraciones (idempotente)
// ---------------------------------------------------------------------------
test('anti-solape: la migración 20261210030000 deja la garantía en la cadena, idempotente', () => {
    const sql = read('supabase/migrations/20261210030000_anti_doble_reserva.sql');
    assert.match(sql, /create extension if not exists btree_gist/);
    assert.match(sql, /appointments_no_overlap/);
    assert.match(sql, /exclude using gist/);
    assert.match(sql, /status in \('PENDIENTE', 'APROBADA'\)/);
    assert.match(sql, /add column if not exists end_time/);
    assert.match(sql, /create or replace function public\.booking_busy_slots\(\)/);
    assert.match(sql, /if not exists \(select 1 from pg_constraint where conname = 'appointments_no_overlap'/);
});

// ---------------------------------------------------------------------------
// 1. Fecha/hora sin desborde (estructural)
// ---------------------------------------------------------------------------
test('fecha sin desborde: la regla raíz (appearance:none) está en el CSS compartido', () => {
    const css = read('shared-theme.css');
    assert.match(css, /input\[type="date"\][^{]*\{[^}]*-webkit-appearance: none; appearance: none; min-width: 0; max-width: 100%;/);
    assert.match(css, /\.field input\[type="date"\][^{]*\{[^}]*display: block; width: 100%; max-width: 100%; min-width: 0;/);
});

test('fecha sin desborde: el perfil acota sus rejillas y su input de cumpleaños', () => {
    const html = read('profile.html');
    assert.match(html, /\.profile-body \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    assert.match(html, /\.profile-edit \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    assert.match(html, /\.profile-edit input\[type="date"\] \{[^}]*-webkit-appearance: none; appearance: none; display: block;[^}]*width: 100%; max-width: 100%; min-width: 0;/);
    assert.match(html, /<input type="date" id="pf-birth"/);
});

test('fecha sin desborde: la reserva también neutraliza el input de fecha y Noticias no se rompió', () => {
    const widget = read('booking-widget.js');
    assert.match(widget, /\.bw-field input\[type="date"\][^{]*\{[^}]*-webkit-appearance: none; appearance: none;/);
    assert.match(widget, /id="bw-birthdate" type="date"/);
    const news = read('news.html');
    assert.match(news, /\.filters \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

// ---------------------------------------------------------------------------
// 2. Botón de volver en cada subpantalla de Configuración
// ---------------------------------------------------------------------------
const SETTINGS_SUBSCREENS = ['profile.html', 'settings-app.html', 'settings-notifications.html', 'barber-application.html', 'policies.html', 'support.html', 'app-info.html'];
for (const page of SETTINGS_SUBSCREENS) {
    test(`volver: ${page} tiene un enlace visible de regreso a Configuración`, () => {
        const html = read(page);
        const link = html.match(/<a[^>]*href="settings\.html"[^>]*>[\s\S]*?<\/a>/);
        assert.ok(link, `${page} debe enlazar a settings.html`);
        // «← Volver» literal o el patrón de la app (flecha + «Configuración»).
        assert.match(link[0], /←|fa-arrow-left/, `${page}: el enlace lleva la flecha de regreso`);
        assert.match(link[0], /Volver|Back|Configuración|Settings/, `${page}: el enlace dice a dónde vuelve`);
    });
}
test('volver: las dos pantallas corregidas traducen el botón (ES/EN)', () => {
    for (const page of ['settings-app.html', 'settings-notifications.html']) {
        const html = read(page);
        assert.match(html, /data-i18n="back"/, `${page}: el botón usa la clave back`);
        assert.match(html, /back:\s*'← Back'/, `${page}: traducción EN presente`);
    }
});

// ---------------------------------------------------------------------------
// 4. Formularios: ruteo por barbero intacto + support@ documentado
// ---------------------------------------------------------------------------
test('formularios: cada barbero conserva SU formulario de Formspark (Darialex y Wilo intactos)', () => {
    const widget = read('booking-widget.js');
    assert.match(widget, /gabriel: 'https:\/\/submit-form\.com\/f0i9yTbl2'/);
    assert.match(widget, /darialex: 'https:\/\/submit-form\.com\/RcbBqUtzU'/);
    assert.match(widget, /wilo: 'https:\/\/submit-form\.com\/SPFHqNvbZ'/);
    assert.match(read('barber-application.html'), /submit-form\.com\/EPVavih9c/);
});

test('formularios: el paso de panel para support@ está documentado con pasos exactos', () => {
    const doc = read('docs/formularios-destinatarios.md');
    assert.match(doc, /support@goatstylesalon\.com/);
    assert.match(doc, /dashboard\.formspark\.io/);
    assert.match(doc, /f0i9yTbl2/);
    assert.match(doc, /EPVavih9c/);
    assert.match(doc, /No tocar|sin tocar|Intacto/i);
    // Y el código deja la nota junto a las URLs, sin inventar destinatarios.
    assert.match(read('booking-widget.js'), /los destinatarios se configuran en el panel de Formspark/);
});

// ---------------------------------------------------------------------------
// 5. Políticas consistentes + service worker v52
// ---------------------------------------------------------------------------
test('políticas: la hora bloqueada al reservar está escrita en ES y EN', () => {
    assert.match(read('policies.html'), /data-i18n="polS1E"[^>]*>Al reservar, <strong>tu hora queda bloqueada para ti<\/strong>/);
    assert.match(read('legal-i18n.js'), /polS1E: "When you book, <strong>your time is blocked for you<\/strong>/);
    assert.match(read('terminos.html'), /data-i18n="termS5C"[^>]*>[^<]*ese espacio queda bloqueado para otros clientes/);
    assert.match(read('legal-i18n.js'), /termS5C: "Availability may change\.[^"]*that slot is blocked for other clients/);
});

test('políticas: los formularios generales llegan a la barbería y a soporte (ES/EN)', () => {
    assert.match(read('avisos.html'), /data-i18n="avS2C"/);
    assert.match(read('avisos.html'), /llegan a la administración de la barbería y a su correo de soporte/);
    assert.match(read('legal-i18n.js'), /avS2C: "The notice of your booking is emailed to your barber\./);
});

test('service worker: la caché sube a v55', () => {
    // La versión exacta sigue subiendo por ronda (v56 desde el 2026-12-11);
    // aquí se protege que la caché quedó al menos en v55.
    const m = read('sw.js').match(/const CACHE = 'goat-style-v(\d+)'/);
    assert.ok(m && Number(m[1]) >= 55, 'La caché es goat-style-v55 o posterior');
});
