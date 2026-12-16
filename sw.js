// Service worker de GOAT Style Salon: caché básica + push de Firebase (FCM).
// - Sin Firebase configurado, solo hace la caché: la página funciona igual.
// - Con Firebase (firebase-config.js con claves), recibe el push con la página
//   cerrada y abre notificaciones.html al tocar el aviso.
// - Las páginas HTML se piden siempre a la red primero (para no servir una versión
//   vieja después de publicar cambios); los archivos estáticos salen de la caché.
const CACHE = 'goat-style-v64'; // Ronda v64 (2026-12-16): Centro de Soporte — «Buscar memos» deja de ser sección aparte y vive dentro de Memos (el panel queda en 13 secciones; la búsqueda global ahora abre Memos con el texto ya puesto); los memos son registros INTERNOS del panel: fuera la casilla «Enviar también por notificación push» y la rama que disparaba avisos push desde un memo (enviarPushMasivo sigue existiendo para la sección Notificaciones); el historial de notificaciones ya no re-encola en silencio lo que el servidor rechaza (los envíos a la audiencia «app» rebotaban con 400 contra el CHECK viejo y la cola los reintentaba para siempre): ahora el fallo se ve con toast, queda registrado en error_logs y solo se encola si parece un problema de conexión; la ampliación del CHECK de notifications_log va en la migración 20261216130000 (sin aplicar, con su rollback). // Ronda v63 (2026-12-16): SEGURIDAD — send-push endurecida (exige sesión del personal o el código de la cita del aviso; el texto sale siempre de la fila del aviso; CORS solo goatstylesalon.com y localhost; redespliegue SIN --no-verify-jwt pendiente); el token push solo se registra por la RPC register_push_token (fuera la escritura directa de push_tokens en notifications.js); la subida de avisos sin sesión se pre-filtra a lo que el guardián del servidor acepta (cliente, tipos de la app pública, cita existente); los barberos se leen de la vista barbers_public sin sesión (sin correo ni teléfono del personal); las RPC de cuenta reciben la prueba de propiedad (código de una cita) y degradan con la firma vieja si la migración aún no se aplica; mensajes «Demasiados intentos» en la consulta de estado y en la cancelación (portada y booking.html); el diagnóstico de ops lee barbers_public. Migraciones nuevas 20261216120000–20261216120500 SIN aplicar (con su rollback cada una): tokens solo por RPC, guardián de inserción de avisos, límite de intentos del código GS, vista pública de barberos, prueba de propiedad de la cuenta y límites del bucket de fotos. // Ronda v62 (2026-12-16): BLOQUE A — la columna de texto de la tarjeta «Instala nuestra app» es flex con separación pareja entre título, texto y botón; noticia de apertura retirada de los datos de ejemplo y filtrada al cargar (shared-data.js y supabase-sync.js) para que no reaparezca desde copias guardadas, con su borrado de la base de datos en la migración 20261216110000 (sin aplicar); favicon en el Centro de Soporte y en ops (super-admin y staff ya lo tenían); el carrusel de barberos gira solo en el celular (index, barbers y el widget de reserva): avanza tarjeta por tarjeta con snap, se detiene al tocarlo y reanuda tras unos segundos sin interacción, y no gira con «reducir movimiento» activado; X para salirse en todos los inicios de sesión (Centro de Soporte, Super Admin, ops, la ventana de acceso del personal en la portada y la tarjeta de acceso de los paneles de barbero), con Escape en cada uno. // Ronda v61 (2026-12-16): la cuenta del cliente se lee también directo de gs_my_account en las páginas sin el motor de reservas (notificaciones.html no carga booking-engine.js): sin esto, si el dispositivo no tenía el código de la cita guardado, los avisos dirigidos a su cuenta no llegaban a la lista aunque la campana de la portada sí los contaba. // Ronda v60 (2026-12-15): avisos del cliente — la app pide y muestra también los avisos de las citas del historial local (canceladas/completadas), no solo las activas; sin esto la lista de Notificaciones salía vacía aunque el servidor tuviera los avisos de su cita cancelada. // Ronda v59 (2026-12-13): Centro de Soporte — el historial de notificaciones ya registra los envíos (el registro se descartaba en silencio: destinatario nulo contra columna NOT NULL y la audiencia «app» fuera del CHECK; arreglo en soporte-secciones.js + migración 20261213000000) y candado de envío único en send-push para que un mismo aviso no llegue dos veces (migración 20261213000100). // Ronda v57 (2026-12-12): guía de instalación — las fotos de los 5 pasos ya NO se recortan: fuera el object-fit:cover y el aspect-ratio fijo del escenario; el escenario ahora es una rejilla donde cada foto se muestra ENTERA a su proporción natural (las capturas son más altas que el marco viejo y cover les cortaba arriba y abajo). // Ronda v56 (2026-12-11): botón «Actualizar» SIEMPRE visible en el panel de los barberos (los 3 paneles comparten staff/shared-admin.js): en la barra superior de escritorio y en la barra móvil de la app instalada, donde recargar a mano es complicado. Vive en el shell (renderShell), así que aparece en TODAS las secciones (Inicio, Citas, Transferencias, Calendario, Clientes, Reseñas, Notificaciones, Horarios y bloqueos, Servicios, Barberos, Negocio con Reportes y Noticias, y Configuración) sin copiarlo por vista; al tocarlo descarga los datos nuevos de la nube (GabyCloud.pull(), el mismo mecanismo de los «Actualizar» que ya tenían Citas y Solicitudes) y repinta la sección actual, con el icono girando y el texto «Actualizando…» mientras tanto, sin recargar la página ni cerrar la sesión del barbero. El botón del shell se restaura a su estado normal al terminar (vive fuera del contenido que se repinta). El auto-refresco silencioso de 10 segundos no cambia. Sin cambios en las políticas: un botón de recarga manual no altera cómo funciona la app de cara al cliente. // Ronda v55 (2026-12-10): «Ocultar mis citas» del perfil funciona (la rejilla CSS pisaba el [hidden]); botón «← Volver» VISIBLE a Configuración en todas las subpantallas (site-chrome oculta la barra data-mobile-topbar donde vivían los enlaces); los botones OK/Contactar/Mandar mensaje del aviso persistente de cancelación del panel ya responden (no tenían listeners) y Contactar/Mensaje usan también el teléfono de la cita; fuera el «Resumen antes de confirmar» de la reserva (queda la aceptación de términos); guía de instalación NUEVA y única: 5 pasos animados con las fotos del dueño (assets/instalar/paso-1..5.jpg) en instalar.html, con aviso de Android — eliminados todos los pasos por navegador de instalar.html, index.html y Configuración; lápiz en el perfil para editar nombre y correo (RPC ampliada, migración 20261210050000 SIN aplicar: la app degrada con mensaje claro); sistema de menores: alcohol bloqueado al reservar para menores, ID obligatorio al llegar para adultos (aviso reforzado y constancia en la cita), sello MENOR DE EDAD en el perfil y en el panel con ⓘ al nuevo Protocolo de menores (protocolo-menores.html), y la edad llega al panel por la ficha (migración 20261210060000 SIN aplicar: la ficha de la reserva en línea copia correo y cumpleaños de la cuenta); botón «Soy {nombre}» de reserva rápida; políticas al día (avisos de menores: alcohol e ID). // Mayor o menor de edad en «Mi perfil» (2026-12-10): junto al cumpleaños del cliente se muestra su edad en años cumplidos y si es mayor de edad (18 cumplidos; quien cumple 18 hoy ya es mayor) o menor de edad, calculado en el propio dispositivo desde su fecha de nacimiento — se actualiza en vivo al cambiar la fecha en el campo y al cargar el perfil con el cumpleaños que devuelve find_client_account; sin fecha no se muestra nada y las fechas futuras o absurdas (más de 120 años) no muestran etiqueta. Sin migración: birth_date ya se guardaba y la edad no se guarda, se calcula. // Guardado del perfil auto-reparable (2026-12-10): poner el cumpleaños en «Mi perfil» rebotaba con «No se pudo guardar en este momento» cuando la cuenta del cliente nunca había nacido en el servidor (el registro automático al reservar es silencioso y pudo fallar en su reserva; verificado en vivo: find_client_account devolvía found:false y la RPC lanzaba «No encontramos una cuenta con ese correo»). La RPC update_client_account_profile ahora acepta el nombre del propio cliente (p_name) y crea la cuenta en el acto si no existe (migración 20261210040000, pendiente de aplicar); el wrapper reintenta con la firma vieja si la RPC aún no conoce p_name, para que las cuentas existentes guarden igual mientras tanto. // Anti-doble-reserva y detalles (2026-12-10): la hora de una cita queda bloqueada para ese barbero (con su duración) y se libera al cancelarla — el selector ya no ofrece horas ocupadas, el servidor rechaza la segunda reserva simultánea con el mensaje «Esa hora ya fue ocupada. Escoge otra hora, por favor.» y la garantía queda en la cadena de migraciones (20261210030000, pendiente de aplicar); el Cumpleaños del perfil ya no se sale de la tarjeta en iOS (appearance:none + rejillas minmax(0,1fr)); «Idioma y tema» y «Avisos y notificaciones» tienen botón «← Volver» a Configuración; los formularios generales deben llegar a Gabriel y a support@ (paso pendiente en el panel de Formspark, docs/formularios-destinatarios.md; los de Darialex y Wilo no se tocan). // Perfil del cliente y recordatorio único (2026-12-10): la cuenta vive en Configuración → Mi perfil (profile.html; la tarjeta «Mi cuenta» de Configuración se retiró) con «Ver todas mis citas» (historial completo desde la RPC my_appointments, migración 20261210010000 pendiente de aplicar; sin ella, historial local); la lista principal de «Mi cita» solo muestra citas activas y cada una puede «Eliminarse de esta sesión» sin cancelarla; el recordatorio de cita es UNO SOLO, 3 horas antes (recordatorio-3h; se eliminaron los de 24 h y 1 h); al cancelar, también se notifica al cliente (migración 20261210020000 pendiente de aplicar); el borrado de cuenta se pide a support@goatstylesalon.com; las páginas legales (policies, privacidad, terminos, avisos, cookies) respetan el idioma elegido con legal-i18n.js y los inputs de formularios ya no se salen de su tarjeta en móvil. // Cancelar mi cita y Mi cuenta en Configuración (2026-12-10): el cliente cancela su propia cita desde «Mi cita» (botón con confirmación y motivo opcional; RPC cancel_my_appointment, migración 20261210000000 pendiente de aplicar; sin ella, la vista muestra el mensaje de comunicarse con la barbería) y el aviso llega solo a su barbero; Configuración muestra la tarjeta «Mi cuenta» con nombre, correo, último servicio, barbero preferido, foto y cumpleaños (editables), y find_client_account devuelve también foto y cumpleaños. Políticas actualizadas (reservaciones, términos, privacidad, avisos y el resumen antes de confirmar). // Cuentas automáticas de clientes y panel en vivo (2026-12-09): al confirmar una reserva se crea la cuenta del cliente (nombre, correo y servicio; sin contraseña ni login) para que los avisos dirigidos le lleguen solo a él; al volver, el formulario le sugiere su nombre y correo con un toque; foto de perfil y cumpleaños opcionales; políticas actualizadas (privacidad, términos, reservaciones, avisos y el resumen antes de confirmar) declarando la cuenta automática; el panel de cada barbero se auto-actualiza en silencio cada 10 segundos. Migración pendiente de aplicar: 20261209000000_cuentas_clientes.sql (tabla client_accounts, RPCs register_client_account / find_client_account / update_client_account_profile / my_account_notifications / mark_my_account_notifications_read y bucket client-photos). // Lanzamiento 19 de diciembre de 2026 (2026-12-08): textos legales vigentes desde el 19 de diciembre y sin avisos marcados «REQUIERE REVISIÓN LEGAL»; botones «Ficha CRM» retirados del panel; avisos del personal solo para su destinatario; leídos del personal guardados en la base de datos (notification_reads) para que no vuelvan como no leídos; la transferencia de un cliente crea su aviso al receptor aunque la base de datos tenga la RPC anterior; cada inicio de sesión del personal se registra en staff_sessions. // Turnstile anti-spam en la reserva (2026-12-03): booking-widget.js pinta el widget de Cloudflare Turnstile en el paso de confirmación y añade su respuesta (`cf-turnstile-response`) al aviso por correo de FormSpark, para que FormSpark valide el challenge; la site key (pública) vive en supabase-config.js (window.GABY_TURNSTILE.siteKey, vacía por defecto) y sin ella no se carga nada — la secreta va solo en el panel de FormSpark. Turnstile nunca bloquea la reserva: sin widget o sin respuesta, el aviso sale como siempre. // Bebidas de cortesía (2026-12-02): sección «Bebidas» en la portada y elección de bebida al reservar (con foto de identificación obligatoria para Cerveza/Whisky, 18+); datos reales de Wilo (Wilfredo Rivera Burgos, 1 año). Migración pendiente de aplicar: 20261202020000_bebida_en_citas.sql (columnas drink y drink_id_url). // Un solo toque para entrar (2026-12-02): el banner de cookies (z-index 5000) flotaba sobre la ventana de acceso del personal (3000) y las demás modales y se tragaba el primer toque de sus botones — parecía que había que darle varias veces. legal.js lo baja a 1500 (sobre el contenido, bajo toda modal) y el botón de acceso muestra «Entrando...» mientras verifica la cuenta. // Ubicación exacta de la barbería (2026-12-02): SHOP_LOCATION ya trae la dirección (PR-156, Barranquitas) y las coordenadas del pin compartido por Ángel, así los botones «Cómo llegar» (Google, Waze y Apple) y el mapa llevan a la puerta del local y no al centro del pueblo.
const CORE = ['index.html', 'booking.html', 'services.html', 'barbers.html', 'news.html', 'settings.html', 'notificaciones.html', 'instalar.html', 'protocolo-menores.html', 'assets/instalar/paso-1.jpg', 'assets/instalar/paso-2.jpg', 'assets/instalar/paso-3.jpg', 'assets/instalar/paso-4.jpg', 'assets/instalar/paso-5.jpg', 'app-instalar.jpg', 'historia-1.jpg', 'historia-2.jpg', 'historia-3.jpg', 'historia-4.jpg', 'historia-5.jpg', 'manifest.webmanifest', 'shared-theme.css', 'shared-data.js', 'site-chrome.js', 'staff/gaby/index.html', 'staff/darialex/index.html', 'staff/wilo/index.html', 'staff/shared-admin.css', 'staff/shared-admin.js', 'staff/admin-pro.js', 'super-admin.js', 'super-admin.html', 'super-admin.css', 'super-admin-panel.js', 'centro-soporte.html', 'centro-soporte.css', 'soporte-core.js', 'soporte-secciones.js', 'legal.html', 'legal-gate.js', 'resenas.html', 'public-reviews.css', 'booksy-reviews.js', 'ath-movil.svg'];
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
