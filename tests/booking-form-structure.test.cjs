// Pruebas de la forma v73 (2026-12-16): se RESTAURA el formato ORIGINAL
// del formulario de reserva — el asistente por pasos de la v70 (servicio →
// barbero → día y hora → revisión) — por orden de Ángel («a mí me gustaba
// al principio como estaba»). De la v71 se conserva SOLO la lógica: la
// bebida se cobra en un solo total con copy de beneficio. Tres arreglos:
//  A) Los datos opcionales (nota, foto de referencia, foto de perfil y
//     cumpleaños) viven en UN bloque plegable cerrado por defecto,
//     «Detalles adicionales (opcional)»; lo esencial (nombre y correo)
//     queda siempre visible — método Booksy (booking notes discreto).
//  B) Fuera la caja grande de normas: las normas quedan en las páginas
//     legales y la aceptación es una línea compacta que menciona
//     «términos, políticas y normas del local» con sus enlaces.
//  C) Sensación corta tipo Booksy: una decisión por pantalla, resumen
//     primero en la revisión, un solo total sin desglose.
// Ni acordeón (v71) ni capítulos numerados de una página (v72). El
// inventario de la v71 (21 ids + 18 hooks) sigue completo y el payload de
// createAppointment lleva todos los datos de siempre.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'booking-widget.js'), 'utf8');

const FIELD_IDS = [
    'bw-name', 'bw-email', 'bw-email-suggestions',
    'bw-vip-town', 'bw-vip-guests', 'bw-vip-address', 'bw-notes',
    'bw-photo', 'bw-profile-photo', 'bw-birthdate',
    'bw-id-block', 'bw-id-drop', 'bw-id-photo', 'bw-id-arrival', 'bw-minor-drink-note',
    'bw-sum-drink', 'bw-sum-price', 'bw-sum-id-row',
    'bw-agree', 'bw-turnstile'
];

const HOOKS = [
    'data-service', 'data-barber', 'data-date', 'data-time', 'data-drink',
    'data-next', 'data-back', 'data-confirm', 'data-clear-barber',
    'data-photo-remove', 'data-profile-remove', 'data-id-remove',
    'data-again', 'data-notify-card', 'data-activate-notify', 'data-install-app'
];

test('v73: todos los campos de la v71 siguen presentes', () => {
    for (const id of FIELD_IDS) {
        assert.ok(SRC.includes(`id="${id}"`) || SRC.includes(`#${id}`), `falta el campo #${id}`);
    }
    assert.ok(SRC.includes('name="bw-drink"'), 'falta el grupo de radios de la bebida');
});

test('v73: todos los ganchos de interacción siguen presentes', () => {
    for (const hook of HOOKS) {
        assert.ok(SRC.includes(hook), `falta el gancho ${hook}`);
    }
});

test('v73: orden original de bloques — asistente por pasos de la v70', () => {
    // El mapa de pasos original: 1 servicios, 2 barberos, 3 día y hora,
    // 4 revisión, 5 pantalla final.
    assert.ok(SRC.includes('({ 1: renderServices, 2: renderBarbers, 3: renderDateTime, 4: renderReview, 5: renderDone })[step]()'),
        'el mapa de pasos no es el original');
    // La barra de pasos lleva las 4 etiquetas originales.
    assert.ok(SRC.includes("[t('stepService'), t('stepBarber'), t('stepDateTime'), t('stepReview')]"),
        'la barra de pasos no es la original');
    // Dentro de la revisión (orden original de la pantalla): resumen,
    // esenciales (nombre y correo), bebida, bloque opcional y aceptación.
    const review = SRC.slice(SRC.indexOf('function renderReview()'), SRC.indexOf('async function confirm()'));
    const iName = review.indexOf('id="bw-name"');
    const iDrink = review.indexOf('name="bw-drink"');
    const iMore = review.indexOf('data-more-body');
    const iAgree = review.indexOf('id="bw-agree"');
    assert.ok(iName > -1 && iDrink > iName, 'la bebida va después de los datos esenciales');
    assert.ok(iMore > iDrink, 'el bloque opcional va después de la bebida');
    assert.ok(iAgree > iMore, 'la aceptación va después del bloque opcional');
    // El contrato con booking.html se mantiene: step 5 = pantalla final.
    assert.ok(SRC.includes('get step() { return view.step; }'), 'falta el contrato de step');
});

test('v73: ni acordeón (v71) ni capítulos de una página (v72)', () => {
    for (const bad of ['data-acc-head', 'data-acc-body', 'bw-acc-head', 'bw-acc-body', 'paintShell', 'SECTION_TITLES',
        'data-bw-sec', 'data-bw-bar', 'data-bw-rail', 'paintForm', 'secServices', 'function railHtml(', 'totalAtShop']) {
        assert.ok(!SRC.includes(bad), `quedó resto de otra forma: ${bad}`);
    }
});

test('v73 fix A: UN bloque opcional, cerrado por defecto, con lo opcional dentro', () => {
    assert.ok(SRC.includes('data-more-toggle'), 'falta el botón del bloque opcional');
    assert.ok(SRC.includes('data-more-body'), 'falta el cuerpo del bloque opcional');
    assert.ok(SRC.includes("moreTitle: 'Detalles adicionales (opcional)'"), 'falta la etiqueta ES del bloque');
    assert.ok(SRC.includes("moreTitle: 'Additional details (optional)'"), 'falta la etiqueta EN del bloque');
    // Cerrado por defecto: el estado nace en falso y el cuerpo nace hidden.
    assert.ok(SRC.includes('moreOpen: false'), 'el bloque debe nacer cerrado (moreOpen: false)');
    assert.ok(SRC.includes("data-more-body ${moreOpen ? '' : 'hidden'}"), 'el cuerpo debe nacer hidden');
    // Dentro del bloque: nota, foto de referencia, foto de perfil, cumpleaños.
    const body = SRC.slice(SRC.indexOf('data-more-body'), SRC.indexOf('id="bw-agree"'));
    for (const id of ['bw-notes', 'bw-photo', 'bw-profile-photo', 'bw-birthdate']) {
        assert.ok(body.includes(`id="${id}"`), `#${id} debe vivir dentro del bloque opcional`);
    }
    // Fuera del bloque (siempre visibles): lo esencial y lo requerido.
    for (const id of ['bw-name', 'bw-email', 'bw-id-photo', 'bw-vip-town', 'bw-vip-address']) {
        assert.ok(!body.includes(`id="${id}"`), `#${id} NO debe ir dentro del bloque opcional`);
    }
    // Nombre y correo se pintan ANTES del bloque.
    assert.ok(SRC.indexOf('id="bw-name"') < SRC.indexOf('data-more-toggle'), 'el nombre va antes del bloque opcional');
    assert.ok(SRC.indexOf('id="bw-email"') < SRC.indexOf('data-more-toggle'), 'el correo va antes del bloque opcional');
});

test('v73 fix B: fuera la caja de normas; aceptación compacta con enlaces', () => {
    assert.ok(!SRC.includes('bw-rules'), 'quedó la caja de normas (bw-rules)');
    assert.ok(!SRC.includes('houseRulesTitle'), 'quedaron claves de las normas en el widget');
    assert.ok(!SRC.includes('houseRules1'), 'quedó el texto de las normas en el widget');
    // La aceptación sigue presente y menciona términos, políticas y normas
    // del local, con el enlace a las normas (policies.html#r10).
    assert.ok(SRC.includes('id="bw-agree"'), 'falta la casilla de aceptación');
    assert.ok(SRC.includes('normas del local'), 'la aceptación ES debe mencionar las normas del local');
    assert.ok(SRC.includes('house rules'), 'la aceptación EN debe mencionar las house rules');
    assert.ok(SRC.includes('policies.html#r10'), 'falta el enlace a las normas del local');
    assert.ok(SRC.includes('terminos.html'), 'falta el enlace a los términos');
    assert.ok(SRC.includes('changeCancelNote'), 'falta la nota de cambios/cancelación');
    assert.ok(SRC.includes('mountTurnstile'), 'falta el montaje de Turnstile');
});

test('v73: las validaciones de siempre siguen en el flujo', () => {
    for (const key of ['toastName', 'toastEmail', 'toastAgree', 'toastVip', 'toastMinorDrink', 'toastIdRequired']) {
        assert.ok(SRC.includes(key), `falta la validación ${key}`);
    }
    assert.ok(SRC.includes('isAlcoholDrink(view.drink) && !view.drinkIdPhoto'), 'la exigencia de ID debe estar al confirmar');
    assert.ok(SRC.includes("if (!root.querySelector('#bw-agree').checked)"), 'la aceptación se exige al confirmar, como en el original');
});

test('v73: el payload de la cita sigue llevando TODOS los datos', () => {
    const call = SRC.slice(SRC.indexOf('createAppointment(state, {'));
    const payload = call.slice(0, call.indexOf('});'));
    for (const key of ['walkIn', 'barberId', 'services', 'date', 'time', 'notes', 'drink', 'drinkIdPhoto', 'accountBirthDate', 'referencePhoto', 'vipDetails']) {
        assert.ok(payload.includes(`${key}:`), `el payload ya no lleva ${key}`);
    }
});

test('v73 + v71: la bebida se cobra y el copy es de beneficio', () => {
    assert.ok(!SRC.includes('cortesía de la casa'), 'quedó «cortesía de la casa» en el widget');
    assert.ok(!SRC.includes('on the house'), 'quedó «on the house» en el widget');
    assert.ok(!SRC.includes('courtesy drink'), 'quedó «courtesy drink» en el widget');
    assert.ok(SRC.includes('Nuestros precios se actualizaron'), 'falta el copy ES de precios actualizados');
    assert.ok(SRC.includes('Our prices have been updated'), 'falta el copy EN de precios actualizados');
    // El resumen usa el total con bebida y se recalcula al cambiarla.
    assert.ok(SRC.includes('priceLabel(services, view.drink)'), 'el resumen no usa el total con bebida');
    assert.ok(SRC.includes('id="bw-sum-price"'), 'falta la celda viva del total');
    // Sin precios por bebida en el selector ni cargo «+ bebida».
    assert.ok(!/data-drink="[^"]*"[^>]*>[^<]*\$/.test(SRC), 'el selector no debe mostrar precios por bebida');
    assert.ok(!SRC.includes('+ bebida'), 'quedó un cargo «+ bebida»');
});
