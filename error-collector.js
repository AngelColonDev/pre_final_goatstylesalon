/* ============================================================================
   GOAT Style Salón — Recolector de errores del cliente (Centro de Soporte,
   Fase 7). Captura los errores de JavaScript de la página (window.onerror
   y promesas rechazadas sin manejar) y los guarda en la tabla error_logs
   — la misma que lee la sección Errores del Centro — para que un fallo
   deje de depender de que el cliente lo reporte.

   Seguridad ante todo:
   - NUNCA lanza: todo va envuelto en try/catch. Si algo falla aquí dentro,
     la página sigue como si el recolector no existiera.
   - Si la tabla no existe, si no hay sesión o si la política de la base de
     datos rechaza la inserción, degrada en silencio (cuenta el fallo en
     memoria y no reintenta en bucle: máximo 5 envíos por página).
   - No guarda datos personales: mensaje, pila (recortada), página y, si el
     panel lo puso, el correo del usuario en sesión (window.GOAT_ERROR_USER).
   - Anti-bucle: ignora los errores que vengan del propio recolector y
     agrupa repetidos idénticos dentro de 10 segundos.

   Uso: <script src="error-collector.js"></script> después de
   supabase-config.js / supabase-sync.js (necesita window.GabyCloud).
   Hoy se incluye en centro-soporte.html; incluirlo en el resto de páginas
   es la misma línea (ver INFORME-FRONTEND-FASES-2-10-2026-12-20.md).
   ========================================================================== */
(function () {
    'use strict';
    if (typeof window === 'undefined') return;
    if (window.GOATErrorCollector) return; // una sola vez por página

    var MAX_ENVIOS = 5;
    var estado = {
        instalado: true,
        enviados: 0,
        fallidos: 0,
        degradado: false,
        ultimoError: null,
        /* v89: el núcleo del Centro (soporte-core.js) reenvía por aquí los
           fallos de dibujo que ÉL atrapa en openSection — esos nunca
           llegan a window.onerror porque ya fueron capturados, y por eso
           antes el recolector «no detectaba» las secciones rotas. */
        capture: function (mensaje, stack) { capturar(mensaje, stack); }
    };
    var vistos = {}; // firma -> timestamp (anti-repetición)

    function firma(mensaje, pagina) {
        return String(mensaje || '').slice(0, 120) + '|' + String(pagina || '');
    }
    function debeEnviar(mensaje, pagina) {
        if (estado.degradado || estado.enviados + estado.fallidos >= MAX_ENVIOS) return false;
        var f = firma(mensaje, pagina);
        var ahora = Date.now();
        if (vistos[f] && ahora - vistos[f] < 10000) return false;
        vistos[f] = ahora;
        return true;
    }

    async function enviar(mensaje, stack) {
        try {
            if (!window.GabyCloud || typeof window.GabyCloud.getClient !== 'function') {
                estado.fallidos++;
                return;
            }
            var c = await window.GabyCloud.getClient();
            if (!c || typeof c.from !== 'function') { estado.fallidos++; return; }
            var usuario = '';
            try { usuario = String(window.GOAT_ERROR_USER || ''); } catch (_) {}
            var fila = {
                mensaje: String(mensaje || 'Error sin mensaje').slice(0, 500),
                stack: String(stack || '').slice(0, 2000),
                pagina: String(window.location ? window.location.pathname : '').slice(0, 200),
                usuario: usuario.slice(0, 200),
                resuelto: false
            };
            var res = await c.from('error_logs').insert(fila);
            if (res && res.error) {
                // Tabla inexistente, sin permiso o sin sesión: degradar en
                // silencio. No se reintenta: el recolector se apaga solo.
                estado.fallidos++;
                estado.degradado = true;
                estado.ultimoError = String(res.error.message || res.error);
                return;
            }
            estado.enviados++;
        } catch (e) {
            estado.fallidos++;
            estado.degradado = true;
            try { estado.ultimoError = String(e && e.message || e); } catch (_) {}
        }
    }

    function capturar(mensaje, stack) {
        try {
            if (String(mensaje || '').indexOf('error-collector') !== -1) return;
            if (!debeEnviar(mensaje, window.location ? window.location.pathname : '')) return;
            enviar(mensaje, stack);
        } catch (_) { /* el recolector jamás rompe la página */ }
    }

    try {
        window.addEventListener('error', function (ev) {
            try {
                if (ev && ev.filename && String(ev.filename).indexOf('error-collector') !== -1) return;
                var msg = (ev && ev.message) || 'Error de script';
                var stack = '';
                if (ev && ev.error && ev.error.stack) stack = ev.error.stack;
                else if (ev && ev.filename) stack = ev.filename + ':' + (ev.lineno || '') + ':' + (ev.colno || '');
                capturar(msg, stack);
            } catch (_) {}
        });
        window.addEventListener('unhandledrejection', function (ev) {
            try {
                var razon = ev ? ev.reason : null;
                var msg = 'Promesa rechazada sin manejar: ' + (razon && razon.message ? razon.message : String(razon || ''));
                capturar(msg, razon && razon.stack ? razon.stack : '');
            } catch (_) {}
        });
    } catch (_) {}

    window.GOATErrorCollector = estado;
})();
