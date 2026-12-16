(function () {
    // =========================================================================
    // GabyNotifications: centro de avisos, recordatorios y push (Firebase).
    // - Sin Firebase ni Supabase configurados, todo funciona en este navegador:
    //   los avisos se guardan en los datos locales y la campana los muestra.
    // - Con Supabase: los avisos se sincronizan (supabase-sync.js); el cliente
    //   lee los suyos por su código de cita (RPC my_notifications).
    // - Con Firebase: push con la página cerrada (FCM) y notificaciones del
    //   navegador. La clave del servidor de FCM NUNCA va en este código.
    // - Los recordatorios se generan con un barrido al abrir la página y cada
    //   15 minutos mientras esté abierta: UN solo recordatorio al cliente,
    //   3 horas antes de su cita. Con la página cerrada los genera la
    //   Edge Function supabase/functions/send-push (ver docs/supabase-setup.md).
    // =========================================================================
    const MY_KEY = 'gs_my_appointments';
    const TOKEN_KEY = 'gs_push_token_id';
    const FIREBASE_APP = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js';
    const FIREBASE_MSG = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js';
    const SWEEP_MINUTES = 15;
    const LOGO = 'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1783972135/b3a13ac1-cac2-4367-9c0d-5946397d4ff9-removebg-preview_xhkncw.png';

    const SCRIPT_BASE = (() => {
        try {
            const src = document.currentScript && document.currentScript.src;
            if (src) return src.slice(0, src.lastIndexOf('/') + 1);
        } catch (_) { /* sin currentScript: rutas relativas */ }
        return '';
    })();

    function lang() {
        try { return window.GabyData.getState().settings.defaultLanguage === 'en' ? 'en' : 'es'; } catch (_) { return 'es'; }
    }

    // Preferencias del cliente (settings-notifications.html). Por defecto todo activo, push apagado.
    function prefs() {
        try {
            const p = window.GabyData.getState().settings.notifications || {};
            return {
                reminders: p.reminders !== false,
                bookings: p.bookings !== false,
                cancellations: p.cancellations !== false,
                messages: p.messages !== false,
                push: p.push === true
            };
        } catch (_) {
            return { reminders: true, bookings: true, cancellations: true, messages: true, push: false };
        }
    }

    // Preferencias del servidor (PR #17, D): state.notificationPreferences, que
    // supabase-sync.js trae por RPC (cliente, por código de cita) o por sync
    // (personal). Sin fila, todo activo. La preferencia local (settings.notifications)
    // y la del servidor se suman: basta que una de las dos apague un aviso para
    // que no se cree.
    function serverClientPref(code) {
        try { return (window.GabyData.getState().notificationPreferences || []).find(p => p.appointmentCode === code) || null; } catch (_) { return null; }
    }

    function serverBarberPref(barberId) {
        try { return (window.GabyData.getState().notificationPreferences || []).find(p => p.barberId === barberId) || null; } catch (_) { return null; }
    }

    // ¿Quiere el cliente este aviso? Local + servidor. Los recordatorios usan el
    // interruptor de recordatorios; los mensajes manuales, el de mensajes; la
    // cancelación, el de cancelaciones; el resto de avisos de la cita, el de reservas.
    function clientWantsNotice(code, type) {
        const p = prefs();
        if (type === 'recordatorio-3h' || type === 'recordatorio-24h' || type === 'recordatorio-1h') { if (!p.reminders) return false; }
        else if (type === 'manual' || type === 'mensaje') { if (!p.messages) return false; }
        else if (type === 'cancelada') { if (!p.cancellations) return false; }
        else if (!p.bookings) return false;
        const s = serverClientPref(code);
        if (!s) return true;
        if (s.bookingAlerts === false) return false;
        if ((type === 'recordatorio-3h' || type === 'recordatorio-24h' || type === 'recordatorio-1h') && s.reminders === false) return false;
        if ((type === 'manual' || type === 'mensaje') && s.messages === false) return false;
        return true;
    }

    // Recordatorio de 1 h al barbero: solo lo apaga su interruptor de recordatorios.
    function barberWantsReminder() {
        const id = myBarberId();
        if (!id) return true;
        const s = serverBarberPref(id);
        return !s || s.reminders !== false;
    }

    // Códigos de las citas reservadas desde este navegador (sin cuenta).
    // Incluye el historial local (gs_my_appointments_history): cuando una
    // cita se cancela o se completa sale de la lista activa, pero SUS avisos
    // (incluido el de la propia cancelación) siguen siendo del cliente y
    // deben verse. Sin esto, la campana marcaba los avisos y al entrar la
    // lista salía vacía (verificado 2026-12-15: 5 avisos de una cita
    // cancelada no se mostraban en ningún sitio).
    function myCodes() {
        const codes = new Set();
        [MY_KEY, 'gs_my_appointments_history'].forEach(key => {
            try {
                const list = JSON.parse(localStorage.getItem(key) || '[]');
                if (Array.isArray(list)) list.forEach(item => { if (item && item.code) codes.add(item.code); });
            } catch (_) { /* almacenamiento bloqueado */ }
        });
        return [...codes];
    }

    // Cuenta automática recordada en este dispositivo (gs_my_account): con
    // ella, los avisos dirigidos a SU ficha (clientId) también son «suyos»,
    // aunque el código de la cita no esté guardado en este aparato.
    function myAccountInfo() {
        try {
            if (window.GabyBooking && typeof window.GabyBooking.myAccount === 'function') {
                const account = window.GabyBooking.myAccount();
                if (account) return account;
            }
        } catch (_) { /* sigue con la lectura directa */ }
        // booking-engine.js no está en todas las páginas (p. ej. esta, la de
        // notificaciones): sin él, la cuenta se lee directo de gs_my_account,
        // con el mismo formato que guarda el motor de reservas. Sin esta
        // lectura, los avisos dirigidos a la cuenta del cliente no se veían
        // en su propia página de notificaciones (v61, 2026-12-16).
        try {
            const parsed = JSON.parse(localStorage.getItem('gs_my_account') || 'null');
            if (!parsed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(parsed.email || ''))) return null;
            return {
                name: String(parsed.name || ''),
                email: String(parsed.email || '').trim().toLowerCase(),
                clientId: parsed.clientId || parsed.client_id || null
            };
        } catch (_) { return null; }
    }

    function isStaff() {
        try { return Boolean(window.GabyCloud && window.GabyCloud.staffRole); } catch (_) { return false; }
    }

    function myBarberId() {
        try { return (window.GabyCloud && window.GabyCloud.staffRole && window.GabyCloud.staffRole.barber_id) || null; } catch (_) { return null; }
    }

    function allNotifications() {
        try { return window.GabyData.getState().notifications || []; } catch (_) { return []; }
    }


    // Registro local de avisos leídos en ESTE dispositivo (localStorage).
    // Hace falta porque el servidor no puede guardar el «leído» de los avisos
    // generales (audiencia 'app': la fila es la misma para todo el mundo y la
    // RPC mark_my_notifications_read solo marca avisos de cliente con código
    // de cita), y en cada apertura la lista se reemplaza con la del servidor:
    // sin este registro, lo marcado volvía como no leído al salir y regresar.
    const READ_KEY = 'gs_read_notices';
    function loadReadMap() {
        try {
            const raw = JSON.parse(localStorage.getItem(READ_KEY) || '{}');
            return raw && typeof raw === 'object' ? raw : {};
        } catch (_) { return {}; }
    }
    function rememberRead(ids) {
        if (!ids || !ids.length) return;
        try {
            const map = loadReadMap();
            const now = new Date().toISOString();
            ids.forEach(id => { if (id) map[id] = now; });
            // Tope: se conservan los 500 leídos más recientes.
            const entries = Object.entries(map).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
            const trimmed = entries.length > 500 ? Object.fromEntries(entries.slice(-500)) : map;
            localStorage.setItem(READ_KEY, JSON.stringify(trimmed));
        } catch (_) { /* almacenamiento bloqueado: el leído dura la sesión */ }
    }
    function withLocalReads(list) {
        const map = loadReadMap();
        if (!Object.keys(map).length) return list;
        return list.map(n => (!n.readAt && map[n.id]) ? { ...n, readAt: map[n.id] } : n);
    }

    // Avisos que puede ver quien está usando este navegador.
    function visibleNotifications() {
        const list = withLocalReads(allNotifications());
        if (isStaff()) {
            const mine = myBarberId();
            // Destinatario estricto (dueño, 2026-12-08): solo los avisos de
            // ESTE barbero y los generales del personal (sin barbero). Antes
            // el admin veía también los dirigidos a otros barberos.
            return list.filter(n => n.audience === 'staff' && (!n.barberId || n.barberId === mine));
        }
        const codes = myCodes();
        const account = myAccountInfo();
        // De cliente solo se ve: lo general ('app'), lo de los códigos de SUS
        // citas y lo dirigido a SU cuenta (su ficha). Nada de otros clientes.
        const isMine = n => n.audience === 'client' && (
            (n.appointmentCode && codes.includes(n.appointmentCode))
            || (account && account.clientId && n.clientId && n.clientId === account.clientId)
        );
        if (!codes.length && !(account && account.clientId)) return list.filter(n => n.audience === 'app' || isMine(n));
        return list.filter(n => n.audience === 'app' || isMine(n));
    }

    function unreadCount() {
        return visibleNotifications().filter(n => !n.readAt).length;
    }

    function updateBell() {
        const count = unreadCount();
        document.querySelectorAll('[data-bell-badge]').forEach(badge => {
            badge.textContent = count > 99 ? '99+' : String(count);
            badge.hidden = count === 0;
            badge.classList.toggle('show', count > 0);
        });
    }

    function markRead(id) {
        if (!id) return;
        rememberRead([id]);
        const item = allNotifications().find(n => n.id === id);
        window.GabyData.updateState(state => {
            const target = (state.notifications || []).find(n => n.id === id);
            if (target && !target.readAt) target.readAt = new Date().toISOString();
        });
        updateBell();
        // Guardar el cambio en la base de datos (RPC mark_my_notifications_read:
        // el UPDATE directo no funciona para el visitante bajo RLS). Si no hay
        // conexión, el aviso queda marcado solo en este navegador.
        try {
            if (item && item.appointmentCode && window.GabyCloud && typeof window.GabyCloud.markNotificationsRead === 'function') {
                window.GabyCloud.markNotificationsRead([id], [item.appointmentCode]);
            }
            // Avisos dirigidos a su cuenta: se marcan por la cuenta (la RPC
            // solo toca los de su ficha o de sus citas; los demás se ignoran).
            const account = myAccountInfo();
            if (item && item.audience === 'client' && account && account.email && window.GabyCloud && typeof window.GabyCloud.markAccountNotificationsRead === 'function') {
                window.GabyCloud.markAccountNotificationsRead([id], account.email);
            }
            // Avisos del personal: el leído es POR BARBERO y vive en la base de
            // datos (notification_reads). Sin esto, el panel volvía a mostrar
            // el aviso como no leído al recargar (el readBy local no se sube).
            if (item && item.audience === 'staff' && window.GabyCloud && typeof window.GabyCloud.markStaffNotificationsRead === 'function') {
                window.GabyCloud.markStaffNotificationsRead([id]);
            }
        } catch (_) { /* el aviso ya está marcado en este navegador */ }
    }

    function markAllRead() {
        const visible = visibleNotifications();
        const ids = new Set(visible.map(n => n.id));
        if (!ids.size) return;
        rememberRead([...ids]);
        const codes = [...new Set(visible.map(n => n.appointmentCode).filter(Boolean))];
        window.GabyData.updateState(state => {
            (state.notifications || []).forEach(n => { if (ids.has(n.id) && !n.readAt) n.readAt = new Date().toISOString(); });
        });
        updateBell();
        try {
            if (codes.length && window.GabyCloud && typeof window.GabyCloud.markNotificationsRead === 'function') {
                window.GabyCloud.markNotificationsRead([...ids], codes);
            }
            const account = myAccountInfo();
            const clientIds = visible.filter(n => n.audience === 'client').map(n => n.id);
            if (clientIds.length && account && account.email && window.GabyCloud && typeof window.GabyCloud.markAccountNotificationsRead === 'function') {
                window.GabyCloud.markAccountNotificationsRead(clientIds, account.email);
            }
            const staffIds = visible.filter(n => n.audience === 'staff').map(n => n.id);
            if (staffIds.length && window.GabyCloud && typeof window.GabyCloud.markStaffNotificationsRead === 'function') {
                window.GabyCloud.markStaffNotificationsRead(staffIds);
            }
        } catch (_) { /* los avisos ya están marcados en este navegador */ }
    }

    // -------------------------------------------------------------------------
    // Recordatorios: barrido al abrir la página y cada 15 minutos.
    // UN SOLO recordatorio al cliente, 3 horas antes de su cita (regla del
    // dueño, 2026-12-10; antes eran dos: 24 h y 1 h). Sin repetir: se marca
    // en la cita (reminderSentAt) y se comprueba que no exista ya el aviso.
    // Si el cliente desactivó los recordatorios en sus preferencias, no se
    // crea. El mismo barrido lo hace en el servidor la Edge Function
    // supabase/functions/send-push con la página cerrada.
    // -------------------------------------------------------------------------
    const REMINDER_HOURS = 3;
    const REMINDER_TYPE = 'recordatorio-3h';
    function addNotification(state, { audience, barberId, clientId, type, title, body, code }) {
        // Misma forma que booking-engine.js notify(): no duplicar el formato.
        state.notifications = state.notifications || [];
        state.notifications.unshift({
            id: window.GabyData.makeId('ntf'), audience: audience || 'client', barberId: barberId || null, clientId: clientId || null,
            type, title, body, appointmentCode: code || null, createdAt: new Date().toISOString(), readAt: null
        });
        if (state.notifications.length > 500) state.notifications.length = 500;
    }

    function formatWhen(dateTime) {
        const d = new Date(dateTime);
        if (isNaN(d.getTime())) return String(dateTime || '');
        const en = lang() === 'en';
        const date = d.toLocaleDateString(en ? 'en-US' : 'es-PR', { weekday: 'short', day: 'numeric', month: 'short' });
        const time = d.toLocaleTimeString(en ? 'en-US' : 'es-PR', { hour: 'numeric', minute: '2-digit' });
        return `${date} · ${time}`;
    }

    function showBrowserNotification(title, body) {
        try {
            if (!('Notification' in window) || Notification.permission !== 'granted') return;
            // En iPhone (PWA) `new Notification()` no muestra nada con la app
            // abierta: la notificación debe salir por el service worker.
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.ready.then(registration => {
                    try { registration.showNotification(title, { body, icon: LOGO }); }
                    catch (_) { try { new Notification(title, { body, icon: LOGO }); } catch (_) { /* la campana sigue funcionando */ } }
                }).catch(() => {
                    try { new Notification(title, { body, icon: LOGO }); } catch (_) { /* la campana sigue funcionando */ }
                });
                return;
            }
            new Notification(title, { body, icon: LOGO });
        } catch (_) { /* la campana de la página sigue funcionando */ }
    }

    // Lista de recordatorios pendientes según el estado actual (sin escribir nada).
    function dueReminders(state) {
        const p = prefs();
        if (!p.reminders) return [];
        const out = [];
        const now = Date.now();
        const staff = isStaff();
        const codes = staff ? [] : myCodes();
        (state.appointments || []).forEach(appt => {
            if (!appt || !appt.code || !['PENDIENTE', 'APROBADA'].includes(appt.status)) return;
            const start = new Date(appt.dateTime).getTime();
            if (!start || start <= now) return;
            const hoursUntil = (start - now) / 3600000;
            const exists = (type, audience) => (state.notifications || []).some(n => n.appointmentCode === appt.code && n.type === type && n.audience === audience);
            // Cliente: UN solo recordatorio, 3 horas antes (solo sus citas, por código).
            if (!staff && codes.includes(appt.code)) {
                const when = `${appt.service} con ${appt.barberName || ''} · ${formatWhen(appt.dateTime)}`;
                if (hoursUntil <= REMINDER_HOURS && !appt.reminderSentAt && !exists(REMINDER_TYPE, 'client') && clientWantsNotice(appt.code, REMINDER_TYPE)) {
                    out.push({ appt, type: REMINDER_TYPE, audience: 'client', title: lang() === 'en' ? 'Your appointment is in 3 hours' : 'Tu cita es en 3 horas', body: when });
                }
            }
        });
        return out;
    }

    function checkReminders() {
        let due = [];
        try { due = dueReminders(window.GabyData.getState()); } catch (_) { return; }
        if (!due.length) return;
        const created = [];
        window.GabyData.updateState(state => {
            due.forEach(item => {
                const current = (state.appointments || []).find(a => a.code === item.appt.code);
                if (!current) return;
                // La cita pudo cancelarse o rechazarse después de calcular los
                // pendientes: una cita cancelada o rechazada nunca recibe recordatorio.
                if (!['PENDIENTE', 'APROBADA'].includes(current.status)) return;
                // Re-comprobación dentro del cambio: otra pestaña pudo generarlo antes.
                if (item.type === REMINDER_TYPE && current.reminderSentAt) return;
                if ((state.notifications || []).some(n => n.appointmentCode === current.code && n.type === item.type && n.audience === item.audience)) return;
                addNotification(state, { audience: item.audience, barberId: item.audience === 'staff' ? current.barber : null, clientId: current.clientId, type: item.type, code: current.code, title: item.title, body: item.body });
                created.push(item);
                current.reminderSentAt = new Date().toISOString();
            });
        });
        created.forEach(item => showBrowserNotification(item.title, item.body));
        if (created.length) updateBell();
    }

    // -------------------------------------------------------------------------
    // Push (Firebase Cloud Messaging). Solo se pide el permiso desde
    // settings-notifications.html; aquí solo se reanuda si ya estaba activo.
    // -------------------------------------------------------------------------
    let messagingPromise = null;

    function firebaseConfig() {
        try { return (typeof self !== 'undefined' && self.GABY_FIREBASE) || null; } catch (_) { return null; }
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('script'));
            document.head.appendChild(script);
        });
    }

    // Carga un script con un reintento: si la primera carga falla (red
    // intermitente), se intenta una vez más con un elemento nuevo, sin
    // reutilizar la carga fallida. Si el segundo intento falla, el error sube.
    async function loadScriptRetry(src) {
        try { await loadScript(src); }
        catch (_) { await loadScript(src); }
    }

    async function loadFirebaseConfig() {
        if (firebaseConfig()) return firebaseConfig();
        try { await loadScript(`${SCRIPT_BASE}firebase-config.js`); } catch (_) { /* sin config: no hay push */ }
        return firebaseConfig();
    }

    // Por qué falló el último intento de getMessaging(): 'no-config' (no se
    // pudo cargar la configuración de Firebase), 'sdk' (no se pudieron cargar
    // los scripts del SDK o no se pudo iniciar) o 'unsupported' (el navegador
    // no tiene notificaciones o service worker). enablePush() lo usa para
    // decirle al usuario en qué paso falló, en vez de un error genérico.
    let messagingFailure = null;

    async function getMessaging() {
        if (messagingPromise) return messagingPromise;
        messagingFailure = null;
        messagingPromise = (async () => {
            const config = await loadFirebaseConfig();
            if (!config || !config.apiKey) { messagingFailure = 'no-config'; messagingPromise = null; return null; }
            if (!('Notification' in window) || !('serviceWorker' in navigator)) { messagingFailure = 'unsupported'; messagingPromise = null; return null; }
            try {
                if (!window.firebase || !window.firebase.messaging) {
                    await loadScriptRetry(FIREBASE_APP);
                    await loadScriptRetry(FIREBASE_MSG);
                }
                if (!window.firebase || !window.firebase.apps || !window.firebase.apps.length) {
                    window.firebase.initializeApp(config);
                }
                const messaging = window.firebase.messaging();
                messaging.onMessage(payload => {
                    const data = payload.notification || {};
                    const note = { title: data.title || 'GOAT Style Salon', body: data.body || '' };
                    try {
                        window.GabyData.updateState(state => {
                            const code = payload.data && payload.data.code;
                            const type = (payload.data && payload.data.type) || 'mensaje';
                            const exists = (state.notifications || []).some(n =>
                                (payload.data && payload.data.id && n.id === payload.data.id) ||
                                (code && n.appointmentCode === code && n.type === type));
                            if (exists) return;
                            addNotification(state, { audience: 'client', clientId: null, type, code: code || null, title: note.title, body: note.body });
                        });
                    } catch (_) { /* el aviso queda en el servidor para la próxima apertura */ }
                    showBrowserNotification(note.title, note.body);
                    updateBell();
                });
                return messaging;
            } catch (_) {
                // La carga fallida no se guarda: el próximo intento empieza de
                // cero y puede reintentar (reintentar no serviría si quedara
                // guardada la promesa que devolvió null).
                messagingFailure = 'sdk';
                messagingPromise = null;
                return null;
            }
        })();
        return messagingPromise;
    }

    function pushStatus() {
        const config = firebaseConfig();
        let tokenId = null;
        try { tokenId = localStorage.getItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
        return {
            configured: Boolean(config && config.apiKey),
            permission: ('Notification' in window) ? Notification.permission : 'unsupported',
            enabled: Boolean(tokenId),
            supported: ('Notification' in window) && ('serviceWorker' in navigator) && ('PushManager' in window)
        };
    }

    // Activa el push en este dispositivo: pide el permiso y guarda el token FCM
    // en push_tokens (con los códigos de cita de este navegador, para que el
    // servidor solo le mande sus avisos). El token se guarda como endpoint;
    // el envío lo hace la Edge Function con la clave de servicio (nunca aquí).
    //
    // VINCULACIÓN CON UN BARBERO: solo ocurre si quien llama pasa
    // options.barberId, y el único llamador autorizado a hacerlo es el botón
    // «Activar notificaciones en este teléfono» del panel de ese barbero
    // (staff/shared-admin.js). Es una decisión deliberada del que toca el
    // botón, nunca una deducción de la sesión: iniciar sesión como barbero
    // en un teléfono NO lo vincula. Sin barberId, la activación es de
    // cliente y desvincula el teléfono de cualquier barbero.
    async function enablePush(options) {
        const barberClaim = (options && typeof options.barberId === 'string' && options.barberId) ? options.barberId : null;
        const messaging = await getMessaging();
        if (!messaging) return { ok: false, reason: messagingFailure || 'no-config' };
        if (!('Notification' in window)) return { ok: false, reason: 'unsupported' };
        if (!('serviceWorker' in navigator)) return { ok: false, reason: 'unsupported' };
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') return { ok: false, reason: 'denied' };
        const config = firebaseConfig();
        // El token se genera contra el service worker de la app (sw.js): si el
        // navegador no tiene ningún registro, se registra explícitamente para
        // no depender del registro por defecto que usa el SDK.
        let registration = null;
        try { registration = await navigator.serviceWorker.getRegistration(); } catch (_) { /* sin registro */ }
        if (!registration) {
            try { registration = await navigator.serviceWorker.register(`${SCRIPT_BASE}sw.js`); } catch (_) { return { ok: false, reason: 'token' }; }
        }
        let token = null;
        try { token = await messaging.getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration }); } catch (_) { return { ok: false, reason: 'token' }; }
        if (!token) return { ok: false, reason: 'token' };
        let id = null;
        try { id = localStorage.getItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
        const storedId = id;
        // El token se guarda en el servidor con la RPC register_push_token: une
        // los códigos de cita por endpoint y borra duplicados. El sync normal
        // no sirve aquí: pull() vacía pushTokens para el visitante y el
        // UPDATE directo no actualiza la fila.
        let rpcId = null;
        if (window.GabyCloud && typeof window.GabyCloud.registerPushToken === 'function') {
            rpcId = await window.GabyCloud.registerPushToken(token, myCodes(), navigator.userAgent || '', { barberClaim, clientIntent: !barberClaim });
        }
        if (rpcId) {
            id = rpcId;
        } else if (!storedId) {
            // Primera activación sin RPC (la migración aún no está aplicada o no
            // hay Supabase): el insert directo es la vía que funcionaba antes.
            // Solo se usa sin id guardado: con un id guardado, insertar otra
            // fila con el mismo endpoint duplicaría el envío.
            window.GabyData.updateState(state => {
                state.pushTokens = state.pushTokens || [];
                const existing = state.pushTokens.find(t => t.endpoint === token);
                const row = {
                    id: existing ? existing.id : window.GabyData.makeId('tok'),
                    endpoint: token,
                    keys: { p256dh: '', auth: '' },
                    appointmentCodes: myCodes(),
                    // Solo el reclamo explícito del botón del panel: jamás
                    // se lee el barbero de la sesión (ese era el fallo que
                    // vinculaba el teléfono de quien solo iniciaba sesión).
                    barberId: barberClaim,
                    userAgent: navigator.userAgent || '',
                    createdAt: new Date().toISOString()
                };
                if (existing) Object.assign(existing, row);
                else state.pushTokens.push(row);
                id = row.id;
            });
        } else {
            // Ya había un token registrado y la RPC no pudo renovarlo: no se
            // inventa otra fila (duplicaría el push) y se dice que falló, para
            // que Ajustes lo muestre y el usuario pueda reintentarlo.
            return { ok: false, reason: 'token' };
        }
        try { if (id) localStorage.setItem(TOKEN_KEY, id); } catch (_) { /* almacenamiento bloqueado */ }
        return { ok: true };
    }

    async function disablePush() {
        try {
            const messaging = await getMessaging();
            if (messaging) { try { await messaging.deleteToken(); } catch (_) { /* el token queda inválido en el servidor y se limpia solo */ } }
        } catch (_) { /* sin Firebase: solo se borra el registro local */ }
        let id = null;
        try { id = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
        window.GabyData.updateState(state => {
            state.pushTokens = (state.pushTokens || []).filter(t => t.id !== id);
        });
        return { ok: true };
    }

    // Renueva el token push de este dispositivo y sus códigos de cita en el
    // servidor (RPC register_push_token). Se llama al abrir la app y después
    // de reservar: así una cita nueva entra en el token sin esperar a que el
    // usuario vuelva a activar el push. Nunca lanza ni bloquea la carga.
    // Es una renovación AUTOMÁTICA: declara intención neutra (sin reclamo de
    // barbero y sin intención de cliente), así que renueva códigos sin crear
    // ni quitar la vinculación que el teléfono tenga — aunque en el mismo
    // navegador haya una sesión del personal abierta.
    async function refreshPushToken() {
        try {
            if (!prefs().push) return false;
            let tokenId = null;
            try { tokenId = localStorage.getItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
            if (!tokenId) return false;
            const messaging = await getMessaging();
            if (!messaging) return false;
            const config = firebaseConfig();
            let registration = null;
            try { registration = await navigator.serviceWorker.getRegistration(); } catch (_) { /* sin registro */ }
            if (!registration) return false;
            let token = null;
            try { token = await messaging.getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration }); } catch (_) { token = null; }
            if (!token) {
                // El teléfono ya no puede generar un token válido: se borra el
                // id local para que Ajustes muestre el push apagado y el
                // usuario pueda volver a activarlo.
                try { localStorage.removeItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
                return false;
            }
            let id = null;
            if (window.GabyCloud && typeof window.GabyCloud.registerPushToken === 'function') {
                id = await window.GabyCloud.registerPushToken(token, myCodes(), navigator.userAgent || '', { barberClaim: null, clientIntent: false });
            }
            if (!id) {
                // La RPC no pudo guardar el token: se borra el id local para
                // que Ajustes muestre el push apagado y se pueda reintentar.
                try { localStorage.removeItem(TOKEN_KEY); } catch (_) { /* almacenamiento bloqueado */ }
                return false;
            }
            try { localStorage.setItem(TOKEN_KEY, id); } catch (_) { /* almacenamiento bloqueado */ }
            return true;
        } catch (_) { return false; }
    }

    // -------------------------------------------------------------------------
    // Instalar la app (PWA). Ningún navegador instala en silencio: en
    // Android/Chrome se muestra el aviso del sistema; en iPhone se enseña
    // Compartir → Añadir a pantalla de inicio. El aviso lo captura site-chrome.js.
    // -------------------------------------------------------------------------
    function isIOS() {
        const ua = navigator.userAgent || '';
        return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    }

    // En iPhone, "Añadir a pantalla de inicio" solo existe en Safari: Chrome
    // (CriOS), Firefox (FxiOS), Edge (EdgiOS) y Opera (OPiOS) usan WebKit pero
    // no tienen esa opción, y tampoco la tienen los navegadores dentro de
    // otras apps. El UA de Safari trae "Version/... Safari/..."; el de los
    // demás, no.
    function isIOSSafari() {
        if (!isIOS()) return false;
        const ua = navigator.userAgent || '';
        if (/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)) return false;
        return /Version\//i.test(ua) && /Safari\//i.test(ua);
    }

    function isStandalone() {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    }

    function canInstall() {
        return Boolean(window.__gabyInstallPrompt) || isIOS();
    }

    async function installApp() {
        if (isStandalone()) return { ok: false, reason: 'installed' };
        const prompt = window.__gabyInstallPrompt;
        if (prompt) {
            prompt.prompt();
            const choice = await prompt.userChoice;
            const accepted = Boolean(choice && choice.outcome === 'accepted');
            window.__gabyInstallPrompt = null;
            return { ok: accepted, reason: accepted ? 'accepted' : 'dismissed' };
        }
        if (isIOS()) return { ok: false, reason: 'ios-manual' };
        return { ok: false, reason: 'unsupported' };
    }

    // -------------------------------------------------------------------------
    function init() {
        updateBell();
        if (window.GabyCloud && window.GabyCloud.ready) {
            window.GabyCloud.ready.then(() => { updateBell(); checkReminders(); }).catch(() => {});
        } else {
            checkReminders();
        }
        window.setInterval(checkReminders, SWEEP_MINUTES * 60 * 1000);
        window.addEventListener('gabydatachange', updateBell);
        window.addEventListener('load', updateBell);
        window.addEventListener('gabycloudready', () => { updateBell(); checkReminders(); });
        // getMessaging() registra el manejador de mensajes en primer plano;
        // refreshPushToken() renueva el token y sus códigos en el servidor.
        if (prefs().push) { getMessaging().catch(() => {}); refreshPushToken(); }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.GabyNotifications = {
        myCodes, visibleNotifications, unreadCount, updateBell, markRead, markAllRead,
        checkReminders, pushStatus, enablePush, disablePush, refreshPushToken,
        installApp, canInstall, isIOS, isIOSSafari, isStandalone, prefs,
        clientPrefFor: serverClientPref, barberPrefFor: serverBarberPref,
        clientWantsNotice, barberWantsReminder
    };
})();
