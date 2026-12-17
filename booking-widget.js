(function () {
    // =========================================================================
    // Reserva en UNA página continua (v72): Servicios → Barbero → Fecha y
    // hora → Bebida → Tus datos → Confirmación, todo visible con scroll.
    // Se usa en index.html (#reserva) y booking.html. No hace falta cuenta: el cliente escribe su nombre completo.
    // Los precios son informativos: el pago es presencial en la barberia.
    // =========================================================================
    const B = () => window.GabyBooking;
    const Data = () => window.GabyData;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    // ---------------------------------------------------------------------
    // i18n del widget: diccionario propio + mapas EN por id del catálogo
    // sembrado (shared-data.js). Los valores internos (estados, nombres de
    // servicios de la casa, ids) NO se traducen: solo los textos mostrados.
    // ---------------------------------------------------------------------
    const translations = {
        es: {
            stepService: 'Servicio', stepBarber: 'Barbero', stepDateTime: 'Fecha y hora', stepReview: 'Revisar',
            stepDrink: 'Bebida', stepYourData: 'Tus datos', stepConfirm: 'Confirmación',
            drinkNotAvailable: 'Para este servicio no se escoge bebida.',
            photoMustBeImage: 'El archivo debe ser una imagen.',
            photoTooBig: 'La foto es muy grande (máximo 15 MB).',
            photoReadError: 'No se pudo leer la foto. Prueba con otra imagen (JPG o PNG).',
            servicesTitle: '¿Qué te vas a hacer?',
            servicesSub: 'Puedes escoger uno o varios servicios. Los precios son informativos.',
            barberChosenLabel: 'Barbero', changeBarber: 'Cambiar barbero',
            unknownHelp: 'Tu barbero te ayuda a escogerlo. Antes de confirmar puedes subir una foto de referencia (opcional).',
            payInPersonStrong: 'Pago presencial en la barbería.',
            houseRulesTitle: 'Normas dentro del local',
            houseRules1: 'NO SE PUEDEN INGERIR ALIMENTOS QUE NO SEAN DE LA BARBERÍA.',
            houseRules2: 'NO ESTAR CERCA DE LAS ESTACIONES de trabajo de los barberos.',
            houseRules3: 'NO INTERRUMPIR A LOS BARBEROS MIENTRAS ESTÁN RECORTANDO A OTRAS PERSONAS.',
            houseRules4: 'Los clientes deben permanecer en el ÁREA DE ESPERA hasta que sea su turno.',
            houseRulesLink: 'Ver las políticas completas',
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
            optionalTitle: 'Datos opcionales',
            optionalText: 'Si quieres, añade tu foto de perfil y tu cumpleaños. Es opcional: ayudan a tu barbero a reconocerte y a felicitarte. Nunca son obligatorios.',
            profilePhotoLabel: 'Foto de perfil (opcional)',
            birthDateLabel: 'Cumpleaños (opcional)',
            doneAccountText: 'Creamos tu cuenta automáticamente con tu nombre y tu correo (sin contraseña): así los avisos de tus citas te llegan solo a ti. Puedes ver tu cuenta en Configuración.',
            vipTitle: 'Detalles del servicio VIP a domicilio',
            vipTownLabel: 'Pueblo *', vipTownPlaceholder: 'Selecciona tu pueblo',
            vipGuestsLabel: 'Cantidad de personas',
            vipAddressLabel: 'Dirección y descripción del lugar *',
            vipAddressPlaceholder: 'Dirección, urbanización, casa/apto, puntos de referencia...',
            noteLabel: 'Nota para el barbero (opcional)', notePlaceholder: 'Ej. prefiero low fade, barba #2...',
            photoTitle: 'Foto de referencia (opcional)',
            photoHelp: 'Sube una foto del recorte que quieres. Solo la ven tu barbero y la barbería.',
            removePhoto: 'Quitar foto', changePhoto: 'Cambiar foto', uploadPhoto: 'Subir foto',
            agreeText: 'He revisado la fecha, hora, servicio, precio y política de cancelación aplicable a esta reservación. *',
            changeCancelNote: 'Puedes cancelar tu cita desde «Mi cita» con el botón «Cancelar mi cita». Para cambiar la fecha o la hora, comunícate con la barbería.',
            confirmBtn: 'Confirmar reserva', confirmingBtn: 'Confirmando...',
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
            backHome: 'Volver al inicio', bookAnother: 'Reservar otra cita',
            formKicker: 'GOAT STYLE SALON — BARRANQUITAS',
            formTitle: 'Reserva tu cita',
            formSub: 'Elige tus servicios, tu barbero y la hora que mejor te quede. Pagas en el local.',
            secServices: 'Elige tus servicios', secBarber: 'Tu barbero', secDateTime: 'Fecha y hora',
            secDrink: 'Tu bebida', secData: 'Tus datos', secConfirm: 'Confirma tu cita',
            helpServices: 'Puedes elegir más de uno. El tiempo total se suma solo.',
            helpBarber: '¿Sin preferencia? Te atendemos con el primero disponible.',
            helpDateTime: 'Toca un día y luego la hora que prefieras.',
            helpData: 'Solo lo necesario para guardar tu cita.',
            helpConfirm: 'Revisa tu cita y confirma. Sin pago por adelantado.',
            noPref: 'Sin preferencia', noPrefHelp: 'Te atiende el primero disponible',
            totalWord: 'Total', totalAtShop: 'Total a pagar en el local',
            payAtShopLine: 'Pagas en el local al llegar.',
            yourBooking: 'TU RESERVA',
            barBookBtn: 'Reservar',
            subtotalServices: 'Subtotal de servicios',
            groupContact: 'Contacto', groupForBarber: 'Para tu barbero',
            birthHelp: 'Lo pedimos por el protocolo de menores y el servicio de bebidas.',
            underConfirm: 'Sin pago por adelantado · Tu cita queda pendiente de confirmación del barbero.',
            dataComplete: 'Datos completos',
            missingPrefix: 'Falta completar: ',
            securityLabel: 'VERIFICACIÓN DE SEGURIDAD',
            indexLabel: 'Partes de la reserva',
            withBarber: 'con'
        },
        en: {
            stepService: 'Service', stepBarber: 'Barber', stepDateTime: 'Date & time', stepReview: 'Review',
            stepDrink: 'Drink', stepYourData: 'Your details', stepConfirm: 'Confirmation',
            drinkNotAvailable: 'No drink is picked for this service.',
            photoMustBeImage: 'The file must be an image.',
            photoTooBig: 'The photo is too large (maximum 15 MB).',
            photoReadError: 'The photo could not be read. Try another image (JPG or PNG).',
            servicesTitle: 'What are you getting done?',
            servicesSub: 'You can choose one or more services. Prices are for reference.',
            barberChosenLabel: 'Barber', changeBarber: 'Change barber',
            unknownHelp: 'Your barber will help you choose it. Before confirming you can upload a reference photo (optional).',
            payInPersonStrong: 'Pay in person at the barbershop.',
            houseRulesTitle: 'House rules inside the shop',
            houseRules1: 'NO OUTSIDE FOOD OR DRINKS: ONLY ITEMS PROVIDED BY THE BARBERSHOP MAY BE CONSUMED.',
            houseRules2: 'DO NOT STAND NEAR THE BARBERS\' WORK STATIONS.',
            houseRules3: 'DO NOT INTERRUPT BARBERS WHILE THEY ARE CUTTING SOMEONE ELSE\'S HAIR.',
            houseRules4: 'Clients must stay in the WAITING AREA until it is their turn.',
            houseRulesLink: 'See the full policies',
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
            optionalTitle: 'Optional details',
            optionalText: 'If you like, add your profile photo and your birthday. It is optional: they help your barber recognize you and wish you a happy birthday. Never required.',
            profilePhotoLabel: 'Profile photo (optional)',
            birthDateLabel: 'Birthday (optional)',
            doneAccountText: 'We automatically created your account with your name and email (no password): that way, notices about your appointments reach only you. You can see your account in Settings.',
            vipTitle: 'VIP at-home service details',
            vipTownLabel: 'Town *', vipTownPlaceholder: 'Select your town',
            vipGuestsLabel: 'Number of people',
            vipAddressLabel: 'Address and description of the place *',
            vipAddressPlaceholder: 'Address, neighborhood, house/apt, landmarks...',
            noteLabel: 'Note for the barber (optional)', notePlaceholder: 'E.g. I prefer a low fade, beard #2...',
            photoTitle: 'Reference photo (optional)',
            photoHelp: 'Upload a photo of the cut you want. Only your barber and the barbershop can see it.',
            removePhoto: 'Remove photo', changePhoto: 'Change photo', uploadPhoto: 'Upload photo',
            agreeText: 'I have reviewed the date, time, service, price and cancellation policy that apply to this booking. *',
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
            backHome: 'Back to home', bookAnother: 'Book another appointment',
            formKicker: 'GOAT STYLE SALON — BARRANQUITAS',
            formTitle: 'Book your appointment',
            formSub: 'Choose your services, your barber and the time that suits you best. You pay at the shop.',
            secServices: 'Choose your services', secBarber: 'Your barber', secDateTime: 'Date & time',
            secDrink: 'Your drink', secData: 'Your details', secConfirm: 'Confirm your appointment',
            helpServices: 'You can choose more than one. The total time adds up automatically.',
            helpBarber: 'No preference? We will seat you with the first one available.',
            helpDateTime: 'Tap a day, then the time you prefer.',
            helpData: 'Only what we need to save your appointment.',
            helpConfirm: 'Review your appointment and confirm. No prepayment.',
            noPref: 'No preference', noPrefHelp: 'First available barber',
            totalWord: 'Total', totalAtShop: 'Total to pay at the shop',
            payAtShopLine: 'You pay at the shop when you arrive.',
            yourBooking: 'YOUR BOOKING',
            barBookBtn: 'Book',
            subtotalServices: 'Services subtotal',
            groupContact: 'Contact', groupForBarber: 'For your barber',
            birthHelp: 'We ask for it for the minors protocol and the drink service.',
            underConfirm: 'No prepayment · Your appointment stays pending your barber’s confirmation.',
            dataComplete: 'Details complete',
            missingPrefix: 'Still missing: ',
            securityLabel: 'SECURITY CHECK',
            indexLabel: 'Booking sections',
            withBarber: 'with'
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

    function categoryLabel(category) {
        return currentLang() === 'en' ? (CATEGORY_EN[category] || category) : category;
    }
    // FormSpark: un formulario por barbero (ya existen y están verificados). El
    // aviso por correo llega al barbero de la cita y a angelcolonnegron@gmail.com,
    // con el asunto "Nueva cita — GOAT Style Salon". Si un barbero no tiene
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

    // Pinta el widget en la sección de confirmación. Solo actúa si hay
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
            /* ================================================================
               Forma v72 — «hoja de reserva de concierge»: una página continua,
               capítulos numerados separados por filetes (sin tarjetas de
               sección), negro cálido, Cinzel contenida y dorado solo para
               selección, orientación, total y el botón final. Sin degradados,
               sin cristal, sin sombras uniformes. Briefs: consultas-v72/.
               ================================================================ */
            .bw { --bw-gold: #d4af37; --bw-soft: #f0d98c; --bw-line: rgba(244,239,227,.14); --bw-card: #151514; --bw-surface: #151514; --bw-surface2: #171716; --bw-muted: #a79f8d; --bw-red: #e26d6d; --bw-text: inherit;
                font-family: 'Inter', system-ui, sans-serif; text-align: left; color: var(--bw-text); min-width: 0; }
            body.light-mode .bw { --bw-line: rgba(23,23,19,.14); --bw-card: #fffdf8; --bw-surface: #fffdf8; --bw-surface2: #ffffff; --bw-muted: #5c5c5c; --bw-soft: #8a6414; }
            .bw-wrap { max-width: 920px; margin: 0 auto; width: 100%; min-width: 0; }
            @media (min-width: 1024px) { .bw-wrap { max-width: 1080px; } }
            .bw-progress { height: 2px; background: var(--bw-line); margin-bottom: 1.5rem; }
            .bw-progress i { display: block; height: 100%; width: 0; background: var(--bw-gold); transition: width .25s ease; }
            .bw-kicker { font-size: .68rem; letter-spacing: .14em; font-weight: 700; color: var(--bw-gold); text-transform: uppercase; margin: 0 0 .45rem; }
            .bw-form-title { font-family: 'Cinzel', serif; font-size: 1.85rem; line-height: 1.15; margin: 0 0 .5rem; }
            @media (min-width: 720px) { .bw-form-title { font-size: 2.3rem; } }
            .bw-form-sub { color: var(--bw-muted); font-size: .95rem; line-height: 1.55; margin: 0; max-width: 34rem; }
            .bw-index { display: flex; flex-wrap: wrap; gap: .35rem 1.1rem; margin: 1.3rem 0 0; padding-bottom: 1.1rem; border-bottom: 1px solid var(--bw-line); }
            .bw-index button { background: none; border: 0; color: var(--bw-muted); font: inherit; font-size: .78rem; cursor: pointer; padding: .2rem 0; }
            .bw-index button b { font-weight: 700; letter-spacing: .08em; margin-right: .35rem; }
            .bw-index button.done { color: var(--bw-soft); }
            .bw-index button.done b { color: var(--bw-gold); }
            @media (max-width: 560px) { .bw-index { display: grid; grid-template-columns: repeat(3, 1fr); gap: .3rem .8rem; } }
            .bw-layout { display: grid; min-width: 0; }
            @media (min-width: 1024px) {
                .bw-layout { grid-template-columns: minmax(0, 1fr) 300px; gap: 3rem; align-items: start; }
                .bw-main { max-width: 680px; min-width: 0; }
            }
            /* Capítulos: filete superior y aire; nunca una tarjeta cerrada. */
            .bw-sec { margin-top: 3rem; padding-top: 2.1rem; border-top: 1px solid var(--bw-line); scroll-margin-top: 84px; min-width: 0; }
            .bw-sec:first-child { margin-top: 2.2rem; padding-top: 0; border-top: 0; }
            @media (min-width: 720px) { .bw-sec { margin-top: 4rem; padding-top: 2.5rem; } .bw-sec:first-child { margin-top: 2.6rem; padding-top: 0; } }
            .bw-sec-head { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; gap: .4rem 1rem; align-items: start; margin-bottom: 1.15rem; }
            .bw-sec-num { font-family: 'Cinzel', serif; font-size: 1.3rem; line-height: 1.25; color: var(--bw-gold); }
            .bw-sec-check { display: none; font-family: 'Inter', system-ui, sans-serif; font-size: .95rem; margin-left: .3rem; }
            .bw-sec.done .bw-sec-check { display: inline; }
            .bw-sec-title { font-family: 'Cinzel', serif; font-size: 1.28rem; line-height: 1.25; margin: 0; }
            @media (min-width: 720px) { .bw-sec-title { font-size: 1.45rem; } }
            .bw-sec-help { color: var(--bw-muted); font-size: .88rem; line-height: 1.5; margin: .3rem 0 0; }
            .bw-sec-sum { color: var(--bw-soft); font-size: .82rem; text-align: right; padding-top: .4rem; max-width: 15rem; }
            @media (max-width: 560px) { .bw-sec-sum { grid-column: 2 / -1; text-align: left; padding-top: 0; max-width: none; } }
            .bw-sec-body { display: grid; gap: 1rem; min-width: 0; }
            .bw h3.bw-title { font-family: 'Cinzel', serif; font-size: 1.3rem; margin: 0; }
            .bw-sub { color: var(--bw-muted); font-size: .88rem; line-height: 1.6; margin: 0; }
            .bw-hint { color: var(--bw-muted); font-size: .8rem; font-weight: 400; line-height: 1.5; }
            /* Acceso rápido «Soy {nombre}»: franja fina, no tarjeta. */
            .bw-quick { display: flex; flex-wrap: wrap; gap: .6rem 1rem; align-items: center; justify-content: space-between; border-top: 1px solid var(--bw-line); border-bottom: 1px solid var(--bw-line); padding: .85rem 0; }
            .bw-quick .bw-sub { flex: 1 1 230px; }
            .bw-chosen { display: flex; align-items: center; justify-content: space-between; gap: .8rem; flex-wrap: wrap; padding: .7rem 0; border-top: 1px solid var(--bw-line); border-bottom: 1px solid var(--bw-line); font-size: .9rem; }
            .bw-chosen button { background: none; border: 0; color: var(--bw-soft); font: inherit; font-size: .82rem; font-weight: 700; text-decoration: underline; cursor: pointer; }
            /* Servicios: filas compactas, casilla cuadrada, precio a la derecha. */
            .bw-cat { font-size: .72rem; text-transform: uppercase; letter-spacing: .13em; color: var(--bw-soft); font-weight: 700; margin: .5rem 0 -.25rem; display: flex; align-items: center; gap: .8rem; }
            .bw-cat::after { content: ''; flex: 1; height: 1px; background: var(--bw-line); }
            .bw-list { display: grid; gap: .55rem; }
            @media (min-width: 760px) { .bw-list.bw-services { grid-template-columns: 1fr 1fr; } }
            .bw-option { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: .8rem; align-items: center; padding: .85rem 1rem; min-height: 64px; border-radius: 10px; border: 1px solid var(--bw-line); border-left: 2px solid transparent; background: var(--bw-surface); cursor: pointer; text-align: left; color: inherit; font: inherit; width: 100%; transition: border-color .15s ease, background .15s ease; }
            .bw-option:hover { border-color: rgba(212,175,55,.5); }
            .bw-option.selected, .bw-option:has(input:checked) { border-color: rgba(212,175,55,.55); border-left-color: var(--bw-gold); background: rgba(212,175,55,.08); }
            .bw-option input[type="checkbox"] { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; border: 1.5px solid var(--bw-muted); border-radius: 4px; margin: 0; display: grid; place-content: center; background: transparent; cursor: pointer; flex: 0 0 auto; }
            .bw-option input[type="checkbox"]:checked { background: var(--bw-gold); border-color: var(--bw-gold); }
            .bw-option input[type="checkbox"]:checked::after { content: ''; width: 11px; height: 11px; background: #141414; clip-path: polygon(14% 44%, 0 65%, 50% 100%, 100% 16%, 80% 0%, 43% 62%); }
            .bw-option strong { display: block; font-size: .96rem; font-weight: 650; }
            .bw-option small { display: block; color: var(--bw-muted); font-size: .78rem; margin-top: .15rem; line-height: 1.45; }
            .bw-price { font-weight: 750; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
            .bw-price small { font-weight: 500; }
            .bw-tag { display: inline-block; margin-left: .4rem; font-size: .68rem; padding: .1rem .45rem; border-radius: 99px; border: 1px solid rgba(212,175,55,.55); color: var(--bw-soft); font-weight: 700; vertical-align: middle; }
            .bw-unknown { border-style: dashed; border-color: rgba(212,175,55,.55); }
            .bw-unknown .bw-q { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--bw-gold); display: grid; place-items: center; color: var(--bw-gold); font-size: .95rem; flex: 0 0 auto; }
            .bw-subtotal { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; padding-top: .85rem; border-top: 1px solid var(--bw-line); font-size: .88rem; }
            .bw-subtotal span { color: var(--bw-muted); }
            .bw-subtotal strong { font-variant-numeric: tabular-nums; text-align: right; }
            /* Barberos: rejilla visible con foto real (nada de carrusel). */
            .bw-barbers { display: grid; gap: .7rem; grid-template-columns: repeat(2, minmax(0, 1fr)); }
            @media (min-width: 760px) { .bw-barbers { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
            .bw-barber-card { position: relative; display: grid; gap: .5rem; align-content: start; padding: .6rem .6rem .8rem; border-radius: 12px; border: 1px solid var(--bw-line); background: var(--bw-surface); cursor: pointer; text-align: left; color: inherit; font: inherit; width: 100%; transition: border-color .15s ease; }
            .bw-barber-card:hover { border-color: rgba(212,175,55,.5); }
            .bw-barber-card.selected { border-color: var(--bw-gold); }
            .bw-barber-card.selected::after { content: '✓'; position: absolute; top: .45rem; right: .55rem; color: var(--bw-gold); font-weight: 800; text-shadow: 0 1px 4px rgba(0,0,0,.65); }
            .bw-barber-photo { aspect-ratio: 1 / 1; border-radius: 8px; background-size: cover; background-position: center top; background-color: #1c1c1a; display: grid; place-items: center; color: var(--bw-gold); font-size: 1.6rem; }
            @media (min-width: 760px) { .bw-barber-photo { aspect-ratio: 4 / 5; } }
            .bw-barber-card strong { font-size: .98rem; font-weight: 750; padding: 0 .2rem; }
            .bw-barber-card small { color: var(--bw-muted); font-size: .78rem; padding: 0 .2rem; line-height: 1.4; }
            .bw-next { color: var(--bw-soft); font-size: .76rem; font-weight: 600; display: block; padding: 0 .2rem; }
            .bw-next.none { color: var(--bw-muted); font-weight: 500; }
            /* Fechas: rejilla que envuelve (7 escritorio / 4 móvil). */
            .bw-dates { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; }
            @media (min-width: 760px) { .bw-dates { grid-template-columns: repeat(7, minmax(0, 1fr)); } }
            .bw-date { display: grid; gap: .12rem; justify-items: center; align-content: center; padding: .55rem .25rem; min-height: 64px; border-radius: 10px; border: 1px solid var(--bw-line); background: var(--bw-surface); color: inherit; cursor: pointer; font: inherit; }
            .bw-date span { font-size: .66rem; text-transform: uppercase; letter-spacing: .05em; color: var(--bw-muted); }
            .bw-date strong { font-family: 'Cinzel', serif; font-size: 1.3rem; line-height: 1.1; }
            .bw-date small { font-size: .64rem; color: var(--bw-soft); }
            .bw-date:disabled { opacity: .38; cursor: not-allowed; }
            .bw-date.closed { border-style: dashed; opacity: .6; }
            .bw-date.closed small { color: var(--bw-red); }
            .bw-date.selected { background: var(--bw-gold); border-color: var(--bw-gold); color: #141414; }
            .bw-date.selected span, .bw-date.selected small { color: rgba(20,20,20,.72); }
            .bw-date-line { font-size: 1.02rem; font-weight: 650; text-transform: capitalize; }
            .bw-period { font-size: .72rem; text-transform: uppercase; letter-spacing: .13em; color: var(--bw-soft); font-weight: 700; margin: .95rem 0 .45rem; display: flex; align-items: center; gap: .8rem; }
            .bw-period::after { content: ''; flex: 1; height: 1px; background: var(--bw-line); }
            .bw-times { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .45rem; }
            @media (min-width: 760px) { .bw-times { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
            .bw-time { min-height: 46px; padding: .6rem .3rem; border-radius: 10px; border: 1px solid var(--bw-line); background: var(--bw-surface); color: inherit; cursor: pointer; font: inherit; font-weight: 650; font-size: .88rem; }
            .bw-time:hover { border-color: var(--bw-gold); }
            .bw-time.selected { background: var(--bw-gold); color: #141414; border-color: var(--bw-gold); }
            .bw-datetime-confirm { margin: 1rem 0 0; font-size: .92rem; color: var(--bw-soft); font-weight: 600; text-transform: capitalize; }
            .bw-hours { margin-top: 1.1rem; color: var(--bw-muted); font-size: .82rem; line-height: 1.55; }
            .bw-hours-title { display: block; font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; margin-bottom: .2rem; }
            .bw-empty { border: 1px dashed rgba(212,175,55,.45); border-radius: 10px; padding: 1rem 1.1rem; display: grid; gap: .5rem; justify-items: start; }
            .bw-closed { border: 1px dashed var(--bw-line); border-radius: 10px; padding: 1rem 1.1rem; display: grid; gap: .4rem; }
            .bw-closed strong { color: var(--bw-red); }
            .bw-alert { padding: .85rem 1rem; border-radius: 10px; border: 1px solid rgba(241,190,93,.45); font-size: .88rem; line-height: 1.55; }
            /* Bebida: baldosas visuales, jamás precios. */
            .bw-drinks { display: grid; gap: .8rem; }
            .bw-benefit { font-size: .94rem; line-height: 1.55; margin: 0; }
            .bw-drink-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .55rem; }
            @media (min-width: 760px) { .bw-drink-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
            @media (min-width: 1100px) { .bw-drink-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
            .bw-drink-tile { position: relative; display: grid; gap: .4rem; justify-items: start; align-content: center; min-height: 82px; padding: .8rem .9rem; border-radius: 10px; border: 1px solid var(--bw-line); background: var(--bw-surface); cursor: pointer; font: inherit; color: inherit; text-align: left; transition: border-color .15s ease, background .15s ease; }
            .bw-drink-tile input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
            .bw-drink-tile .bw-drink-icon { color: var(--bw-gold); font-size: 1.15rem; }
            .bw-drink-tile strong { font-size: .92rem; font-weight: 650; }
            .bw-drink-tile:has(input:checked) { border-color: var(--bw-gold); background: rgba(212,175,55,.08); }
            .bw-drink-tile:has(input:checked)::after { content: '✓'; position: absolute; top: .4rem; right: .55rem; color: var(--bw-gold); font-weight: 800; font-size: .85rem; }
            .bw-drink-tile.bw-drink-blocked { opacity: .45; cursor: not-allowed; }
            .bw-drink-tag { font-size: .64rem; font-weight: 700; letter-spacing: .06em; border: 1px solid rgba(212,175,55,.55); color: var(--bw-soft); border-radius: 99px; padding: .08rem .45rem; }
            .bw-minor-note { border-left: 3px solid rgba(226,109,109,.75); background: rgba(226,109,109,.06); padding: .65rem .85rem; font-size: .88rem; line-height: 1.5; border-radius: 0 8px 8px 0; margin: 0; }
            .bw-idcheck { border: 1px dashed rgba(212,175,55,.45); border-radius: 10px; padding: 1rem; display: grid; gap: .6rem; }
            .bw-idcheck[hidden] { display: none; }
            .bw-id-arrival { display: block; font-weight: 650; font-size: .88rem; line-height: 1.5; }
            /* Tus datos: subgrupos por intención, etiquetas visibles. */
            .bw-group { font-size: .72rem; text-transform: uppercase; letter-spacing: .13em; color: var(--bw-soft); font-weight: 700; margin: .7rem 0 -.15rem; display: flex; align-items: center; gap: .8rem; }
            .bw-group::after { content: ''; flex: 1; height: 1px; background: var(--bw-line); }
            .bw-group:first-child { margin-top: 0; }
            .bw-field { display: grid; gap: .4rem; font-size: .85rem; font-weight: 600; min-width: 0; }
            .bw-req { color: var(--bw-red); margin-left: .15rem; }
            .bw-field input, .bw-field select, .bw-field textarea { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; border-radius: 10px; border: 1px solid var(--bw-line); background: var(--bw-surface2); color: inherit; padding: .8rem .9rem; font: inherit; font-weight: 400; font-size: 16px; min-height: 52px; }
            .bw-field textarea { min-height: 84px; resize: vertical; }
            .bw-field input:focus, .bw-field select:focus, .bw-field textarea:focus { outline: none; border-color: var(--bw-gold); box-shadow: 0 0 0 2px rgba(212,175,55,.25); }
            /* iOS Safari: sin appearance:none el input de fecha impone su ancho
               intrínseco y se sale de la tarjeta (Cumpleaños de la reserva). */
            .bw-field input[type="date"], .bw-field input[type="time"], .bw-field input[type="datetime-local"] { -webkit-appearance: none; appearance: none; display: block; }
            body:not(.light-mode) .bw-field select option { background: #161616; color: #f5f1e8; }
            .bw-grid { display: grid; gap: .9rem; grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr)); }
            .bw-account { border-top: 1px solid var(--bw-line); border-bottom: 1px solid var(--bw-line); padding: .85rem 0; display: grid; gap: .5rem; }
            .bw-account[hidden] { display: none; }
            .bw-account strong { font-size: .92rem; }
            .bw-account p { margin: 0; font-size: .84rem; line-height: 1.45; color: var(--bw-muted); }
            .bw-vip { display: grid; gap: .9rem; }
            .bw-optional { border-top: 1px solid var(--bw-line); padding-top: 1.05rem; display: grid; gap: .85rem; }
            .bw-optional input[type=file] { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
            .bw-photo { display: grid; gap: .6rem; }
            .bw-photo-drop { display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; }
            .bw-photo input[type=file] { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
            .bw-photo-preview { position: relative; width: 64px; height: 64px; border-radius: 10px; overflow: hidden; border: 1px solid var(--bw-line); flex: 0 0 auto; }
            .bw-photo-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
            .bw-photo-preview button { position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; border-radius: 50%; border: 0; background: rgba(0,0,0,.7); color: #fff; cursor: pointer; font-size: .7rem; display: grid; place-items: center; }
            /* Confirmación: resumen con filetes y un solo total. */
            .bw-summary { display: block; margin: 0; }
            .bw-summary > div { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: .8rem; padding: .65rem 0; border-bottom: 1px solid var(--bw-line); font-size: .92rem; }
            .bw-summary dt { color: var(--bw-muted); font-size: .72rem; text-transform: uppercase; letter-spacing: .09em; padding-top: .18rem; }
            .bw-summary dd { margin: 0; font-weight: 600; }
            .bw-summary > div.bw-sum-total { border-bottom: 0; align-items: baseline; padding-top: .95rem; }
            .bw-summary > div.bw-sum-total dt { color: var(--bw-soft); }
            .bw-summary > div.bw-sum-total dd { font-size: 1.45rem; font-weight: 800; color: var(--bw-gold); font-variant-numeric: tabular-nums; }
            @media (max-width: 560px) { .bw-summary > div { grid-template-columns: 1fr; gap: .1rem; } }
            @media (min-width: 1024px) { .bw-sec6-summary { display: none; } }
            .bw-errors { border: 1px solid rgba(226,109,109,.55); border-radius: 10px; padding: .8rem 1rem; font-size: .88rem; line-height: 1.55; }
            .bw-errors[hidden] { display: none; }
            .bw-errors button { background: none; border: 0; color: var(--bw-soft); font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; padding: 0; }
            .bw-rules { font-size: .9rem; }
            .bw-rules strong.bw-rules-title { display: block; font-size: .95rem; margin-bottom: .6rem; }
            .bw-rules ul { list-style: none; margin: 0 0 .7rem; padding: 0; display: grid; gap: .55rem 1.6rem; }
            @media (min-width: 760px) { .bw-rules ul { grid-template-columns: 1fr 1fr; } }
            .bw-rules li { display: grid; grid-template-columns: 2rem minmax(0, 1fr); gap: .5rem; line-height: 1.5; }
            .bw-rules li b { color: var(--bw-gold); font-family: 'Cinzel', serif; font-weight: 700; }
            .bw-rules a { color: var(--bw-soft); font-weight: 600; }
            .bw-check { display: flex; gap: .65rem; align-items: flex-start; font-size: .9rem; line-height: 1.55; cursor: pointer; }
            .bw-check input { -webkit-appearance: none; appearance: none; margin: .1rem 0 0; width: 20px; height: 20px; border: 1.5px solid var(--bw-muted); border-radius: 4px; flex: 0 0 auto; display: grid; place-content: center; background: transparent; cursor: pointer; }
            .bw-check input:checked { background: var(--bw-gold); border-color: var(--bw-gold); }
            .bw-check input:checked::after { content: ''; width: 11px; height: 11px; background: #141414; clip-path: polygon(14% 44%, 0 65%, 50% 100%, 100% 16%, 80% 0%, 43% 62%); }
            .bw-turnstile { display: grid; justify-items: start; }
            .bw-turnstile:empty { display: none; }
            .bw-turnstile-label { font-size: .66rem; letter-spacing: .13em; color: var(--bw-muted); font-weight: 700; }
            .bw-btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; border-radius: 10px; padding: .8rem 1.3rem; font: inherit; font-weight: 750; font-size: .9rem; cursor: pointer; border: 1px solid rgba(212,175,55,.45); background: transparent; color: inherit; text-decoration: none; min-height: 48px; }
            .bw-btn.primary { background: var(--bw-gold); color: #141414; border-color: var(--bw-gold); }
            .bw-btn:disabled { opacity: .5; cursor: not-allowed; }
            .bw-btn:focus-visible, .bw-option:focus-visible, .bw-date:focus-visible, .bw-time:focus-visible, .bw-barber-card:focus-visible, .bw-drink-tile:focus-visible { outline: 2px solid var(--bw-gold); outline-offset: 2px; }
            .bw-confirm-wrap { display: flex; }
            .bw-confirm-btn { width: 100%; min-height: 54px; font-size: 1rem; }
            @media (min-width: 760px) { .bw-confirm-wrap { justify-content: flex-end; } .bw-confirm-btn { width: 320px; } }
            .bw-under-confirm { color: var(--bw-muted); font-size: .82rem; line-height: 1.5; margin: 0; }
            @media (min-width: 760px) { .bw-under-confirm { text-align: right; } }
            .bw-actions { display: flex; gap: .6rem; flex-wrap: wrap; justify-content: space-between; align-items: center; }
            /* Barra inferior de total: fina, aparece con el primer servicio
               y se retira cuando la Confirmación está en pantalla. */
            .bw-bar { position: sticky; bottom: 0; z-index: 30; margin-top: 2.5rem; background: #111110; border-top: 1px solid rgba(212,175,55,.6); padding: .65rem .15rem calc(.65rem + env(safe-area-inset-bottom)); display: flex; align-items: center; justify-content: space-between; gap: 1rem; transition: opacity .2s ease, visibility .2s ease; }
            body.light-mode .bw-bar { background: #f7f3ea; }
            .bw-bar[hidden] { display: none; }
            .bw-bar.bw-bar-dim { opacity: 0; visibility: hidden; }
            .bw-bar-info { display: grid; gap: .1rem; min-width: 0; }
            .bw-bar-info small, .bw-bar-total small { font-size: .62rem; letter-spacing: .14em; color: var(--bw-muted); font-weight: 700; }
            .bw-bar-info span { font-size: .84rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .bw-bar-total { display: grid; gap: .1rem; text-align: right; }
            .bw-bar-total strong { color: var(--bw-gold); font-size: 1.3rem; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; }
            .bw-bar .bw-btn { flex: 0 0 auto; min-height: 44px; padding: .6rem 1.1rem; }
            @media (min-width: 1024px) { .bw-bar { border: 1px solid rgba(212,175,55,.5); border-radius: 12px; padding: .7rem 1rem; } }
            /* Riel de resumen (escritorio): la cita se forma en vivo. */
            .bw-rail { display: none; }
            @media (min-width: 1024px) {
                .bw-rail { display: block; position: sticky; top: 96px; border-left: 1px solid var(--bw-line); padding-left: 1.6rem; min-width: 0; }
                .bw-rail h4 { font-size: .68rem; letter-spacing: .14em; color: var(--bw-gold); margin: 0 0 1rem; font-weight: 700; }
                .bw-rail dl { display: grid; gap: .85rem; margin: 0; }
                .bw-rail dl > div { display: grid; gap: .15rem; }
                .bw-rail dt { font-size: .68rem; text-transform: uppercase; letter-spacing: .1em; color: var(--bw-muted); }
                .bw-rail dd { margin: 0; font-weight: 600; font-size: .92rem; }
                .bw-rail-total { margin-top: 1.1rem; padding-top: 1rem; border-top: 1px solid var(--bw-line); display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
                .bw-rail-total span { font-size: .72rem; text-transform: uppercase; letter-spacing: .1em; color: var(--bw-muted); }
                .bw-rail-total strong { color: var(--bw-gold); font-size: 1.5rem; font-weight: 800; font-variant-numeric: tabular-nums; }
                .bw-rail-benefit { color: var(--bw-muted); font-size: .8rem; line-height: 1.5; margin: .6rem 0 0; }
            }
            /* Pantalla final (sin cambios de lógica). */
            .bw-pay { display: flex; gap: .6rem; align-items: center; padding: .75rem 1rem; border-radius: 10px; background: rgba(63,185,80,.1); border: 1px solid rgba(63,185,80,.3); font-size: .86rem; }
            .bw-pay i { color: #3fb950; }
            .bw-notify { width: 100%; text-align: left; display: grid; gap: .55rem; padding: 1rem 1.1rem; border-radius: 10px; background: rgba(212,175,55,.08); border: 1px solid rgba(212,175,55,.45); font-size: .9rem; }
            .bw-notify-title { color: var(--bw-gold); font-size: 1rem; }
            .bw-notify p { margin: 0; line-height: 1.5; }
            .bw-notify-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
            .bw-notify-status { font-weight: 600; color: var(--bw-gold); }
            .bw-notify-status:empty { display: none; }
            .bw-done { text-align: center; display: grid; gap: .9rem; justify-items: center; }
            .bw-done .bw-check-icon { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 1.8rem; color: #141414; background: var(--bw-gold); }
            .bw-done .bw-summary { width: 100%; text-align: left; }
            @media (max-width: 560px) { .bw-actions .bw-btn { flex: 1 1 auto; } }
            @media (prefers-reduced-motion: reduce) { .bw * { transition: none !important; } }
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
            noPref: true,
            date: null,
            time: null,
            name: '',
            email: '',
            profilePhoto: '',
            birthDate: '',
            accountFound: null,
            quickApplied: false,
            drink: '',
            drinkIdPhoto: '',
            notes: '',
            referencePhoto: '',
            agree: false,
            vipTown: '',
            vipGuests: 1,
            vipAddress: '',
            result: null
        };

        // Precarga: ?service=...&barber=... ("Reservar con ...", "Reservar este servicio").
        const pre = (opts.service || params.get('service') || '').split(' + ').filter(Boolean);
        const activeServices = state.services.filter(s => s.active);
        pre.forEach(name => { if (B().isUnknownCut(name) || activeServices.some(s => s.name === name)) view.services.push(name); });
        const preBarber = opts.barber || params.get('barber');
        if (preBarber && state.barbers.some(b => b.id === preBarber && b.active !== false)) { view.barberId = preBarber; view.noPref = false; }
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
            const effId = effectiveBarberId();
            if (!effId) return '';
            const db = Data().getState();
            const days = B().availableDates(effId, duration(), db).map(d => `${d.key}:${d.count}`).join('|');
            const times = view.date ? B().getSlots(effId, view.date, duration()).join(',') : '';
            return `${days}#${times}`;
        }

        // Etiqueta de campo con el asterisco de obligatorio en rojo (el
        // texto del diccionario trae el «*» al final; se separa para pintarlo).
        const labelHtml = key => `${escapeHtml(t(key).replace(/\s*\*\s*$/, ''))}<span class="bw-req" aria-hidden="true">*</span>`;

        // Barbero efectivo para horarios y para crear la cita: el escogido,
        // o —con «Sin preferencia»— el que antes tenga espacio entre los que
        // ofrecen los servicios escogidos. La cita se crea con ese barbero.
        function effectiveBarberId() {
            if (view.barberId) return view.barberId;
            const candidates = B().barbersForServices(selectedServices());
            if (!candidates.length) return null;
            let best = null;
            let bestKey = '';
            for (const barber of candidates) {
                const next = B().nextAvailable(barber.id, duration());
                if (!next) continue;
                const key = `${next.date}T${next.time}`;
                if (!best || key < bestKey) { best = barber; bestKey = key; }
            }
            return (best || candidates[0]).id;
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

        // ---------------- Bloque 1: servicios
        function renderServices(el) {
            const db = Data().getState();
            const services = db.services.filter(s => s.active);
            const categories = [...new Set([...(db.settings.serviceCategories || []), ...services.map(s => s.category || 'Otros')])];
            const groups = categories.map(category => ({ category, items: services.filter(s => (s.category || 'Otros') === category) })).filter(g => g.items.length);
            const selected = selectedServices();
            const unknown = B().unknownCutService(db);
            const chosenBarber = view.barberId ? db.barbers.find(b => b.id === view.barberId) : null;
            el.innerHTML = `
                ${(() => { const remembered = B().myAccount ? B().myAccount() : null; const first = remembered && remembered.name ? remembered.name.trim().split(/\s+/)[0] : ''; return first ? `<div class="bw-quick"><span class="bw-sub">${t('quickBookText')}</span><button class="bw-btn primary" type="button" data-quick-book><i class="fas fa-bolt" aria-hidden="true"></i> ${escapeHtml(t('quickBookBtn').replace('{name}', first))}</button></div>` : ''; })()}
                ${chosenBarber ? `<div class="bw-chosen"><span><i class="fas fa-user-check" aria-hidden="true"></i> ${t('barberChosenLabel')}: <strong>${escapeHtml(chosenBarber.alias || chosenBarber.name)}</strong></span><button type="button" data-clear-barber>${t('changeBarber')}</button></div>` : ''}
                <div class="bw-list">
                    <label class="bw-option bw-unknown">
                        <input type="checkbox" data-service="${escapeHtml(unknown.name)}" ${view.services.includes(unknown.name) ? 'checked' : ''}>
                        <span><strong>${escapeHtml(unknown.name)}</strong><small>${t('unknownHelp')}</small></span>
                        <span class="bw-q" aria-hidden="true"><i class="fas fa-question"></i></span>
                    </label>
                </div>
                ${groups.map(group => `
                    <div class="bw-cat">${escapeHtml(categoryLabel(group.category))}</div>
                    <div class="bw-list bw-services">
                        ${group.items.map(service => `
                            <label class="bw-option">
                                <input type="checkbox" data-service="${escapeHtml(service.name)}" ${view.services.includes(service.name) ? 'checked' : ''}>
                                <span><strong>${escapeHtml(service.name)}</strong><small>${B().formatDuration(B().serviceMinutes(service))}${serviceText(service, 'duration') ? ` · ${escapeHtml(serviceText(service, 'duration'))}` : ''}</small></span>
                                <span class="bw-price">${escapeHtml(service.price)}</span>
                            </label>
                        `).join('')}
                    </div>
                `).join('')}
                <div class="bw-subtotal"><span>${t('subtotalServices')}</span><strong>${selected.length ? `${selected.length} ${selected.length === 1 ? t('serviceWord') : t('servicesWord')} · ${B().formatDuration(duration())} · ${escapeHtml(B().priceLabel(selected))}` : t('chooseAtLeastOne')}</strong></div>
            `;
            // Reserva rápida «Soy {nombre}»: rellena servicio de siempre,
            // barbero preferido, nombre, correo y cumpleaños de la cuenta
            // recordada; el cliente sigue en la misma página y solo le falta
            // la fecha y la hora (se le lleva al bloque 3 con scroll).
            el.querySelector('[data-quick-book]')?.addEventListener('click', () => {
                const account = B().myAccount ? B().myAccount() : null;
                if (!account) return;
                view.name = account.name || view.name;
                view.email = account.email || view.email;
                if (account.birthDate) view.birthDate = account.birthDate;
                const usual = account.lastService ? B().findServices([account.lastService], db) : [];
                if (usual.length) view.services = [usual[0].name];
                if (account.preferredBarber && db.barbers.some(b => b.id === account.preferredBarber && b.active !== false)) {
                    const offers = !view.services.length || B().barbersForServices(selectedServices()).some(b => b.id === account.preferredBarber);
                    if (offers) { view.barberId = account.preferredBarber; view.noPref = false; }
                }
                view.quickApplied = true;
                view.date = null;
                view.time = null;
                renderBlock(1);
                renderBlock(2);
                renderBlock(4);
                renderBlock(5);
                go(view.barberId ? 3 : 2);
            });
            el.querySelectorAll('[data-service]').forEach(input => input.addEventListener('change', () => {
                const name = input.dataset.service;
                view.services = input.checked ? [...view.services, name] : view.services.filter(s => s !== name);
                view.date = null;
                view.time = null;
                // Si el barbero escogido no ofrece los servicios nuevos, se
                // suelta con el aviso de siempre (en la v71 salía al avanzar;
                // aquí se avisa en el momento del cambio).
                const picked = view.barberId ? db.barbers.find(b => b.id === view.barberId) : null;
                if (picked && !B().barbersForServices(selectedServices()).some(b => b.id === picked.id)) {
                    Data().toast(t('barberNotOffers').replace('{name}', picked.alias || picked.name), 'warning');
                    view.barberId = null;
                    view.noPref = true;
                }
                renderBlock(1);
                renderBlock(2);
                renderBlock(3);
                renderBlock(4);
                renderBlock(5);
                updateChrome();
            }));
            el.querySelector('[data-clear-barber]')?.addEventListener('click', () => { view.barberId = null; view.noPref = true; renderBlock(1); renderBlock(2); renderBlock(3); updateChrome(); });
        }

        // ---------------- Bloque 2: barbero
        function renderBarbers(el) {
            const services = selectedServices();
            const barbers = B().barbersForServices(services);
            el.innerHTML = `
                ${services.length ? `<p class="bw-sub">${escapeHtml(services.map(s => s.name).join(' + '))} · ${B().formatDuration(duration())}</p>` : ''}
                <div class="bw-barbers">
                    <button type="button" class="bw-barber-card ${view.noPref ? 'selected' : ''}" data-barber-pref aria-pressed="${view.noPref ? 'true' : 'false'}">
                        <span class="bw-barber-photo"><i class="fas fa-scissors" aria-hidden="true"></i></span>
                        <strong>${t('noPref')}</strong>
                        <small>${t('noPrefHelp')}</small>
                    </button>
                    ${barbers.map(barber => {
                        const next = B().nextAvailable(barber.id, duration());
                        const rating = B().barberRating(barber.id);
                        return `
                        <button type="button" class="bw-barber-card ${view.barberId === barber.id ? 'selected' : ''}" data-barber="${barber.id}" aria-pressed="${view.barberId === barber.id ? 'true' : 'false'}">
                            <span class="bw-barber-photo" style="background-image:url('${escapeHtml(barber.avatar || '')}')"></span>
                            <strong>${escapeHtml(barber.alias || barber.name)}</strong>
                            <small>${escapeHtml(barber.name)}${rating.count ? ` · <i class="fas fa-star" aria-hidden="true"></i> ${rating.avg.toFixed(1)} (${rating.count})` : ''}</small>
                            <span class="bw-next ${next ? '' : 'none'}">${next ? `${t('nextSlot')}: ${B().relativeDay(next.date)} ${B().formatTime(next.time)}` : t('noUpcomingSlots')}</span>
                        </button>`;
                    }).join('')}
                </div>
                ${barbers.length ? '' : `<div class="bw-alert">${t('noBarberForAll')}</div>`}
            `;
            // «Sin preferencia» viene preseleccionada: el horario se calcula
            // con el barbero que antes tenga espacio (effectiveBarberId) y el
            // resumen lo dice con su nombre; la cita se crea con ese barbero.
            el.querySelector('[data-barber-pref]')?.addEventListener('click', () => {
                view.barberId = null;
                view.noPref = true;
                view.date = null;
                view.time = null;
                renderBlock(2);
                go(3);
            });
            el.querySelectorAll('[data-barber]').forEach(button => button.addEventListener('click', () => {
                view.barberId = button.dataset.barber;
                view.noPref = false;
                view.date = null;
                view.time = null;
                renderBlock(2);
                go(3);
            }));
        }

        // ---------------- Bloque 3: fecha y hora
        function renderDateTime(el) {
            const db = Data().getState();
            const effId = effectiveBarberId();
            if (!effId) {
                el.innerHTML = `<div class="bw-alert">${t('noBarberForAll')}</div>`;
                return;
            }
            const barber = db.barbers.find(b => b.id === effId);
            const days = B().availableDates(effId, duration(), db);
            if (!view.date || !days.some(d => d.key === view.date)) view.date = (days.find(d => d.count) || days[0]).key;
            const closedDay = !B().isShopOpen(view.date);
            const slots = closedDay ? [] : B().getSlots(effId, view.date, duration());
            const groups = [
                [t('morning'), slots.filter(t => B().toMin(t) < 720)],
                [t('afternoon'), slots.filter(t => B().toMin(t) >= 720 && B().toMin(t) < 1020)],
                [t('evening'), slots.filter(t => B().toMin(t) >= 1020)]
            ].filter(g => g[1].length);
            el.innerHTML = `
                <p class="bw-sub">${escapeHtml(barber ? barber.alias || barber.name : '')} · ${escapeHtml(selectedServices().map(s => s.name).join(' + '))} · ${B().formatDuration(duration())}</p>
                <div class="bw-dates" role="listbox" aria-label="${t('datesAria')}">
                    ${days.map(day => {
                        const date = B().parseKey(day.key);
                        // Los días cerrados se pueden tocar para ver el aviso; los llenos no.
                        return `<button type="button" class="bw-date ${view.date === day.key ? 'selected' : ''} ${day.closed ? 'closed' : ''}" data-date="${day.key}" ${day.count || day.closed ? '' : 'disabled'} aria-label="${B().formatDate(day.key)}${day.closed ? `, ${t('ariaClosed')}` : day.count ? `, ${day.count} ${t('ariaSlots')}` : `, ${t('ariaNoSlots')}`}">
                            <span>${date.toLocaleDateString(locale(), { weekday: 'short' })}</span><strong>${date.getDate()}</strong><small>${day.closed ? t('closedWord') : day.count ? `${day.count} ${t('freeWord')}` : t('fullWord')}</small></button>`;
                    }).join('')}
                </div>
                <div>
                    <div class="bw-date-line">${B().formatDate(view.date)}</div>
                    ${groups.length ? groups.map(([label, times]) => `
                        <div class="bw-period">${label}</div>
                        <div class="bw-times">${times.map(t => `<button type="button" class="bw-time ${view.time === t ? 'selected' : ''}" data-time="${t}">${B().formatTime(t)}</button>`).join('')}</div>
                    `).join('') : closedDay ? `
                        <div class="bw-closed" role="alert">
                            <strong><i class="fas fa-store-slash" aria-hidden="true"></i> ${t('closedDayTitle')}</strong>
                            <span class="bw-sub">${t('closedDayText')}</span>
                        </div>` : `
                        <div class="bw-empty">
                            <strong>${t('noSlotsDayTitle')}</strong>
                            <span class="bw-sub">${t('noSlotsDayText')}</span>
                        </div>`}
                    ${view.time ? `<p class="bw-datetime-confirm"><i class="fas fa-check" aria-hidden="true"></i> ${B().formatDate(view.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${B().formatTime(view.time)} ${t('withBarber')} ${escapeHtml(barber ? barber.alias || barber.name : '')}</p>` : ''}
                    <div class="bw-hours"><span class="bw-hours-title"><i class="fas fa-clock" aria-hidden="true"></i> ${t('shopHoursTitle')}</span>${window.GabySchedule ? window.GabySchedule.html({ compact: true }) : escapeHtml(B().shopHoursSummary())}</div>
                </div>
            `;
            el.querySelectorAll('[data-date]').forEach(button => button.addEventListener('click', () => {
                view.date = button.dataset.date;
                view.time = null;
                renderDateTime(el);
                updateChrome();
            }));
            el.querySelectorAll('[data-time]').forEach(button => button.addEventListener('click', () => {
                view.time = button.dataset.time;
                view.step = 3;
                renderDateTime(el);
                updateChrome();
            }));
            // Si la ocupación cambió desde que se pintó esta lista, se
            // repinta sin los horarios ya ocupados.
            const paintedSignature = slotsSignature();
            refreshSlots(false).then(ok => {
                if (!ok || !el.isConnected || effectiveBarberId() !== effId || slotsSignature() === paintedSignature) return;
                if (view.time && view.date && !B().getSlots(effId, view.date, duration()).includes(view.time)) view.time = null;
                renderDateTime(el);
                updateChrome();
            });
        }

        // ---------------- Resumen de la cita (confirmación y pantalla final)
        function summaryRows(appointment, forConfirm) {
            const services = selectedServices();
            const db = Data().getState();
            const barber = db.barbers.find(b => b.id === (appointment ? appointment.barber : view.barberId));
            const date = appointment ? String(appointment.dateTime).slice(0, 10) : view.date;
            const time = appointment ? String(appointment.dateTime).slice(11, 16) : view.time;
            return `
                <dl class="bw-summary">
                    ${appointment ? `<div><dt>${t('sumName')}</dt><dd>${escapeHtml(appointment.client)}</dd></div>` : ''}
                    ${appointment && appointment.clientEmail ? `<div><dt>${t('sumEmail')}</dt><dd>${escapeHtml(appointment.clientEmail)}</dd></div>` : ''}
                    <div><dt>${services.length > 1 ? t('sumServices') : t('sumService')}</dt><dd>${escapeHtml(services.map(s => s.name).join(' + '))}</dd></div>
                    <div><dt>${t('sumBarber')}</dt><dd>${escapeHtml(appointment || view.barberId ? (barber ? barber.name + (barber.alias ? ` (${barber.alias})` : '') : '') : t('noPref'))}</dd></div>
                    <div><dt>${t('sumDate')}</dt><dd style="text-transform:capitalize;">${date ? B().formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</dd></div>
                    <div><dt>${t('sumTime')}</dt><dd>${time ? B().formatTime(time) : '—'}</dd></div>
                    <div><dt>${t('sumDuration')}</dt><dd>${B().formatDuration(duration())}</dd></div>
                    ${appointment
                        ? `<div><dt>${t('sumPrice')}</dt><dd id="bw-sum-price">${escapeHtml(appointment.price)} · ${t('sumPayInPerson')}</dd></div>`
                        : forConfirm
                            ? `<div class="bw-sum-total"><dt>${t('totalAtShop')}</dt><dd id="bw-sum-price">${escapeHtml(B().priceLabel(services, view.drink))}</dd></div>`
                            : `<div><dt>${t('sumPrice')}</dt><dd id="bw-sum-price">${escapeHtml(B().priceLabel(services, view.drink))} · ${t('sumPayInPerson')}</dd></div>`}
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

        // ---------------- Bloque 4: bebida
        function renderDrink(el) {
            const services = selectedServices();
            // v55 (menores): si quien reserva es menor de edad, una bebida
            // alcohólica escogida antes de saberse su edad se descarta y su
            // foto de ID se borra: el alcohol no llega a la cita.
            const ageAtRender = bookerAge();
            const isMinorNow = !!(ageAtRender && !ageAtRender.adult);
            if (isMinorNow && B().isAlcoholDrink(view.drink)) { view.drink = ''; view.drinkIdPhoto = ''; }
            if (!B().drinkApplies(services)) {
                el.innerHTML = `<p class="bw-sub">${t('drinkNotAvailable')}</p>`;
                return;
            }
            el.innerHTML = `
                <div class="bw-drinks">
                    <p class="bw-benefit">${t('drinkSub')}</p>
                    <div class="bw-drink-grid">
                        <label class="bw-drink-tile">
                            <input type="radio" name="bw-drink" data-drink="" ${view.drink ? '' : 'checked'}>
                            <span class="bw-drink-icon" aria-hidden="true"><i class="fas fa-ban"></i></span>
                            <strong>${t('drinkNone')}</strong>
                        </label>
                        ${B().DRINKS.map(drink => { const blocked = isMinorNow && drink.alcohol; return `
                        <label class="bw-drink-tile${blocked ? ' bw-drink-blocked' : ''}">
                            <input type="radio" name="bw-drink" data-drink="${escapeHtml(drink.name)}" ${view.drink === drink.name ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
                            <span class="bw-drink-icon" aria-hidden="true"><i class="fas ${drink.icon}"></i></span>
                            <strong>${escapeHtml(B().drinkLabel(drink.name))}</strong>${drink.alcohol ? ` <span class="bw-drink-tag">${t('drinkAlcoholTag')}</span>` : ''}
                        </label>`; }).join('')}
                    </div>
                    ${isMinorNow ? `<p class="bw-minor-note" id="bw-minor-drink-note"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ${t('minorDrinkNote')}</p>` : ''}
                </div>
                <div class="bw-idcheck" id="bw-id-block" ${B().isAlcoholDrink(view.drink) ? '' : 'hidden'}>
                    <strong style="font-size:.9rem;"><i class="fas fa-id-card" aria-hidden="true"></i> ${t('idTitle')}</strong>
                    <span class="bw-sub">${t('idText')}</span>
                    <span class="bw-id-arrival" id="bw-id-arrival">${ageAtRender ? t('idArrivalNote') : t('idUnknownAgeNote')}</span>
                    <div class="bw-photo-drop" id="bw-id-drop"></div>
                </div>
            `;
            // Verificación de edad (18+): la foto de la identificación solo se
            // pide con bebidas alcohólicas. Se pinta en su sitio (sin recargar
            // el bloque, para no perder lo ya escrito) y al cambiar a una
            // bebida sin alcohol — o a ninguna — la foto pendiente se borra y
            // el bloque se oculta. El resumen de la confirmación y la barra de
            // total se actualizan con updateChrome().
            const paintIdDrop = () => {
                const drop = el.querySelector('#bw-id-drop');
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
                updateChrome();
            };
            paintIdDrop();
            el.querySelectorAll('[data-drink]').forEach(input => input.addEventListener('change', () => {
                view.drink = input.dataset.drink || '';
                const alcohol = B().isAlcoholDrink(view.drink);
                if (!alcohol && view.drinkIdPhoto) { view.drinkIdPhoto = ''; paintIdDrop(); }
                const block = el.querySelector('#bw-id-block');
                if (block) block.hidden = !alcohol;
                updateChrome();
            }));
        }

        // ---------------- Bloque 5: tus datos
        function renderData(el) {
            const services = selectedServices();
            const vip = services.some(isVip);
            el.innerHTML = `
                <div class="bw-group">${t('groupContact')}</div>
                <label class="bw-field">${labelHtml('fullNameLabel')}<input id="bw-name" type="text" maxlength="80" autocomplete="name" required placeholder="${t('fullNamePlaceholder')}" value="${escapeHtml(view.name)}"></label>
                <label class="bw-field">${labelHtml('emailLabel')}<input id="bw-email" type="email" maxlength="120" autocomplete="email" inputmode="email" required placeholder="tu@correo.com" value="${escapeHtml(view.email)}" list="bw-email-suggestions"><span class="bw-hint">${t('emailHint')}</span></label>
                ${(() => { const remembered = (B().myAccount ? B().myAccount() : null); return remembered ? `<datalist id="bw-email-suggestions"><option value="${escapeHtml(remembered.email)}">${escapeHtml(remembered.name)}</option></datalist>` : '<datalist id="bw-email-suggestions"></datalist>'; })()}
                <div class="bw-account" id="bw-account-suggest" hidden></div>
                ${vip ? `
                    <div class="bw-group">${t('vipTitle')}</div>
                    <div class="bw-vip">
                        <div class="bw-grid">
                            <label class="bw-field">${labelHtml('vipTownLabel')}<select id="bw-vip-town" required><option value="">${t('vipTownPlaceholder')}</option>${PR_TOWNS.map(town => `<option ${view.vipTown === town ? 'selected' : ''}>${town}</option>`).join('')}</select></label>
                            <label class="bw-field">${t('vipGuestsLabel')}<input id="bw-vip-guests" type="number" min="1" value="${escapeHtml(view.vipGuests || 1)}"></label>
                        </div>
                        <label class="bw-field">${labelHtml('vipAddressLabel')}<textarea id="bw-vip-address" required placeholder="${t('vipAddressPlaceholder')}">${escapeHtml(view.vipAddress)}</textarea></label>
                    </div>` : ''}
                <div class="bw-group">${t('groupForBarber')}</div>
                <label class="bw-field">${t('noteLabel')}<textarea id="bw-notes" maxlength="300" placeholder="${t('notePlaceholder')}">${escapeHtml(view.notes)}</textarea></label>
                <div class="bw-photo">
                    <strong style="font-size:.9rem;">${t('photoTitle')}</strong>
                    <span class="bw-sub">${t('photoHelp')}</span>
                    <div class="bw-photo-drop">
                        ${view.referencePhoto ? `<span class="bw-photo-preview"><img src="${view.referencePhoto}" alt="${t('photoTitle')}"><button type="button" data-photo-remove aria-label="${t('removePhoto')}"><i class="fas fa-times"></i></button></span>` : ''}
                        <label class="bw-btn" style="position:relative;"><i class="fas fa-camera"></i> ${view.referencePhoto ? t('changePhoto') : t('uploadPhoto')}<input type="file" id="bw-photo" accept="image/*"></label>
                    </div>
                </div>
                <div class="bw-optional">
                    <div class="bw-group">${t('optionalTitle')}</div>
                    <span class="bw-sub">${t('optionalText')}</span>
                    <div class="bw-photo-drop">
                        ${view.profilePhoto ? `<span class="bw-photo-preview"><img src="${view.profilePhoto}" alt="${t('profilePhotoLabel')}"><button type="button" data-profile-remove aria-label="${t('removePhoto')}"><i class="fas fa-times"></i></button></span>` : ''}
                        <label class="bw-btn" style="position:relative;"><i class="fas fa-camera"></i> ${view.profilePhoto ? t('changePhoto') : t('profilePhotoLabel')}<input type="file" id="bw-profile-photo" accept="image/*"></label>
                    </div>
                    <label class="bw-field">${t('birthDateLabel')}<input id="bw-birthdate" type="date" value="${escapeHtml(view.birthDate)}"><span class="bw-hint">${t('birthHelp')}</span></label>
                </div>
            `;
            el.querySelector('#bw-name').addEventListener('input', event => { view.name = event.target.value; updateChrome(); });
            el.querySelector('#bw-email').addEventListener('input', event => { view.email = event.target.value; updateChrome(); });
            el.querySelector('#bw-notes').addEventListener('input', event => { view.notes = event.target.value; });
            // Detalles VIP: se guardan en el estado al escribir, para que
            // confirmar los lea igual que el resto de los datos.
            if (vip) {
                el.querySelector('#bw-vip-town').addEventListener('change', event => { view.vipTown = event.target.value; });
                el.querySelector('#bw-vip-guests').addEventListener('input', event => { view.vipGuests = event.target.value; });
                el.querySelector('#bw-vip-address').addEventListener('input', event => { view.vipAddress = event.target.value; });
            }
            // Sugerencia de su cuenta automática: al escribir un correo que ya
            // tiene cuenta (en este dispositivo o en el servidor), se le
            // OFRECE usar sus datos con un toque. Nunca se pre-llena solo:
            // la persona decide si toca «Usar mis datos».
            const suggestBox = el.querySelector('#bw-account-suggest');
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
                    const nameInput = el.querySelector('#bw-name');
                    const emailInput = el.querySelector('#bw-email');
                    if (nameInput) nameInput.value = account.name;
                    if (emailInput) emailInput.value = account.email;
                    suggestBox.hidden = true;
                    suggestBox.innerHTML = '';
                    updateChrome();
                });
            };
            let suggestTimer = null;
            const checkSuggestion = () => {
                const emailInput = el.querySelector('#bw-email');
                const email = emailInput ? emailInput.value.trim() : '';
                if (!B().isValidEmail(email)) { showSuggestion(null); return; }
                const local = (typeof B().accountSuggestion === 'function') ? B().accountSuggestion(email) : null;
                if (local) { showSuggestion(local); return; }
                if (window.GabyCloud && typeof window.GabyCloud.findClientAccount === 'function') {
                    window.GabyCloud.findClientAccount(email).then(found => {
                        const current = el.querySelector('#bw-email');
                        if (current && current.value.trim().toLowerCase() === email.toLowerCase()) showSuggestion(found);
                    }).catch(() => { /* sin conexión: simplemente no se sugiere */ });
                }
            };
            el.querySelector('#bw-email').addEventListener('input', () => {
                window.clearTimeout(suggestTimer);
                suggestTimer = window.setTimeout(checkSuggestion, 450);
            });
            el.querySelector('#bw-email').addEventListener('change', checkSuggestion);
            if (view.email) checkSuggestion();
            // Datos opcionales: foto de perfil y cumpleaños (nunca requeridos).
            const profileInput = el.querySelector('#bw-profile-photo');
            if (profileInput) profileInput.addEventListener('change', async event => {
                const file = event.target.files && event.target.files[0];
                if (!file) return;
                try {
                    view.profilePhoto = await compressPhoto(file);
                    renderData(el);
                } catch (error) {
                    Data().toast(error.userMessage || t('photoReadError'), 'error');
                }
            });
            el.querySelector('[data-profile-remove]')?.addEventListener('click', () => { view.profilePhoto = ''; renderData(el); });
            const birthInput = el.querySelector('#bw-birthdate');
            if (birthInput) birthInput.addEventListener('input', event => {
                view.birthDate = event.target.value;
                const age = bookerAge();
                if (age && !age.adult && B().isAlcoholDrink(view.drink)) {
                    // Menor con bebida alcohólica ya escogida: se descarta la
                    // bebida y se repinta su bloque; el resumen de la
                    // confirmación se ajusta solo con updateChrome().
                    view.drink = '';
                    view.drinkIdPhoto = '';
                    const drinkBody = root.querySelector('[data-bw-body="4"]');
                    if (drinkBody) renderDrink(drinkBody);
                    updateChrome();
                    Data().toast(t('toastMinorDrink'), 'warning');
                    return;
                }
                const arrival = root.querySelector('#bw-id-arrival');
                if (arrival) arrival.textContent = age ? t('idArrivalNote') : t('idUnknownAgeNote');
                updateChrome();
            });
            el.querySelector('#bw-photo').addEventListener('change', async event => {
                const file = event.target.files && event.target.files[0];
                if (!file) return;
                try {
                    view.referencePhoto = await compressPhoto(file);
                    renderData(el);
                } catch (error) {
                    Data().toast(error.userMessage || t('photoReadError'), 'error');
                }
            });
            el.querySelector('[data-photo-remove]')?.addEventListener('click', () => { view.referencePhoto = ''; renderData(el); });
        }

        // ---------------- Bloque 6: confirmación
        function renderConfirm(el) {
            // Seguridad v55: con la edad ya conocida, si quien reserva es
            // menor, una bebida alcohólica escogida no llega a la cita.
            const ageNow = bookerAge();
            if (ageNow && !ageNow.adult && B().isAlcoholDrink(view.drink)) { view.drink = ''; view.drinkIdPhoto = ''; }
            el.innerHTML = `
                <div class="bw-errors" data-bw-errors hidden></div>
                <div class="bw-sec6-summary" data-bw-confirm-summary>${summaryRows(null, true)}</div>
                <p class="bw-hint">${t('payAtShopLine')}</p>
                <div class="bw-rules">
                    <strong class="bw-rules-title"><i class="fas fa-store" aria-hidden="true"></i> ${t('houseRulesTitle')}</strong>
                    <ul>
                        <li><b>01</b><span>${t('houseRules1')}</span></li>
                        <li><b>02</b><span>${t('houseRules2')}</span></li>
                        <li><b>03</b><span>${t('houseRules3')}</span></li>
                        <li><b>04</b><span>${t('houseRules4')}</span></li>
                    </ul>
                    <a href="policies.html#r10" target="_blank" rel="noopener">${t('houseRulesLink')}</a>
                </div>
                <label class="bw-check"><input type="checkbox" id="bw-agree" ${view.agree ? 'checked' : ''}><span>${escapeHtml(t('agreeText').replace(/\s*\*\s*$/, ''))}<span class="bw-req" aria-hidden="true">*</span></span></label>
                <p class="bw-sub">${t('changeCancelNote')}</p>
                ${turnstileSiteKey() ? `<span class="bw-turnstile-label">${t('securityLabel')}</span>` : ''}
                <div class="bw-turnstile" id="bw-turnstile"></div>
                <div class="bw-confirm-wrap">
                    <button class="bw-btn primary bw-confirm-btn" type="button" data-confirm><i class="fas fa-check"></i> ${t('confirmBtn')}</button>
                </div>
                <p class="bw-under-confirm">${t('underConfirm')}</p>
            `;
            el.querySelector('#bw-agree').addEventListener('change', event => { view.agree = event.target.checked; updateChrome(); });
            el.querySelector('[data-confirm]').addEventListener('click', confirm);
            // Turnstile (anti-spam del aviso por correo): el widget va en esta
            // sección; sin site key configurada no se pinta nada.
            mountTurnstile(el.querySelector('#bw-turnstile'));
        }

        async function confirm() {
            const errBox = root.querySelector('[data-bw-errors]');
            if (errBox) { errBox.hidden = true; errBox.innerHTML = ''; }
            // Los datos viven en `view` (cada campo se guarda al escribir);
            // si el campo está pintado, manda lo que tenga en pantalla.
            const nameInput = root.querySelector('#bw-name');
            if (nameInput) view.name = nameInput.value;
            view.name = String(view.name || '').trim().replace(/\s+/g, ' ');
            if (view.name.length < 2) {
                Data().toast(t('toastName'), 'warning');
                flagMissing(5, t('secData'));
                go(5);
                root.querySelector('#bw-name')?.focus();
                return;
            }
            // PR #17 (E): el correo es obligatorio y con formato válido; sin él no
            // se puede confirmar (el motor y el servidor lo exigen también).
            const emailInput = root.querySelector('#bw-email');
            if (emailInput) view.email = emailInput.value.trim();
            if (!B().isValidEmail(view.email)) {
                Data().toast(t('toastEmail'), 'warning');
                flagMissing(5, t('secData'));
                go(5);
                root.querySelector('#bw-email')?.focus();
                return;
            }
            const agreeInput = root.querySelector('#bw-agree');
            if (!(agreeInput ? agreeInput.checked : view.agree)) {
                Data().toast(t('toastAgree'), 'warning');
                return;
            }
            const vipTown = root.querySelector('#bw-vip-town');
            const vipAddress = root.querySelector('#bw-vip-address');
            if (vipTown && (!vipTown.value || !vipAddress.value.trim())) {
                Data().toast(t('toastVip'), 'warning');
                flagMissing(5, t('secData'));
                go(5);
                return;
            }
            // Menor de edad con bebida alcohólica: no se confirma nunca.
            if (B().isAlcoholDrink(view.drink) && B().isMinorBirthDate(bookerBirthDate())) {
                Data().toast(t('toastMinorDrink'), 'warning');
                flagMissing(4, t('secDrink'));
                return;
            }
            // Bebida alcohólica sin identificación (18+): no se confirma. El
            // cliente sube la foto o cambia a una bebida sin alcohol: se le
            // lleva a la sección de la bebida, donde está el bloque del ID.
            if (B().isAlcoholDrink(view.drink) && !view.drinkIdPhoto) {
                Data().toast(t('toastIdRequired'), 'warning');
                flagMissing(4, t('secDrink'));
                go(4);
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
                        walkIn: { name: view.name, email: view.email }, barberId: effectiveBarberId(), services: B().findServices(view.services, state),
                        date: view.date, time: view.time, source: 'online',
                        notes: (root.querySelector('#bw-notes') ? root.querySelector('#bw-notes').value : (view.notes || '')).trim(),
                        drink: view.drink || '',
                        drinkIdPhoto: view.drinkIdPhoto || '',
                        accountBirthDate: bookerBirthDate() || '',
                        referencePhoto: view.referencePhoto || '',
                        vipDetails: vipTown ? { town: vipTown.value, address: vipAddress.value.trim(), guests: (root.querySelector('#bw-vip-guests') || {}).value || view.vipGuests || 1 } : (selectedServices().some(isVip) ? { town: view.vipTown, address: String(view.vipAddress || '').trim(), guests: view.vipGuests || 1 } : null)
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
            // Primero se muestra la pantalla final de confirmación y después
            // se guarda la cita en este dispositivo: guardar dispara
            // 'gabymyappointments' y booking.html no debe cambiar a la vista
            // "Tu cita" mientras se ve la confirmación.
            renderDone();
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
                    B().rememberMyAccount({ name: view.name, email: view.email, lastService: created.service, preferredBarber: effectiveBarberId() });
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
            formPainted = false; // esta pantalla reemplaza el formulario completo
            if (barObserver) { barObserver.disconnect(); barObserver = null; }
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
                Object.assign(view, { step: 1, services: [], barberId: null, date: null, time: null, result: null, notes: '', drink: '', drinkIdPhoto: '', referencePhoto: '', email: '', profilePhoto: '', birthDate: '', accountFound: null, quickApplied: false, agree: false, vipTown: '', vipGuests: 1, vipAddress: '' });
                formPainted = false;
                go(1);
            });
        }

        // -----------------------------------------------------------------
        // Forma v72 (2026-12-16): el acordeón de la v71 se retira por orden
        // de Ángel («se ve horrible»). El formulario vuelve a ser UNA página
        // continua — la dinámica original — bien organizada: seis capítulos
        // numerados separados por filetes, todos visibles con scroll, con
        // resumen callado en cada encabezado, línea de progreso de 2px,
        // barra inferior de total y, en escritorio, riel de resumen fijo.
        // Dirección: briefs de Claude y ChatGPT en consultas-v72/. Lo único
        // que se revela por condición es lo de siempre: la foto de ID (solo
        // con alcohol), los datos VIP (solo con servicio VIP) y la
        // sugerencia de cuenta. Todo el estado vive en `view`, así que
        // repintar un bloque no pierde nada.
        // -----------------------------------------------------------------
        let formPainted = false;
        let barObserver = null;

        function datosCompletos() {
            if (String(view.name || '').trim().replace(/\s+/g, ' ').length < 2) return false;
            if (!B().isValidEmail(String(view.email || '').trim())) return false;
            const services = selectedServices();
            if (services.some(isVip) && (!view.vipTown || !String(view.vipAddress || '').trim())) return false;
            if (B().isAlcoholDrink(view.drink) && !view.drinkIdPhoto) return false;
            const age = bookerAge();
            if (age && !age.adult && B().isAlcoholDrink(view.drink)) return false;
            return true;
        }

        // Resumen callado de cada encabezado (lo ya escogido, sin datos
        // privados): así el formulario «se ve resumido» sin esconder nada.
        function sectionSummary(n) {
            const services = selectedServices();
            if (n === 1) return services.length ? `${services.map(s => s.name).join(' + ')} · ${B().formatDuration(duration())}` : '';
            if (n === 2) {
                if (view.barberId) {
                    const barber = Data().getState().barbers.find(b => b.id === view.barberId);
                    return barber ? (barber.alias || barber.name) : '';
                }
                return services.length ? t('noPref') : '';
            }
            if (n === 3) {
                if (!view.date) return '';
                const day = B().formatDate(view.date, { weekday: 'short', day: 'numeric', month: 'short' });
                return view.time ? `${day} · ${B().formatTime(view.time)}` : day;
            }
            if (n === 4) {
                if (!B().drinkApplies(services)) return '—';
                return view.drink ? B().drinkLabel(view.drink) : t('drinkNone');
            }
            if (n === 5) return datosCompletos() ? t('dataComplete') : '';
            return '';
        }

        function sectionComplete(n) {
            const services = selectedServices();
            if (n === 1) return services.length > 0;
            if (n === 2) return services.length > 0 && !!effectiveBarberId();
            if (n === 3) return !!view.time;
            if (n === 4) return services.length > 0 && (!B().drinkApplies(services) || !B().isAlcoholDrink(view.drink) || !!view.drinkIdPhoto);
            if (n === 5) return datosCompletos();
            if (n === 6) return !!view.agree && !!view.time && datosCompletos();
            return false;
        }

        function barLine() {
            const services = selectedServices();
            const db = Data().getState();
            const effId = effectiveBarberId();
            const barber = effId ? db.barbers.find(b => b.id === effId) : null;
            if (barber && view.date && view.time) return `${barber.alias || barber.name} · ${B().formatDate(view.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${B().formatTime(view.time)}`;
            return services.length ? `${services.length} ${services.length === 1 ? t('serviceWord') : t('servicesWord')} · ${B().formatDuration(duration())}` : '';
        }

        function railHtml() {
            const services = selectedServices();
            const db = Data().getState();
            const barber = view.barberId ? db.barbers.find(b => b.id === view.barberId) : null;
            const rows = [
                [services.length > 1 ? t('sumServices') : t('sumService'), services.length ? services.map(s => s.name).join(' + ') : '—'],
                [t('sumBarber'), view.barberId ? (barber ? barber.name + (barber.alias ? ` (${barber.alias})` : '') : '—') : t('noPref')],
                [t('sumDate'), view.date ? B().formatDate(view.date, { weekday: 'short', day: 'numeric', month: 'short' }) : '—'],
                [t('sumTime'), view.time ? B().formatTime(view.time) : '—']
            ];
            if (B().drinkApplies(services)) rows.push([t('sumDrink'), view.drink ? B().drinkLabel(view.drink) : t('drinkNone')]);
            return `
                <h4>${t('yourBooking')}</h4>
                <dl>${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
                <div class="bw-rail-total"><span>${t('totalWord')}</span><strong>${services.length ? escapeHtml(B().priceLabel(services, view.drink)) : '—'}</strong></div>
                <p class="bw-rail-benefit">${t('drinkSub')}</p>
            `;
        }

        function paintForm() {
            const titles = [t('secServices'), t('secBarber'), t('secDateTime'), t('secDrink'), t('secData'), t('secConfirm')];
            const helps = [t('helpServices'), t('helpBarber'), t('helpDateTime'), '', t('helpData'), t('helpConfirm')];
            const short = [t('stepService'), t('stepBarber'), t('stepDateTime'), t('stepDrink'), t('stepYourData'), t('stepConfirm')];
            root.innerHTML = `
            <div class="bw-wrap">
                <div class="bw-progress" aria-hidden="true"><i data-bw-progress></i></div>
                <p class="bw-kicker">${t('formKicker')}</p>
                <h3 class="bw-form-title">${t('formTitle')}</h3>
                <p class="bw-form-sub">${t('formSub')}</p>
                <nav class="bw-index" aria-label="${t('indexLabel')}">
                    ${short.map((label, i) => `<button type="button" data-bw-index="${i + 1}"><b>0${i + 1}</b>${escapeHtml(label)}</button>`).join('')}
                </nav>
                <div class="bw-layout">
                    <div class="bw-main">
                        ${titles.map((title, i) => { const n = i + 1; return `
                        <section class="bw-sec" data-bw-sec="${n}">
                            <div class="bw-sec-head">
                                <span class="bw-sec-num">0${n}<span class="bw-sec-check" aria-hidden="true">✓</span></span>
                                <div class="bw-sec-headings">
                                    <h4 class="bw-sec-title">${escapeHtml(title)}</h4>
                                    ${helps[i] ? `<p class="bw-sec-help">${escapeHtml(helps[i])}</p>` : ''}
                                </div>
                                <span class="bw-sec-sum" data-bw-sum="${n}"></span>
                            </div>
                            <div class="bw-sec-body" data-bw-body="${n}"></div>
                        </section>`; }).join('')}
                    </div>
                    <aside class="bw-rail" data-bw-rail></aside>
                </div>
                <div class="bw-bar" data-bw-bar hidden>
                    <div class="bw-bar-info"><small>${t('yourBooking')}</small><span data-bw-bar-line></span></div>
                    <div class="bw-bar-total"><small>${t('totalWord')}</small><strong data-bw-bar-total></strong></div>
                    <button class="bw-btn primary" type="button" data-next>${t('barBookBtn')}</button>
                </div>
            </div>
            `;
            formPainted = true;
            root.querySelectorAll('[data-bw-index]').forEach(btn => btn.addEventListener('click', () => go(Number(btn.dataset.bwIndex))));
            root.querySelector('[data-next]')?.addEventListener('click', () => go(6));
            for (let n = 1; n <= 6; n++) renderBlock(n);
            updateChrome();
            // La barra se retira cuando la Confirmación entra en pantalla:
            // allí el total ya vive en el resumen final y no se duplica.
            const bar = root.querySelector('[data-bw-bar]');
            const sec6 = root.querySelector('[data-bw-sec="6"]');
            if (barObserver) { barObserver.disconnect(); barObserver = null; }
            if (bar && sec6 && typeof IntersectionObserver !== 'undefined') {
                barObserver = new IntersectionObserver(entries => {
                    entries.forEach(entry => bar.classList.toggle('bw-bar-dim', entry.isIntersecting));
                }, { threshold: 0.1 });
                barObserver.observe(sec6);
            }
        }

        function renderBlock(n) {
            const body = root.querySelector(`[data-bw-body="${n}"]`);
            if (!body) return;
            ({ 1: renderServices, 2: renderBarbers, 3: renderDateTime, 4: renderDrink, 5: renderData, 6: renderConfirm })[n](body);
        }

        function scrollBlock(n) {
            const sec = root.querySelector(`[data-bw-sec="${n}"]`);
            if (!sec) return;
            const rect = sec.getBoundingClientRect();
            if (rect.top < 0 || rect.top > window.innerHeight * 0.6) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        function updateChrome() {
            if (!formPainted) return;
            const doneCount = [1, 2, 3, 4, 5, 6].filter(n => sectionComplete(n)).length;
            const fill = root.querySelector('[data-bw-progress]');
            if (fill) fill.style.width = `${Math.round(doneCount / 6 * 100)}%`;
            for (let n = 1; n <= 6; n++) {
                const sum = root.querySelector(`[data-bw-sum="${n}"]`);
                if (sum) sum.textContent = sectionSummary(n);
                const sec = root.querySelector(`[data-bw-sec="${n}"]`);
                if (sec) sec.classList.toggle('done', sectionComplete(n));
                const idx = root.querySelector(`[data-bw-index="${n}"]`);
                if (idx) idx.classList.toggle('done', sectionComplete(n));
            }
            const services = selectedServices();
            const bar = root.querySelector('[data-bw-bar]');
            if (bar) {
                bar.hidden = !services.length || !!view.result;
                const line = root.querySelector('[data-bw-bar-line]');
                if (line) line.textContent = barLine();
                const total = root.querySelector('[data-bw-bar-total]');
                if (total) total.textContent = services.length ? B().priceLabel(services, view.drink) : '';
            }
            const rail = root.querySelector('[data-bw-rail]');
            if (rail) rail.innerHTML = railHtml();
            const sumBox = root.querySelector('[data-bw-confirm-summary]');
            if (sumBox) sumBox.innerHTML = summaryRows(null, true);
        }

        // Al confirmar con algo incompleto: además del aviso de siempre, el
        // bloque de Confirmación dice qué falta y el enlace lleva de vuelta
        // a ese bloque (todo sigue visible; es solo orientación).
        function flagMissing(n, label) {
            const box = root.querySelector('[data-bw-errors]');
            if (!box) return;
            box.innerHTML = `<span>${t('missingPrefix')}</span><button type="button" data-back="${n}">${escapeHtml(label)}</button>`;
            box.hidden = false;
            box.querySelector('[data-back]')?.addEventListener('click', () => go(n));
        }

        // «Ir a» un bloque: en la página continua no hay pasos que abrir —
        // se repinta el bloque destino (fresco) y se baja hasta él.
        function go(step, initial) {
            if (view.result) return;
            view.step = step;
            if (!formPainted) paintForm();
            if (!initial) {
                renderBlock(step);
                updateChrome();
                if (opts.scrollOnStep !== false) scrollBlock(step);
            }
        }

        go(view.step, true);
        return {
            selectService(name) {
                if (view.result) { view.result = null; formPainted = false; }
                if (!view.services.includes(name)) view.services.push(name);
                view.time = null;
                if (!formPainted) { go(view.barberId ? 3 : 2); return; }
                renderBlock(1);
                renderBlock(2);
                renderBlock(3);
                renderBlock(4);
                renderBlock(5);
                go(view.barberId ? 3 : 2);
            },
            selectBarber(barberId) {
                const db = Data().getState();
                if (!db.barbers.some(b => b.id === barberId && b.active !== false)) return;
                if (view.result) formPainted = false;
                Object.assign(view, { barberId, date: null, time: null, result: null });
                view.noPref = false;
                const offers = view.services.length && B().barbersForServices(selectedServices()).some(b => b.id === barberId);
                if (!formPainted) { go(offers ? 3 : 1); return; }
                renderBlock(2);
                go(offers ? 3 : 1);
            },
            refresh() {
                if (view.result) return;
                if (!formPainted) return;
                renderBlock(1);
                renderBlock(2);
                renderBlock(3);
                renderBlock(4);
                updateChrome();
            },
            // Contrato externo (booking.html): 5 = pantalla de confirmación
            // final visible; durante el flujo se devuelve 1–4 como antes.
            get step() { return view.result ? 5 : Math.min(view.step, 4); }
        };
    }

    // (v72) Fuera el auto-avance de barberos del widget: la rejilla de
    // barberos es visible y completa, sin carrusel (briefs de la v72).

    window.GabyBookingWidget = { mount };
})();
