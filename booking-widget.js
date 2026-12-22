(function () {
    // =========================================================================
    // Reserva paso a paso: 1) Servicio 2) Barbero 3) Fecha y hora 4) Revisar 5) Confirmacion.
    // Se usa en index.html (#reserva) y booking.html. No hace falta cuenta: el cliente escribe su nombre completo.
    // Los precios son informativos: el pago es presencial en la barberia.
    // =========================================================================
    const B = () => window.GabyBooking;
    const Data = () => window.GabyData;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    // ---------------------------------------------------------------------
    // i18n del widget: diccionario propio + mapas EN por id del catálogo
    // sembrado (shared-data.js). Los valores internos (estados, ids) NO se
    // traducen: solo los textos mostrados. v91: el nombre MOSTRADO de cada
    // servicio sí sigue el idioma activo (nameEs en español, name en
    // inglés, vía GabyBooking.serviceDisplayName); el valor seleccionado y
    // guardado en la cita sigue siendo el `name` canónico.
    // ---------------------------------------------------------------------
    const translations = {
        es: {
            stepService: 'Servicio', stepBarber: 'Barbero', stepDateTime: 'Fecha y hora', stepReview: 'Revisar',
            photoMustBeImage: 'El archivo debe ser una imagen.',
            photoTooBig: 'La foto es muy grande (máximo 15 MB).',
            photoReadError: 'No se pudo leer la foto. Prueba con otra imagen (JPG o PNG).',
            servicesTitle: '¿Qué te vas a hacer?',
            servicesSub: 'Puedes escoger uno o varios servicios. Los precios son informativos.',
            barberChosenLabel: 'Barbero', changeBarber: 'Cambiar barbero',
            unknownHelp: 'Tu barbero te ayuda a escogerlo. Antes de confirmar puedes subir una foto de referencia (opcional).',
            payInPersonStrong: 'Pago presencial en la barbería.',
            payServicesText: 'Esta página no cobra ni guarda datos de pago.',
            payReviewText: 'No se cobra nada en esta página.',
            chooseAtLeastOne: 'Escoge al menos un servicio.',
            serviceWord: 'servicio', servicesWord: 'servicios',
            continueBtn: 'Continuar',
            barberNotOffers: '{name} no ofrece todos esos servicios. Escoge otro barbero.',
            barbersTitle: 'Escoge tu barbero',
            nextSlot: 'Próximo espacio', noUpcomingSlots: 'Sin espacios próximos',
            noBarberForAll: 'Ningún barbero ofrece todos los servicios escogidos juntos. Prueba con menos servicios.',
            back: 'Atrás',
            dateTimeTitle: '¿Cuándo te viene bien?',
            datesAria: 'Fechas',
            ariaClosed: 'barbería cerrada', ariaSlots: 'horarios', ariaNoSlots: 'sin horarios',
            closedWord: 'Cerrado', freeWord: 'libres', fullWord: 'Lleno',
            morning: 'Mañana', afternoon: 'Tarde', evening: 'Noche',
            recommendedTimes: 'Horarios recomendados', moreTimes: 'Más horarios',
            closedDayTitle: 'La barbería está cerrada ese día.',
            closedDayText: 'Los domingos y lunes la barbería está cerrada. Escoge un día de martes a sábado.',
            noSlotsDayTitle: 'No hay espacios disponibles este día.',
            noSlotsDayText: 'Escoge otra fecha o comunícate con la barbería.',
            shopHoursTitle: 'Horario de la barbería',
            reviewBtn: 'Revisar',
            sumName: 'Nombre', sumEmail: 'Correo', sumService: 'Servicio', sumServices: 'Servicios',
            sumBarber: 'Barbero', sumDate: 'Fecha', sumTime: 'Hora', sumDuration: 'Duración',
            sumPrice: 'Precio', sumPayInPerson: 'pago presencial',
            sumDrink: 'Bebida',
            drinkTitle: 'Tu servicio incluye una bebida — escoge la tuya',
            drinkSub: 'Nuestros precios se actualizaron: ahora tu servicio incluye una bebida de tu elección, y tu barbero la tendrá lista cuando llegues.',
            drinkNone: 'Sin bebida',
            drinkAlcoholTag: 'Solo 18+',
            minorDrinkNote: 'Eres menor de edad: las bebidas alcohólicas no están disponibles para ti. Puedes escoger cualquier otra bebida.',
            toastMinorDrink: 'Los menores de edad no pueden pedir bebidas alcohólicas. Escoge otra bebida, por favor.',
            idTitle: 'Verificación de edad (18+)',
            idText: 'Bebida alcohólica: debes ser mayor de edad (18+). Sube una foto de tu identificación.',
            idArrivalNote: 'Importante: al llegar a la barbería deberás presentar tu identificación para verificar tu edad. Sin identificación no se sirve la bebida alcohólica.',
            idUnknownAgeNote: 'No tenemos tu fecha de nacimiento: tu edad se verificará con tu identificación al llegar a la barbería. Trae tu ID: sin identificación no se sirve la bebida alcohólica.',
            quickBookBtn: 'Soy {name}',
            quickBookText: 'Reserva rápido: se llenan tu servicio de siempre, tu barbero, tu nombre y tu correo. Solo escoges la fecha y la hora.',
            idUpload: 'Subir identificación', idChange: 'Cambiar identificación',
            sumId: 'Identificación', sumIdAttached: 'Adjunta',
            toastIdRequired: 'Elegiste una bebida alcohólica: sube una foto de tu identificación (18+) para confirmar, o escoge otra bebida.',
            sumPhoto: 'Foto de referencia', sumPhotoAttached: 'Adjunta', sumCode: 'Código',
            reviewTitle: 'Revisa tu cita',
            fullNameLabel: 'Nombre completo *', fullNamePlaceholder: 'Tu nombre y apellido',
            emailLabel: 'Correo electrónico *', emailHint: 'Te enviaremos la confirmación de tu cita a este correo.',
            accountSuggest: '¿Eres {name}?',
            accountSuggestText: 'Ya tienes tu cuenta con nosotros. Toca «Usar mis datos» y se llenan tu nombre y tu correo: solo te falta confirmar la cita.',
            accountSuggestLast: 'La última vez pediste: {service}.',
            accountUseBtn: 'Usar mis datos',
            accountChangeTitle: 'Un momento: cambiaste tus datos',
            accountChangeText: 'Escribiste un nombre o un correo distinto al de tu cuenta ({name} · {email}). Si reservas con datos nuevos, se crea otra cuenta.',
            accountChangeDeleteInfo: 'Puedes eliminar tu cuenta actual y seguir con los datos nuevos. No desaparece del todo: pasa a la papelera y el equipo de la barbería puede recuperarla si la necesitas.',
            accountChangeDeleteBtn: 'Eliminar mi cuenta actual y seguir',
            accountChangeAddBtn: 'Agregar otra cuenta y conservar la actual',
            accountChangeBackBtn: 'Volver y revisar mis datos',
            moreTitle: 'Detalles adicionales (opcional)',
            moreHint: 'Nota para tu barbero, foto de referencia, foto de perfil y cumpleaños — solo si quieres.',
            profilePhotoLabel: 'Foto de perfil (opcional)',
            birthDateLabel: 'Cumpleaños (opcional)',
            doneAccountText: 'Creamos tu cuenta automáticamente con tu nombre y tu correo (sin contraseña): así los avisos de tus citas te llegan solo a ti. Puedes ver tu cuenta en Configuración.',
            vipTitle: '📍 Detalles del servicio VIP a domicilio',
            vipTownLabel: 'Pueblo *', vipTownPlaceholder: 'Selecciona tu pueblo',
            vipGuestsLabel: 'Cantidad de personas',
            vipAddressLabel: 'Dirección y descripción del lugar *',
            vipAddressPlaceholder: 'Dirección, urbanización, casa/apto, puntos de referencia...',
            noteLabel: 'Nota para el barbero (opcional)', notePlaceholder: 'Ej. prefiero low fade, barba #2...',
            photoTitle: 'Foto de referencia (opcional)',
            photoHelp: 'Sube una foto del recorte que quieres. Solo la ven tu barbero y la barbería.',
            removePhoto: 'Quitar foto', changePhoto: 'Cambiar foto', uploadPhoto: 'Subir foto',
            agreeText: 'He revisado la fecha, hora, servicio y precio de esta reservación, y acepto los <a href="terminos.html" target="_blank" rel="noopener">términos</a>, las <a href="policies.html" target="_blank" rel="noopener">políticas</a> y las <a href="policies.html#r10" target="_blank" rel="noopener">normas del local</a>. *',
            changeCancelNote: 'Puedes cancelar tu cita desde «Mi cita» con el botón «Cancelar mi cita». Para cambiar la fecha o la hora, comunícate con la barbería.',
            confirmBtn: 'Confirmar cita', confirmingBtn: 'Confirmando...',
            toastName: 'Escribe tu nombre completo para confirmar la cita.',
            toastEmail: 'Escribe un correo electrónico válido para confirmar tu cita.',
            toastAgree: 'Marca la casilla de confirmación para continuar.',
            toastVip: 'Completa el pueblo y la dirección del servicio VIP.',
            confirmError: 'No se pudo confirmar la cita.',
            noticeUpdateError: 'No se pudo actualizar el aviso.',
            toastConfirmed: '¡Tu cita fue confirmada!',
            toastReceived: 'Recibimos tu solicitud de cita.',
            doneConfirmedTitle: '¡Tu cita fue confirmada!',
            doneReceivedTitle: '¡Recibimos tu solicitud!',
            doneBarberWillConfirm: 'Tu barbero la confirmará pronto. ',
            doneKeepCode: 'Guarda tu código ',
            doneKeepCodeAfter: ' para consultar el estado de tu cita o cancelarla desde «Mi cita». Para cambiarla, comunícate con la barbería.',
            doneEmailTo: 'Te enviaremos la confirmación a {email}.',
            donePayLabel: 'Pago:', donePayText: 'presencial en la barbería.',
            doneNotifyTitle: 'Activa las notificaciones de tu cita',
            doneNotifyText: 'Te avisamos en este teléfono cuando el barbero confirme tu cita y te recordamos antes de la hora. Instala la app en tu pantalla de inicio para que los avisos te lleguen aunque no tengas la página abierta.',
            doneNotifyBtn: 'Activar notificaciones', doneInstallBtn: 'Instalar la app',
            doneNotifyOn: '✅ Ya tienes las notificaciones activas en este teléfono.',
            doneNotifyDenied: 'Quedaron apagadas. Puedes activarlas luego en Configuración → Notificaciones.',
            doneNotifyUnsupported: 'En iPhone primero instala la app en tu pantalla de inicio y ábrela desde ahí: ahí sí puedes activar las notificaciones.',
            doneNotifyError: 'No se pudieron activar ahora. Inténtalo desde Configuración → Notificaciones.',
            backHome: 'Volver al inicio', bookAnother: 'Reservar otra cita'
        },
        en: {
            stepService: 'Service', stepBarber: 'Barber', stepDateTime: 'Date & time', stepReview: 'Review',
            photoMustBeImage: 'The file must be an image.',
            photoTooBig: 'The photo is too large (maximum 15 MB).',
            photoReadError: 'The photo could not be read. Try another image (JPG or PNG).',
            servicesTitle: 'What are you getting done?',
            servicesSub: 'You can choose one or more services. Prices are for reference.',
            barberChosenLabel: 'Barber', changeBarber: 'Change barber',
            unknownHelp: 'Your barber will help you choose it. Before confirming you can upload a reference photo (optional).',
            payInPersonStrong: 'Pay in person at the barbershop.',
            payServicesText: 'This page does not charge or store payment details.',
            payReviewText: 'Nothing is charged on this page.',
            chooseAtLeastOne: 'Choose at least one service.',
            serviceWord: 'service', servicesWord: 'services',
            continueBtn: 'Continue',
            barberNotOffers: '{name} does not offer all of those services. Choose another barber.',
            barbersTitle: 'Choose your barber',
            nextSlot: 'Next opening', noUpcomingSlots: 'No upcoming openings',
            noBarberForAll: 'No barber offers all the chosen services together. Try fewer services.',
            back: 'Back',
            dateTimeTitle: 'When works for you?',
            datesAria: 'Dates',
            ariaClosed: 'barbershop closed', ariaSlots: 'time slots', ariaNoSlots: 'no time slots',
            closedWord: 'Closed', freeWord: 'open', fullWord: 'Full',
            morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening',
            recommendedTimes: 'Recommended times', moreTimes: 'More times',
            closedDayTitle: 'The barbershop is closed that day.',
            closedDayText: 'The barbershop is closed on Sundays and Mondays. Choose a day from Tuesday to Saturday.',
            noSlotsDayTitle: 'There are no openings available this day.',
            noSlotsDayText: 'Choose another date or contact the barbershop.',
            shopHoursTitle: 'Barbershop hours',
            reviewBtn: 'Review',
            sumName: 'Name', sumEmail: 'Email', sumService: 'Service', sumServices: 'Services',
            sumBarber: 'Barber', sumDate: 'Date', sumTime: 'Time', sumDuration: 'Duration',
            sumPrice: 'Price', sumPayInPerson: 'pay in person',
            sumDrink: 'Drink',
            drinkTitle: 'Your service includes a drink — pick yours',
            drinkSub: 'Our prices have been updated: your service now includes a drink of your choice, and your barber will have it ready when you arrive.',
            drinkNone: 'No drink',
            drinkAlcoholTag: '18+ only',
            minorDrinkNote: 'You are underage: alcoholic drinks are not available to you. You can pick any other drink.',
            toastMinorDrink: 'Minors cannot order alcoholic drinks. Please choose another drink.',
            idTitle: 'Age verification (18+)',
            idText: 'Alcoholic drink: you must be of legal drinking age (18+). Upload a photo of your ID.',
            idArrivalNote: 'Important: when you arrive at the barbershop you must present your ID to verify your age. Without an ID, the alcoholic drink will not be served.',
            idUnknownAgeNote: 'We do not have your date of birth: your age will be verified with your ID when you arrive at the barbershop. Bring your ID: without it, the alcoholic drink will not be served.',
            quickBookBtn: "I'm {name}",
            quickBookText: 'Book fast: your usual service, your barber, your name and your email are filled in. You only pick the date and time.',
            idUpload: 'Upload ID', idChange: 'Change ID',
            sumId: 'ID', sumIdAttached: 'Attached',
            toastIdRequired: 'You picked an alcoholic drink: upload a photo of your ID (18+) to confirm, or choose another drink.',
            sumPhoto: 'Reference photo', sumPhotoAttached: 'Attached', sumCode: 'Code',
            reviewTitle: 'Review your appointment',
            fullNameLabel: 'Full name *', fullNamePlaceholder: 'Your first and last name',
            emailLabel: 'Email *', emailHint: 'We will send your appointment confirmation to this email.',
            accountSuggest: 'Is this you, {name}?',
            accountSuggestText: 'You already have an account with us. Tap "Use my details" and your name and email are filled in: you only need to confirm the appointment.',
            accountSuggestLast: 'Last time you booked: {service}.',
            accountUseBtn: 'Use my details',
            accountChangeTitle: 'One moment: you changed your details',
            accountChangeText: 'You entered a different name or email than the one on your account ({name} · {email}). Booking with new details creates another account.',
            accountChangeDeleteInfo: 'You can delete your current account and continue with the new details. It does not disappear completely: it goes to the trash and the barbershop team can recover it if you need it.',
            accountChangeDeleteBtn: 'Delete my current account and continue',
            accountChangeAddBtn: 'Add another account and keep the current one',
            accountChangeBackBtn: 'Go back and check my details',
            moreTitle: 'Additional details (optional)',
            moreHint: 'Note for your barber, reference photo, profile photo and birthday — only if you like.',
            profilePhotoLabel: 'Profile photo (optional)',
            birthDateLabel: 'Birthday (optional)',
            doneAccountText: 'We automatically created your account with your name and email (no password): that way, notices about your appointments reach only you. You can see your account in Settings.',
            vipTitle: '📍 VIP at-home service details',
            vipTownLabel: 'Town *', vipTownPlaceholder: 'Select your town',
            vipGuestsLabel: 'Number of people',
            vipAddressLabel: 'Address and description of the place *',
            vipAddressPlaceholder: 'Address, neighborhood, house/apt, landmarks...',
            noteLabel: 'Note for the barber (optional)', notePlaceholder: 'E.g. I prefer a low fade, beard #2...',
            photoTitle: 'Reference photo (optional)',
            photoHelp: 'Upload a photo of the cut you want. Only your barber and the barbershop can see it.',
            removePhoto: 'Remove photo', changePhoto: 'Change photo', uploadPhoto: 'Upload photo',
            agreeText: 'I have reviewed the date, time, service and price of this booking, and I accept the <a href="terminos.html" target="_blank" rel="noopener">terms</a>, the <a href="policies.html" target="_blank" rel="noopener">policies</a> and the <a href="policies.html#r10" target="_blank" rel="noopener">house rules</a> of the shop. *',
            changeCancelNote: 'You can cancel your appointment from “My appointment” with the “Cancel my appointment” button. To change the date or time, contact the barbershop.',
            confirmBtn: 'Confirm appointment', confirmingBtn: 'Confirming...',
            toastName: 'Write your full name to confirm the appointment.',
            toastEmail: 'Write a valid email to confirm your appointment.',
            toastAgree: 'Check the confirmation box to continue.',
            toastVip: 'Complete the town and address for the VIP service.',
            confirmError: 'The appointment could not be confirmed.',
            noticeUpdateError: 'The notice could not be updated.',
            toastConfirmed: 'Your appointment was confirmed!',
            toastReceived: 'We received your appointment request.',
            doneConfirmedTitle: 'Your appointment was confirmed!',
            doneReceivedTitle: 'We received your request!',
            doneBarberWillConfirm: 'Your barber will confirm it soon. ',
            doneKeepCode: 'Keep your code ',
            doneKeepCodeAfter: ' to check the status of your appointment or cancel it from “My appointment”. To change it, contact the barbershop.',
            doneEmailTo: 'We will send the confirmation to {email}.',
            donePayLabel: 'Payment:', donePayText: 'in person at the barbershop.',
            doneNotifyTitle: 'Turn on notifications for your appointment',
            doneNotifyText: 'We will notify this phone when the barber confirms your appointment and remind you before it starts. Install the app on your home screen so notices reach you even when the page is closed.',
            doneNotifyBtn: 'Turn on notifications', doneInstallBtn: 'Install the app',
            doneNotifyOn: '✅ Notifications are already on for this phone.',
            doneNotifyDenied: 'They stayed off. You can turn them on later in Settings → Notifications.',
            doneNotifyUnsupported: 'On iPhone, first install the app on your home screen and open it from there: that is where notifications can be turned on.',
            doneNotifyError: 'Could not turn them on right now. Try from Settings → Notifications.',
            backHome: 'Back to home', bookAnother: 'Book another appointment'
        }
    };

    // Duración/descripción EN por id del catálogo sembrado; respaldo: el texto original.
    const SERVICE_EN = {
        'service-1': { duration: 'Includes a drink and a hair wash', description: 'Every cut includes a drink of your choice and a hair wash.' },
        'service-2': { duration: 'Premium cut', description: 'Premium Fade with a clean, professional finish.' },
        'service-3': { duration: 'Traditional Hot Towel Shave', description: 'Signature Cut with Traditional Hot Towel Shave.' },
        'service-4': { duration: 'Up to 12 years old', description: 'Kids Premium for children up to 12 years old.' },
        'service-5': { duration: 'Prior consultation', description: 'Baby Cut subject to prior consultation.' },
        'service-6': { duration: 'Color', description: 'Hair Light for a more defined, modern look.' },
        'service-7': { duration: 'Cut not included', description: 'Full platinum. Cut not included.' },
        'service-8': { duration: 'Treatment', description: 'Hair hydration treatment.' },
        'service-9': { duration: 'Treatment', description: 'Keratin to improve texture and control frizz.' },
        'service-10': { duration: 'Facial', description: 'Deep facial cleansing.' },
        'service-11': { duration: 'Complete experience', description: 'Includes Signature Cut, beard design, hair wash, hot towels, scalp massage, express facial cleansing, a drink of your choice and premium finishing products.' }
    };

    const CATEGORY_EN = { 'Cortes': 'Cuts', 'Barba': 'Beard', 'Combos': 'Combos', 'Diseños': 'Designs', 'Tratamientos': 'Treatments', 'Faciales': 'Facials', 'Color': 'Color', 'VIP': 'VIP', 'Otros': 'Other' };

    function currentLang() {
        return (window.GabyPreferences && window.GabyPreferences.getPreferredLanguage()) || 'es';
    }

    function t(key) {
        const lang = currentLang();
        return (translations[lang] && translations[lang][key]) || translations.es[key] || key;
    }

    function locale() {
        return currentLang() === 'en' ? 'en-US' : 'es-PR';
    }

    function serviceText(service, field) {
        if (currentLang() === 'en' && SERVICE_EN[service.id] && SERVICE_EN[service.id][field]) return SERVICE_EN[service.id][field];
        return service[field] || '';
    }

    // v91: el nombre VISIBLE de un servicio sale del resolvedor único según
    // el idioma activo (name en inglés / nameEs en español). El valor que se
    // selecciona y se guarda sigue siendo el `name` canónico.
    function svcName(service) {
        return (B() && B().serviceDisplayName) ? B().serviceDisplayName(service) : (service ? service.name : '');
    }
    function svcNames(services) {
        return (services || []).map(svcName).join(' + ');
    }

    function categoryLabel(category) {
        return currentLang() === 'en' ? (CATEGORY_EN[category] || category) : category;
    }
    // FormSpark: un formulario por barbero (ya existen y están verificados). El
    // aviso por correo llega al barbero de la cita y a angelcolonnegron@gmail.com,
    // con el asunto "Nueva cita — GOAT Style Salón". Si un barbero no tiene
    // formulario aquí, simplemente no se envía el correo.
    // Destinatarios de los avisos por correo de la reserva (Formspark).
    // Cada formulario le llega a SU barbero. Orden del dueño (2026-12-10): el
    // de Gabriel —que es el administrador— debe llegar TAMBIÉN a
    // support@goatstylesalon.com; los de Darialex y Wilo quedan solo para
    // ellos, sin tocar. Formspark NO permite añadir destinatarios desde el
    // código: los destinatarios se configuran en el panel de Formspark
    // (formulario → Settings → Emails → Notifications → Recipients, añadiendo
    // support@goatstylesalon.com como «guest»; ese correo debe aceptar el
    // mensaje de confirmación que Formspark le envía). Pasos exactos en
    // docs/formularios-destinatarios.md. Mientras ese paso no se haga en el
    // panel, este formulario sigue llegando solo a Gabriel, como hasta ahora.
    const FORMSPARK_URLS = {
        gabriel: 'https://submit-form.com/f0i9yTbl2',
        darialex: 'https://submit-form.com/RcbBqUtzU',
        wilo: 'https://submit-form.com/SPFHqNvbZ'
    };

    // Cloudflare Turnstile (anti-spam): FormSpark solo valida el challenge si
    // el envío AJAX trae la respuesta del widget como `cf-turnstile-response`.
    // La site key es pública y vive en supabase-config.js
    // (window.GABY_TURNSTILE.siteKey); la secreta va solo en el panel de
    // FormSpark. Sin site key configurada no se carga nada y todo funciona
    // como siempre. Turnstile NUNCA bloquea la reserva: si no carga, si el
    // widget no está o si la respuesta sale vacía, el aviso por correo se
    // envía igual que hoy y la cita se guarda igual.
    let turnstileWidgetId = null;
    let turnstileToken = '';
    let turnstileScriptRequested = false;

    function turnstileSiteKey() {
        try {
            const key = window.GABY_TURNSTILE && window.GABY_TURNSTILE.siteKey;
            return typeof key === 'string' ? key.trim() : '';
        } catch (_) { return ''; }
    }

    function loadTurnstileScript() {
        if (!turnstileSiteKey() || turnstileScriptRequested) return;
        turnstileScriptRequested = true;
        try {
            const script = document.createElement('script');
            script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
        } catch (_) { /* Turnstile nunca bloquea la reserva */ }
    }

    // Pinta el widget en el paso de confirmación (paso 4). Solo actúa si hay
    // site key; el script puede tardar en llegar, así que se reintenta unas
    // veces y se rinde en silencio.
    function mountTurnstile(container) {
        if (!container || !turnstileSiteKey()) return;
        loadTurnstileScript();
        try {
            if (window.turnstile && turnstileWidgetId !== null) {
                window.turnstile.remove(turnstileWidgetId);
            }
        } catch (_) { /* el widget anterior ya no existe: se sigue */ }
        turnstileWidgetId = null;
        turnstileToken = '';
        let attempts = 0;
        const tryRender = () => {
            try {
                if (window.turnstile && typeof window.turnstile.render === 'function') {
                    turnstileWidgetId = window.turnstile.render(container, {
                        sitekey: turnstileSiteKey(),
                        callback: token => { turnstileToken = token || ''; },
                        'expired-callback': () => { turnstileToken = ''; },
                        'error-callback': () => { turnstileToken = ''; }
                    });
                    return;
                }
            } catch (_) { return; /* Turnstile nunca bloquea la reserva */ }
            attempts += 1;
            if (attempts < 25 && container.isConnected) setTimeout(tryRender, 300);
        };
        tryRender();
    }

    // La respuesta vigente del widget: primero la que dé la API en el momento
    // (el paso 5 ya repintó la pantalla y el contenedor pudo desaparecer) y
    // si no, la última que dejó el callback del widget.
    function currentTurnstileToken() {
        try {
            if (window.turnstile && typeof window.turnstile.getResponse === 'function' && turnstileWidgetId !== null) {
                const fresh = window.turnstile.getResponse(turnstileWidgetId);
                if (fresh) return fresh;
            }
        } catch (_) { /* se usa la respuesta guardada */ }
        return turnstileToken || '';
    }

    function resetTurnstile() {
        turnstileToken = '';
        try {
            if (window.turnstile && typeof window.turnstile.reset === 'function' && turnstileWidgetId !== null) {
                window.turnstile.reset(turnstileWidgetId);
            }
        } catch (_) { /* Turnstile nunca bloquea la reserva */ }
    }

    // Aviso por correo al barbero cuando se crea una cita en línea. Nunca
    // bloquea la reserva: se envía en segundo plano y cualquier error se ignora.
    function notifyBarberByEmail(appointment) {
        try {
            const url = appointment && FORMSPARK_URLS[appointment.barber];
            if (!url || !appointment.code) return;
            const fields = {
                nombre: appointment.client || '',
                // PR #17 (E): el correo del cliente va con el campo `email`: es el que
                // FormSpark usa para la confirmación automática al remitente
                // (autoresponder) y como reply-to del aviso al barbero.
                email: appointment.clientEmail || '',
                servicio: appointment.service || '',
                barbero: appointment.barberName || appointment.barber || '',
                fecha: String(appointment.dateTime || '').slice(0, 10),
                hora: String(appointment.dateTime || '').slice(11, 16),
                codigo: appointment.code
            };
            // Respuesta de Turnstile para que FormSpark valide el challenge.
            // Si no hay widget o la respuesta sale vacía, el campo no se añade
            // y el aviso sale como siempre.
            const tsResponse = currentTurnstileToken();
            if (tsResponse) fields['cf-turnstile-response'] = tsResponse;
            const body = new URLSearchParams(fields);
            fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
            resetTurnstile();
        } catch (_) { /* el correo nunca bloquea la reserva */ }
    }

    const isVip = service => service && (service.category === 'VIP' || /VIP/i.test(service.name));
    const PR_TOWNS = ['Adjuntas', 'Aguada', 'Aguadilla', 'Aguas Buenas', 'Aibonito', 'Añasco', 'Arecibo', 'Arroyo', 'Barceloneta', 'Barranquitas', 'Bayamón', 'Cabo Rojo', 'Caguas', 'Camuy', 'Canóvanas', 'Carolina', 'Cataño', 'Cayey', 'Ceiba', 'Ciales', 'Cidra', 'Coamo', 'Comerío', 'Corozal', 'Culebra', 'Dorado', 'Fajardo', 'Florida', 'Guánica', 'Guayama', 'Guayanilla', 'Guaynabo', 'Gurabo', 'Hatillo', 'Hormigueros', 'Humacao', 'Isabela', 'Jayuya', 'Juana Díaz', 'Juncos', 'Lajas', 'Lares', 'Las Marías', 'Las Piedras', 'Loíza', 'Luquillo', 'Manatí', 'Maricao', 'Maunabo', 'Mayagüez', 'Moca', 'Morovis', 'Naguabo', 'Naranjito', 'Orocovis', 'Patillas', 'Peñuelas', 'Ponce', 'Quebradillas', 'Rincón', 'Río Grande', 'Sabana Grande', 'Salinas', 'San Germán', 'San Juan', 'San Lorenzo', 'San Sebastián', 'Santa Isabel', 'Toa Alta', 'Toa Baja', 'Trujillo Alto', 'Utuado', 'Vega Alta', 'Vega Baja', 'Vieques', 'Villalba', 'Yabucoa', 'Yauco'];

    function injectStyles() {
        if (document.getElementById('booking-widget-styles')) return;
        const style = document.createElement('style');
        style.id = 'booking-widget-styles';
        style.textContent = `
            .bw { --bw-gold: #d4af37; --bw-soft: #f3d68a; --bw-line: rgba(255,255,255,.1); --bw-card: rgba(255,255,255,.03); --bw-muted: #a59f90; --bw-text: inherit;
                display: grid; gap: 1.1rem; font-family: 'Inter', system-ui, sans-serif; text-align: left; color: var(--bw-text); min-width: 0; }
            body.light-mode .bw { --bw-line: rgba(0,0,0,.1); --bw-card: #fff; --bw-muted: #5c5c5c; --bw-soft: #7a5c12; }
            .bw-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: .4rem; }
            .bw-step { display: grid; gap: .35rem; font-size: .72rem; color: var(--bw-muted); text-transform: uppercase; letter-spacing: .06em; font-weight: 700; }
            .bw-step::before { content: ''; height: 4px; border-radius: 99px; background: var(--bw-line); }
            .bw-step.done::before, .bw-step.current::before { background: var(--bw-gold); }
            .bw-step.current { color: var(--bw-soft); }
            .bw h3.bw-title { font-family: 'Cinzel', serif; font-size: 1.3rem; margin: 0; }
            .bw-sub { color: var(--bw-muted); font-size: .88rem; line-height: 1.6; margin: 0; }
            .bw-cat { font-size: .78rem; text-transform: uppercase; letter-spacing: .12em; color: var(--bw-soft); margin: .6rem 0 .1rem; font-weight: 700; }
            .bw-list { display: grid; gap: .55rem; }
            .bw-option { display: grid; grid-template-columns: auto 1fr auto; gap: .8rem; align-items: center; padding: .85rem 1rem; border-radius: 14px; border: 1px solid var(--bw-line); background: var(--bw-card); cursor: pointer; text-align: left; color: inherit; font: inherit; width: 100%; }
            .bw-option:hover { border-color: rgba(212,175,55,.5); }
            .bw-option.selected, .bw-option:has(input:checked) { border-color: var(--bw-gold); background: rgba(212,175,55,.1); }
            .bw-option input { width: 18px; height: 18px; accent-color: var(--bw-gold); margin: 0; }
            .bw-option strong { display: block; font-size: .95rem; }
            .bw-option small { display: block; color: var(--bw-muted); font-size: .78rem; margin-top: .15rem; }
            .bw-price { font-weight: 800; color: var(--bw-gold); white-space: nowrap; text-align: right; }
            .bw-price small { font-weight: 500; }
            .bw-tag { display: inline-block; margin-left: .4rem; font-size: .68rem; padding: .1rem .45rem; border-radius: 99px; background: rgba(212,175,55,.18); color: var(--bw-soft); font-weight: 700; vertical-align: middle; }
            /* v78 (Ángel, 2026-12-20): los barberos se escogen HACIA ABAJO —
               lista vertical de una sola columna en móvil y en escritorio,
               nunca en fila ni en carrusel horizontal. */
            .bw-barbers { display: grid; gap: .6rem; grid-template-columns: 1fr; }
            .bw-barber { display: grid; grid-template-columns: 56px 1fr; gap: .8rem; align-items: center; }
            /* v78: en celular los barberos también van HACIA ABAJO (lista
               vertical); ya no hay fila horizontal con snap en este paso.
               Las fechas (.bw-dates) conservan su fila deslizable. */
            .bw-avatar { width: 56px; height: 56px; border-radius: 50%; background-size: cover; background-position: center top; border: 2px solid rgba(212,175,55,.5); }
            .bw-next { color: #3fb950; font-size: .78rem; font-weight: 700; margin-top: .2rem; display: block; }
            .bw-next.none { color: var(--bw-muted); font-weight: 500; }
            .bw-dates { display: flex; gap: .5rem; overflow-x: auto; padding: .2rem .1rem .6rem; scroll-snap-type: x mandatory; }
            .bw-date { flex: 0 0 auto; width: 74px; display: grid; gap: .1rem; justify-items: center; padding: .65rem .3rem; border-radius: 14px; border: 1px solid var(--bw-line); background: var(--bw-card); color: inherit; cursor: pointer; font: inherit; scroll-snap-align: start; }
            .bw-date span { font-size: .7rem; text-transform: uppercase; color: var(--bw-muted); }
            .bw-date strong { font-size: 1.25rem; }
            .bw-date small { font-size: .66rem; color: #3fb950; }
            .bw-date:disabled { opacity: .35; cursor: not-allowed; }
            .bw-date:disabled small { color: var(--bw-muted); }
            .bw-date.selected { border-color: var(--bw-gold); background: rgba(212,175,55,.14); }
            .bw-period { font-size: .78rem; color: var(--bw-muted); margin: .4rem 0 .3rem; font-weight: 700; }
            .bw-times { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: .45rem; }
            .bw-times[hidden] { display: none; }
            .bw-time { padding: .65rem .3rem; border-radius: 12px; border: 1px solid var(--bw-line); background: var(--bw-card); color: inherit; cursor: pointer; font: inherit; font-weight: 700; font-size: .88rem; }
            .bw-time:hover { border-color: var(--bw-gold); }
            .bw-time.selected { background: linear-gradient(135deg, #f6dfa0 0%, #d4af37 62%, #87640f 100%); color: #111; border-color: transparent; }
            .bw-empty { border: 1px dashed rgba(212,175,55,.5); border-radius: 16px; padding: 1.2rem; display: grid; gap: .7rem; justify-items: start; background: rgba(212,175,55,.05); }
            .bw-quick { display: grid; gap: .45rem; justify-items: start; border: 1px solid var(--bw-gold, #d4af37); background: rgba(212,175,55,.08); border-radius: 16px; padding: .9rem 1rem; margin-bottom: 1rem; }
            .bw-minor-note { border: 1px solid rgba(229,72,77,.55); background: rgba(229,72,77,.08); color: inherit; border-radius: 12px; padding: .7rem .85rem; font-size: .88rem; line-height: 1.5; }
            .bw-drink-blocked { opacity: .45; }
            .bw-id-arrival { display: block; margin-top: .5rem; font-weight: 700; }
            .bw-summary { border: 1px solid var(--bw-line); border-radius: 16px; overflow: hidden; }
            .bw-summary div { display: grid; grid-template-columns: 130px 1fr; gap: .8rem; padding: .7rem 1rem; border-top: 1px solid var(--bw-line); font-size: .9rem; }
            .bw-summary div:first-child { border-top: 0; }
            .bw-summary dt { color: var(--bw-muted); }
            .bw-summary dd { margin: 0; font-weight: 600; }
            .bw-pay { display: flex; gap: .6rem; align-items: center; padding: .75rem 1rem; border-radius: 14px; background: rgba(63,185,80,.1); border: 1px solid rgba(63,185,80,.3); font-size: .86rem; }
            .bw-more { border: 1px solid var(--bw-line); border-radius: 16px; background: var(--bw-card); }
            .bw-more-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: .8rem; padding: .9rem 1rem; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
            .bw-more-toggle strong { font-size: .9rem; display: block; }
            .bw-more-toggle .bw-sub { display: block; margin-top: .15rem; }
            .bw-more-toggle > i { color: var(--bw-gold); transition: transform .2s ease; flex-shrink: 0; }
            .bw-more-toggle[aria-expanded="true"] > i { transform: rotate(180deg); }
            .bw-more-body { padding: 0 1rem 1rem; display: grid; gap: .9rem; }
            .bw-more-body[hidden] { display: none; }
            .bw-check a { color: var(--bw-gold); font-weight: 600; }
            .bw-pay i { color: #3fb950; }
            .bw-notify { width: 100%; text-align: left; display: grid; gap: .55rem; padding: 1rem 1.1rem; border-radius: 14px; background: rgba(212,175,55,.08); border: 1px solid rgba(212,175,55,.45); font-size: .9rem; }
            .bw-notify-title { color: var(--bw-gold); font-size: 1rem; }
            .bw-notify p { margin: 0; line-height: 1.5; }
            .bw-notify-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
            .bw-notify-status { font-weight: 600; color: var(--bw-gold); }
            .bw-notify-status:empty { display: none; }
            .bw-field { display: grid; gap: .35rem; font-size: .85rem; font-weight: 600; min-width: 0; }
            .bw-field input, .bw-field select, .bw-field textarea { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; border-radius: 12px; border: 1px solid var(--bw-line); background: var(--bw-card); color: inherit; padding: .75rem .9rem; font: inherit; font-weight: 400; }
            /* iOS Safari: sin appearance:none el input de fecha impone su ancho
               intrínseco y se sale de la tarjeta (Cumpleaños de la reserva). */
            .bw-field input[type="date"], .bw-field input[type="time"], .bw-field input[type="datetime-local"] { -webkit-appearance: none; appearance: none; display: block; }
            body:not(.light-mode) .bw-field select option { background: #161616; color: #f5f1e8; }
            .bw-field textarea { min-height: 70px; resize: vertical; }
            .bw-grid { display: grid; gap: .8rem; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); }
            .bw-check { display: flex; gap: .6rem; align-items: flex-start; font-size: .85rem; line-height: 1.5; cursor: pointer; }
            .bw-check input { margin-top: .2rem; width: 17px; height: 17px; accent-color: var(--bw-gold); flex-shrink: 0; }
            .bw-turnstile { display: grid; justify-items: center; }
            .bw-turnstile:empty { display: none; }
            .bw-actions { display: flex; gap: .6rem; flex-wrap: wrap; justify-content: space-between; align-items: center; }
            .bw-btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; border-radius: 999px; padding: .85rem 1.4rem; font: inherit; font-weight: 800; font-size: .88rem; cursor: pointer; border: 1px solid rgba(212,175,55,.45); background: transparent; color: inherit; text-decoration: none; }
            .bw-btn.primary { background: linear-gradient(135deg, #f6dfa0 0%, #d4af37 62%, #87640f 100%); color: #111; border-color: transparent; }
            .bw-btn:disabled { opacity: .5; cursor: not-allowed; }
            .bw-btn:focus-visible, .bw-option:focus-visible, .bw-date:focus-visible, .bw-time:focus-visible { outline: 2px solid var(--bw-gold); outline-offset: 2px; }
            .bw-done { text-align: center; display: grid; gap: .9rem; justify-items: center; }
            .bw-done .bw-check-icon { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 1.8rem; color: #111; background: linear-gradient(135deg, #f6dfa0 0%, #d4af37 62%, #87640f 100%); }
            .bw-done .bw-summary { width: 100%; text-align: left; }
            .bw-date.closed { opacity: .55; border-style: dashed; }
            .bw-date.closed small { color: #f07171; }
            .bw-closed { border: 1px solid rgba(220,53,69,.4); background: rgba(220,53,69,.08); border-radius: 16px; padding: 1.1rem 1.2rem; display: grid; gap: .45rem; }
            .bw-closed strong { color: #f07171; }
            body.light-mode .bw-closed strong { color: #b42318; }
            .bw-hours { margin-top: 1rem; padding: .8rem 1rem; border-radius: 14px; border: 1px solid var(--bw-line); background: var(--bw-card); max-width: 420px; }
            .bw-hours-title { display: block; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--bw-muted); margin-bottom: .3rem; }
            .bw-chosen { display: flex; align-items: center; justify-content: space-between; gap: .8rem; flex-wrap: wrap; padding: .75rem 1rem; border-radius: 14px; border: 1px solid rgba(212,175,55,.45); background: rgba(212,175,55,.08); font-size: .9rem; }
            .bw-chosen button { background: none; border: 0; color: var(--bw-soft); font: inherit; font-size: .82rem; font-weight: 700; text-decoration: underline; cursor: pointer; }
            .bw-alert { padding: .8rem 1rem; border-radius: 12px; border: 1px solid rgba(241,190,93,.5); background: rgba(241,190,93,.08); font-size: .86rem; line-height: 1.55; }
            .bw-unknown { border-style: dashed; border-color: rgba(212,175,55,.55); }
            .bw-unknown .bw-q { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: rgba(212,175,55,.16); color: var(--bw-gold); font-size: 1rem; }
            .bw-drinks { display: grid; gap: .55rem; }
            .bw-drinks .bw-list { margin-top: .15rem; }
            .bw-drink-icon { color: var(--bw-gold); font-size: 1.05rem; }
            .bw-photo { border: 1px dashed var(--bw-line); border-radius: 16px; padding: 1rem; display: grid; gap: .7rem; background: var(--bw-card); }
            .bw-photo-drop { display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; }
            .bw-photo input[type=file] { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
            .bw-photo-preview { position: relative; width: 120px; height: 120px; border-radius: 14px; overflow: hidden; border: 1px solid var(--bw-line); }
            .bw-photo-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
            .bw-photo-preview button { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border-radius: 50%; border: 0; background: rgba(0,0,0,.7); color: #fff; cursor: pointer; }
            .bw-account { border: 1px solid rgba(212,175,55,.45); background: rgba(212,175,55,.08); border-radius: 14px; padding: .85rem 1rem; display: grid; gap: .5rem; }
            .bw-account[hidden] { display: none; }
            .bw-account strong { font-size: .92rem; }
            .bw-account p { margin: 0; font-size: .84rem; line-height: 1.45; }
            /* v78, cambio 4: aviso al reservar con otro nombre u otro correo
               (eliminar la cuenta actual o agregar otra). */
            .bw-account-change { position: fixed; inset: 0; z-index: 1200; background: rgba(0,0,0,.74); display: flex; align-items: center; justify-content: center; padding: 1rem; }
            .bw-account-change-card { background: var(--bw-card, #17130a); border: 1px solid rgba(212,175,55,.55); border-radius: 18px; padding: 1.2rem; max-width: 430px; width: 100%; display: grid; gap: .7rem; box-shadow: 0 24px 60px rgba(0,0,0,.55); }
            .bw-account-change-card strong { font-size: 1rem; }
            .bw-account-change-card p { margin: 0; font-size: .88rem; line-height: 1.55; color: var(--bw-muted); }
            .bw-account-change-card .bw-btn { width: 100%; justify-content: center; }
            .bw-account-change-card .bw-btn.danger { border: 1px solid rgba(229,72,77,.65); color: #ff9d9d; background: rgba(229,72,77,.1); }
            @media (max-width: 560px) { .bw-summary div { grid-template-columns: 1fr; gap: .15rem; } .bw-actions .bw-btn { flex: 1 1 auto; } }
        `;
        document.head.appendChild(style);
    }

    // Reduce la foto de referencia (max. 900 px, JPEG) para que no ocupe mucho espacio.
    function compressPhoto(file) {
        return new Promise((resolve, reject) => {
            if (file.type && !/^image\//.test(file.type)) return reject(Object.assign(new Error('type'), { userMessage: t('photoMustBeImage') }));
            if (file.size > 15 * 1024 * 1024) return reject(Object.assign(new Error('size'), { userMessage: t('photoTooBig') }));
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const max = 900;
                const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(url);
                let data = canvas.toDataURL('image/jpeg', 0.72);
                if (data.length > 380000) data = canvas.toDataURL('image/jpeg', 0.5);
                resolve(data);
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
            img.src = url;
        });
    }

    // ---------------------------------------------------------------------
    function mount(root, options) {
        injectStyles();
        const opts = options || {};
        const state = Data().getState();
        const params = new URLSearchParams(window.location.search);

        const view = {
            step: 1,
            services: [],
            barberId: null,
            date: null,
            time: null,
            name: '',
            email: '',
            profilePhoto: '',
            birthDate: '',
            accountFound: null,
            quickApplied: false,
            accountChoice: null,
            accountBefore: null,
            drink: '',
            drinkIdPhoto: '',
            notes: '',
            referencePhoto: '',
            result: null,
            moreOpen: false,
            timesMoreOpen: false
        };

        // Precarga: ?service=...&barber=... ("Reservar con ...", "Reservar este servicio").
        const pre = (opts.service || params.get('service') || '').split(' + ').filter(Boolean);
        const activeServices = state.services.filter(s => s.active);
        pre.forEach(name => { if (B().isUnknownCut(name) || activeServices.some(s => s.name === name)) view.services.push(name); });
        const preBarber = opts.barber || params.get('barber');
        if (preBarber && state.barbers.some(b => b.id === preBarber && b.active !== false)) view.barberId = preBarber;
        if (view.services.length) view.step = view.barberId ? 3 : 2;

        root.classList.add('bw');

        function selectedServices() {
            return B().findServices(view.services);
        }

        function duration() {
            return B().totalMinutes(selectedServices());
        }

        // Disponibilidad fresca: la ocupación del servidor (busySlots) solo
        // se descarga al abrir la página. Al mostrar los horarios y justo
        // antes de confirmar se vuelve a pedir; si un horario se ocupó
        // mientras tanto, la lista se repinta sin él en vez de ofrecerlo
        // como libre y perder la reserva al guardar.
        let slotsRefreshAt = 0;
        let slotsRefreshPromise = null;
        function refreshSlots(force) {
            if (!window.GabyCloud || typeof window.GabyCloud.refreshBusySlots !== 'function') return Promise.resolve(false);
            if (!force && Date.now() - slotsRefreshAt < 15000) return Promise.resolve(false);
            if (slotsRefreshPromise) return slotsRefreshPromise;
            slotsRefreshAt = Date.now();
            slotsRefreshPromise = window.GabyCloud.refreshBusySlots()
                .catch(() => false)
                .then(ok => { slotsRefreshPromise = null; return ok; });
            return slotsRefreshPromise;
        }
        function slotsSignature() {
            if (!view.barberId) return '';
            const db = Data().getState();
            const days = B().availableDates(view.barberId, duration(), db).map(d => `${d.key}:${d.count}`).join('|');
            const times = view.date ? B().getSlots(view.barberId, view.date, duration()).join(',') : '';
            return `${days}#${times}`;
        }

        function stepsBar() {
            const labels = [t('stepService'), t('stepBarber'), t('stepDateTime'), t('stepReview')];
            const current = view.step - 1;
            return `<div class="bw-steps" aria-hidden="true">${labels.map((label, i) => `<span class="bw-step ${i < current ? 'done' : ''} ${i === current ? 'current' : ''}">${label}</span>`).join('')}</div>`;
        }

        // Edad de quien reserva (v55): la fecha puede venir del campo de
        // cumpleaños de este mismo paso, de la cuenta encontrada por correo
        // o de la cuenta recordada en este dispositivo. Sin fecha no se
        // asume nada: la edad se verifica con ID al llegar (ver idUnknownAgeNote).
        function bookerBirthDate() {
            if (view.birthDate) return view.birthDate;
            if (view.accountFound && view.accountFound.birthDate) return view.accountFound.birthDate;
            const remembered = B().myAccount ? B().myAccount() : null;
            if (remembered && remembered.birthDate) {
                if (view.quickApplied) return remembered.birthDate;
                if (view.email && remembered.email === view.email.trim().toLowerCase()) return remembered.birthDate;
            }
            return '';
        }
        function bookerAge() {
            const birth = bookerBirthDate();
            return birth && B().ageFromBirthDate ? B().ageFromBirthDate(birth) : null;
        }

        // ---------------- Paso 1: servicios
        function renderServices() {
            const db = Data().getState();
            // Papelera (Fase 1): un servicio en la papelera no se ofrece.
            const services = db.services.filter(s => s.active && !s.deletedAt);
            const categories = [...new Set([...(db.settings.serviceCategories || []), ...services.map(s => s.category || 'Otros')])];
            const groups = categories.map(category => ({ category, items: services.filter(s => (s.category || 'Otros') === category) })).filter(g => g.items.length);
            const selected = selectedServices();
            const unknown = B().unknownCutService(db);
            const chosenBarber = view.barberId ? db.barbers.find(b => b.id === view.barberId) : null;
            root.innerHTML = `
                ${stepsBar()}
                ${(() => { const remembered = B().myAccount ? B().myAccount() : null; const first = remembered && remembered.name ? remembered.name.trim().split(/\s+/)[0] : ''; return first ? `<div class="bw-quick"><button class="bw-btn primary" type="button" data-quick-book><i class="fas fa-bolt" aria-hidden="true"></i> ${escapeHtml(t('quickBookBtn').replace('{name}', first))}</button><span class="bw-sub">${t('quickBookText')}</span></div>` : ''; })()}
                <h3 class="bw-title">${t('servicesTitle')}</h3>
                <p class="bw-sub">${t('servicesSub')}</p>
                ${chosenBarber ? `<div class="bw-chosen"><span><i class="fas fa-user-check" aria-hidden="true"></i> ${t('barberChosenLabel')}: <strong>${escapeHtml(chosenBarber.alias || chosenBarber.name)}</strong></span><button type="button" data-clear-barber>${t('changeBarber')}</button></div>` : ''}
                <div class="bw-list">
                    <label class="bw-option bw-unknown">
                        <input type="checkbox" data-service="${escapeHtml(unknown.name)}" ${view.services.includes(unknown.name) ? 'checked' : ''}>
                        <span><strong>${escapeHtml(svcName(unknown))}</strong><small>${t('unknownHelp')}</small></span>
                        <span class="bw-q" aria-hidden="true"><i class="fas fa-question"></i></span>
                    </label>
                </div>
                ${groups.map(group => `
                    <div class="bw-cat">${escapeHtml(categoryLabel(group.category))}</div>
                    <div class="bw-list">
                        ${group.items.map(service => `
                            <label class="bw-option">
                                <input type="checkbox" data-service="${escapeHtml(service.name)}" ${view.services.includes(service.name) ? 'checked' : ''}>
                                <span><strong>${escapeHtml(svcName(service))}</strong><small>${B().formatDuration(B().serviceMinutes(service))}${serviceText(service, 'duration') ? ` · ${escapeHtml(serviceText(service, 'duration'))}` : ''}</small></span>
                                <span class="bw-price">${escapeHtml(service.price)}</span>
                            </label>
                        `).join('')}
                    </div>
                `).join('')}
                <div class="bw-pay"><i class="fas fa-store" aria-hidden="true"></i><span><strong>${t('payInPersonStrong')}</strong> ${t('payServicesText')}</span></div>
                <div class="bw-actions">
                    <span class="bw-sub">${selected.length ? `${selected.length} ${selected.length === 1 ? t('serviceWord') : t('servicesWord')} · ${B().formatDuration(duration())} · ${escapeHtml(B().priceLabel(selected))}` : t('chooseAtLeastOne')}</span>
                    <button class="bw-btn primary" type="button" data-next ${selected.length ? '' : 'disabled'}>${t('continueBtn')} <i class="fas fa-arrow-right"></i></button>
                </div>
            `;
            // Reserva rápida «Soy {nombre}»: rellena servicio de siempre,
            // barbero preferido, nombre, correo y cumpleaños de la cuenta
            // recordada y deja al cliente en el paso de fecha y hora (si el
            // barbero no ofrece ese servicio, cae al paso de barbero).
            root.querySelector('[data-quick-book]')?.addEventListener('click', () => {
                const account = B().myAccount ? B().myAccount() : null;
                if (!account) return;
                view.name = account.name || view.name;
                view.email = account.email || view.email;
                if (account.birthDate) view.birthDate = account.birthDate;
                const usual = account.lastService ? B().findServices([account.lastService], db) : [];
                if (usual.length) view.services = [usual[0].name];
                if (account.preferredBarber && db.barbers.some(b => b.id === account.preferredBarber && b.active !== false)) {
                    const offers = !view.services.length || B().barbersForServices(selectedServices()).some(b => b.id === account.preferredBarber);
                    if (offers) view.barberId = account.preferredBarber;
                }
                view.quickApplied = true;
                view.date = null;
                view.time = null;
                go(view.barberId ? 3 : view.services.length ? 2 : 1);
            });
            root.querySelectorAll('[data-service]').forEach(input => input.addEventListener('change', () => {
                const name = input.dataset.service;
                view.services = input.checked ? [...view.services, name] : view.services.filter(s => s !== name);
                view.date = null;
                view.time = null;
                renderServices();
            }));
            root.querySelector('[data-clear-barber]')?.addEventListener('click', () => { view.barberId = null; renderServices(); });
            // Con un barbero ya escogido que ofrece esos servicios, se pasa directo a la fecha y hora.
            root.querySelector('[data-next]').addEventListener('click', () => {
                const offers = chosenBarber && B().barbersForServices(selectedServices()).some(b => b.id === chosenBarber.id);
                if (chosenBarber && !offers) {
                    Data().toast(t('barberNotOffers').replace('{name}', chosenBarber.alias || chosenBarber.name), 'warning');
                    view.barberId = null;
                }
                go(offers ? 3 : 2);
            });
        }

        // ---------------- Paso 2: barbero
        function renderBarbers() {
            const services = selectedServices();
            const barbers = B().barbersForServices(services);
            root.innerHTML = `
                ${stepsBar()}
                <h3 class="bw-title">${t('barbersTitle')}</h3>
                <p class="bw-sub">${escapeHtml(svcNames(services))} · ${B().formatDuration(duration())}</p>
                ${barbers.length ? `<div class="bw-barbers">${barbers.map(barber => {
                    const next = B().nextAvailable(barber.id, duration());
                    const rating = B().barberRating(barber.id);
                    return `
                        <button type="button" class="bw-option bw-barber ${view.barberId === barber.id ? 'selected' : ''}" data-barber="${barber.id}">
                            <span class="bw-avatar" style="background-image:url('${escapeHtml(barber.avatar || '')}')"></span>
                            <span>
                                <strong>${escapeHtml(barber.alias || barber.name)}</strong>
                                <small>${escapeHtml(barber.name)}${rating.count ? ` · ⭐ ${rating.avg.toFixed(1)} (${rating.count})` : ''}</small>
                                <span class="bw-next ${next ? '' : 'none'}">${next ? `${t('nextSlot')}: ${B().relativeDay(next.date)} ${B().formatTime(next.time)}` : t('noUpcomingSlots')}</span>
                            </span>
                        </button>`;
                }).join('')}</div>` : `<div class="bw-alert">${t('noBarberForAll')}</div>`}
                <div class="bw-actions">
                    <button class="bw-btn" type="button" data-back><i class="fas fa-arrow-left"></i> ${t('back')}</button>
                </div>
            `;
            root.querySelectorAll('[data-barber]').forEach(button => button.addEventListener('click', () => {
                view.barberId = button.dataset.barber;
                view.date = null;
                view.time = null;
                go(3);
            }));
            root.querySelector('[data-back]').addEventListener('click', () => go(1));
        }

        // ---------------- Paso 3: fecha y hora
        function renderDateTime() {
            const db = Data().getState();
            const barber = db.barbers.find(b => b.id === view.barberId);
            const days = B().availableDates(view.barberId, duration(), db);
            if (!view.date) view.date = (days.find(d => d.count) || days[0]).key;
            // v98: los espacios salen SIEMPRE de getSlots — la ventana del
            // barbero manda, también fuera del horario del local y en días
            // que el local cierra si él puso horario. El aviso de «barbería
            // cerrada» solo sale cuando el local cierra ese día Y este
            // barbero no atiende (sin ventana suya no hay nada que ofrecer).
            const slots = B().getSlots(view.barberId, view.date, duration());
            const closedDay = !slots.length && !B().isShopOpen(view.date) && !(barber && B().dayWindow(barber, view.date, db));
            // v92 (corrección del dueño a la v91, 2026-12-21): los
            // «Horarios recomendados» son los de la REJILLA POR DURACIÓN —
            // los que avanzan desde la apertura de duración en duración
            // (40 min → 8:00, 8:40, 9:20…), como se veían antes de la v91 —
            // y van TODOS visibles como botones, sin tope. Los que sobran
            // (los libres que nacen cuando termina otra cita o el almuerzo,
            // ej. 8:30 o 13:00) van a la lista desplegable «Más horarios».
            // La v91 recomendaba los de en
            // punto/y media (:00/:30); el dueño lo revirtió el mismo día:
            // recomendados = los de la rejilla por duración, y a la
            // desplegable van los que sobran. Respaldo de la v91: si la
            // rejilla no deja ningún espacio libre, se enseñan visibles los
            // primeros 4 libres, para que la sección nunca quede vacía.
            // Solo cambia la PRESENTACIÓN: la disponibilidad es la de
            // siempre (getSlots ya devuelve únicamente espacios libres).
            const grid = new Set(B().durationGrid(view.barberId, view.date, duration()));
            let recommended = slots.filter(time => grid.has(time));
            let moreSlots = slots.filter(time => !grid.has(time));
            if (!recommended.length && slots.length) {
                recommended = slots.slice(0, 4);
                moreSlots = slots.slice(4);
            }
            const moreOpen = Boolean(view.timesMoreOpen) || Boolean(view.time && moreSlots.includes(view.time));
            const timeButton = time => `<button type="button" class="bw-time ${view.time === time ? 'selected' : ''}" data-time="${time}">${B().formatTime(time)}</button>`;
            root.innerHTML = `
                ${stepsBar()}
                <h3 class="bw-title">${t('dateTimeTitle')}</h3>
                <p class="bw-sub">${escapeHtml(barber ? barber.alias || barber.name : '')} · ${escapeHtml(svcNames(selectedServices()))} · ${B().formatDuration(duration())}</p>
                <div class="bw-dates" role="listbox" aria-label="${t('datesAria')}">
                    ${days.map(day => {
                        const date = B().parseKey(day.key);
                        // Los días cerrados se pueden tocar para ver el aviso; los llenos no.
                        return `<button type="button" class="bw-date ${view.date === day.key ? 'selected' : ''} ${day.closed ? 'closed' : ''}" data-date="${day.key}" ${day.count || day.closed ? '' : 'disabled'} aria-label="${B().formatDate(day.key)}${day.closed ? `, ${t('ariaClosed')}` : day.count ? `, ${day.count} ${t('ariaSlots')}` : `, ${t('ariaNoSlots')}`}">
                            <span>${date.toLocaleDateString(locale(), { weekday: 'short' })}</span><strong>${date.getDate()}</strong><small>${day.closed ? t('closedWord') : day.count ? `${day.count} ${t('freeWord')}` : t('fullWord')}</small></button>`;
                    }).join('')}
                </div>
                <div>
                    <div class="bw-period" style="font-size:.95rem; text-transform:capitalize;">${B().formatDate(view.date)}</div>
                    ${slots.length ? `
                        <div class="bw-period">${t('recommendedTimes')}</div>
                        <div class="bw-times" data-times-recommended>${recommended.map(timeButton).join('')}</div>
                        ${moreSlots.length ? `
                            <button type="button" class="bw-more-toggle" data-times-toggle aria-expanded="${moreOpen ? 'true' : 'false'}">
                                <span><strong>${t('moreTimes')}</strong><span class="bw-sub">${moreSlots.length} ${t('ariaSlots')}</span></span>
                                <i class="fas fa-chevron-down" aria-hidden="true"></i>
                            </button>
                            <div class="bw-times" data-times-more ${moreOpen ? '' : 'hidden'}>${moreSlots.map(timeButton).join('')}</div>
                        ` : ''}
                    ` : closedDay ? `
                        <div class="bw-closed" role="alert">
                            <strong><i class="fas fa-store-slash" aria-hidden="true"></i> ${t('closedDayTitle')}</strong>
                            <span class="bw-sub">${t('closedDayText')}</span>
                        </div>` : `
                        <div class="bw-empty">
                            <strong>${t('noSlotsDayTitle')}</strong>
                            <span class="bw-sub">${t('noSlotsDayText')}</span>
                        </div>`}
                    <div class="bw-hours"><span class="bw-hours-title"><i class="fas fa-clock" aria-hidden="true"></i> ${t('shopHoursTitle')}</span>${window.GabySchedule ? window.GabySchedule.html({ compact: true }) : escapeHtml(B().shopHoursSummary())}</div>
                </div>
                <div class="bw-actions">
                    <button class="bw-btn" type="button" data-back><i class="fas fa-arrow-left"></i> ${t('back')}</button>
                    <button class="bw-btn primary" type="button" data-next ${view.time ? '' : 'disabled'}>${t('reviewBtn')} <i class="fas fa-arrow-right"></i></button>
                </div>
            `;
            root.querySelectorAll('[data-date]').forEach(button => button.addEventListener('click', () => {
                view.date = button.dataset.date;
                view.time = null;
                view.timesMoreOpen = false;
                renderDateTime();
            }));
            root.querySelectorAll('[data-time]').forEach(button => button.addEventListener('click', () => {
                view.time = button.dataset.time;
                renderDateTime();
                root.querySelector('[data-next]').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }));
            // v91: la lista desplegable «Más horarios» se abre y se cierra sin
            // repintar (como el bloque opcional del paso 4); si la hora
            // escogida vive dentro, la lista amanece abierta (ver moreOpen).
            const timesToggle = root.querySelector('[data-times-toggle]');
            const timesMore = root.querySelector('[data-times-more]');
            if (timesToggle && timesMore) timesToggle.addEventListener('click', () => {
                view.timesMoreOpen = timesMore.hidden;
                timesMore.hidden = !view.timesMoreOpen;
                timesToggle.setAttribute('aria-expanded', view.timesMoreOpen ? 'true' : 'false');
            });
            root.querySelector('[data-back]').addEventListener('click', () => go(2));
            root.querySelector('[data-next]').addEventListener('click', () => go(4));
            root.querySelector('.bw-date.selected')?.scrollIntoView({ block: 'nearest', inline: 'center' });
            // Si la ocupación cambió desde que se pintó esta lista, se
            // repinta sin los horarios ya ocupados.
            const paintedSignature = slotsSignature();
            refreshSlots(false).then(ok => {
                if (!ok || view.step !== 3 || slotsSignature() === paintedSignature) return;
                if (view.time && view.date && !B().getSlots(view.barberId, view.date, duration()).includes(view.time)) view.time = null;
                renderDateTime();
            });
        }

        // ---------------- Paso 4: revisar
        function summaryRows(appointment) {
            const services = selectedServices();
            const db = Data().getState();
            const barber = db.barbers.find(b => b.id === (appointment ? appointment.barber : view.barberId));
            const date = appointment ? String(appointment.dateTime).slice(0, 10) : view.date;
            const time = appointment ? String(appointment.dateTime).slice(11, 16) : view.time;
            return `
                <dl class="bw-summary">
                    ${appointment ? `<div><dt>${t('sumName')}</dt><dd>${escapeHtml(appointment.client)}</dd></div>` : ''}
                    ${appointment && appointment.clientEmail ? `<div><dt>${t('sumEmail')}</dt><dd>${escapeHtml(appointment.clientEmail)}</dd></div>` : ''}
                    <div><dt>${services.length > 1 ? t('sumServices') : t('sumService')}</dt><dd>${escapeHtml(svcNames(services))}</dd></div>
                    <div><dt>${t('sumBarber')}</dt><dd>${escapeHtml(barber ? barber.name + (barber.alias ? ` (${barber.alias})` : '') : '')}</dd></div>
                    <div><dt>${t('sumDate')}</dt><dd style="text-transform:capitalize;">${B().formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>
                    <div><dt>${t('sumTime')}</dt><dd>${B().formatTime(time)}</dd></div>
                    <div><dt>${t('sumDuration')}</dt><dd>${B().formatDuration(duration())}</dd></div>
                    <div><dt>${t('sumPrice')}</dt><dd id="bw-sum-price">${escapeHtml(appointment ? appointment.price : B().priceLabel(services, view.drink))} · ${t('sumPayInPerson')}</dd></div>
                    ${appointment
                        ? (appointment.drink ? `<div><dt>${t('sumDrink')}</dt><dd>${escapeHtml(B().drinkLabel(appointment.drink))}</dd></div>` : '')
                        : (B().drinkApplies(services) ? `<div><dt>${t('sumDrink')}</dt><dd id="bw-sum-drink">${view.drink ? escapeHtml(B().drinkLabel(view.drink)) : '—'}</dd></div>` : '')}
                    ${appointment
                        ? (appointment.drinkIdPhoto ? `<div><dt>${t('sumId')}</dt><dd>${t('sumIdAttached')}</dd></div>` : '')
                        : (B().drinkApplies(services) ? `<div id="bw-sum-id-row" ${view.drinkIdPhoto ? '' : 'style="display:none;"'}><dt>${t('sumId')}</dt><dd>${t('sumIdAttached')}</dd></div>` : '')}
                    ${(appointment ? appointment.referencePhoto : view.referencePhoto) ? `<div><dt>${t('sumPhoto')}</dt><dd>${t('sumPhotoAttached')}</dd></div>` : ''}
                    ${appointment ? `<div><dt>${t('sumCode')}</dt><dd>${escapeHtml(appointment.code)}</dd></div>` : ''}
                </dl>
            `;
        }

        function renderReview() {
            const services = selectedServices();
            const vip = services.some(isVip);
            // v55 (menores): si quien reserva es menor de edad, una bebida
            // alcohólica escogida antes de saberse su edad se descarta y su
            // foto de ID se borra: el alcohol no llega a la cita.
            const ageAtRender = bookerAge();
            const isMinorNow = !!(ageAtRender && !ageAtRender.adult);
            if (isMinorNow && B().isAlcoholDrink(view.drink)) { view.drink = ''; view.drinkIdPhoto = ''; }
            // v73 (fix A de Ángel, método Booksy): los datos opcionales viven
            // en UN solo bloque cerrado por defecto; solo se abre cuando la
            // persona lo toca (o sigue abierto tras usar las fotos de dentro).
            const moreOpen = view.moreOpen;
            root.innerHTML = `
                ${stepsBar()}
                <h3 class="bw-title">${t('reviewTitle')}</h3>
                ${summaryRows()}
                <label class="bw-field">${t('fullNameLabel')}<input id="bw-name" type="text" maxlength="80" autocomplete="name" required placeholder="${t('fullNamePlaceholder')}" value="${escapeHtml(view.name)}"></label>
                <label class="bw-field">${t('emailLabel')}<input id="bw-email" type="email" maxlength="120" autocomplete="email" inputmode="email" required placeholder="tu@correo.com" value="${escapeHtml(view.email)}" list="bw-email-suggestions"><span class="bw-sub">${t('emailHint')}</span></label>
                ${(() => { const remembered = (B().myAccount ? B().myAccount() : null); return remembered ? `<datalist id="bw-email-suggestions"><option value="${escapeHtml(remembered.email)}">${escapeHtml(remembered.name)}</option></datalist>` : '<datalist id="bw-email-suggestions"></datalist>'; })()}
                <div class="bw-account" id="bw-account-suggest" hidden></div>
                <div class="bw-pay"><i class="fas fa-store" aria-hidden="true"></i><span><strong>${t('payInPersonStrong')}</strong> ${t('payReviewText')}</span></div>
                ${vip ? `
                    <div class="bw-empty" style="justify-items:stretch;">
                        <strong>${t('vipTitle')}</strong>
                        <div class="bw-grid">
                            <label class="bw-field">${t('vipTownLabel')}<select id="bw-vip-town" required><option value="">${t('vipTownPlaceholder')}</option>${PR_TOWNS.map(town => `<option>${town}</option>`).join('')}</select></label>
                            <label class="bw-field">${t('vipGuestsLabel')}<input id="bw-vip-guests" type="number" min="1" value="1"></label>
                        </div>
                        <label class="bw-field">${t('vipAddressLabel')}<textarea id="bw-vip-address" required placeholder="${t('vipAddressPlaceholder')}"></textarea></label>
                    </div>` : ''}
                ${B().drinkApplies(services) ? `
                <div class="bw-drinks">
                    <strong style="font-size:.9rem;">${t('drinkTitle')}</strong>
                    <p class="bw-sub">${t('drinkSub')}</p>
                    <div class="bw-list">
                        <label class="bw-option">
                            <input type="radio" name="bw-drink" data-drink="" ${view.drink ? '' : 'checked'}>
                            <span><strong>${t('drinkNone')}</strong></span>
                            <span class="bw-drink-icon" aria-hidden="true"><i class="fas fa-ban"></i></span>
                        </label>
                        ${B().DRINKS.map(drink => { const blocked = isMinorNow && drink.alcohol; return `
                        <label class="bw-option${blocked ? ' bw-drink-blocked' : ''}">
                            <input type="radio" name="bw-drink" data-drink="${escapeHtml(drink.name)}" ${view.drink === drink.name ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
                            <span><strong>${escapeHtml(B().drinkLabel(drink.name))}</strong>${drink.alcohol ? ` <small>(${t('drinkAlcoholTag')})</small>` : ''}</span>
                            <span class="bw-drink-icon" aria-hidden="true"><i class="fas ${drink.icon}"></i></span>
                        </label>`; }).join('')}
                    </div>
                    ${isMinorNow ? `<p class="bw-minor-note" id="bw-minor-drink-note"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ${t('minorDrinkNote')}</p>` : ''}
                </div>` : ''}
                ${B().drinkApplies(services) ? `
                <div class="bw-idcheck" id="bw-id-block" ${B().isAlcoholDrink(view.drink) ? '' : 'hidden'}>
                    <div class="bw-photo">
                        <strong style="font-size:.9rem;"><i class="fas fa-id-card" aria-hidden="true"></i> ${t('idTitle')}</strong>
                        <span class="bw-sub">${t('idText')}</span>
                        <span class="bw-id-arrival" id="bw-id-arrival">${ageAtRender ? t('idArrivalNote') : t('idUnknownAgeNote')}</span>
                        <div class="bw-photo-drop" id="bw-id-drop"></div>
                    </div>
                </div>` : ''}
                <div class="bw-more">
                    <button type="button" class="bw-more-toggle" data-more-toggle aria-expanded="${moreOpen ? 'true' : 'false'}">
                        <span><strong>${t('moreTitle')}</strong><span class="bw-sub">${t('moreHint')}</span></span>
                        <i class="fas fa-chevron-down" aria-hidden="true"></i>
                    </button>
                    <div class="bw-more-body" data-more-body ${moreOpen ? '' : 'hidden'}>
                        <label class="bw-field">${t('noteLabel')}<textarea id="bw-notes" maxlength="300" placeholder="${t('notePlaceholder')}">${escapeHtml(view.notes)}</textarea></label>
                        <div class="bw-photo">
                            <strong style="font-size:.9rem;">${t('photoTitle')}</strong>
                            <span class="bw-sub">${t('photoHelp')}</span>
                            <div class="bw-photo-drop">
                                ${view.referencePhoto ? `<span class="bw-photo-preview"><img src="${view.referencePhoto}" alt="${t('photoTitle')}"><button type="button" data-photo-remove aria-label="${t('removePhoto')}"><i class="fas fa-times"></i></button></span>` : ''}
                                <label class="bw-btn" style="position:relative;"><i class="fas fa-camera"></i> ${view.referencePhoto ? t('changePhoto') : t('uploadPhoto')}<input type="file" id="bw-photo" accept="image/*"></label>
                            </div>
                        </div>
                        <div class="bw-photo">
                            <strong style="font-size:.9rem;">${t('profilePhotoLabel')}</strong>
                            <div class="bw-photo-drop">
                                ${view.profilePhoto ? `<span class="bw-photo-preview"><img src="${view.profilePhoto}" alt="${t('profilePhotoLabel')}"><button type="button" data-profile-remove aria-label="${t('removePhoto')}"><i class="fas fa-times"></i></button></span>` : ''}
                                <label class="bw-btn" style="position:relative;"><i class="fas fa-camera"></i> ${view.profilePhoto ? t('changePhoto') : t('uploadPhoto')}<input type="file" id="bw-profile-photo" accept="image/*"></label>
                            </div>
                        </div>
                        <label class="bw-field">${t('birthDateLabel')}<input id="bw-birthdate" type="date" value="${escapeHtml(view.birthDate)}"></label>
                    </div>
                </div>
                <label class="bw-check"><input type="checkbox" id="bw-agree"><span>${t('agreeText')}</span></label>
                <p class="bw-sub">${t('changeCancelNote')}</p>
                <div class="bw-turnstile" id="bw-turnstile"></div>
                <div class="bw-actions">
                    <button class="bw-btn" type="button" data-back><i class="fas fa-arrow-left"></i> ${t('back')}</button>
                    <button class="bw-btn primary" type="button" data-confirm><i class="fas fa-check"></i> ${t('confirmBtn')}</button>
                </div>
            `;
            root.querySelector('[data-back]').addEventListener('click', () => go(3));
            // v73 (fix A): abrir/cerrar los detalles adicionales SIN repintar
            // (nada de lo escrito se pierde); el estado vive en view.moreOpen
            // para que los repintados por fotos lo respeten.
            const moreToggle = root.querySelector('[data-more-toggle]');
            const moreBody = root.querySelector('[data-more-body]');
            if (moreToggle && moreBody) moreToggle.addEventListener('click', () => {
                view.moreOpen = moreBody.hidden;
                moreBody.hidden = !view.moreOpen;
                moreToggle.setAttribute('aria-expanded', view.moreOpen ? 'true' : 'false');
            });
            root.querySelector('#bw-name').addEventListener('input', event => { view.name = event.target.value; });
            root.querySelector('#bw-email').addEventListener('input', event => { view.email = event.target.value; });
            root.querySelector('#bw-notes').addEventListener('input', event => { view.notes = event.target.value; });
            // Sugerencia de su cuenta automática: al escribir un correo que ya
            // tiene cuenta (en este dispositivo o en el servidor), se le
            // OFRECE usar sus datos con un toque. Nunca se pre-llena solo:
            // la persona decide si toca «Usar mis datos».
            // (Restaurado en la v78 por orden de Ángel, 2026-12-20: revierte
            // la eliminación que la v76 había hecho esa misma mañana.)
            const suggestBox = root.querySelector('#bw-account-suggest');
            const showSuggestion = account => {
                view.accountFound = account || null;
                if (!suggestBox) return;
                // Con la reserva rápida («Soy…») ya aplicada, la sugerencia
                // sería lo mismo otra vez: no se muestra.
                if (account && view.quickApplied && view.email && account.email === view.email.trim().toLowerCase()) { suggestBox.hidden = true; suggestBox.innerHTML = ''; return; }
                if (!account || !account.name) { suggestBox.hidden = true; suggestBox.innerHTML = ''; return; }
                suggestBox.innerHTML = `
                    <strong>${escapeHtml(t('accountSuggest').replace('{name}', account.name))}</strong>
                    <p>${escapeHtml(t('accountSuggestText'))}${account.lastService ? ` ${escapeHtml(t('accountSuggestLast').replace('{service}', account.lastService))}` : ''}</p>
                    <div><button class="bw-btn primary" type="button" data-use-account><i class="fas fa-user-check"></i> ${t('accountUseBtn')}</button></div>
                `;
                suggestBox.hidden = false;
                suggestBox.querySelector('[data-use-account]').addEventListener('click', () => {
                    view.name = account.name;
                    view.email = account.email;
                    const nameInput = root.querySelector('#bw-name');
                    const emailInput = root.querySelector('#bw-email');
                    if (nameInput) nameInput.value = account.name;
                    if (emailInput) emailInput.value = account.email;
                    suggestBox.hidden = true;
                    suggestBox.innerHTML = '';
                });
            };
            let suggestTimer = null;
            const checkSuggestion = () => {
                const emailInput = root.querySelector('#bw-email');
                const email = emailInput ? emailInput.value.trim() : '';
                if (!B().isValidEmail(email)) { showSuggestion(null); return; }
                const local = (typeof B().accountSuggestion === 'function') ? B().accountSuggestion(email) : null;
                if (local) { showSuggestion(local); return; }
                if (window.GabyCloud && typeof window.GabyCloud.findClientAccount === 'function') {
                    window.GabyCloud.findClientAccount(email).then(found => {
                        const current = root.querySelector('#bw-email');
                        if (current && current.value.trim().toLowerCase() === email.toLowerCase()) showSuggestion(found);
                    }).catch(() => { /* sin conexión: simplemente no se sugiere */ });
                }
            };
            root.querySelector('#bw-email').addEventListener('input', () => {
                window.clearTimeout(suggestTimer);
                suggestTimer = window.setTimeout(checkSuggestion, 450);
            });
            root.querySelector('#bw-email').addEventListener('change', checkSuggestion);
            if (view.email) checkSuggestion();
            // Datos opcionales: foto de perfil y cumpleaños (nunca requeridos).
            const profileInput = root.querySelector('#bw-profile-photo');
            if (profileInput) profileInput.addEventListener('change', async event => {
                const file = event.target.files && event.target.files[0];
                if (!file) return;
                try {
                    view.profilePhoto = await compressPhoto(file);
                    view.moreOpen = true;
                    const agreed = root.querySelector('#bw-agree')?.checked;
                    renderReview();
                    if (agreed) root.querySelector('#bw-agree').checked = true;
                } catch (error) {
                    Data().toast(error.userMessage || t('photoReadError'), 'error');
                }
            });
            root.querySelector('[data-profile-remove]')?.addEventListener('click', () => { view.profilePhoto = ''; view.moreOpen = true; renderReview(); });
            const birthInput = root.querySelector('#bw-birthdate');
            if (birthInput) birthInput.addEventListener('input', event => {
                view.birthDate = event.target.value;
                const age = bookerAge();
                if (age && !age.adult && B().isAlcoholDrink(view.drink)) {
                    view.drink = '';
                    view.drinkIdPhoto = '';
                    view.moreOpen = true;
                    renderReview();
                    Data().toast(t('toastMinorDrink'), 'warning');
                    return;
                }
                const arrival = root.querySelector('#bw-id-arrival');
                if (arrival) arrival.textContent = age ? t('idArrivalNote') : t('idUnknownAgeNote');
            });
            // Verificación de edad (18+): la foto de la identificación solo se
            // pide con bebidas alcohólicas. Se pinta en su sitio (sin recargar
            // el paso, para no perder lo ya escrito) y al cambiar a una bebida
            // sin alcohol — o a ninguna — la foto pendiente se borra y el
            // bloque se oculta.
            const paintIdDrop = () => {
                const drop = root.querySelector('#bw-id-drop');
                if (drop) {
                    drop.innerHTML = `
                        ${view.drinkIdPhoto ? `<span class="bw-photo-preview"><img src="${view.drinkIdPhoto}" alt="${t('idTitle')}"><button type="button" data-id-remove aria-label="${t('removePhoto')}"><i class="fas fa-times"></i></button></span>` : ''}
                        <label class="bw-btn" style="position:relative;"><i class="fas fa-camera"></i> ${view.drinkIdPhoto ? t('idChange') : t('idUpload')}<input type="file" id="bw-id-photo" accept="image/*"></label>`;
                    drop.querySelector('#bw-id-photo').addEventListener('change', async event => {
                        const file = event.target.files && event.target.files[0];
                        if (!file) return;
                        try {
                            view.drinkIdPhoto = await compressPhoto(file);
                            paintIdDrop();
                        } catch (error) {
                            Data().toast(error.userMessage || t('photoReadError'), 'error');
                        }
                    });
                    drop.querySelector('[data-id-remove]')?.addEventListener('click', () => { view.drinkIdPhoto = ''; paintIdDrop(); });
                }
                const row = root.querySelector('#bw-sum-id-row');
                if (row) row.style.display = view.drinkIdPhoto ? '' : 'none';
            };
            paintIdDrop();
            root.querySelectorAll('[data-drink]').forEach(input => input.addEventListener('change', () => {
                view.drink = input.dataset.drink || '';
                const cell = root.querySelector('#bw-sum-drink');
                if (cell) cell.textContent = view.drink ? B().drinkLabel(view.drink) : '—';
                // La bebida SE COBRA (v71): un solo total (servicios y
                // bebida sumados) que se recalcula en vivo, sin cargo aparte.
                const priceCell = root.querySelector('#bw-sum-price');
                if (priceCell) priceCell.textContent = `${B().priceLabel(selectedServices(), view.drink)} · ${t('sumPayInPerson')}`;
                const alcohol = B().isAlcoholDrink(view.drink);
                if (!alcohol && view.drinkIdPhoto) { view.drinkIdPhoto = ''; paintIdDrop(); }
                const block = root.querySelector('#bw-id-block');
                if (block) block.hidden = !alcohol;
            }));
            root.querySelector('#bw-photo').addEventListener('change', async event => {
                const file = event.target.files && event.target.files[0];
                if (!file) return;
                try {
                    view.referencePhoto = await compressPhoto(file);
                    view.moreOpen = true;
                    const agreed = root.querySelector('#bw-agree')?.checked;
                    renderReview();
                    if (agreed) root.querySelector('#bw-agree').checked = true;
                } catch (error) {
                    Data().toast(error.userMessage || t('photoReadError'), 'error');
                }
            });
            root.querySelector('[data-photo-remove]')?.addEventListener('click', () => { view.referencePhoto = ''; view.moreOpen = true; renderReview(); });
            root.querySelector('[data-confirm]').addEventListener('click', confirm);
            // Turnstile (anti-spam del aviso por correo): el widget va en este
            // paso de confirmación; sin site key configurada no se pinta nada.
            mountTurnstile(root.querySelector('#bw-turnstile'));
        }

        // Cambio 4 (v78, Ángel 2026-12-20): si la persona reserva con OTRO
        // nombre u OTRO correo distinto al de su cuenta, antes de crear la
        // cita se le AVISA que al cambiar los datos se crea otra cuenta, y
        // se le da a escoger: (a) eliminar su cuenta actual — borrado suave:
        // pasa a la papelera y el súper admin puede verla y restaurarla
        // desde el Centro de Soporte — o (b) agregar otra cuenta conservando
        // la actual. La comparación ignora mayúsculas, espacios y acentos.
        const bwCleanEmail = value => String(value || '').trim().toLowerCase();
        const bwNormName = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        function accountBaseline() {
            const active = (typeof B().myAccount === 'function') ? B().myAccount() : null;
            const found = view.accountFound || null;
            // Si el correo escrito es el de la cuenta encontrada en el
            // servidor, la comparación es contra ESA cuenta (está reservando
            // como ella); si no, contra la cuenta activa de este dispositivo.
            if (found && bwCleanEmail(found.email) === bwCleanEmail(view.email)) return found;
            return active;
        }
        function showAccountChangeDialog(baseline) {
            root.querySelector('.bw-account-change')?.remove();
            const overlay = document.createElement('div');
            overlay.className = 'bw-account-change';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.innerHTML = `
                <div class="bw-account-change-card">
                    <strong>${t('accountChangeTitle')}</strong>
                    <p>${escapeHtml(t('accountChangeText').replace('{name}', baseline.name || '').replace('{email}', baseline.email || ''))}</p>
                    <p>${t('accountChangeDeleteInfo')}</p>
                    <button class="bw-btn danger" type="button" data-account-delete><i class="fas fa-trash" aria-hidden="true"></i> ${t('accountChangeDeleteBtn')}</button>
                    <button class="bw-btn primary" type="button" data-account-add><i class="fas fa-plus" aria-hidden="true"></i> ${t('accountChangeAddBtn')}</button>
                    <button class="bw-btn" type="button" data-account-back>${t('accountChangeBackBtn')}</button>
                </div>`;
            root.appendChild(overlay);
            overlay.querySelector('[data-account-delete]').addEventListener('click', () => { view.accountChoice = 'replace'; overlay.remove(); confirm(); });
            overlay.querySelector('[data-account-add]').addEventListener('click', () => { view.accountChoice = 'additional'; overlay.remove(); confirm(); });
            overlay.querySelector('[data-account-back]').addEventListener('click', () => { overlay.remove(); });
        }

        async function confirm() {
            const nameInput = root.querySelector('#bw-name');
            view.name = nameInput.value.trim().replace(/\s+/g, ' ');
            if (view.name.length < 2) {
                Data().toast(t('toastName'), 'warning');
                nameInput.focus();
                return;
            }
            // PR #17 (E): el correo es obligatorio y con formato válido; sin él no
            // se puede confirmar (el motor y el servidor lo exigen también).
            const emailInput = root.querySelector('#bw-email');
            view.email = emailInput ? emailInput.value.trim() : '';
            if (!B().isValidEmail(view.email)) {
                Data().toast(t('toastEmail'), 'warning');
                if (emailInput) emailInput.focus();
                return;
            }
            if (!root.querySelector('#bw-agree').checked) {
                Data().toast(t('toastAgree'), 'warning');
                return;
            }
            // Cambio 4 (v78): nombre o correo distinto al de su cuenta →
            // primero el aviso con las dos opciones; sin elección no se crea
            // la cita. La elección queda en view.accountChoice y se aplica
            // después de crear la cita (ver el bloque de la cuenta abajo).
            const baseline = accountBaseline();
            view.accountBefore = baseline;
            if (baseline && !view.accountChoice &&
                (bwCleanEmail(baseline.email) !== bwCleanEmail(view.email) || bwNormName(baseline.name) !== bwNormName(view.name))) {
                showAccountChangeDialog(baseline);
                return;
            }
            const vipTown = root.querySelector('#bw-vip-town');
            const vipAddress = root.querySelector('#bw-vip-address');
            if (vipTown && (!vipTown.value || !vipAddress.value.trim())) {
                Data().toast(t('toastVip'), 'warning');
                return;
            }
            // Menor de edad con bebida alcohólica: no se confirma nunca.
            if (B().isAlcoholDrink(view.drink) && B().isMinorBirthDate(bookerBirthDate())) {
                Data().toast(t('toastMinorDrink'), 'warning');
                return;
            }
            // Bebida alcohólica sin identificación (18+): no se confirma. El
            // cliente sube la foto o cambia a una bebida sin alcohol.
            if (B().isAlcoholDrink(view.drink) && !view.drinkIdPhoto) {
                Data().toast(t('toastIdRequired'), 'warning');
                const block = root.querySelector('#bw-id-block');
                if (block) { block.hidden = false; block.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
                return;
            }
            const button = root.querySelector('[data-confirm]');
            button.disabled = true;
            button.textContent = t('confirmingBtn');
            // Verificación final con la ocupación recién traída del servidor:
            // si el horario se ocupó mientras el cliente llenaba sus datos, la
            // validación al crear la cita lo detecta y no se pierde la reserva.
            await refreshSlots(true);
            let created = null;
            let failure = '';
            const ok = await Data().commit(state => {
                try {
                    created = B().createAppointment(state, {
                        walkIn: { name: view.name, email: view.email }, barberId: view.barberId, services: B().findServices(view.services, state),
                        date: view.date, time: view.time, source: 'online',
                        notes: root.querySelector('#bw-notes').value.trim(),
                        drink: view.drink || '',
                        drinkIdPhoto: view.drinkIdPhoto || '',
                        accountBirthDate: bookerBirthDate() || '',
                        referencePhoto: view.referencePhoto || '',
                        vipDetails: vipTown ? { town: vipTown.value, address: vipAddress.value.trim(), guests: root.querySelector('#bw-vip-guests').value } : null
                    });
                } catch (error) {
                    failure = error.userMessage || '';
                    throw error;
                }
                created = { ...created };
            }, { success: null, error: t('confirmError') });
            if (!ok) {
                button.disabled = false;
                button.innerHTML = `<i class="fas fa-check"></i> ${t('confirmBtn')}`;
                // Si el horario se ocupó mientras tanto, se refrescan los espacios.
                if (!failure || /horario/i.test(failure)) {
                    view.time = null;
                    // La ocupación se vuelve a pedir al servidor ANTES de
                    // repintar las horas: la hora que se acaba de ocupar (por
                    // este cliente o por otro) ya no se ofrece como libre.
                    await refreshSlots(true);
                    go(3);
                }
                return;
            }
            view.result = created;
            // El servidor puede confirmar la cita automáticamente (el trigger fija
            // APROBADA cuando la confirmación automática está activa en la base de
            // datos): se consulta el estado real para no mostrar PENDIENTE cuando
            // la cita ya está confirmada.
            const localStatus = created.status;
            // La fila del servidor puede no verse en la primera consulta justo
            // después de guardar: se reintenta un par de veces con una pausa
            // corta antes de quedarse con el estado local.
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const server = await B().lookupByCode(created.code);
                    if (server && server.status) { created.status = server.status; break; }
                } catch (_) { /* sin conexión: se reintenta y luego se muestra lo último que se sabía */ }
                if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 400));
            }
            // El aviso al cliente se creó con el estado local (PENDIENTE): si el
            // servidor ya aprobó la cita, se corrige a la redacción de confirmada
            // (las mismas palabras que createAppointment usa para APROBADA).
            if (localStatus === 'PENDIENTE' && created.status === 'APROBADA') {
                // La corrección la hace el servidor (RPC correct_my_booking_notice,
                // auditoría pre-lanzamiento 2026-11-30): el guard de notifications
                // ya no permite que el navegador reescriba el aviso con un UPDATE
                // directo. Si la RPC corrigió, la misma redacción se refleja en
                // local con saveState (sin commit, para no reenviar el aviso por
                // sync). Si la RPC no está disponible (base de datos sin
                // actualizar), se conserva el camino anterior por commit.
                const fixLocalNotice = state => {
                    const notice = (state.notifications || []).find(n => n.audience === 'client' && n.appointmentCode === created.code);
                    if (!notice) return;
                    const lang = notice.title === 'Cita recibida' ? 'es' : (notice.title === 'Appointment received' ? 'en' : null);
                    if (!lang) return;
                    notice.title = lang === 'es' ? 'Cita confirmada' : 'Appointment confirmed';
                    notice.type = 'aprobada';
                    const suffix = lang === 'es' ? ' Te avisaremos cuando el barbero la confirme.' : ' We will let you know when the barber confirms it.';
                    if (notice.body && notice.body.endsWith(suffix)) notice.body = notice.body.slice(0, -suffix.length);
                };
                let corrected = false;
                try {
                    if (window.GabyCloud && typeof window.GabyCloud.correctBookingNotice === 'function') {
                        corrected = await window.GabyCloud.correctBookingNotice(created.code);
                    }
                } catch (_) { corrected = false; }
                if (corrected) {
                    const state = Data().getState();
                    fixLocalNotice(state);
                    Data().saveState(state);
                } else {
                    await Data().commit(fixLocalNotice, { success: null, error: t('noticeUpdateError') });
                }
            }
            // Primero se muestra la confirmación (paso 5) y después se guarda la
            // cita en este dispositivo: guardar dispara 'gabymyappointments' y
            // booking.html no debe cambiar a la vista "Tu cita" mientras se ve
            // la confirmación.
            go(5);
            B().rememberMyAppointment(created);
            // Cuenta automática del cliente (2026-12-09): se recuerda en este
            // dispositivo para sugerirle sus datos la próxima vez, y se crea
            // en el servidor por RPC (register_client_account) con su nombre,
            // correo y el servicio escogido — sin contraseña ni login. Si
            // añadió foto de perfil o cumpleaños (opcionales), se suben
            // después, sin bloquear nada. Todo sin await y sin mensajes: la
            // cita ya está guardada y la confirmación no debe fallar por esto.
            try {
                if (typeof B().rememberMyAccount === 'function') {
                    B().rememberMyAccount({ name: view.name, email: view.email, lastService: created.service, preferredBarber: view.barberId });
                }
                // Cambio 4 (v78): aplicar la elección del aviso de cuentas.
                // «additional»: la cuenta anterior queda en la lista de este
                // dispositivo (rememberMyAccount ya añadió la nueva sin
                // borrar la otra). «replace» con OTRO correo: la anterior
                // sale de la lista local y se pide su borrado suave en el
                // servidor (RPC delete_my_client_account; si la migración
                // aún no está aplicada, el wrapper devuelve «pendiente» y la
                // cuenta del servidor se conserva hasta aplicarla — nunca se
                // bloquea la confirmación por esto). Con el MISMO correo no
                // hay nada que borrar: el servidor tiene una sola cuenta por
                // correo y la reserva misma actualiza su nombre.
                const beforeAccount = view.accountBefore;
                if (beforeAccount && view.accountChoice === 'replace' && bwCleanEmail(beforeAccount.email) !== bwCleanEmail(view.email)) {
                    if (typeof B().removeAccount === 'function') B().removeAccount(beforeAccount.email);
                    if (window.GabyCloud && typeof window.GabyCloud.deleteMyClientAccount === 'function') {
                        window.GabyCloud.deleteMyClientAccount(beforeAccount.email).catch(() => { /* queda pendiente; no bloquea */ });
                    }
                }
            } catch (_) { /* la memoria local nunca bloquea la confirmación */ }
            try {
                if (window.GabyCloud && typeof window.GabyCloud.registerClientAccount === 'function') {
                    const accountEmail = view.email;
                    const profilePhoto = view.profilePhoto;
                    const birthDate = view.birthDate;
                    window.GabyCloud.registerClientAccount(created.code).then(account => {
                        if (!account) return;
                        const finishProfile = photoUrl => {
                            const patch = {};
                            if (photoUrl) patch.photoUrl = photoUrl;
                            if (birthDate) patch.birthDate = birthDate;
                            if (Object.keys(patch).length && typeof window.GabyCloud.updateClientAccountProfile === 'function') {
                                window.GabyCloud.updateClientAccountProfile(accountEmail, patch);
                            }
                        };
                        if (profilePhoto && typeof window.GabyCloud.uploadClientPhoto === 'function') {
                            window.GabyCloud.uploadClientPhoto(profilePhoto)
                                .then(url => finishProfile(url))
                                .catch(() => finishProfile(null));
                        } else {
                            finishProfile(null);
                        }
                    }).catch(() => { /* la cuenta nunca bloquea la confirmación */ });
                }
            } catch (_) { /* la cuenta nunca bloquea la confirmación */ }
            // La cita nueva entra en el token push de este dispositivo, para
            // que los avisos de esta cita (aprobación, cancelación,
            // recordatorios) lleguen por push sin esperar a otra apertura.
            try {
                if (window.GabyNotifications && typeof window.GabyNotifications.refreshPushToken === 'function') {
                    window.GabyNotifications.refreshPushToken();
                }
            } catch (_) { /* el push del token no bloquea la confirmación */ }
            // La ficha del cliente se registra en el servidor por RPC: el sync
            // anónimo no puede insertar en clients por RLS (clients_staff_insert
            // exige is_staff()). Sin await y sin mensajes: la cita ya está
            // guardada y la pantalla no debe fallar ni demorarse por esto.
            try {
                if (window.GabyCloud && typeof window.GabyCloud.registerClientForAppointment === 'function') {
                    window.GabyCloud.registerClientForAppointment(created.code);
                }
            } catch (_) { /* el registro del cliente nunca bloquea la confirmación */ }
            // El aviso al barbero se crea en el servidor (RPC): el aviso local
            // del personal no sale de este navegador por sync, así que sin esto
            // el barbero no lo ve en su panel ni le llega el push. Solo a ESE
            // barbero. Sin await y sin mensajes: nunca bloquea la confirmación.
            try {
                if (window.GabyCloud && typeof window.GabyCloud.notifyBarberOfBooking === 'function') {
                    window.GabyCloud.notifyBarberOfBooking(created.code);
                }
            } catch (_) { /* el aviso al barbero nunca bloquea la confirmación */ }
            // El barbero también recibe la cita por correo (FormSpark, un
            // formulario por barbero). Nunca bloquea la confirmación.
            notifyBarberByEmail(created);
            Data().toast(created.status === 'APROBADA' ? t('toastConfirmed') : t('toastReceived'), 'success');
            if (typeof opts.onDone === 'function') opts.onDone(created);
        }

        // ---------------- Paso 5: confirmacion
        function renderDone() {
            const appointment = view.result;
            const confirmed = appointment.status === 'APROBADA';
            root.innerHTML = `
                <div class="bw-done">
                    <span class="bw-check-icon"><i class="fas fa-check"></i></span>
                    <h3 class="bw-title">${confirmed ? t('doneConfirmedTitle') : t('doneReceivedTitle')}</h3>
                    <p class="bw-sub">${confirmed ? '' : t('doneBarberWillConfirm')}${t('doneKeepCode')}<strong>${escapeHtml(appointment.code)}</strong>${t('doneKeepCodeAfter')}</p>
                    ${appointment.clientEmail ? `<p class="bw-sub">${t('doneEmailTo').replace('{email}', escapeHtml(appointment.clientEmail))}</p>` : ''}
                    ${appointment.clientEmail ? `<p class="bw-sub"><i class="fas fa-user-check"></i> ${t('doneAccountText')}</p>` : ''}
                    ${summaryRows(appointment)}
                    <div class="bw-pay" style="width:100%;"><i class="fas fa-store"></i><span><strong>${t('donePayLabel')}</strong> ${t('donePayText')}</span></div>
                    <div class="bw-notify" data-notify-card>
                        <strong class="bw-notify-title"><i class="fas fa-bell"></i> ${t('doneNotifyTitle')}</strong>
                        <p>${t('doneNotifyText')}</p>
                        <div class="bw-notify-actions">
                            <button class="bw-btn primary" type="button" data-activate-notify><i class="fas fa-bell"></i> ${t('doneNotifyBtn')}</button>
                            <a class="bw-btn" href="instalar.html" data-install-app><i class="fas fa-mobile-screen-button"></i> ${t('doneInstallBtn')}</a>
                        </div>
                        <p class="bw-notify-status" data-notify-status></p>
                    </div>
                    <div class="bw-actions" style="justify-content:center;">
                        <a class="bw-btn primary" href="index.html"><i class="fas fa-house"></i> ${t('backHome')}</a>
                    </div>
                    <button class="bw-btn" type="button" data-again style="border:0;">${t('bookAnother')}</button>
                </div>
            `;

            // Tarjeta de avisos de la confirmación: activar notificaciones e
            // instalar la app, sin salir de la pantalla de la cita creada.
            const notifyCard = root.querySelector('[data-notify-card]');
            if (notifyCard) {
                const statusEl = notifyCard.querySelector('[data-notify-status]');
                const activateBtn = notifyCard.querySelector('[data-activate-notify]');
                const installBtn = notifyCard.querySelector('[data-install-app]');
                const N = window.GabyNotifications;
                if (installBtn && N && typeof N.isStandalone === 'function' && N.isStandalone()) installBtn.hidden = true;
                if (!N || typeof N.pushStatus !== 'function') {
                    if (activateBtn) activateBtn.hidden = true;
                } else {
                    const st = N.pushStatus();
                    if (st.enabled || st.permission === 'granted') {
                        statusEl.textContent = t('doneNotifyOn');
                        if (activateBtn) activateBtn.hidden = true;
                    } else if (!st.supported) {
                        statusEl.textContent = t('doneNotifyUnsupported');
                        if (activateBtn) activateBtn.hidden = true;
                    }
                }
                if (activateBtn) activateBtn.addEventListener('click', async () => {
                    if (!N || typeof N.enablePush !== 'function') return;
                    activateBtn.disabled = true;
                    const result = await N.enablePush();
                    if (result && result.ok) {
                        statusEl.textContent = t('doneNotifyOn');
                        activateBtn.hidden = true;
                    } else if (result && result.reason === 'denied') {
                        statusEl.textContent = t('doneNotifyDenied');
                        activateBtn.disabled = false;
                    } else if (result && result.reason === 'unsupported') {
                        statusEl.textContent = t('doneNotifyUnsupported');
                        activateBtn.hidden = true;
                    } else {
                        statusEl.textContent = t('doneNotifyError');
                        activateBtn.disabled = false;
                    }
                });
            }
            root.querySelector('[data-again]').addEventListener('click', () => {
                Object.assign(view, { step: 1, services: [], barberId: null, date: null, time: null, result: null, notes: '', drink: '', drinkIdPhoto: '', referencePhoto: '', email: '', profilePhoto: '', birthDate: '', accountFound: null, quickApplied: false, accountChoice: null, accountBefore: null, moreOpen: false });
                go(1);
            });
        }

        function go(step, initial) {
            if (step === 2 && !view.services.length) step = 1;
            if (step >= 3 && !view.barberId) step = view.services.length ? 2 : 1;
            if (step === 4 && !view.time) step = 3;
            view.step = step;
            ({ 1: renderServices, 2: renderBarbers, 3: renderDateTime, 4: renderReview, 5: renderDone })[step]();
            if (!initial && opts.scrollOnStep !== false) {
                const top = root.getBoundingClientRect().top;
                if (top < 0 || top > window.innerHeight * 0.6) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }

        go(view.step, true);
        return {
            selectService(name) {
                if (!view.services.includes(name)) view.services.push(name);
                view.time = null;
                go(view.barberId ? 3 : 2);
            },
            selectBarber(barberId) {
                const db = Data().getState();
                if (!db.barbers.some(b => b.id === barberId && b.active !== false)) return;
                Object.assign(view, { barberId, date: null, time: null, result: null });
                const offers = view.services.length && B().barbersForServices(selectedServices()).some(b => b.id === barberId);
                go(offers ? 3 : 1);
            },
            refresh() { if (view.step !== 5) go(view.step); },
            get step() { return view.step; }
        };
    }

    // v78 (Ángel, 2026-12-20): fuera el avance automático horizontal de
    // los barberos — en este paso la lista va HACIA ABAJO (vertical) y
    // ya no existe carrusel que girar.

    window.GabyBookingWidget = { mount };
})();
