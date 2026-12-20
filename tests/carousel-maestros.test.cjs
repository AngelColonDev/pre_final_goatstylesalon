// Pruebas de la ronda v76 (2026-12-20) — sección «Nuestros Maestros» de la
// portada y título «La Experiencia GOAT STYLE SALÓN».
//
// Orden de Ángel: los maestros deben estar ROTANDO, pero si el cliente los
// toca deben PARAR y poder moverlos con el dedo, con una señal obvia y
// profesional de que se pueden mover (flechas). Antes: escritorio giraba
// con una animación CSS continua sin flechas y en celular la rotación
// reanudaba sola a los pocos segundos de tocarlo.
// Ahora: una sola fila desplazable en todos los tamaños; rota sola tarjeta
// a tarjeta; al tocarla, deslizarla o usar las flechas se detiene y NO
// reanuda; flechas laterales visibles en móvil y escritorio; sin rotación
// con «reducir movimiento».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('maestros: fuente — flechas, controlador que se detiene al tocar y título con SALÓN', () => {
    const html = read('index.html');
    assert.match(html, /id="barbers-prev"/, 'Existe la flecha anterior');
    assert.match(html, /id="barbers-next"/, 'Existe la flecha siguiente');
    assert.match(html, /class="barbers-arrow prev"/, 'Las flechas llevan su clase visible');
    assert.ok(!html.includes('barbers-scroll'), 'Fuera la animación CSS continua de antes');
    assert.match(html, /barbersCarousel/, 'Existe el controlador del carrusel');
    assert.match(html, /userStopped = true/, 'Al tocarlo la rotación se detiene de forma permanente');
    assert.match(html, /prefers-reduced-motion: reduce/, 'Se respeta «reducir movimiento»');
    assert.match(html, /La Experiencia<\/span> <span class="text-gold">GOAT STYLE SALÓN<\/span>/, 'La sección se titula «La Experiencia GOAT STYLE SALÓN»');
    assert.ok(!html.includes('GOAT STYLE SALON'), 'Sin «SALON» sin tilde en la portada');
    assert.ok(!html.includes('Goat Style Salon'), 'Sin «Salon» sin tilde en la portada');
});

// ---------------------------------------------------------------------------
// DOM (jsdom): la portada real pinta las tarjetas una sola vez y las
// flechas están presentes y responden. jsdom no tiene layout real (sin
// anchos ni scroll medibles): el desplazamiento en píxeles se verifica en
// el iPhone de Ángel sobre la vista previa, no aquí.
// ---------------------------------------------------------------------------
let JSDOM = null, requestInterceptor = null;
try {
    ({ JSDOM, requestInterceptor } = require('jsdom'));
} catch (_) {
    try {
        ({ JSDOM, requestInterceptor } = require('/home/hatch/workspace/.pwtest-scratch/node_modules/jsdom'));
    } catch (_) { /* sin jsdom: la prueba DOM se salta */ }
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

test('portada (DOM): tarjetas una sola vez y flechas presentes junto al carrusel', { skip: domSkip, timeout: 90000 }, async () => {
    const dom = new JSDOM(read('index.html'), {
        url: `${BASE}/index.html`,
        runScripts: 'dangerously',
        resources: { interceptors: [makeInterceptor()] },
        pretendToBeVisual: true,
        beforeParse(window) {
            window.Element.prototype.scrollIntoView = function () {};
            window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
            window.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe() { this.cb([{ isIntersecting: true }]); } unobserve() {} disconnect() {} };
        }
    });
    const { document } = dom.window;
    try {
        const track = await until(() => {
            const t = document.getElementById('barbers-marquee-track');
            return t && t.querySelectorAll('.barber-card').length ? t : null;
        });
        assert.ok(track, 'El carrusel pinta las tarjetas de los barberos');
        const total = dom.window.GabyData.getState().barbers.length;
        assert.equal(track.querySelectorAll('.barber-card').length, total, 'Cada barbero sale una sola vez (sin copias del giro continuo)');
        assert.equal(track.querySelectorAll('[aria-hidden="true"]').length, 0, 'Sin tarjetas duplicadas ocultas');
        const prev = document.getElementById('barbers-prev');
        const next = document.getElementById('barbers-next');
        assert.ok(prev && next, 'Las dos flechas están en el DOM');
        assert.match(prev.getAttribute('aria-label'), /anteriores/, 'La flecha anterior tiene su etiqueta');
        assert.match(next.getAttribute('aria-label'), /siguientes/, 'La flecha siguiente tiene su etiqueta');
        assert.ok(prev.closest('.barbers-carousel') && next.closest('.barbers-carousel'), 'Las flechas viven junto al carrusel');
        // Las flechas responden al clic sin romper nada.
        next.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
        prev.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    } finally { dom.window.close(); }
});
