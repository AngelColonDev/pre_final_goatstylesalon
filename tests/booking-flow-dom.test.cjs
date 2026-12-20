// Prueba DOM de punta a punta del formulario v73 (2026-12-16): se
// RESTAURA el asistente original por pasos (servicio → barbero → día y
// hora → revisión) con la bebida cobrada en el total (v71) y los datos
// opcionales en un bloque plegable cerrado (fix A). Carga booking.html
// real en jsdom con el mismo patrón de las suites DOM existentes (stub de
// Supabase, cuenta recordada) y maneja el widget como un cliente: reserva
// rápida → hora → siguiente → bebida (Agua, con precio puesto como lo
// haría Gabriel en su panel) → confirmación → cita creada.
// El total esperado: Classic Cut $35 + Agua $0.50 = «$35.50», UN solo total
// en el resumen y en el precio guardado de la cita.
// jsdom no trae window.matchMedia (los navegadores sí): se rellena solo
// dentro de esta prueba, igual que en v55-round.test.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let JSDOM = null, requestInterceptor = null;
try {
    ({ JSDOM, requestInterceptor } = require('jsdom'));
} catch (_) {
    try {
        ({ JSDOM, requestInterceptor } = require('/home/hatch/workspace/.pwtest-scratch/node_modules/jsdom'));
    } catch (_) { /* sin jsdom: la prueba se salta */ }
}
const domSkip = !JSDOM;
const BASE = 'http://goat.test';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// El stub de Supabase se reutiliza tal cual de la suite v55 (mismo patrón
// del repo: cada suite DOM trae su copia del arnés).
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

test('reserva completa (DOM): asistente original por pasos y total con bebida $35.50', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = new JSDOM(read('booking.html'), {
        url: `${BASE}/booking.html`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
            const n = new Date();
            const bd = `${n.getFullYear() - 30}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
            window.localStorage.setItem('gs_my_account', JSON.stringify({
                name: 'Angel Colon', email: 'angel@ejemplo.com', lastService: 'Classic Cut', preferredBarber: 'gabriel',
                clientId: null, photoUrl: '', birthDate: bd, savedAt: new Date().toISOString()
            }));
            window.__ACCOUNTS = { 'angel@ejemplo.com': { email: 'angel@ejemplo.com', name: 'Angel Colon', last_service: 'Classic Cut', preferred_barber: 'gabriel', photo_url: '', birth_date: bd } };
        }
    });
    const { document } = dom.window;
    const click = el => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    try {
        // El precio de la bebida, como lo pondría Gabriel en Panel → Bebidas.
        const ready = await until(() => dom.window.GabyData && dom.window.GabyData.getState && dom.window.GabyData.getState().services.length);
        assert.ok(ready, 'El estado del widget cargó');
        await dom.window.GabyData.commit(state => { state.settings.drinkCosts = { Agua: 0.5 }; }, { success: null, error: null });

        // v78: con cuenta recordada VUELVE el atajo de identidad de la v75
        // (Ángel revirtió la eliminación de la v76): el botón «Soy …» está
        // presente. Esta prueba sigue el camino a mano, sin tocarlo.
        await until(() => document.querySelector('#booking-widget [data-service]'));
        const quickBtn = document.querySelector('#booking-widget [data-quick-book]');
        assert.ok(quickBtn, 'Aparece el botón de reserva rápida «Soy …» (restaurado en la v78)');
        assert.match(quickBtn.textContent, /Soy Angel/, 'El botón lleva el primer nombre de la cuenta');

        // Pasos 1-3 a mano: servicio, barbero y hora (la dinámica original
        // del asistente: el barbero avanza solo a fecha y hora).
        const service = document.querySelector('#booking-widget [data-service="Classic Cut"]');
        assert.ok(service, 'Está el servicio Classic Cut');
        service.checked = true;
        service.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        click(document.querySelector('#booking-widget [data-next]'));
        const barberBtn = await until(() => document.querySelector('#booking-widget [data-barber]'));
        assert.ok(barberBtn, 'Se puede escoger barbero');
        click(barberBtn);
        const time = await until(() => document.querySelector('#booking-widget [data-time]:not([disabled])'));
        assert.ok(time, 'Hay una hora disponible');
        click(time);
        click(document.querySelector('#booking-widget [data-next]'));

        // Paso 4 (revisión): la bebida se escoge en esta pantalla.
        const agua = await until(() => document.querySelector('#booking-widget [data-drink="Agua"]'));
        assert.ok(agua, 'La revisión muestra las bebidas');
        click(agua.closest('label') || agua);

        // Ni acordeón ni capítulos de una página: es el asistente original.
        assert.equal(document.querySelectorAll('#booking-widget [data-acc-head]').length, 0, 'No queda acordeón');
        assert.equal(document.querySelectorAll('#booking-widget [data-bw-sec]').length, 0, 'No quedan capítulos de la v72');

        // Los datos NO llegan rellenados: la persona los escribe (y están
        // visibles, fuera del bloque opcional).
        const nameInput = await until(() => document.getElementById('bw-name'));
        assert.equal(nameInput.value, '', 'El nombre llega vacío: cada cual lo escribe');
        assert.equal(document.getElementById('bw-email').value, '', 'El correo llega vacío: cada cual lo escribe');
        assert.equal(nameInput.closest('[data-more-body]'), null, 'El nombre NO vive en el bloque opcional');
        const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
        typeIn(nameInput, 'Angel Colon');
        typeIn(document.getElementById('bw-email'), 'angel@ejemplo.com');

        // Fix A: el bloque de detalles adicionales nace cerrado y guarda
        // dentro la nota, las fotos y el cumpleaños.
        const moreBody = document.querySelector('#booking-widget [data-more-body]');
        assert.ok(moreBody, 'Existe el bloque de detalles adicionales');
        assert.equal(moreBody.hidden, true, 'El bloque opcional nace cerrado');
        for (const id of ['bw-notes', 'bw-photo', 'bw-profile-photo', 'bw-birthdate']) {
            const field = document.getElementById(id);
            assert.ok(field && field.closest('[data-more-body]') === moreBody, `#${id} vive dentro del bloque opcional`);
        }
        // Y se puede abrir con su botón.
        click(document.querySelector('#booking-widget [data-more-toggle]'));
        assert.equal(moreBody.hidden, false, 'El bloque opcional se abre al tocarlo');

        // Fix B: no hay caja de normas en el formulario.
        assert.equal(document.querySelector('#booking-widget .bw-rules'), null, 'No queda la caja de normas');

        // UN solo total, con la bebida dentro: $35 + $0.50.
        const priceCell = await until(() => { const c = document.getElementById('bw-sum-price'); return c && /\$35\.50/.test(c.textContent) ? c : null; });
        assert.ok(priceCell, 'El resumen muestra el total con bebida: $35.50');
        assert.equal(document.getElementById('bw-sum-drink').textContent.trim(), 'Agua', 'El resumen nombra la bebida escogida');
        assert.ok(!/\+ ?bebida/i.test(document.querySelector('#booking-widget').textContent), 'No hay línea de cargo «+ bebida» en ninguna parte');

        // Confirmar: la cita se crea con la bebida y su precio en el total.
        const agree = document.getElementById('bw-agree');
        agree.checked = true;
        agree.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        click(document.querySelector('#booking-widget [data-confirm]'));
        const again = await until(() => document.querySelector('#booking-widget [data-again]'), 80);
        assert.ok(again, 'Se llega a la pantalla final de confirmación');
        const appointments = dom.window.GabyData.getState().appointments;
        const created = appointments[appointments.length - 1];
        assert.equal(created.price, '$35.50', 'El precio guardado incluye la bebida');
        assert.equal(created.drink, 'Agua', 'La cita guarda la bebida');
        assert.deepEqual(JSON.parse(JSON.stringify(created.services)), ['Classic Cut'], 'La cita guarda el servicio');
        assert.equal(created.status, 'PENDIENTE', 'La cita nace pendiente de aprobación');
    } finally { dom.window.close(); }
});
