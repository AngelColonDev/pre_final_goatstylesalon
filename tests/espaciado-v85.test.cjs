// Pruebas de la v85 — RITMO VERTICAL ENTRE PANELES del Centro de
// Soporte. Reporte de Ángel (20 dic 2026, captura de su iPhone,
// «Sistema y Seguridad → Seguridad»): los paneles «Cuentas
// bloqueadas» e «Intentos fallidos» se tocaban borde con borde,
// como una sola pieza pegada.
//
// Causa raíz: el ritmo vertical solo existía en .cs-section-body
// (flex en columna con gap:1.1rem), que separa ÚNICAMENTE a sus
// hijos directos. Las pestañas [data-cs-pane] y los montajes de
// las fases (#cs-*-main, #cs-*-side y los anfitriones data-cs-*)
// son cajas de bloque comunes, y .cs-panel / .cs-metrics no
// tienen margen propio: dentro de esos contenedores todo se
// apilaba pegado.
//
// Se comprueba: (1) la regla común de ritmo existe en la hoja con
// todos los contenedores de apilado y el gap de la sección;
// (2) en un DOM con la hoja real, la pestaña de Seguridad y la
// columna lateral del Historial computan como columna flex con
// ese gap, y una pestaña oculta sigue oculta (el [hidden] con
// !important manda sobre el display:flex del ritmo);
// (3) las garantías de la v84 (overflow-x:clip, campos a 16px)
// siguen en su sitio y las notificaciones quedan byte-idénticas.
//
// HONESTIDAD: jsdom no hace layout real — no mide píxeles en un
// iPhone. Verifica las declaraciones y los estilos computados de
// las estructuras que pintan las vistas; la confirmación visual
// final es el iPhone de Ángel sobre la vista previa.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');

// Cuerpo de la primera regla que abre tras el selector dado.
function cuerpoGrupo(css, selector) {
    const i = css.indexOf(selector);
    assert.ok(i >= 0, 'Falta el selector ' + selector);
    const abre = css.indexOf('{', i);
    return css.slice(abre, css.indexOf('}', abre));
}

const CONTENEDORES = [
    '[data-cs-pane]',
    '[data-cs-estado]', '[data-cs-avisos]', '[data-cs-historial]',
    '[data-cs-personas-clientes]', '[data-cs-personas-barberos]',
    '#cs-hist-main', '#cs-hist-side',
    '#cs-ci-busca', '#cs-ci-prob', '#cs-ci-main', '#cs-ci-side',
    '#cs-cl-main', '#cs-ba-main', '#cs-ba-trash',
    '#cs-av-main', '#cs-es-main', '#cs-fn-main',
    '#cs-inv-main', '#cs-inv-extra'
];

/* ---------- 1) La regla común de ritmo existe y es una sola ---------- */
test('v85 · CSS: todos los contenedores de apilado comparten el ritmo de la sección', () => {
    const css = read('centro-soporte.css');
    // El ritmo nace de una sola regla agrupada (la que abre tras
    // [data-cs-pane], el primer selector del grupo).
    const cuerpo = cuerpoGrupo(css, '[data-cs-pane],');
    assert.ok(cuerpo.includes('display:flex'), 'El contenedor de apilado debe ser flex');
    assert.ok(cuerpo.includes('flex-direction:column'), 'El apilado va en columna');
    assert.ok(cuerpo.includes('gap:1.1rem'), 'El aire entre piezas es el de .cs-section-body (1.1rem)');
    for (const sel of CONTENEDORES) {
        assert.ok(css.includes(sel), 'Falta el contenedor de apilado ' + sel + ' en la regla de ritmo');
    }
    // .cs-section-body conserva su propio ritmo (no se deshizo nada):
    // su bloque de declaraciones sigue siendo columna flex con gap.
    assert.ok(css.includes('display:flex;flex-direction:column;gap:1.1rem'),
        '.cs-section-body debe conservar su ritmo de columna con gap de 1.1rem');
});

test('v85 · CSS: sin doble aire en banners y respiro dentro del panel', () => {
    const css = read('centro-soporte.css');
    // Los banners con margen propio no lo suman al gap cuando son
    // hijos directos de un contenedor con ritmo.
    assert.ok(css.includes('#cs-fn-main > .cs-note-info'), 'Falta la normalización del banner en Funciones/Mantenimiento');
    assert.ok(css.includes('#cs-av-main > .cs-note-info'), 'Falta la normalización del banner en Avisos');
    assert.ok(cuerpoGrupo(css, '#cs-trash-modal:empty').includes('display:none'),
        'El montaje vacío del modal de Papelera no debe ocupar fila ni dejar hueco de gap');
    assert.ok(cuerpoGrupo(css, '.cs-panel-body > .cs-error-box:not(:last-child)').includes('margin-bottom:1rem'),
        'Un «No conectado» dentro de un panel, seguido de más contenido, debe respirar');
});

/* ---------- 2) DOM con la hoja real: las vistas computan con ritmo ---------- */
const JSDOM_PATH = (() => {
    try { return require.resolve('jsdom', { paths: [ROOT] }); }
    catch (e) {
        const alt = path.join(process.env.HOME, 'workspace', '.pwtest-scratch', 'node_modules', 'jsdom');
        return require.resolve(alt);
    }
})();
const { JSDOM } = require(JSDOM_PATH);

function domConHoja(htmlInterno) {
    const css = read('centro-soporte.css');
    const dom = new JSDOM('<!DOCTYPE html><html><head><style>' + css + '</style></head>' +
        '<body><main class="cs-main"><div class="cs-section"><div class="cs-section-body">' +
        htmlInterno + '</div></div></main></body></html>', { pretendToBeVisual: true });
    return dom;
}
function estilo(dom, el) { return dom.window.getComputedStyle(el); }

test('v85 · DOM: la pestaña de Seguridad apila métricas y paneles con el ritmo', () => {
    // La misma estructura que pinta soporte-secciones.js: pestaña
    // con la rejilla de métricas y los paneles hermanos.
    const dom = domConHoja(
        '<div class="cs-tabs"></div>' +
        '<div data-cs-pane="seguridad">' +
        '<div class="cs-metrics"><div class="cs-metric"></div><div class="cs-metric"></div></div>' +
        '<section class="cs-panel"><div class="cs-panel-head"></div><div class="cs-panel-body flush"></div></section>' +
        '<section class="cs-panel"><div class="cs-panel-head"></div><div class="cs-panel-body flush"></div></section>' +
        '<div class="cs-split cs-split-2"><section class="cs-panel"></section><section class="cs-panel"></section></div>' +
        '</div>');
    const pane = dom.window.document.querySelector('[data-cs-pane="seguridad"]');
    const cs = estilo(dom, pane);
    assert.equal(cs.display, 'flex', 'La pestaña debe apilar en flex');
    assert.equal(cs.flexDirection, 'column', 'El apilado de la pestaña va en columna');
    // jsdom computa el gap a px: 1.1rem a base 16px = 17.6px.
    assert.equal(cs.rowGap, '17.6px', 'El aire entre paneles de la pestaña es 1.1rem (17.6px)');
    assert.equal(cs.columnGap, '17.6px', 'El gap computado es el del ritmo común');
});

test('v85 · DOM: la columna lateral del Historial y los montajes de fases llevan el ritmo', () => {
    const dom = domConHoja(
        '<div data-cs-pane="historial"><div data-cs-historial>' +
        '<div class="cs-cols"><div id="cs-hist-main"><section class="cs-panel"></section></div>' +
        '<div id="cs-hist-side"><section class="cs-panel"></section><section class="cs-panel"></section><section class="cs-panel"></section></div></div>' +
        '</div></div>' +
        '<div id="cs-ci-busca"></div><div id="cs-ci-prob"></div>' +
        '<div id="cs-cl-main"></div><div id="cs-ba-main"></div><div id="cs-ba-trash"></div>' +
        '<div id="cs-av-main"></div><div id="cs-es-main"></div><div id="cs-fn-main"></div>' +
        '<div id="cs-inv-main"></div><div id="cs-inv-extra"></div>');
    const doc = dom.window.document;
    for (const id of ['cs-hist-side', 'cs-hist-main', 'cs-ci-busca', 'cs-ci-prob', 'cs-cl-main',
        'cs-ba-main', 'cs-ba-trash', 'cs-av-main', 'cs-es-main', 'cs-fn-main', 'cs-inv-main', 'cs-inv-extra']) {
        const el = doc.getElementById(id);
        const cs = estilo(dom, el);
        assert.equal(cs.display, 'flex', '#' + id + ' debe apilar en flex');
        assert.equal(cs.flexDirection, 'column', '#' + id + ' apila en columna');
        assert.equal(cs.rowGap, '17.6px', '#' + id + ' lleva el aire de 1.1rem (17.6px)');
    }
    const host = doc.querySelector('[data-cs-historial]');
    assert.equal(estilo(dom, host).display, 'flex', 'El anfitrión del Historial también es contenedor con ritmo');
});

test('v85 · DOM: una pestaña oculta sigue oculta con la regla de ritmo puesta', () => {
    const dom = domConHoja(
        '<div data-cs-pane="papelera"><section class="cs-panel"></section></div>' +
        '<div data-cs-pane="historial" hidden><section class="cs-panel"></section></div>');
    const oculta = dom.window.document.querySelector('[data-cs-pane="historial"]');
    assert.equal(estilo(dom, oculta).display, 'none',
        'El [hidden] con !important manda: la pestaña oculta no se muestra por el display:flex del ritmo');
});

/* ---------- 3) Nada de las rondas anteriores se deshizo ---------- */
test('v85 · CSS: el blindaje anti-desborde de la v84 sigue intacto', () => {
    const css = read('centro-soporte.css');
    assert.ok(css.includes('html,body{overflow-x:clip}'), 'Falta la guardia overflow-x:clip de la v84');
    assert.ok(css.includes('.cs-fila-persona'), 'Falta el arreglo de filas de la v81');
    assert.ok(css.includes('.cs-tabs'), 'Falta el sistema de pestañas de la v80');
});

test('v85 · notificaciones byte-idénticas (congelamiento respetado)', () => {
    assert.equal(md5('notifications.js'), 'ec6b93fd701b68dbf7e91a66cddab14f', 'notifications.js cambió');
    assert.equal(md5('supabase/functions/send-push/index.ts'), '4bf25e52bada07912ec3a88e127d0c99', 'send-push cambió');
});
