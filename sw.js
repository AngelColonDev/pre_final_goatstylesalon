// Service worker de GOAT Style Salon: caché básica + push de Firebase (FCM).
// - Sin Firebase configurado, solo hace la caché: la página funciona igual.
// - Con Firebase (firebase-config.js con claves), recibe el push con la página
//   cerrada y abre notificaciones.html al tocar el aviso.
// - Las páginas HTML se piden siempre a la red primero (para no servir una versión
//   vieja después de publicar cambios); los archivos estáticos salen de la caché.
const CACHE = 'goat-style-v32'; // PR #43 (v32): las reseñas de Booksy ahora rotan en la marquesina de Clientes VIP junto a las del sistema, cada una con su insignia «Booksy», y de las reseñas a nombre de Ángel solo se muestra una; la banda estática de Booksy se sustituye por una nota breve con el promedio real (4.9 ★ · 158). // PR #42 (v31): responsive y modo claro — la causa raíz del modo claro ilegible en reservas/servicios/barberos/noticias era que cada página define sus variables (--text, --muted...) como alias en :root y CSS las congela con el valor oscuro; shared-theme.css ahora redefine los alias sobre body.light-mode. En index: hero y precios legibles en claro, rejilla de servicios que ya no se sale en pantallas de 360px, red de seguridad overflow-x: clip. Además: reseñas reales de Booksy (4.9, 158) en Clientes VIP y en resenas.html, con su fuente citada; resenas.html entra al caché. // PR #41 (v30): corrección de Ángel — «Historia de Excelencia» vuelve a ser UNA sola imagen como estaba, pero ahora las fotos de los barberos (sacadas de sus Instagram) van cambiando solas con un difuminado suave cada 5 segundos: Gaby en su seminario, Wilo trabajando en la silla dorada, Darialex en el seminario, un fade de Wilo y Gaby en un evento. Se quita el collage de tres cuadros de la v29. // PR #40 (v29): la sección «Historia de Excelencia» deja la foto genérica de Unsplash y muestra a los barberos reales, como pidió Ángel: collage con Gaby grande (foto de su Instagram, dando un seminario con la capa de Gaby Style) y Darialex «Tazmania» y Wilo al lado (sus fotos oficiales del equipo), cada una con su nombre. // PR #39 (v28): cada navegador con SU diseño real en los dibujos, como pidió Ángel: Safari con su barra ABAJO y Compartir junto a la dirección; Chrome con la barra ARRIBA y su menú que baja de la esquina (Nueva pestaña, Historial, Instalar app); Firefox con su barra y su escudo; Samsung con su barra abajo y su menú de iconos (Añadir página a); Edge con el ⋯ en el CENTRO de su barra de abajo y su menú de iconos (Agregar al teléfono); Opera con su botón rojo «O» abajo a la derecha; y las apps (Instagram y demás) con su barra sencilla con ⋯. // PR #38 (v27): como pidió Ángel, la guía ya no es generalizada: al tocar «Instalar app» sale el selector «¿En qué navegador estás?» con los iconos de Safari, Chrome, Google, Edge, Firefox, Samsung, Opera y Otra app (el navegador actual se marca «Estás aquí»), y cada navegador tiene SU paso a paso con su propio diseño: Safari, Chrome en iPhone (Compartir en su barra) y en Android, Samsung (menú ☰, Añadir página a), Edge (Agregar al teléfono), Firefox (Instalar) y salida a Safari/Chrome para Google y otras apps. // PR #37 (v26): guía de instalación estilo Setmore como pidió Ángel con sus fotos: tarjetas BLANCAS grandes con el paso numerado y la acción en negrita, el botón correcto marcado con anillo dorado que pulsa y la manito tocándolo, y debajo un teléfono ANIMADO que repite el ejemplo (Compartir, la lista con «Añadir a pantalla de inicio» marcado y Añadir). El nombre al guardar en pantalla de inicio ahora es «Goat Style Salón» (manifest name/short_name y meta apple-mobile-web-app-title). Textos de Android neutros (tu navegador) para que la guía sirva en cualquier navegador. // PR #36 (v25): TAMBIÉN el aviso de navegador no compatible muestra los pasos con dibujos (menú ⋯ marcado, «Abrir en navegador externo» marcado en el menú y el navegador bueno: Safari o Chrome) — ya ninguna vista de la guía es solo texto. // PR #35 (v24): el aviso «este navegador no permite instalar la app» sale en CUALQUIER navegador que no puede instalar, no solo Instagram: en iPhone solo Safari instala (Chrome, Firefox, Edge, Opera y los navegadores dentro de apps ven el aviso); en Android ven el aviso los navegadores dentro de apps (Instagram, Facebook, Messenger, WhatsApp, TikTok, Snapchat) y se les manda a Chrome. // PR #34 (v23): pasos de instalación VISUALES como los de Setmore — tarjetas con el dibujo de cada toque (barra de Safari con Compartir marcado, hoja de compartir con «Añadir a pantalla de inicio» marcado, pantalla de Añadir) que se deslizan con sus puntos; el botón «Instalar la app» del inicio abre esa misma guía en una hoja que sube desde abajo; si el cliente llega desde Instagram/WhatsApp, la guía le dice primero cómo abrirla en Safari/Chrome (menú ⋯ → Abrir en navegador externo). // PR #33 (v22): la imagen de la app instalada (app-instalar.jpg, el celular con el icono real en la pantalla de inicio) abre la página «Instalar la app» y es la foto de la tarjeta «Instala nuestra app» del inicio. // PR #32 (v21): los avisos marcados leídos se quedan leídos en el dispositivo (registro local: el servidor no puede guardar el leído de los avisos generales 'app'), la bandera de idioma ya no se gira al pasar o tocar, al confirmar la cita una tarjeta pide activar las notificaciones e instalar la app, y red responsive global (nada se sale de la pantalla). PR #31 (v20): página «Instalar la app» (instalar.html) — detecta computadora o teléfono, si el navegador permite instalar o hay que abrirlo en otro, y muestra la guía visual animada de cada caso; tarjeta «Instala nuestra app» en el inicio y el botón Instalar de Configuración lleva a esa página. PR #30 (v19): avisos a clientes por su código de cita — el Centro de Soporte y la RPC send_mass_notification guardan el aviso con el appointment_code del cliente (antes iba sin código y no le llegaba solo a él), send-push ya no manda a los barberos un aviso de cliente sin código, y los avisos generales ('app') llegan también a visitantes sin citas. PR #29 (v18): disponibilidad fresca en reservas — el widget vuelve a pedir la ocupación al servidor al mostrar los horarios y justo antes de confirmar (antes solo se descargaba al abrir la página y un horario ocupado se ofrecía como libre y la reserva rebotaba al guardar). PR #28 (v17): tarjeta «Notificaciones en este teléfono» en el panel de cada barbero — al activarlas desde su panel, su teléfono queda registrado con su barber_id (la RPC lo saca de su sesión) y los avisos dirigidos a barberos por fin tienen destino. PR #27 (v16): se quita «Reportar un problema» de los paneles (botón en el panel staff, formulario en support.html, enlace del pie y módulo Tickets del Super Admin clásico). PR #26 (v15): arreglo del push desde el Centro de Soporte (api.client() sin await: el envío nunca ocurría; también se dispara el push de los avisos al personal). Lote de diciembre (v14, vigente 1-dic-2026): Configuración visible en escritorio, avisos a toda la app, inglés completo, barbero desactivado visible, horarios solo en el perfil, legal completo, noticias sin likes/comentarios. PR #17 (v6): paneles (un solo botón) + inicio con canceladas/rechazadas. PR #18 (v7): super admin. PR #19 (v8): [hidden] manda en el CSS del super admin. PR #20 (v9): login del super admin (GabyCloud sin GabyData) + botón para ver la contraseña. PR #21 (v10): login del super admin sin código de verificación, solo contraseña. PR #22 (v11): Centro de Soporte (reemplaza al Super Admin como panel principal) + puerta legal. PR #23 (v12): CSS profesional del Centro de Soporte + botón de regreso a la página principal en su login. PR #24 (v13): CSS completo del Centro de Soporte hecho con Claude (cubre las 13 secciones por dentro).
const CORE = ['index.html', 'booking.html', 'services.html', 'barbers.html', 'news.html', 'settings.html', 'notificaciones.html', 'instalar.html', 'app-instalar.jpg', 'historia-1.jpg', 'historia-2.jpg', 'historia-3.jpg', 'historia-4.jpg', 'historia-5.jpg', 'manifest.webmanifest', 'shared-theme.css', 'shared-data.js', 'site-chrome.js', 'staff/gaby/index.html', 'staff/darialex/index.html', 'staff/wilo/index.html', 'staff/shared-admin.css', 'staff/shared-admin.js', 'staff/admin-pro.js', 'super-admin.js', 'super-admin.html', 'super-admin.css', 'super-admin-panel.js', 'centro-soporte.html', 'centro-soporte.css', 'soporte-core.js', 'soporte-secciones.js', 'legal.html', 'legal-gate.js', 'resenas.html', 'public-reviews.css'];
const LOGO = 'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1783972135/b3a13ac1-cac2-4367-9c0d-5946397d4ff9-removebg-preview_xhkncw.png';

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).catch(() => {}));
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    // Navegación: red primero, caché solo si no hay conexión.
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request)
                .then(response => {
                    if (response && response.ok && url.origin === self.location.origin) {
                        const copy = response.clone();
                        caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
                    }
                    return response;
                })
                .catch(() => caches.match(event.request).then(cached => cached || caches.match('index.html')))
        );
        return;
    }
    // Archivos estáticos del mismo origen: caché primero.
    event.respondWith(
        caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
            if (response && response.ok && url.origin === self.location.origin) {
                const copy = response.clone();
                caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
            }
            return response;
        }))
    );
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = (event.notification.data && event.notification.data.url) || 'notificaciones.html';
    event.waitUntil(
        self.clients.matchAll({ type: 'window' }).then(list => {
            const open = list.find(client => 'focus' in client);
            if (open) return open.navigate(url).then(client => client.focus());
            return self.clients.openWindow(url);
        })
    );
});

// Firebase Cloud Messaging (solo si firebase-config.js tiene claves).
try {
    importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
    importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
    importScripts('firebase-config.js');
    if (self.GABY_FIREBASE && self.GABY_FIREBASE.apiKey) {
        firebase.initializeApp(self.GABY_FIREBASE);
        const messaging = firebase.messaging();
        messaging.onBackgroundMessage(payload => {
            // Firebase ya muestra el aviso cuando el mensaje trae `notification`
            // (el propio SDK lo muestra antes de llamar a este manejador);
            // mostrarlo aquí también lo duplicaría. Solo se muestra algo para
            // mensajes de solo datos, que el SDK no muestra por sí mismo.
            if (payload && payload.notification) return;
            const data = (payload && payload.data) || {};
            const title = data.title || 'GOAT Style Salon';
            const options = {
                body: data.body || '',
                icon: LOGO,
                badge: LOGO,
                tag: data.tag || 'goat-style',
                data: { url: data.url || 'notificaciones.html' }
            };
            return self.registration.showNotification(title, options);
        });
    }
} catch (error) {
    // Sin Firebase configurado no hay push con la página cerrada. La página sigue igual.
}
