// app-update.js — Autoactualización AVISADA de la app (ronda v96, 2026-12-22).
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
// todavía (primera visita) no hace nada; la recarga lleva guarda anti-bucle
// (una sola aplicación por toque y sello reciente en sessionStorage).
(function () {
    'use strict';
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.GabyAppUpdate) return;
    if (!('serviceWorker' in navigator)) return;

    var CHECK_MIN_INTERVAL_MS = 60 * 1000;
    var RELOAD_GUARD_MS = 30 * 1000;
    var GUARD_KEY = 'gaby-app-update-reloaded-at';

    var lastCheckAt = 0;
    var registration = null;
    var updateReady = false;
    var popupEl = null;
    var dismissed = false;
    var applying = false;
    var hadController = !!navigator.serviceWorker.controller;

    window.GabyAppUpdate = {
        version: 'v100',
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

    function applyUpdate() {
        if (applying) return;
        applying = true;
        try {
            var last = parseInt(sessionStorage.getItem(GUARD_KEY) || '0', 10);
            if (last && (now() - last) < RELOAD_GUARD_MS) return; // anti-bucle entre recargas
            sessionStorage.setItem(GUARD_KEY, String(now()));
        } catch (err) { /* sin sessionStorage la guarda en memoria (applying) sigue mandando */ }
        // El SW de GOAT ya se activa solo (skipWaiting); esto es por si una
        // versión futura dejara un worker esperando: se le pide que tome el
        // control y la recarga hace el resto («ahí le suba todo»).
        if (registration && registration.waiting && typeof registration.waiting.postMessage === 'function') {
            try { registration.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (err) { /* no bloquea la recarga */ }
        }
        window.location.reload();
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    resolveRegistration();
    checkForUpdate();
})();
