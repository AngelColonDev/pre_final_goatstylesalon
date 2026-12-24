// app-update.js — Autoactualización AVISADA de la app (ronda v96, 2026-12-22).
// v102 (2026-12-23): el toque de «Actualizar» SÍ aplica en Android — ver el
// comentario de applyUpdate() y el INFORME-POPUP-ANDROID-2026-12-23.
//
// Problema (dueño, día de apertura): quien tiene la app instalada (PWA) se
// quedaba con la versión vieja y había que decirle que borrara y reinstalara
// la app en cada publicación. El service worker ya trae skipWaiting() +
// clients.claim(), pero la PÁGINA nunca pedía buscar la actualización ni
// avisaba cuando estaba lista: una app abierta no navega, así que podía
// quedarse en la versión vieja para siempre.
//
// Modelo aprobado por el dueño: el POPUP es la única vía de aplicación.
// Cuando una versión nueva está lista, sale un aviso claro (oscuro/dorado):
// «Hay una versión nueva de la app» + botón «Actualizar». NADA se recarga
// sin el toque del usuario: ni a mitad de una reserva ni con un formulario
// abierto. Al tocar «Actualizar» se aplica y se recarga una sola vez.
//
// Cómo detecta la versión nueva:
// - Al cargar y cada vez que la app vuelve al frente (visibilitychange a
//   visible) pide registration.update(), con freno de 1 vez por minuto.
// - La versión está «lista» si: hay un worker esperando (registration.waiting)
//   con controlador actual, un worker instalando llega a 'installed' habiendo
//   controlador, o salta controllerchange habiendo ya controlador al cargar
//   (el salto de la PRIMERA instalación no cuenta: no es actualización).
// - Si el usuario descarta el aviso («Ahora no»), puede reaparecer cuando la
//   app vuelva al frente la próxima vez; no se repite por minutos.
//
// Guardas: sin soporte de serviceWorker el módulo no hace nada; sin registro
// todavía (primera visita) no hace nada; la aplicación lleva pestillo en
// memoria (una sola aplicación por toque). Desde la v102 NO hay guarda de
// sessionStorage en el camino del toque: se tragaba los reintentos del
// usuario en silencio (auditoría Android 2026-12-23).
(function () {
    'use strict';
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.GabyAppUpdate) return;
    if (!('serviceWorker' in navigator)) return;

    var CHECK_MIN_INTERVAL_MS = 60 * 1000;
    var APPLY_ESCAPE_MS = 4 * 1000;

    var lastCheckAt = 0;
    var registration = null;
    var updateReady = false;
    var popupEl = null;
    var dismissed = false;
    var applying = false;
    var hadController = !!navigator.serviceWorker.controller;

    window.GabyAppUpdate = {
        version: 'v105',
        checkNow: checkForUpdate,
        isUpdateReady: function () { return updateReady; },
        isPopupShown: function () { return !!popupEl; }
    };

    function now() { return Date.now(); }

    function resolveRegistration() {
        if (registration) return Promise.resolve(registration);
        var svc = navigator.serviceWorker;
        var first = (typeof svc.getRegistration === 'function')
            ? svc.getRegistration()
            : Promise.resolve(undefined);
        return Promise.resolve(first).then(function (reg) {
            if (reg) return attach(reg);
            if (svc.ready) return svc.ready.then(attach);
            return null;
        }).catch(function () { return null; });

        function attach(reg) {
            if (!reg) return null;
            if (registration !== reg) {
                registration = reg;
                watchRegistration(reg);
            }
            return registration;
        }
    }

    function watchRegistration(reg) {
        if (reg.waiting && navigator.serviceWorker.controller) onUpdateReady();
        if (typeof reg.addEventListener !== 'function') return;
        reg.addEventListener('updatefound', function () {
            var worker = reg.installing;
            if (!worker || typeof worker.addEventListener !== 'function') return;
            worker.addEventListener('statechange', function () {
                if (worker.state === 'installed' && navigator.serviceWorker.controller) onUpdateReady();
            });
        });
    }

    function checkForUpdate() {
        var t = now();
        if (t - lastCheckAt < CHECK_MIN_INTERVAL_MS) return;
        lastCheckAt = t;
        resolveRegistration().then(function (reg) {
            if (reg && typeof reg.update === 'function') {
                try {
                    var p = reg.update();
                    if (p && typeof p.catch === 'function') p.catch(function () { /* sin red: se reintenta al volver al frente */ });
                } catch (err) { /* el chequeo nunca rompe la página */ }
            }
        });
    }

    function onUpdateReady() {
        updateReady = true;
        if (!dismissed) showPopup();
    }

    function onControllerChange() {
        // La primera instalación también reclama la página: eso NO es una
        // actualización y no debe enseñar el aviso.
        if (!hadController) { hadController = true; return; }
        onUpdateReady();
    }

    function onVisibilityChange() {
        var state = document.visibilityState;
        if (state === 'hidden') {
            // Al esconderse se levanta el descarte: si la actualización sigue
            // pendiente, el aviso puede volver cuando la app regrese al frente.
            dismissed = false;
            return;
        }
        if (typeof state === 'string' && state !== 'visible') return;
        checkForUpdate();
        if (updateReady && !dismissed) showPopup();
    }

    function injectStyles() {
        if (document.getElementById && document.getElementById('gaby-update-styles')) return;
        var style = document.createElement('style');
        style.id = 'gaby-update-styles';
        style.textContent =
            '.gau-popup{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;width:min(430px,calc(100vw - 24px));' +
            'background:#0b0b0b;color:#f5efe0;border:1px solid #d4af37;border-radius:14px;box-shadow:0 14px 44px rgba(0,0,0,.6);' +
            'padding:14px 16px;display:flex;align-items:center;gap:12px;z-index:99990;font-family:inherit;box-sizing:border-box}' +
            '.gau-text{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}' +
            '.gau-title{font-size:15px;font-weight:700;color:#fff}' +
            '.gau-sub{font-size:12.5px;color:#cfc7ae}' +
            '.gau-actions{display:flex;gap:8px;flex-shrink:0}' +
            '.gau-btn{border-radius:10px;padding:10px 14px;font-size:14px;font-weight:600;cursor:pointer;border:1px solid transparent}' +
            '.gau-btn-primary{background:#d4af37;color:#141414}' +
            '.gau-btn-ghost{background:transparent;color:#d8d2c0;border-color:#4a463c}' +
            '@media (max-width:768px){.gau-popup{bottom:74px;flex-wrap:wrap}.gau-actions{width:100%}.gau-btn{flex:1}}';
        (document.head || document.body).appendChild(style);
    }

    function showPopup() {
        if (popupEl) return;
        injectStyles();
        var popup = document.createElement('div');
        popup.className = 'gau-popup';
        popup.setAttribute('role', 'alertdialog');
        popup.setAttribute('aria-live', 'polite');
        popup.setAttribute('aria-label', 'Actualización disponible');

        var text = document.createElement('div');
        text.className = 'gau-text';
        var title = document.createElement('strong');
        title.className = 'gau-title';
        title.textContent = 'Hay una versión nueva de la app';
        var sub = document.createElement('span');
        sub.className = 'gau-sub';
        sub.textContent = 'Actualiza para ver lo último de GOAT Style Salón.';
        text.appendChild(title);
        text.appendChild(sub);

        var actions = document.createElement('div');
        actions.className = 'gau-actions';
        var updateBtn = document.createElement('button');
        updateBtn.type = 'button';
        updateBtn.className = 'gau-btn gau-btn-primary';
        updateBtn.textContent = 'Actualizar';
        updateBtn.addEventListener('click', applyUpdate);
        var dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'gau-btn gau-btn-ghost';
        dismissBtn.textContent = 'Ahora no';
        dismissBtn.addEventListener('click', function () {
            dismissed = true;
            hidePopup();
        });
        actions.appendChild(updateBtn);
        actions.appendChild(dismissBtn);

        popup.appendChild(text);
        popup.appendChild(actions);
        document.body.appendChild(popup);
        popupEl = popup;
    }

    function hidePopup() {
        if (popupEl) {
            if (typeof popupEl.remove === 'function') popupEl.remove();
            popupEl = null;
        }
    }

    function setApplyBusy() {
        // Feedback inmediato: el usuario VE que el toque se registró.
        if (!popupEl) return;
        var btn = popupEl.querySelector('.gau-btn-primary');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Actualizando…';
        }
        var ghost = popupEl.querySelector('.gau-btn-ghost');
        if (ghost) ghost.disabled = true;
    }

    function applyUpdate() {
        if (applying) return;
        applying = true;
        setApplyBusy();
        // Sin guarda de sessionStorage: el pestillo `applying` y la bandera
        // `reloaded` impiden la doble recarga dentro de este toque, y un
        // bucle entre recargas no puede girar solo porque cada ciclo exige
        // un toque humano nuevo. Ningún toque vuelve a tragarse en silencio.
        var reloaded = false;
        function reloadOnce() {
            if (reloaded) return;
            reloaded = true;
            window.location.reload();
        }
        // Vía de escape: si el SW nuevo no toma el control en APPLY_ESCAPE_MS,
        // se recarga igual una vez. La recarga la pidió el usuario con su
        // toque (nunca es automática): lo que se elimina es el toque muerto.
        var escapeTimer = setTimeout(reloadOnce, APPLY_ESCAPE_MS);
        function onApplyControllerChange() {
            clearTimeout(escapeTimer);
            navigator.serviceWorker.removeEventListener('controllerchange', onApplyControllerChange);
            reloadOnce();
        }
        navigator.serviceWorker.addEventListener('controllerchange', onApplyControllerChange);
        // El registro se re-resuelve AL TOCAR (no la foto de cuando cargó la
        // página) y se mira waiting E installing.
        resolveRegistration().then(function (reg) {
            if (!reg) { reloadOnce(); return; }
            if (reg.waiting && typeof reg.waiting.postMessage === 'function') {
                try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (err) { /* el escape cubre */ }
            } else if (!reg.installing && typeof reg.update === 'function') {
                // Ni esperando ni instalando: la detección pudo quedarse con
                // el sw.js de la caché HTTP. Se fuerza una búsqueda fresca;
                // si aparece un worker, su controllerchange recarga; si no,
                // manda la vía de escape.
                try {
                    var p = reg.update();
                    if (p && typeof p.catch === 'function') p.catch(function () { /* sin red: manda el escape */ });
                } catch (err) { /* manda el escape */ }
            }
            // Con installing: su activación (skipWaiting + claim del propio
            // sw.js) dispara controllerchange; el escape cubre el resto.
        });
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    resolveRegistration();
    checkForUpdate();
})();
