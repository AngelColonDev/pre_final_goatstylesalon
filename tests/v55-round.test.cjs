// Pruebas de la ronda v55 (2026-12-10) de GOAT Style Salon.
//
// Órdenes del dueño cubiertas aquí:
//  1. «Ocultar mis citas» del perfil no funcionaba (la rejilla CSS pisaba
//     el [hidden] de la lista): se prueba en DOM que oculta y vuelve a mostrar.
//  2. Botón de regresar VISIBLE a Configuración en TODAS las subpantallas
//     alcanzables desde Configuración (site-chrome oculta la barra
//     data-mobile-topbar donde vivían los enlaces): DOM con los scripts
//     reales, comprobando visibilidad calculada, no solo presencia.
//  3. Panel del personal: los botones OK / Contactar / Mandar mensaje del
//     aviso persistente de cancelación no tenían listeners: DOM con una
//     cita cancelada por el cliente (OK marca visto y quita el aviso;
//     Mandar mensaje abre wa.me con el teléfono DE LA CITA; sin teléfono,
//     mensaje claro en vez de silencio).
//  4. Fuera el «Resumen antes de confirmar» de la reserva (legal.js y el
//     widget): no queda ni el bloque ni la función; la aceptación sigue.
//  5. Guía de instalación animada única (5 fotos del dueño) en
//     instalar.html; todos los botones de instalar llevan a ella y no
//     quedan pasos por navegador en ninguna página.
//  6. Lápiz en el perfil para editar nombre y correo (RPC ampliada por la
//     migración 20261210050000, SIN aplicar): guardado feliz, correo
//     duplicado y degradación clara si el servidor aún no la conoce.
//  7. Menores: alcohol bloqueado al reservar (DOM y motor), ID al llegar
//     para adultos, sello MENOR DE EDAD en perfil y panel con ⓘ al
//     Protocolo de menores, y la migración 20261210060000 que lleva la
//     edad a la ficha que lee el panel.
//  8. (v76, 2026-12-20) El botón de reserva rápida con el nombre de la
//     cuenta y la caja de sugerencia con llenado en un toque se ELIMINARON
//     por orden de Ángel: cada cual llena su información. Las pruebas de
//     esta sección afirman su ausencia y el flujo manual completo.
//  9. Políticas: avisos de menores con las reglas de alcohol e ID, fila de
//     bebidas en la Política de Reservaciones y textos sin el resumen.
// 10. sw.js en v55 con las fotos de la guía y el protocolo en caché.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yearsAgo = years => { const n = new Date(); return ymd(new Date(n.getFullYear() - years, n.getMonth(), n.getDate())); };

// ---------------------------------------------------------------------------
// 1) Bug «Ocultar mis citas»: la regla CSS que faltaba
// ---------------------------------------------------------------------------
test('perfil: la lista del historial respeta [hidden] (la rejilla ya no la pisa)', () => {
    const html = read('profile.html');
    assert.match(html, /\.history-list\[hidden\]\s*\{\s*display:\s*none/, 'Existe la regla .history-list[hidden]{display:none}');
    assert.match(html, /id="history-toggle"/);
    assert.match(html, /historyHide: 'Ocultar mis citas'/);
});

// ---------------------------------------------------------------------------
// 2) Botón de regresar: existe fuera de la barra oculta en cada subpantalla
// ---------------------------------------------------------------------------
const SETTINGS_PAGES = ['profile.html', 'settings-app.html', 'settings-notifications.html', 'barber-application.html', 'policies.html', 'support.html', 'app-info.html'];
test('volver: cada subpantalla de Configuración trae su enlace .back-link a settings.html', () => {
    for (const page of SETTINGS_PAGES) {
        const html = read(page);
        assert.match(html, /<a class="back-link" href="settings\.html"/, `${page}: enlace de volver en el contenido (visible)`);
    }
    // La causa raíz queda documentada en site-chrome: la barra vieja se oculta.
    assert.match(read('site-chrome.js'), /\[data-mobile-topbar\] \{ display: none !important; \}/);
});

// ---------------------------------------------------------------------------
// 3) Panel: botones del aviso persistente enlazados y teléfonos de respaldo
// ---------------------------------------------------------------------------
test('panel: el aviso persistente de cancelación tiene sus tres botones enlazados', () => {
    const js = read('staff/shared-admin.js');
    assert.match(js, /function bindPersistentCancellationNotice\(\)/, 'Existe el enlazado del aviso persistente');
    assert.match(js, /bindPersistentCancellationNotice\(\);\n    \}/, 'renderShell lo llama tras pintar');
    assert.match(js, /data-persistent-cancel-ok/, 'Botón OK del aviso');
    assert.match(js, /markCancellationAlertSeen\(event\.currentTarget\.dataset\.persistentCancelOk\)/, 'OK marca el aviso como visto');
    assert.match(js, /contactAppointmentClient\(event\.currentTarget\.dataset\.persistentCancelContact\)/, 'Contactar llama al cliente');
    assert.match(js, /sendCancellationChargeMessage\(event\.currentTarget\.dataset\.persistentCancelMessage\)/, 'Mandar mensaje abre el mensaje');
    // El aviso ya visto no reaparece (antes el OK parecía no hacer nada).
    assert.match(js, /if \(!pending && \(appointment\.cancellationAlertSeenBy \|\| \[\]\)\.includes\(cancellationAlertKey\(\)\)\) return '';/, 'El aviso visto deja de pintarse');
    // Contactar y Mandar mensaje usan también el teléfono guardado en la cita.
    const contact = js.slice(js.indexOf('function contactAppointmentClient'), js.indexOf('function sendCancellationChargeMessage'));
    assert.match(contact, /client\?\.phone \|\| appointment\?\.clientPhone/, 'Contactar usa el teléfono de la cita si la ficha no tiene');
    assert.match(contact, /tel:\+\$\{phone\}/, 'Contactar marca tel: con el número real');
    assert.match(contact, /window\.alert\('Este cliente no tiene teléfono ni email registrado para contactarlo\.'\)/, 'Sin datos: mensaje claro, no silencio');
    const message = js.slice(js.indexOf('function sendCancellationChargeMessage'), js.indexOf('function cancellationAlertKey'));
    assert.match(message, /client\?\.phone \|\| appointment\.clientPhone/, 'Mandar mensaje usa el teléfono de la cita si la ficha no tiene');
    assert.match(message, /wa\.me\/\$\{phone\}\?text=/, 'Mandar mensaje abre WhatsApp con texto prellenado');
});

// ---------------------------------------------------------------------------
// 4) Sin «Resumen antes de confirmar» en la reserva
// ---------------------------------------------------------------------------
test('reserva: el «Resumen antes de confirmar» desapareció y la aceptación se mantiene', () => {
    const legal = read('legal.js');
    assert.equal(/bookingSummaryHtml/.test(legal), false, 'legal.js ya no exporta bookingSummaryHtml');
    assert.equal(/Resumen antes de confirmar|Summary before you confirm/.test(legal), false, 'Ni el título queda en legal.js');
    const widget = read('booking-widget.js');
    assert.equal(/bookingSummaryHtml|booking-summary/.test(widget), false, 'El widget ya no pinta el bloque');
    assert.match(widget, /id="bw-agree"/, 'La casilla de aceptación de términos sigue en el paso de revisión');
    assert.match(widget, /agreeText: 'He revisado la fecha, hora, servicio y precio de esta reservación, y acepto los/, 'El texto de aceptación es el de la v73 (fix B: términos, políticas y normas del local con enlace)');
    // Los textos que lo mencionaban se ajustaron (policies ES/EN).
    assert.equal(/aparece resumida en el formulario|appears in summary form in the booking form/.test(read('policies.html') + read('legal-i18n.js')), false, 'Ningún texto promete ya el resumen en el formulario');
    assert.match(read('policies.html'), /Es tu responsabilidad leer estas políticas antes de confirmar tu cita/);
});

// ---------------------------------------------------------------------------
// 5) Guía animada de instalación: única, con las fotos y el aviso de Android
// ---------------------------------------------------------------------------
test('instalar: la guía animada de 5 pasos es la única guía y todos los botones llevan a ella', () => {
    const html = read('instalar.html');
    for (let i = 1; i <= 5; i++) {
        assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'instalar', `paso-${i}.jpg`)), `Existe assets/instalar/paso-${i}.jpg`);
    }
    // Las rutas se construyen por paso (paso-1.jpg … paso-5.jpg); la prueba
    // DOM de esta misma suite verifica que la foto del paso 1 se pinta.
    assert.match(html, /assets\/instalar\/paso-' \+ \(i \+ 1\) \+ '\.jpg"/, 'La guía construye la ruta de la foto de cada paso');
    assert.match(html, /id="gs-progress-bar"/, 'Barra de progreso');
    assert.match(html, /id="gs-step-label"/, 'Indicador «Paso X de 5»');
    assert.match(html, /id="gs-prev"/, 'Flecha anterior');
    assert.match(html, /id="gs-next"/, 'Flecha siguiente');
    assert.match(html, /¿Tienes Android\? Es parecido/, 'Aviso llamativo de Android (ES)');
    assert.match(html, /On Android\? It is similar/, 'Aviso llamativo de Android (EN)');
    assert.match(html, /window\.__installGuide/, 'La guía expone su control (auto-avance, pausa, flechas)');
    // Sin restos de los pasos por navegador en NINGUNA página.
    const perBrowser = /¿En qué navegador estás|Which browser are you|samsungC1|chromeIosC1|firefoxC1|operaC1|edgeC1|pickT/;
    for (const file of ['instalar.html', 'index.html', 'settings-notifications.html', 'settings.html']) {
        assert.equal(perBrowser.test(read(file)), false, `${file}: sin selector de navegador ni pasos por navegador`);
    }
    assert.equal(/id="ios-guide"|id="generic-guide"|id="appSheet"/.test(read('settings-notifications.html') + read('index.html')), false, 'Sin guías integradas en Configuración ni hoja de instalación en la portada');
    // Todos los botones de instalar llevan a instalar.html.
    assert.match(read('index.html'), /<a class="btn btn-primary" href="instalar\.html" data-i18n="appCardBtn">/, 'La tarjeta de la portada enlaza a la guía');
    assert.match(read('settings-notifications.html'), /window\.location\.href = 'instalar\.html'/, 'El botón de Configuración lleva a la guía');
    assert.match(read('booking-widget.js'), /href="instalar\.html" data-install-app/, 'El botón tras reservar lleva a la guía');
});

// ---------------------------------------------------------------------------
// 6) Lápiz de nombre/correo + migraciones nuevas (sin aplicar)
// ---------------------------------------------------------------------------
test('perfil editable: lápiz, bloque de identidad y mensajes claros ES/EN', () => {
    const html = read('profile.html');
    assert.match(html, /data-pf-edit-toggle/, 'El lápiz existe en la cabecera del perfil');
    assert.match(html, /fa-pen/, 'El lápiz es el icono de editar');
    assert.match(html, /id="pf-name"/, 'Campo de nombre en el editor');
    assert.match(html, /id="pf-email"/, 'Campo de correo en el editor');
    assert.match(html, /updateClientAccountIdentity/, 'El guardado va por el método de identidad de la nube');
    assert.match(html, /editDuplicate: 'Ese correo ya tiene una cuenta/, 'Mensaje de correo duplicado (ES)');
    assert.match(html, /editDuplicate: 'That email already has an account/, 'Mensaje de correo duplicado (EN)');
    assert.match(html, /editUnsupported: 'Cambiar el nombre y el correo se activa con la próxima actualización/, 'Degradación clara si el servidor aún no conoce los parámetros (ES)');
    assert.match(html, /editUnsupported: 'Changing your name and email turns on with the next system update/, 'Degradación clara (EN)');
    const sync = read('supabase-sync.js');
    assert.match(sync, /async function updateClientAccountIdentity/, 'La nube expone updateClientAccountIdentity');
    assert.match(sync, /p_new_name/, 'Manda p_new_name');
    assert.match(sync, /p_new_email/, 'Manda p_new_email');
    assert.match(sync, /reason: 'unsupported'/, 'Distingue el servidor sin la migración');
    assert.match(sync, /reason: 'duplicate'/, 'Distingue el correo duplicado');
});

test('migraciones v55: existen, son idempotentes y hacen lo pedido', () => {
    const m5 = read('supabase/migrations/20261210050000_editar_nombre_correo.sql');
    assert.match(m5, /p_new_name text default null, p_new_email text default null/, 'La 050000 amplía la RPC con los parámetros nuevos');
    assert.match(m5, /Ese correo ya tiene una cuenta/, 'La 050000 rechaza el correo duplicado con error claro');
    assert.match(m5, /drop function if exists public\.update_client_account_profile\(text, text, date, text\)/, 'La 050000 sustituye la firma vieja sin ambigüedad');
    assert.match(m5, /update public\.clients/, 'La 050000 refleja el cambio en la ficha enlazada');
    const m6 = read('supabase/migrations/20261210060000_edad_cliente_en_ficha.sql');
    assert.match(m6, /create or replace function public\.register_client_for_appointment/, 'La 060000 redefine el registro de la ficha');
    assert.match(m6, /v_row\.client_email/, 'La 060000 lee el correo de la cita');
    assert.match(m6, /birth_date = coalesce\(birth_date, v_account\.birth_date\)/, 'La 060000 copia el cumpleaños de la cuenta a la ficha');
    assert.match(m6, /update public\.clients c\nset birth_date = \(/, 'La 060000 rellena las fichas existentes sin fecha');
});

// ---------------------------------------------------------------------------
// 7) Menores: catálogo con alcohol marcado, motor y panel
// ---------------------------------------------------------------------------
test('menores: el catálogo marca el alcohol y el motor lo bloquea a menores', () => {
    const engine = read('booking-engine.js');
    assert.match(engine, /\{ name: 'Cerveza', en: 'Beer', icon: 'fa-beer-mug-empty', alcohol: true \}/, 'Cerveza marcada alcohol:true');
    assert.match(engine, /\{ name: 'Whisky', en: 'Whiskey', icon: 'fa-whiskey-glass', alcohol: true \}/, 'Whisky marcado alcohol:true');
    assert.match(engine, /'drink-minor'/, 'El motor rechaza alcohol para menores con su propio error');
    assert.match(engine, /idCheckRequired: isAlcoholDrink\(chosenDrink\)/, 'La cita guarda constancia de verificar ID');
    assert.match(engine, /ageFromBirthDate, isMinorBirthDate/, 'El motor expone el cálculo de edad');
});

function setupEngine() {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options && options.detail; } },
        document: { body: null },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(read(file), context);
    }
    const state = context.GabyData.getState();
    state.appointments = [];
    state.reviews = [];
    const date = new Date();
    date.setDate(date.getDate() + 3);
    while (date.getDay() === 0 || date.getDay() === 1) date.setDate(date.getDate() + 1);
    return { state, B: context.GabyBooking, key: context.GabyBooking.dateKey(date) };
}

test('motor: un menor NO puede crear una cita con alcohol; un adulto sí (con foto) y queda idCheckRequired', () => {
    const { state, B, key } = setupEngine();
    const services = B.findServices(['Classic Cut'], state);
    const base = { walkIn: { name: 'Cliente Prueba', email: 'cliente@example.test' }, barberId: 'gabriel', services, date: key, time: '10:00', source: 'online' };
    assert.throws(
        () => B.createAppointment(state, { ...base, drink: 'Cerveza', drinkIdPhoto: 'data:image/jpeg;base64,AAAA', accountBirthDate: yearsAgo(15) }),
        err => err && err.message === 'drink-minor' && /menores de edad no pueden pedir bebidas alcohólicas/i.test(err.userMessage || ''),
        'Menor + cerveza = rechazo aunque traiga foto de ID'
    );
    const adult = B.createAppointment(state, { ...base, drink: 'Cerveza', drinkIdPhoto: 'data:image/jpeg;base64,AAAA', accountBirthDate: yearsAgo(30) });
    assert.equal(adult.drink, 'Cerveza');
    assert.equal(adult.idCheckRequired, true, 'La cita del adulto con alcohol exige verificar ID al llegar');
    const noDrink = B.createAppointment(state, { ...base, time: '11:00', drink: '', accountBirthDate: yearsAgo(15) });
    assert.equal(noDrink.idCheckRequired, false, 'Sin alcohol no hay verificación de ID');
    assert.equal(B.isMinorBirthDate(yearsAgo(17)), true);
    assert.equal(B.isMinorBirthDate(yearsAgo(18)), false, 'Quien cumple 18 hoy ya es mayor');
    assert.equal(B.isMinorBirthDate(''), false, 'Sin fecha no se asume menor (se verifica con ID al llegar)');
});

test('menores: sello en el panel y en el perfil, con ⓘ al protocolo', () => {
    const shared = read('staff/shared-admin.js');
    assert.match(shared, /function minorStampHtml\(client, compact = false\)/, 'El panel tiene el sello de menor');
    assert.match(shared, /protocolo-menores\.html/, 'El ⓘ del panel lleva al protocolo');
    assert.match(shared, /minorStampHtml,\n\s*clientForAppointment,/, 'El sello se expone al resto del panel');
    const pro = read('staff/admin-pro.js');
    assert.match(pro, /Verificar ID al llegar/, 'El detalle de la cita muestra «Verificar ID al llegar» con bebida alcohólica');
    assert.match(pro, /minorStampHtml\(ctx\.clientForAppointment/, 'El detalle de la cita pinta el sello del menor');
    const profile = read('profile.html');
    assert.match(profile, /class="minor-stamp"/, 'El perfil del menor muestra el sello');
    assert.match(profile, /href="protocolo-menores\.html"/, 'El ⓘ del perfil lleva al protocolo');
    const css = read('staff/shared-admin.css');
    assert.match(css, /\.minor-stamp \{/, 'El sello tiene su estilo en el panel');
});

test('protocolo de menores: la página existe con las reglas del dueño, en ES y EN', () => {
    const html = read('protocolo-menores.html');
    for (const needle of ['Acompañado siempre', 'Nada de alcohol para el menor', 'La bebida es solo del adulto', 'Lenguaje apropiado', 'Trato profesional en todo momento', 'Nunca a solas', 'Fotos solo con autorización', 'Identificación ante la duda', 'Always accompanied', 'No alcohol for the minor', 'Appropriate language', 'Never alone']) {
        assert.ok(html.includes(needle), `El protocolo incluye «${needle}»`);
    }
    assert.match(html, /Departamento de la Familia/, 'Menciona el reporte a las autoridades de Puerto Rico');
});

// ---------------------------------------------------------------------------
// 8) v78: RESTAURADO el atajo de identidad «Soy {nombre}» y la caja «Usar
// mis datos», tal como estaban en la v75 (Ángel, 2026-12-20: revirtió la
// eliminación que la v76 había hecho esa misma mañana).
// ---------------------------------------------------------------------------
test('v78: la reserva vuelve a tener botón «Soy…» y sugerencia de cuenta con llenado', () => {
    const widget = read('booking-widget.js');
    assert.ok(widget.includes('data-quick-book'), 'Vuelve el botón de reserva rápida');
    assert.ok(widget.includes('quickBookBtn'), 'Vuelven los textos de reserva rápida');
    assert.ok(widget.includes('data-use-account'), 'Vuelve el botón «Usar mis datos»');
    assert.ok(widget.includes('accountSuggest'), 'Vuelven los textos de la sugerencia de cuenta');
    assert.ok(widget.includes('bw-account-suggest'), 'Vuelve la caja de sugerencia');
});

// ---------------------------------------------------------------------------
// 9) Políticas consistentes con lo nuevo
// ---------------------------------------------------------------------------
test('políticas: menores, alcohol e ID quedan escritos en avisos y reservaciones', () => {
    const avisos = read('avisos.html');
    assert.match(avisos, /data-i18n="avS5E"/, 'Avisos: viñeta de alcohol y menores (ES)');
    assert.match(avisos, /data-i18n="avS5F"/, 'Avisos: viñeta de ID al llegar (ES)');
    assert.match(avisos, /protocolo-menores\.html/, 'Avisos enlaza el Protocolo de menores');
    const i18n = read('legal-i18n.js');
    assert.match(i18n, /avS5E: "Minors cannot order alcoholic drinks/, 'Avisos EN: alcohol y menores');
    assert.match(i18n, /avS5F: "If an adult orders an alcoholic drink, they must present their ID on arrival/, 'Avisos EN: ID al llegar');
    assert.match(read('policies.html'), /data-i18n="polSumDrink"/, 'Reservaciones: fila de bebidas (ES)');
    assert.match(i18n, /polSumDrink: "The drink is optional: if you pick one, its price is added to your appointment total/, 'Reservaciones: fila de bebidas (EN)');
});

// ---------------------------------------------------------------------------
// 10) sw.js v55
// ---------------------------------------------------------------------------
test('sw.js: caché v55 con la guía y el protocolo', () => {
    const sw = read('sw.js');
    // La versión exacta sube con cada ronda (v56 desde el 2026-12-11); lo que
    // esta prueba protege es que la caché incluye la guía y el protocolo.
    assert.match(sw, /const CACHE = 'goat-style-v\d+'/, 'La caché es goat-style-vNN');
    for (let i = 1; i <= 5; i++) assert.match(sw, new RegExp(`assets/instalar/paso-${i}\\.jpg`), `La caché incluye paso-${i}.jpg`);
    assert.match(sw, /'protocolo-menores\.html'/, 'La caché incluye el protocolo');
    assert.equal(/gs_crm/.test(sw), false, 'sw.js no toca la llave gs_crm');
});

// ---------------------------------------------------------------------------
// DOM real (jsdom) — mismo patrón que profile-age.test.cjs: el «servidor»
// se simula con un stub de Supabase y las páginas se cargan con sus scripts.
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
        rpc: function (name, args) {
            (window.__rpcCalls = window.__rpcCalls || []).push({ name: name, args: args });
            var accounts = window.__ACCOUNTS || (window.__ACCOUNTS = {});
            if (name === 'booking_busy_slots') return Promise.resolve({ data: [], error: null });
            if (name === 'my_appointments') return Promise.resolve({ data: [], error: null });
            if (name === 'register_client_account') return Promise.resolve({ data: { ok: true }, error: null });
            if (name === 'find_client_account') {
                var found = accounts[args.p_email];
                if (!found) return Promise.resolve({ data: { found: false }, error: null });
                return Promise.resolve({ data: { found: true, name: found.name, email: found.email, last_service: found.last_service || '', preferred_barber: found.preferred_barber || null, photo_url: found.photo_url || '', birth_date: found.birth_date || null }, error: null });
            }
            if (name === 'update_client_account_profile') {
                var row = accounts[args.p_email];
                if (args.p_new_name !== undefined || args.p_new_email !== undefined) {
                    if (window.__IDENTITY_MODE === 'unsupported') {
                        return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.update_client_account_profile in the schema cache' } });
                    }
                    if (!row) return Promise.resolve({ data: null, error: { code: 'P0001', message: 'No encontramos una cuenta con ese correo.' } });
                    if (args.p_new_email && accounts[args.p_new_email] && args.p_new_email !== args.p_email) {
                        return Promise.resolve({ data: null, error: { code: 'P0001', message: 'Ese correo ya tiene una cuenta. Usa otro correo o escríbenos a support@goatstylesalon.com.' } });
                    }
                    if (args.p_new_name) row.name = args.p_new_name;
                    if (args.p_new_email) { accounts[args.p_new_email] = row; row.email = args.p_new_email; if (args.p_new_email !== args.p_email) delete accounts[args.p_email]; }
                    return Promise.resolve({ data: { id: 'ca-stub', email: row.email, name: row.name, photo_url: row.photo_url || '', birth_date: row.birth_date || null }, error: null });
                }
                if (!row) return Promise.resolve({ data: null, error: { code: 'P0001', message: 'No encontramos una cuenta con ese correo.' } });
                if (args.p_photo_url) row.photo_url = args.p_photo_url;
                if (args.p_birth_date) row.birth_date = args.p_birth_date;
                return Promise.resolve({ data: { id: 'ca-stub', email: row.email, name: row.name, photo_url: row.photo_url, birth_date: row.birth_date }, error: null });
            }
            return Promise.resolve({ data: null, error: { message: 'stub: rpc sin datos' } });
        },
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

async function until(fn, tries = 48) {
    for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; await sleep(250); }
    return fn();
}
const click = (window, el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

function seedAccount(window, { birthDate = '', name = 'Angel Colon', email = 'angel@ejemplo.com' } = {}) {
    window.localStorage.setItem('gs_my_account', JSON.stringify({
        name, email, lastService: 'Classic Cut', preferredBarber: 'gabriel',
        clientId: null, photoUrl: '', birthDate, savedAt: new Date().toISOString()
    }));
    window.__ACCOUNTS = {
        [email]: { email, name, last_service: 'Classic Cut', preferred_barber: 'gabriel', photo_url: '', birth_date: birthDate || null }
    };
}

// jsdom no implementa window.matchMedia (los navegadores reales sí) y el
// carrusel de barberos del widget lo consulta al cargar: sin este relleno,
// SOLO en las pruebas del widget, el script se detiene antes de montar.
function polyfillMatchMedia(window) {
    window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
}

// --- 1) DOM: «Ocultar mis citas» oculta y vuelve a mostrar -------------------
test('perfil (DOM): «Ver todas mis citas» muestra y «Ocultar mis citas» oculta de verdad', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', w => seedAccount(w, {}));
    const { document } = dom.window;
    try {
        const toggle = await until(() => document.getElementById('history-toggle'));
        assert.ok(toggle, 'Existe el botón del historial');
        await until(() => document.querySelector('[data-pf-save]')); // el script del perfil ya corrió y enlazó todo
        const box = document.getElementById('history-list');
        assert.equal(box.hidden, true, 'La lista empieza oculta');
        assert.equal(dom.window.getComputedStyle(box).display, 'none', 'Y se ve oculta (display:none calculado)');
        click(dom.window, toggle);
        await until(() => box.hidden === false);
        assert.equal(box.hidden, false, 'Al tocar «Ver todas mis citas» la lista se muestra');
        assert.notEqual(dom.window.getComputedStyle(box).display, 'none', 'Y se ve mostrada');
        assert.match(toggle.textContent, /Ocultar mis citas/, 'El botón cambia a «Ocultar mis citas»');
        click(dom.window, toggle);
        assert.equal(box.hidden, true, 'Al tocar «Ocultar mis citas» la lista se oculta (el bug: antes no respondía)');
        assert.equal(dom.window.getComputedStyle(box).display, 'none', 'Y vuelve a verse oculta');
        assert.match(toggle.textContent, /Ver todas mis citas/, 'El botón vuelve a «Ver todas mis citas»');
    } finally { dom.window.close(); }
});

// --- 7d) DOM: sello de menor en el perfil -----------------------------------
test('perfil (DOM): la cuenta de un menor muestra el sello MENOR DE EDAD con su ⓘ al protocolo', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', w => seedAccount(w, { birthDate: yearsAgo(15) }));
    const { document } = dom.window;
    try {
        const stamp = await until(() => document.querySelector('.minor-stamp'));
        assert.ok(stamp, 'El sello aparece en el perfil del menor');
        assert.match(stamp.textContent, /Menor de edad/);
        const info = stamp.querySelector('a[href="protocolo-menores.html"]');
        assert.ok(info, 'El sello trae el ⓘ que lleva al Protocolo de menores');
    } finally { dom.window.close(); }

    const domAdult = await loadPage('profile.html', w => seedAccount(w, { birthDate: yearsAgo(30) }));
    try {
        await until(() => domAdult.window.document.querySelector('[data-pf-save]'));
        await sleep(600);
        assert.equal(domAdult.window.document.querySelector('.minor-stamp'), null, 'Un mayor NO muestra el sello');
    } finally { domAdult.window.close(); }
});

// --- 6) DOM: el lápiz edita nombre y correo ---------------------------------
test('perfil (DOM): el lápiz guarda nombre y correo nuevos y actualiza la memoria local', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', w => seedAccount(w, {}));
    const { document } = dom.window;
    try {
        const pencil = await until(() => document.querySelector('[data-pf-edit-toggle]'));
        assert.ok(pencil, 'El lápiz aparece en el perfil');
        click(dom.window, pencil);
        const block = document.querySelector('[data-pf-identity]');
        assert.equal(block.hidden, false, 'El editor de nombre/correo se abre');
        document.getElementById('pf-name').value = 'Angel A Colon';
        document.getElementById('pf-email').value = 'angel.nuevo@ejemplo.com';
        click(dom.window, document.querySelector('[data-pf-id-save]'));
        const saved = await until(() => {
            try { return JSON.parse(dom.window.localStorage.getItem('gs_my_account') || 'null'); } catch (_) { return null; }
        });
        await until(() => saved && saved.email === 'angel.nuevo@ejemplo.com');
        const after = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || 'null');
        assert.equal(after.email, 'angel.nuevo@ejemplo.com', 'La memoria local (gs_my_account) queda con el correo nuevo');
        assert.equal(after.name, 'Angel A Colon', 'Y con el nombre nuevo');
        const identityCall = (dom.window.__rpcCalls || []).find(c => c.name === 'update_client_account_profile' && c.args && c.args.p_new_email);
        assert.ok(identityCall, 'La RPC recibió los parámetros nuevos');
        assert.equal(identityCall.args.p_email, 'angel@ejemplo.com', 'La cuenta se localizó por el correo ACTUAL');
        assert.equal(identityCall.args.p_new_email, 'angel.nuevo@ejemplo.com');
    } finally { dom.window.close(); }
});

test('perfil (DOM): sin la migración aplicada, el lápiz degrada con un mensaje claro (no un error genérico)', { skip: domSkip, timeout: 60000 }, async () => {
    const dom = await loadPage('profile.html', w => { seedAccount(w, {}); w.__IDENTITY_MODE = 'unsupported'; });
    const { document } = dom.window;
    try {
        const pencil = await until(() => document.querySelector('[data-pf-edit-toggle]'));
        click(dom.window, pencil);
        document.getElementById('pf-name').value = 'Otro Nombre';
        click(dom.window, document.querySelector('[data-pf-id-save]'));
        const msg = await until(() => {
            const el = document.querySelector('[data-pf-id-msg]');
            return el && !el.hidden && /próxima actualización del sistema/.test(el.textContent) ? el : null;
        });
        assert.ok(msg, 'Se explica que la función se activa con la próxima actualización del sistema');
        const after = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || 'null');
        assert.equal(after.name, 'Angel Colon', 'La memoria local NO se toca si el servidor no guardó');
    } finally { dom.window.close(); }
});

// --- 2) DOM: el enlace de volver se VE en todas las subpantallas ------------
test('volver (DOM): en cada subpantalla de Configuración hay un enlace a settings.html visible de verdad', { skip: domSkip, timeout: 120000 }, async () => {
    for (const page of SETTINGS_PAGES) {
        const dom = await loadPage(page, () => {});
        const { document } = dom.window;
        try {
            const link = await until(() => document.querySelector('a.back-link[href="settings.html"]'), 24);
            assert.ok(link, `${page}: existe el enlace .back-link`);
            // Visibilidad real: ni el enlace ni ningún ancestro puede estar
            // en display:none (la barra data-mobile-topbar SÍ lo está: por
            // eso el enlace vive en el contenido).
            let node = link;
            let hiddenBy = null;
            while (node && node !== document.body) {
                if (dom.window.getComputedStyle(node).display === 'none') { hiddenBy = node.className || node.tagName; break; }
                node = node.parentElement;
            }
            assert.equal(hiddenBy, null, `${page}: el enlace de volver está visible (ningún ancestro en display:none)`);
        } finally { dom.window.close(); }
    }
});

// --- 5) DOM: la guía animada avanza sola, pausa y se navega ------------------
test('instalar (DOM): la guía muestra los 5 pasos, avanza sola, pausa al tocar y las flechas navegan', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = await loadPage('instalar.html', () => {});
    const { document } = dom.window;
    try {
        const stage = await until(() => document.getElementById('guide-stage'));
        assert.ok(stage, 'La guía se pinta');
        assert.equal(document.querySelectorAll('.gs-slide').length, 5, 'Hay 5 pasos');
        assert.equal(document.querySelectorAll('.gs-slide img')[0].getAttribute('src'), 'assets/instalar/paso-1.jpg');
        assert.match(document.getElementById('gs-step-label').textContent, /Paso 1 de 5/);
        assert.match(document.body.textContent, /¿Tienes Android\? Es parecido/, 'El aviso de Android se ve sobre la guía');
        const guide = dom.window.__installGuide;
        assert.ok(guide, 'La guía expone su control');
        assert.equal(guide.playing(), true, 'Arranca avanzando sola');
        // Auto-avance real: en ~5 s debe pasar al paso 2.
        const advanced = await until(() => guide.index() === 1, 28);
        assert.ok(advanced, 'El paso avanza solo al paso 2');
        assert.match(document.getElementById('gs-step-label').textContent, /Paso 2 de 5/);
        // Pausa al tocar la imagen.
        click(dom.window, stage);
        assert.equal(guide.playing(), false, 'Tocar la imagen pausa la guía');
        assert.match(document.getElementById('gs-paused-note').textContent, /Pausado/);
        // Flechas navegan a mano.
        click(dom.window, document.getElementById('gs-next'));
        assert.equal(guide.index(), 2, 'La flecha siguiente lleva al paso 3');
        click(dom.window, document.getElementById('gs-prev'));
        assert.equal(guide.index(), 1, 'La flecha anterior vuelve al paso 2');
        assert.match(document.getElementById('gs-caption').textContent, /Compartir/, 'El texto del paso 2 habla de Compartir');
    } finally { dom.window.close(); }
});

// --- 8+7) DOM: reserva rápida y bebidas según la edad -------------------------
// v78: el botón «Soy …» VUELVE a aparecer con cuenta recordada (restaurado
// de la v75 por orden de Ángel). Este ayudante sigue el camino a mano —
// servicio, barbero, fecha y hora — y en «Tus datos» la persona escribe
// su nombre y su correo (llegan vacíos aunque no use el atajo).
async function driveWidgetToReview(dom) {
    const { document } = dom.window;
    const account = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || '{}');
    const service = await until(() => document.querySelector('#booking-widget [data-service="Classic Cut"]'));
    assert.ok(service, 'Está el servicio Classic Cut');
    assert.ok(document.querySelector('#booking-widget [data-quick-book]'), 'Aparece el botón «Soy …» con cuenta recordada (restaurado en la v78)');
    service.checked = true;
    service.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    click(dom.window, document.querySelector('#booking-widget [data-next]'));
    const barberBtn = await until(() => document.querySelector('#booking-widget [data-barber]'));
    assert.ok(barberBtn, 'Se puede escoger barbero');
    click(dom.window, barberBtn);
    const time = await until(() => document.querySelector('#booking-widget [data-time]:not([disabled])'), 60);
    assert.ok(time, 'Hay horas disponibles para escoger');
    click(dom.window, time);
    const next = await until(() => document.querySelector('#booking-widget [data-next]'));
    assert.ok(next, 'El paso de fecha y hora tiene su botón «Continuar»');
    click(dom.window, next);
    const nameInput = await until(() => document.getElementById('bw-name'));
    assert.ok(nameInput, 'Se llega al bloque de tus datos');
    assert.equal(nameInput.value, '', 'El nombre llega vacío: nadie lo llena por la persona');
    assert.equal(document.getElementById('bw-email').value, '', 'El correo llega vacío: nadie lo llena por la persona');
    const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
    if (account.name) typeIn(nameInput, account.name);
    if (account.email) typeIn(document.getElementById('bw-email'), account.email);
    return document;
}

// La persona escribe su cumpleaños en el bloque opcional (así la edad se
// verifica en este dispositivo sin ningún atajo de identidad).
async function fillBirthDate(dom) {
    const { document } = dom.window;
    const account = JSON.parse(dom.window.localStorage.getItem('gs_my_account') || '{}');
    if (!account.birthDate) return;
    click(dom.window, document.querySelector('#booking-widget [data-more-toggle]'));
    const birth = document.getElementById('bw-birthdate');
    assert.ok(birth, 'El campo de cumpleaños existe en el bloque opcional');
    birth.value = account.birthDate;
    birth.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

test('reserva (DOM): sin atajos de identidad — la persona escribe sus datos; sin resumen previo a confirmar', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = await loadPage('booking.html', w => { polyfillMatchMedia(w); seedAccount(w, { birthDate: yearsAgo(30) }); });
    const { document } = dom.window;
    try {
        await driveWidgetToReview(dom);
        assert.equal(document.getElementById('bw-name').value, 'Angel Colon', 'El nombre es el que la persona escribió');
        assert.equal(document.getElementById('bw-email').value, 'angel@ejemplo.com', 'El correo es el que la persona escribió');
        assert.match(document.querySelector('#booking-widget').textContent, /Classic Cut/, 'El servicio escogido a mano quedó en el resumen');
        await fillBirthDate(dom);
        assert.equal(document.querySelector('#booking-widget .booking-summary'), null, 'No hay bloque «Resumen antes de confirmar»');
        // La aceptación vive en el paso de revisión (v73: el asistente
        // original restaurado), junto a los datos y la bebida.
        const agreeBox = await until(() => document.getElementById('bw-agree'));
        assert.ok(agreeBox, 'La aceptación de términos sigue presente');
        // Adulto: en el paso de revisión la bebida está disponible; al
        // escoger alcohol sale el aviso de ID.
        const beer = await until(() => document.querySelector('[data-drink="Cerveza"]'));
        assert.ok(beer && !beer.disabled, 'Un adulto SÍ puede escoger la cerveza');
        beer.checked = true;
        beer.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        const idBlock = document.getElementById('bw-id-block');
        assert.equal(idBlock.hidden, false, 'Con alcohol se muestra el bloque de identificación');
        assert.match(document.getElementById('bw-id-arrival').textContent, /presentar tu identificación/, 'El aviso dice que deberá presentar su ID al llegar');
    } finally { dom.window.close(); }
});

test('reserva (DOM): un menor tiene el alcohol bloqueado con su aviso, y puede reservar sin alcohol', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = await loadPage('booking.html', w => { polyfillMatchMedia(w); seedAccount(w, { birthDate: yearsAgo(15), name: 'Nino Prueba', email: 'nino@ejemplo.com' }); });
    const { document } = dom.window;
    try {
        await driveWidgetToReview(dom);
        // La bebida vive en el paso de revisión (v73). El menor marca la
        // cerveza y luego escribe su cumpleaños: al saber su edad, el
        // sistema le quita el alcohol y repinta con el bloqueo y el aviso.
        const beerFirst = await until(() => document.querySelector('[data-drink="Cerveza"]'));
        assert.ok(beerFirst && !beerFirst.disabled, 'Sin fecha escrita aún no se asume la edad');
        beerFirst.checked = true;
        beerFirst.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        await fillBirthDate(dom);
        const beer = await until(() => document.querySelector('[data-drink="Cerveza"]'));
        const whisky = document.querySelector('[data-drink="Whisky"]');
        assert.ok(beer && beer.disabled, 'La cerveza queda bloqueada para el menor');
        assert.ok(whisky && whisky.disabled, 'El whisky queda bloqueado para el menor');
        const coffee = document.querySelector('[data-drink="Café"]');
        assert.ok(coffee && !coffee.disabled, 'Las demás bebidas siguen disponibles');
        const note = document.getElementById('bw-minor-drink-note');
        assert.ok(note, 'Se muestra el aviso de menor junto a las bebidas');
        assert.match(note.textContent, /menor de edad: las bebidas alcohólicas no están disponibles/, 'El aviso es claro');
    } finally { dom.window.close(); }
});

// --- 3) DOM: los tres botones del aviso de cancelación del panel --------------
function seedStaffPanel(window) {
    window.__STAFF_STUB = true;
    window.localStorage.setItem('gs_staff_session', JSON.stringify({
        email: 'gaby@goatstylesalon.com', barberId: 'gabriel', isAdmin: true,
        exp: Date.now() + 8 * 3600 * 1000
    }));
    const inTwoDays = new Date(Date.now() + 2 * 86400000);
    const dt = `${ymd(inTwoDays)}T10:00`;
    window.localStorage.setItem('gs_crm', JSON.stringify({
        appointments: [{
            code: 'GS-900001', clientId: 'cl-test', client: 'Cliente Prueba', clientEmail: 'cliente@example.test',
            clientPhone: '7875550101', service: 'Classic Cut', services: ['Classic Cut'], duration: 40, price: '$35',
            barber: 'gabriel', barberName: 'Gabriel Andres Ortiz', status: 'CANCELADA', dateTime: dt,
            canceledByClient: true, canceledAt: new Date().toISOString(), cancellationAlertSeenBy: [],
            source: 'online', createdAt: new Date().toISOString(), history: []
        }],
        clients: [{ id: 'cl-test', name: 'Cliente Prueba', email: 'cliente@example.test', phone: '', birthDate: '', status: 'Activo' }]
    }));
    window.__openedUrls = [];
    window.open = url => { window.__openedUrls.push(String(url)); return null; };
    window.__alerts = [];
    window.alert = msg => { window.__alerts.push(String(msg)); };
}

test('panel (DOM): OK, Contactar y Mandar mensaje del aviso de cancelación funcionan', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = await loadPage('staff/gaby/index.html', seedStaffPanel);
    const { document } = dom.window;
    try {
        const okBtn = await until(() => document.querySelector('[data-persistent-cancel-ok="GS-900001"]'), 60);
        assert.ok(okBtn, 'El aviso persistente de cancelación se muestra al entrar al panel');
        const msgBtn = document.querySelector('[data-persistent-cancel-message="GS-900001"]');
        assert.ok(msgBtn, 'El aviso trae «Mandar mensaje»');
        // Mandar mensaje: WhatsApp con el teléfono DE LA CITA (la ficha no tiene).
        click(dom.window, msgBtn);
        await sleep(300);
        const wa = dom.window.__openedUrls.find(u => u.startsWith('https://wa.me/'));
        assert.ok(wa, '«Mandar mensaje» abre WhatsApp');
        assert.match(wa, /wa\.me\/17875550101/, 'El número es el de la cita (17875550101 con código de país)');
        assert.match(decodeURIComponent(wa), /cancelación/, 'El mensaje prellenado habla de la cancelación');
        // OK: marca visto y el aviso desaparece.
        click(dom.window, okBtn);
        const gone = await until(() => !document.querySelector('[data-persistent-cancel-ok="GS-900001"]'), 40);
        assert.ok(gone, 'Tras OK el aviso desaparece');
        const crm = JSON.parse(dom.window.localStorage.getItem('gs_crm') || '{}');
        const saved = (crm.appointments || []).find(a => a.code === 'GS-900001');
        assert.ok(saved && (saved.cancellationAlertSeenBy || []).includes('admin'), 'El aviso quedó marcado como visto por el admin (cancellation_alert_seen_by)');
    } finally { dom.window.close(); }
});

test('panel (DOM): sin teléfono en la cita ni en la ficha, «Mandar mensaje» lo dice claro en vez de no hacer nada', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = await loadPage('staff/gaby/index.html', window => {
        seedStaffPanel(window);
        const crm = JSON.parse(window.localStorage.getItem('gs_crm'));
        crm.appointments[0].clientPhone = '';
        crm.clients[0].email = '';
        crm.appointments[0].clientEmail = '';
        window.localStorage.setItem('gs_crm', JSON.stringify(crm));
    });
    const { document } = dom.window;
    try {
        const msgBtn = await until(() => document.querySelector('[data-persistent-cancel-message="GS-900001"]'), 60);
        assert.ok(msgBtn, 'El aviso se muestra también sin datos de contacto');
        click(dom.window, msgBtn);
        await sleep(300);
        assert.equal(dom.window.__openedUrls.filter(u => u.includes('wa.me')).length, 0, 'No se abre WhatsApp sin número');
        assert.ok(dom.window.__alerts.some(a => /no tiene teléfono ni email/.test(a)), 'Se avisa con un mensaje claro de que no hay teléfono ni email');
    } finally { dom.window.close(); }
});
