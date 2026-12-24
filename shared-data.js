(function () {
    // Horario de la barbería, igual para todos los barberos (0 = domingo; null = cerrado).
    const SHOP_HOURS = [null, null, { open: '08:00', close: '18:00' }, { open: '08:00', close: '18:00' }, { open: '08:00', close: '18:00' }, { open: '08:00', close: '20:00' }, { open: '07:00', close: '17:00' }];
    const SCHEDULE_TEXT = 'Martes a jueves 8:00 AM – 6:00 PM · Viernes 8:00 AM – 8:00 PM · Sábado 7:00 AM – 5:00 PM · Domingo y lunes cerrado';

    // Horario semanal de UN barbero (v94, 2026-12-22 — arreglo del dueño:
    // «en Horarios y bloqueos, cuando le das a guardar un horario se
    // restablece, no se guarda»). CAUSA RAÍZ del restablecimiento: la
    // versión anterior de esta función PISABA en cada lectura del estado
    // la entrada, la salida y el día libre guardados por el barbero con
    // el horario de la barbería, conservando solo los descansos. El
    // guardado en sí funcionaba (el panel escribe weeklySchedule y la
    // sincronización lo sube a barbers.weekly_schedule), pero getState()
    // normaliza — y vuelve a guardar — el estado en CADA lectura, así
    // que lo guardado se perdía al instante y en todos los dispositivos.
    // La v94 respetó lo guardado RECORTADO a la ventana de la barbería.
    //
    // v98 (2026-12-22, regla nueva del dueño, la misma mañana): el
    // barbero controla su entrada Y su salida, también FUERA del horario
    // del local — «si el barbero coloca que sale a las ocho de la noche
    // un día que se sale a las seis, pues obviamente deben haber más
    // horarios hasta las ocho de la noche». Desde la v98 el horario
    // guardado de cada barbero MANDA TAL CUAL: su entrada, su salida y
    // su día libre valen aunque queden antes de la apertura, después del
    // cierre o en un día que el local cierra. El horario de la barbería
    // queda SOLO como respaldo para el día en que el barbero no tenga un
    // horario guardado válido (instalación nueva, barbero recién creado
    // o dato dañado). Los descansos se recortan a la ventana DEL BARBERO.
    function applyShopHours(week) {
        const validTime = value => /^\d{2}:\d{2}$/.test(value || '');
        const cleanBreaks = (saved, start, end) => (Array.isArray(saved.breaks) ? saved.breaks : [])
            .filter(br => br && validTime(br.start) && validTime(br.end) && br.start >= start && br.end <= end && br.start < br.end)
            .map(br => ({ start: br.start, end: br.end, label: br.label || 'Descanso' }));
        return SHOP_HOURS.map((hours, day) => {
            const saved = (Array.isArray(week) && week[day]) || {};
            const hasSaved = validTime(saved.start) && validTime(saved.end) && saved.start < saved.end;
            if (hasSaved || saved.off === true) {
                // Horario guardado: manda el del barbero, sin recorte al local.
                const start = validTime(saved.start) ? saved.start : '08:00';
                const end = validTime(saved.end) ? saved.end : '18:00';
                return { off: saved.off === true, start, end, breaks: hasSaved ? cleanBreaks(saved, start, end) : [] };
            }
            // Sin horario guardado válido ese día: respaldo = horario del local.
            if (!hours) return { off: true, start: '08:00', end: '18:00', breaks: [] };
            return { off: false, start: hours.open, end: hours.close, breaks: cleanBreaks(saved, hours.open, hours.close) };
        });
    }

    // Horario de UN DÍA ESPECÍFICO (v99, 2026-12-22 — orden del dueño, el
    // mismo día de la apertura): «si él lo que quiere es entrar ESTE
    // martes a las nueve, le pone todos los martes a las nueve. Yo
    // necesito que pueda escoger qué día específico quiere… y que
    // también tenga la opción de ponerlo todos los martes». Nace
    // barbers.schedule_overrides: un objeto con llaves "YYYY-MM-DD" y la
    // MISMA forma de día que una entrada de la semana
    // ({off, start, end, breaks}). Un override manda SOLO en su fecha;
    // la semana queda intacta y sigue mandando en las demás fechas.
    //
    // La limpieza de cada entrada replica la de applyShopHours (lo
    // guardado manda tal cual, también fuera del horario del local; los
    // descansos se recortan a la ventana DEL DÍA). Una entrada sin horas
    // válidas se descarta — nunca se inventa un horario — y una llave que
    // no sea una fecha real también. Como en la v94, esta normalización
    // corre en CADA lectura del estado: si pisara los overrides con la
    // semilla o con la semana, el guardado del panel se perdería al
    // instante en todos los dispositivos; por eso lo que baja del
    // servidor (schedule_overrides, vía la vista barbers_public o la
    // tabla) se conserva entero, aquí y en la página pública.
    function normalizeDayEntry(saved) {
        if (!saved || typeof saved !== 'object') return null;
        const validTime = value => /^\d{2}:\d{2}$/.test(value || '');
        if (saved.off === true) {
            return {
                off: true,
                start: validTime(saved.start) ? saved.start : '08:00',
                end: validTime(saved.end) ? saved.end : '18:00',
                breaks: []
            };
        }
        const hasSaved = validTime(saved.start) && validTime(saved.end) && saved.start < saved.end;
        if (!hasSaved) return null;
        const breaks = (Array.isArray(saved.breaks) ? saved.breaks : [])
            .filter(br => br && validTime(br.start) && validTime(br.end) && br.start >= saved.start && br.end <= saved.end && br.start < br.end)
            .map(br => ({ start: br.start, end: br.end, label: br.label || 'Descanso' }));
        return { off: false, start: saved.start, end: saved.end, breaks };
    }

    function normalizeScheduleOverrides(map) {
        if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
        const out = {};
        Object.keys(map).forEach(key => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
            const [y, m, d] = key.split('-').map(Number);
            const probe = new Date(y, m - 1, d);
            if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return;
            const entry = normalizeDayEntry(map[key]);
            if (entry) out[key] = entry;
        });
        return out;
    }

    const STORAGE_KEY = 'gs_crm';

    const defaultState = {
        settings: {
            shopMode: 'online',
            closureNotice: '',
            defaultLanguage: 'es',
            theme: 'dark',
            // Datos del negocio (Configuracion general del panel).
            business: {
                name: 'Goat Style Salón',
                logo: 'https://res.cloudinary.com/dtw3qx4qq/image/upload/f_auto,q_auto,w_630/v1783972135/b3a13ac1-cac2-4367-9c0d-5946397d4ff9-removebg-preview_xhkncw.png',
                phone: '787-218-1068',
                email: '',
                address: 'Barranquitas, Puerto Rico',
                // v89: el Instagram OFICIAL de la barbería es @goat_stylesalon
                // (el @gabystylee_ es el personal de Gaby y vive solo en su
                // ficha de barbero). El valor en vivo sale de shop_settings
                // (lo edita el panel en Configuración → Negocio); esta es la
                // semilla por defecto y el respaldo.
                socials: { instagram: 'https://www.instagram.com/goat_stylesalon/', facebook: 'https://www.facebook.com/share/1F6o7gHn9A/' },
                // Horario de apertura de la barberia (0 = domingo). null = cerrado.
                hours: SHOP_HOURS.map(hours => hours && { ...hours })
            },
            // Reglas de reservacion (Configuracion general del panel).
            booking: {
                // Las citas en linea quedan Pendientes hasta que el barbero las apruebe o rechace.
                // El horario queda apartado desde que el cliente la pide (no se puede reservar dos veces).
                autoConfirm: false,
                approvalFlowVersion: 1,
                unknownCutMinutes: 40,
                slotStep: 15,
                minNoticeHours: 2,
                maxAdvanceDays: 30,
                maxFutureAppointments: 3,
                cancellationPolicyVersion: 1,
                cancelPolicyHours: 2,
                lateCancelFee: 'el precio total de los servicios reservados',
                onlineChangeMinHours: 2,
                graceMinutes: 10,
                reminderHours: 3,
                frequentClientVisits: 5,
                noShowRules: { enabled: true, warnAt: 1, alertAt: 2, blockAt: 3 }
            },
            // Preferencias de avisos del cliente (notificaciones.html y settings-notifications.html).
            notifications: {
                reminders: true,       // un solo recordatorio, 3 horas antes de la cita
                bookings: true,        // confirmación, aprobación y cambios de mis citas
                cancellations: true,   // cancelaciones de mis citas
                messages: true,        // mensajes de la barbería
                push: false            // notificaciones push (requiere Firebase configurado)
            },
            serviceCategories: ['Cortes', 'Barba', 'Combos', 'Diseños', 'Tratamientos', 'Faciales', 'Color', 'VIP'],
            // Modo mantenimiento: lo controla Angel desde su panel privado (ops/).
            maintenance: {
                enabled: false,
                // v78: modo de emergencia activo (botones del Centro de
                // Soporte): null | 'emergencia_mantenimiento' |
                // 'emergencia_falta_pago' | 'emergencia_no_disponible'.
                // Lo pone super-admin.js desde la tabla maintenance.
                emergency: null,
                title: 'Estamos en mantenimiento',
                message: 'Estamos mejorando la página para darte una mejor experiencia. Vuelve pronto.',
                eta: '',
                allowStaff: true,
                sections: { reservas: false, tienda: false, resenas: false, noticias: false, barberos: false, servicios: false, soporte: false },
                updatedAt: ''
            },
            updatedAt: new Date().toISOString()
        },
        barbers: [
            {
                id: 'gabriel',
                name: 'Gabriel Andrés Ortiz',
                alias: 'Gaby',
                email: 'gaby@goatstylesalon.com',
                phone: '787-218-1068',
                specialty: ['Fade Premium', 'Diseño', 'Celebridades'],
                bio: 'Administrador general y fundador de la barbería.',
                avatar: 'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878734/perfil-gaby_cmvt7y.jpg',
                isAdmin: true,
                active: true,
                yearsExperience: 14,
                vipClients: 500,
                schedule: SCHEDULE_TEXT,
                // Horario semanal (0 = domingo ... 6 = sabado). Lo cambia el administrador en Horarios.
                weeklySchedule: [
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '20:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '07:00', end: '17:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] }
                ],
                socials: {
                    instagram: 'https://www.instagram.com/gabystylee_',
                    facebook: 'https://www.facebook.com/share/1F6o7gHn9A/'
                },
                gallery: [
                    'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878734/perfil-gaby_cmvt7y.jpg',
                    'https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=200&q=80',
                    'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=200&q=80'
                ],
                certifications: [
                    { id: 'cert-gabriel-1', name: 'Barbero' },
                    { id: 'cert-gabriel-2', name: 'Estilista' },
                    { id: 'cert-gabriel-3', name: 'Colorimetría' }
                ],
                beforeAfter: [
                    { id: 'ba-gabriel-1', label: 'Fade Premium', before: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=600&q=80', after: 'https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=600&q=80' },
                    { id: 'ba-gabriel-2', label: 'Signature Cut', before: 'https://images.unsplash.com/photo-1517832606299-7ae9b720a186?auto=format&fit=crop&w=600&q=80', after: 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=600&q=80' }
                ]
            },
            {
                id: 'darialex',
                name: 'Darialex Rivera Aponte',
                alias: 'Tazmania',
                email: 'darialex@goatstylesalon.com',
                phone: '787-228-5878',
                specialty: ['Corte para caballeros', 'Colorimetría', 'Barbas largas'],
                bio: 'Barbero y cosmetólogo especialista en cortes para caballeros, colorimetría y barbas largas.',
                avatar: 'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878733/perfil-darialex-tazmania_rf4otb.jpg',
                isAdmin: false,
                active: true,
                yearsExperience: 8,
                vipClients: 450,
                schedule: SCHEDULE_TEXT,
                weeklySchedule: [
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '13:00', end: '14:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '13:00', end: '14:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '13:00', end: '14:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '20:00', breaks: [{ start: '13:00', end: '14:00', label: 'Almuerzo' }] },
                    { off: false, start: '07:00', end: '17:00', breaks: [{ start: '13:00', end: '14:00', label: 'Almuerzo' }] }
                ],
                socials: {
                    instagram: 'https://www.instagram.com/darialexthebarber'
                },
                gallery: [
                    'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878733/perfil-darialex-tazmania_rf4otb.jpg',
                    'https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=200&q=80',
                    'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=200&q=80'
                ],
                certifications: [
                    { id: 'cert-darialex-1', name: 'Barbero' },
                    { id: 'cert-darialex-2', name: 'Cosmetólogo' }
                ],
                beforeAfter: [
                    { id: 'ba-darialex-1', label: 'Barba Detallada', before: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=600&q=80', after: 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=600&q=80' },
                    { id: 'ba-darialex-2', label: 'Color y Rapado', before: 'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?auto=format&fit=crop&w=600&q=80', after: 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=600&q=80' }
                ]
            },
            {
                id: 'wilo',
                name: 'Wilfredo Rivera Lugo',
                alias: 'Wilo',
                email: 'wilo@goatstylesalon.com',
                phone: '939-324-2271',
                specialty: [],
                bio: '',
                avatar: 'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878733/perfil-wilo_g6bszi.jpg',
                isAdmin: false,
                active: true,
                yearsExperience: 1,
                vipClients: 280,
                schedule: SCHEDULE_TEXT,
                weeklySchedule: [
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: true, start: '08:00', end: '18:00', breaks: [] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '08:00', end: '20:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] },
                    { off: false, start: '07:00', end: '17:00', breaks: [{ start: '12:00', end: '13:00', label: 'Almuerzo' }] }
                ],
                socials: {
                    instagram: 'https://www.instagram.com/wilostudio6'
                },
                gallery: [
                    'https://res.cloudinary.com/dtw3qx4qq/image/upload/v1797878733/perfil-wilo_g6bszi.jpg'
                ],
                certifications: [],
                beforeAfter: []
            }
        ],
        clients: [],
        appointments: [],
        reviews: [],
        news: [],
        providers: [
            { id: 'prov-1', name: 'Artefacto Grooming', category: 'Productos', contact: 'artefacto@example.com', phone: '787-555-1001', status: 'Activo' },
            { id: 'prov-2', name: 'Gold Blade Supply', category: 'Herramientas', contact: 'goldblade@example.com', phone: '787-555-1002', status: 'Activo' }
        ],
        gallery: [
            { id: 'gal-1', title: 'Fade Premium', barber: 'gabriel', image: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=80' },
            { id: 'gal-2', title: 'Barba Detallada', barber: 'darialex', image: 'https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=800&q=80' },
            { id: 'gal-3', title: 'Servicio VIP', barber: 'gabriel', image: 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=800&q=80' }
        ],
        // v91: cada servicio lleva el nombre en inglés (`name`, el valor
        // canónico que se guarda en citas y se usa como valor interno) y en
        // español (`nameEs`). Lo que se PINTA sale siempre del resolvedor
        // serviceDisplayName según el idioma activo (orden de Ángel: los
        // nombres de los recortes en español si la app está en español y en
        // inglés si está en inglés). Antes la semilla mezclaba idiomas en
        // `name` (Platinado, Hidratación Capilar…): esos textos quedan como
        // `nameEs` y su `name` pasa a ser el inglés de la pareja.
        services: [
            { id: 'service-1', minutes: 40, category: 'Cortes', barbers: [], image: '', name: 'Classic Cut', nameEs: 'Corte Clásico', price: '$35', duration: 'Incluye bebida y lavado', active: true, description: 'Todo corte incluye una bebida de preferencia y lavado de cabello.', requests: 31 },
            { id: 'service-2', minutes: 45, category: 'Cortes', barbers: [], image: '', name: 'Premium Fade', nameEs: 'Fade Premium', price: '$40', duration: 'Corte premium', active: true, description: 'Premium Fade con acabado limpio y profesional.', requests: 42 },
            { id: 'service-3', minutes: 60, category: 'Combos', barbers: [], image: '', name: 'Signature Cut', nameEs: 'Corte Insignia', price: '$45', duration: 'Afeitado tradicional con toalla caliente', active: true, description: 'Signature Cut con afeitado tradicional de toalla caliente.', requests: 18 },
            { id: 'service-4', minutes: 30, category: 'Cortes', barbers: [], image: '', name: 'Kids Premium', nameEs: 'Niños Premium', price: '$35', duration: 'Hasta 12 años', active: true, description: 'Kids Premium para niños de hasta 12 años.', requests: 14 },
            { id: 'service-5', minutes: 30, category: 'Cortes', barbers: [], image: '', name: 'Baby Cut', nameEs: 'Corte de Bebé', price: 'Consultar', duration: 'Consulta previa', active: true, description: 'Baby Cut sujeto a consulta previa.', requests: 5 },
            { id: 'service-6', minutes: 90, category: 'Color', barbers: [], image: '', name: 'Hair Light', nameEs: 'Iluminación Capilar', price: '$65', duration: 'Color', active: true, description: 'Hair Light para un look más definido y moderno.', requests: 11 },
            { id: 'service-7', minutes: 180, category: 'Color', barbers: [], image: '', name: 'Platinum', nameEs: 'Platinado', price: '$120', duration: 'No incluye corte', active: true, description: 'Platinado completo. No incluye corte.', requests: 7 },
            { id: 'service-8', minutes: 30, category: 'Tratamientos', barbers: [], image: '', name: 'Deep Hydration', nameEs: 'Hidratación Capilar', price: 'Desde $30', duration: 'Tratamiento', active: true, description: 'Tratamiento de hidratación capilar.', requests: 10 },
            { id: 'service-9', minutes: 90, category: 'Tratamientos', barbers: [], image: '', name: 'Keratin Treatment', nameEs: 'Keratina', price: 'Desde $45', duration: 'Tratamiento', active: true, description: 'Keratina para mejorar la textura y controlar el frizz.', requests: 8 },
            { id: 'service-10', minutes: 45, category: 'Faciales', barbers: [], image: '', name: 'Deep Facial Cleansing', nameEs: 'Limpieza Facial Profunda', price: '$50', duration: 'Facial', active: true, description: 'Limpieza facial profunda.', requests: 9 },
            { id: 'service-11', minutes: 120, category: 'VIP', barbers: [], image: '', name: 'GOAT VIP Experience', nameEs: 'Experiencia GOAT VIP', price: '$100', duration: 'Experiencia completa', active: true, description: 'Incluye Signature Cut, diseño de barba, lavado, toallas calientes, masaje capilar, limpieza facial express, una bebida de tu elección y productos premium para finalizar.', requests: 16 }
        ],
        products: [
            { id: 'prod-1', barberId: 'gabriel', name: 'Pomada Premium Mate', desc: 'Fijación fuerte, acabado mate.', price: '$20', stock: 15, sold: 48, image: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=600&q=80', active: true },
            { id: 'prod-2', barberId: 'gabriel', name: 'Aceite para Barba Dorado', desc: 'Hidrata y suaviza la barba.', price: '$25', stock: 8, sold: 35, image: 'https://images.unsplash.com/photo-1626202373052-2bbb4f5b9d62?auto=format&fit=crop&w=600&q=80', active: true },
            { id: 'prod-3', barberId: 'gabriel', name: 'Shampoo Artefacto', desc: 'Limpieza profunda sin sulfatos.', price: '$18', stock: 20, sold: 28, image: 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=600&q=80', active: true },
            { id: 'prod-4', barberId: 'gabriel', name: 'Cera Modeladora Classic', desc: 'Para peinados clásicos con brillo.', price: '$22', stock: 12, sold: 22, image: 'https://images.unsplash.com/photo-1631730486572-226d1f595b68?auto=format&fit=crop&w=600&q=80', active: true }
        ],
        activity: [],
        barberApplications: [],
        memos: [],
        payments: [],
        discounts: [],
        loyaltyAccounts: [],
        clientChangeLog: [],
        // Sistema de citas (booking-engine.js)
        timeBlocks: [],
        notifications: [],
        transferRequests: [],
        // PR #17 (D): preferencias de avisos (tabla notification_preferences).
        notificationPreferences: [],
        pushTokens: [],
        inventory: [],
        clientNotes: [],
        clientBlocks: [],
        // Seguridad de inicio de sesion del personal (security.js): intentos fallidos, bloqueos y claves.
        security: {
            attempts: {},
            locks: [],
            staffAuth: {},
            devAuth: null
        }
    };

    // Datos de las antiguas cuentas de clientes que ya no se usan (los clientes no inician sesion).
    const RETIRED_CLIENT_FIELDS = ['password', 'passwordHash', 'mustChangePassword', 'passwordUpdatedAt', 'favorites'];

    function removeClientAccountData(state) {
        delete state.session;
        delete state.waitlist;
        state.clients = (state.clients || []).map(client => {
            const copy = { ...client };
            RETIRED_CLIENT_FIELDS.forEach(field => { delete copy[field]; });
            return copy;
        });
        // Los avisos de clientes se conservan: van por código de cita, no por cuenta
        // (las cuentas de cliente ya no existen).
        state.security.locks = (state.security.locks || []).filter(lock => lock.accountType !== 'client');
        Object.keys(state.security.attempts || {}).forEach(email => {
            if (state.security.attempts[email]?.type !== 'staff') delete state.security.attempts[email];
        });
        if (state.settings.maintenance?.sections) delete state.settings.maintenance.sections.cuentas;
        // Los ajustes de notificaciones del cliente se conservan (settings-notifications.html).
        // Los permisos del dispositivo siguen sin usarse.
        delete state.settings.permissions;
        return state;
    }

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function normalizeServices(services) {
        const defaults = clone(defaultState.services);
        const saved = Array.isArray(services) ? services : [];

        const mergedDefaults = defaults.map(defaultService => {
            // v91: también casa por el nombre en español — las filas guardadas
            // antes de la v91 traen en `name` el texto español de los servicios
            // 7–10 (Platinado, Hidratación Capilar…) y no deben duplicarse.
            const savedService = saved.find(service => service.id === defaultService.id || service.name === defaultService.name || (defaultService.nameEs && service.name === defaultService.nameEs));
            // Si el administrador edito el servicio en el panel (editedAt), se respeta lo guardado.
            if (savedService && savedService.editedAt) {
                // v91: el nombre en español guardado manda; si la fila es de
                // antes de la v91 (sin nameEs), se rellena con el de la semilla.
                return { ...defaultService, ...savedService, id: defaultService.id, nameEs: savedService.nameEs || defaultService.nameEs, image: '' };
            }
            return {
                ...defaultService,
                ...(savedService || {}),
                id: defaultService.id,
                name: defaultService.name,
                nameEs: defaultService.nameEs,
                price: defaultService.price,
                duration: defaultService.duration,
                description: defaultService.description,
                minutes: savedService?.minutes || defaultService.minutes,
                category: savedService?.category || defaultService.category,
                barbers: savedService?.barbers || defaultService.barbers,
                image: '', // Por ahora ningún servicio tiene imagen.
                active: savedService?.active ?? true
            };
        });

        const extraServices = saved
            .filter(service => !defaults.some(defaultService => defaultService.id === service.id || defaultService.name === service.name || (defaultService.nameEs && service.name === defaultService.nameEs)))
            .map(service => ({ minutes: 40, category: 'Cortes', barbers: [], ...service, image: '' }));
        return [...mergedDefaults, ...extraServices];
    }

    // ---------------------------------------------------------------------
    // v91 · Nombres de servicios según el idioma activo.
    // `name` es el nombre canónico (inglés) y `nameEs` el español; lo que se
    // muestra sale SIEMPRE de aquí. Los servicios ya guardados en Supabase
    // ganan su `nameEs` en normalizeServices (desde la semilla, por id), sin
    // migración. La opción «No sé cómo se llama el recorte» no es un servicio
    // del catálogo: su texto guardado es español y aquí solo se traduce al
    // mostrarlo en inglés, sin tocar el valor guardado.
    // ---------------------------------------------------------------------
    const UNKNOWN_CUT_TEXT = 'No sé cómo se llama el recorte';
    const UNKNOWN_CUT_TEXT_EN = "I don't know the name of the cut";

    function activeLanguage() {
        try { return getState().settings.defaultLanguage === 'en' ? 'en' : 'es'; } catch (_) { return 'es'; }
    }

    function resolveLang(lang) {
        return lang === 'en' || lang === 'es' ? lang : activeLanguage();
    }

    function serviceDisplayName(service, lang) {
        if (!service) return '';
        const l = resolveLang(lang);
        if (service.id === 'unknown-cut' || service.name === UNKNOWN_CUT_TEXT) {
            return l === 'en' ? UNKNOWN_CUT_TEXT_EN : UNKNOWN_CUT_TEXT;
        }
        return l === 'es' ? (service.nameEs || service.name || '') : (service.name || service.nameEs || '');
    }

    // Traduce SOLO para mostrar un texto de servicios ya guardado (el de una
    // cita o una reseña, «A + B»): cada parte se busca en el catálogo por su
    // nombre en cualquiera de los dos idiomas y se pinta en el idioma pedido.
    // Lo que no casa con el catálogo (recortes escritos a mano, servicios
    // borrados) se deja tal cual: el dato guardado nunca se reescribe.
    function displayServiceString(text, lang, services) {
        const raw = String(text || '');
        if (!raw) return raw;
        const l = resolveLang(lang);
        const catalog = Array.isArray(services) ? services : getState().services;
        return raw.split(' + ').map(part => {
            const name = part.trim();
            if (!name) return part;
            if (name === UNKNOWN_CUT_TEXT) return l === 'en' ? UNKNOWN_CUT_TEXT_EN : name;
            const svc = catalog.find(s => s.name === name || (s.nameEs && s.nameEs === name));
            return svc ? serviceDisplayName(svc, l) : part;
        }).join(' + ');
    }

    const PROFILE_VERSION = 2;
    const PROFILE_UPDATES = {
        gabriel: ['vipClients'],
        darialex: ['name', 'specialty', 'bio', 'yearsExperience', 'vipClients'],
        wilo: ['vipClients']
    };

    function normalizeBarbers(barbers) {
        const defaults = clone(defaultState.barbers);
        const saved = Array.isArray(barbers) ? barbers : [];

        const mergedDefaults = defaults.map(defaultBarber => {
            const savedBarber = saved.find(barber => barber.id === defaultBarber.id);
            // Datos que el dueño actualizó (versión 2): reemplazan una sola vez lo guardado antes;
            // después se respetan los cambios hechos en el panel.
            // La migración v2 es SOLO para estados locales viejos: su marca
            // (profileVersion) no existe en la base de datos ni la devuelve
            // fromRow, así que en modo nube cada descarga la perdía y la
            // migración se re-disparaba en CADA lectura, pisando con la
            // semilla el nombre, las especialidades y la bio que el barbero
            // acababa de guardar en «Mi perfil público» (bug del 2026-12-22:
            // «tampoco se guardan los datos»). En la nube manda el servidor:
            // lo que el barbero guardó y subió es lo que se lee, aquí y en
            // su página pública.
            const update = !cloudMode() && savedBarber && savedBarber.profileVersion !== PROFILE_VERSION
                ? Object.fromEntries((PROFILE_UPDATES[defaultBarber.id] || []).map(field => [field, defaultBarber[field]]))
                : {};
            const legacy = savedBarber ? {
                // Los correos pasaron de @gabystyle.com a @goatstylesalon.com.
                email: /@gabystyle\.com$/i.test(savedBarber.email || '') ? defaultBarber.email : savedBarber.email,
                // Wilo: el dueño confirmó su nombre completo (antes solo salía el apodo),
                // su apodo como alias y 1 año de experiencia (antes 0). Solo se corrige
                // mientras lo guardado siga siendo el dato viejo; si el panel lo cambia, se respeta.
                name: defaultBarber.id === 'wilo' && (!savedBarber.name || savedBarber.name === 'Wilo') ? defaultBarber.name : savedBarber.name,
                alias: defaultBarber.id === 'wilo' && !savedBarber.alias ? defaultBarber.alias : savedBarber.alias,
                // Valor anterior de experiencia de Gabriel (10) -> 14; Wilo 0 -> 1.
                yearsExperience: defaultBarber.id === 'gabriel' && Number(savedBarber.yearsExperience) === 10 ? defaultBarber.yearsExperience
                    : defaultBarber.id === 'wilo' && Number(savedBarber.yearsExperience) === 0 ? defaultBarber.yearsExperience
                    : savedBarber.yearsExperience,
                // Correccion ortografica de especialidades guardadas sin tilde.
                specialty: (savedBarber.specialty || defaultBarber.specialty).map(item => SPECIALTY_FIXES[item] || item)
            } : {};
            return {
                ...defaultBarber,
                ...(savedBarber || {}),
                ...legacy,
                ...update,
                profileVersion: PROFILE_VERSION,
                id: defaultBarber.id,
                // Foto, galería y certificaciones (corregido 2026-12-16): el
                // panel SÍ tiene cómo editarlas (Mi perfil público / Barberos)
                // y lo guardado MANDA. Antes esta normalización las pisaba
                // SIEMPRE con el dato de ejemplo del archivo, en cada lectura
                // del estado, en todos los dispositivos: el barbero cambiaba
                // su foto, el cambio subía al servidor, y ninguna pantalla lo
                // mostraba jamás porque al leer se volvía al dato semilla.
                // Ahora el dato semilla solo rellena cuando no hay nada
                // guardado (instalación nueva o barbero recién creado).
                avatar: (savedBarber && savedBarber.avatar) || defaultBarber.avatar,
                gallery: (savedBarber && Array.isArray(savedBarber.gallery) && savedBarber.gallery.length) ? savedBarber.gallery : defaultBarber.gallery,
                certifications: (savedBarber && Array.isArray(savedBarber.certifications) && savedBarber.certifications.length) ? savedBarber.certifications : defaultBarber.certifications,
                weeklySchedule: applyShopHours(savedBarber?.weeklySchedule || defaultBarber.weeklySchedule),
                // v99: los horarios de días específicos también son del
                // barbero y se conservan tal cual (ver
                // normalizeScheduleOverrides); la semilla no trae ninguno.
                scheduleOverrides: normalizeScheduleOverrides(savedBarber?.scheduleOverrides),
                // El texto del horario también es del barbero (v94): al
                // guardar su semana el panel lo reemplaza por el resumen
                // de SU horario, y el Centro lo puede editar. Antes se
                // pisaba siempre con el texto del local, igual que la
                // semana. La semilla solo rellena si no hay nada guardado.
                schedule: (savedBarber && savedBarber.schedule) || SCHEDULE_TEXT,
                beforeAfter: savedBarber?.beforeAfter || defaultBarber.beforeAfter
            };
        });

        const extraBarbers = saved
            .filter(barber => !defaults.some(defaultBarber => defaultBarber.id === barber.id))
            .map(barber => ({
                ...barber,
                weeklySchedule: applyShopHours(barber.weeklySchedule),
                scheduleOverrides: normalizeScheduleOverrides(barber.scheduleOverrides),
                schedule: barber.schedule || SCHEDULE_TEXT,
                certifications: (barber.certifications || []).map(cert => ({ id: cert.id, name: cert.name }))
            }));
        // Orden de exhibición (dueño, 2026-12-23): la foto de Bombe va
        // junto a la de Darialex; Gaby queda primero y Wilo y Miguelo
        // donde estaban. Ni la vista barbers_public ni la descarga traen
        // ORDER BY, así que sin este orden fijo la posición de Bombe y
        // Miguelo dependía del orden en que Postgres devolviera las
        // filas en cada descarga. Orden estable: un id que no esté en la
        // lista conserva su posición relativa, al final.
        const DISPLAY_ORDER = ['gabriel', 'darialex', 'bombe', 'wilo', 'miguel'];
        return [...mergedDefaults, ...extraBarbers]
            .map((barber, index) => ({ barber, index }))
            .sort((a, b) => {
                const rankA = DISPLAY_ORDER.indexOf(a.barber.id);
                const rankB = DISPLAY_ORDER.indexOf(b.barber.id);
                const orderA = rankA === -1 ? DISPLAY_ORDER.length + a.index : rankA;
                const orderB = rankB === -1 ? DISPLAY_ORDER.length + b.index : rankB;
                return orderA - orderB;
            })
            .map(entry => entry.barber);
    }

    // Every product belongs to the barber who sells it. Older saved products had no owner,
    // so they are assigned to the main admin (Gaby).
    function normalizeProducts(products) {
        const list = Array.isArray(products) && products.length ? products : clone(defaultState.products);
        return list.map(product => ({ ...product, barberId: product.barberId || 'gabriel' }));
    }

    const SPECIALTY_FIXES = { Diseno: 'Diseño' };

    // Quita las noticias de demostración.
    const DEMO_NEWS_IDS = ['news-1', 'news-2'];
    const DEMO_APPOINTMENT_CODES = ['GS-123456', 'GS-789012'];
    const DEMO_REVIEW_IDS = ['review-1', 'review-2'];
    // Primera reseña del sitio. Se agrega una sola vez; si el personal la oculta o la borra, se respeta.
    const FIRST_REVIEW = {
        id: 'review-angel-primera', clientName: 'Ángel A. Colón Negrón', barber: '', service: '',
        rating: 5, text: 'Excelente servicio!!!!', status: 'APROBADA', publishConsent: true,
        createdAt: '2026-11-18T12:00:00.000Z', publishedAt: '2026-11-18T12:00:00.000Z'
    };
    const DEMO_ACTIVITY_IDS = ['act-1', 'act-2'];
    function normalizeNews(news) {
        const defaults = clone(defaultState.news);
        const saved = (Array.isArray(news) ? news : [])
            .filter(item => !DEMO_NEWS_IDS.includes(item.id));
        const missingDefaults = defaults.filter(item => !saved.some(savedItem => savedItem.id === item.id));
        return [...saved, ...missingDefaults];
    }

    // Con Supabase configurado (supabase-config.js) los datos reales vienen del servidor:
    // no se inyectan citas, reseñas ni actividad de demostración.
    function cloudMode() {
        const cfg = window.GABY_SUPABASE;
        return Boolean(cfg && cfg.url && cfg.anonKey);
    }

    function ensureStateShape(state) {
        const merged = clone(defaultState);
        Object.assign(merged, state || {});
        merged.settings = { ...defaultState.settings, ...(state?.settings || {}) };
        merged.settings.maintenance = {
            ...defaultState.settings.maintenance,
            ...(state?.settings?.maintenance || {}),
            sections: { ...defaultState.settings.maintenance.sections, ...(state?.settings?.maintenance?.sections || {}) }
        };
        merged.security = { ...clone(defaultState.security), ...(state?.security || {}) };
        merged.settings.business = { ...defaultState.settings.business, ...(state?.settings?.business || {}) };
        merged.settings.business.hours = SHOP_HOURS.map(hours => hours && { ...hours });
        merged.settings.booking = {
            ...defaultState.settings.booking,
            ...(state?.settings?.booking || {}),
            noShowRules: { ...defaultState.settings.booking.noShowRules, ...(state?.settings?.booking?.noShowRules || {}) }
        };
        merged.settings.notifications = {
            ...defaultState.settings.notifications,
            ...(state?.settings?.notifications || {})
        };
        // Migracion: las barberias que tenian confirmacion automatica pasan a aprobacion del barbero (una sola vez).
        if (!state?.settings?.booking?.approvalFlowVersion) {
            merged.settings.booking.autoConfirm = false;
            merged.settings.booking.approvalFlowVersion = 1;
        }
        if (!state?.settings?.booking?.cancellationPolicyVersion) {
            const defaults = defaultState.settings.booking;
            merged.settings.booking.cancellationPolicyVersion = defaults.cancellationPolicyVersion;
            merged.settings.booking.cancelPolicyHours = defaults.cancelPolicyHours;
            merged.settings.booking.lateCancelFee = defaults.lateCancelFee;
        }
        merged.settings.serviceCategories = state?.settings?.serviceCategories?.length ? state.settings.serviceCategories : clone(defaultState.settings.serviceCategories);
        ['timeBlocks', 'notifications', 'transferRequests', 'notificationPreferences', 'clientNotes', 'clientBlocks'].forEach(key => {
            merged[key] = Array.isArray(state?.[key]) ? state[key] : [];
        });
        merged.inventory = Array.isArray(state?.inventory) ? state.inventory : clone(defaultState.inventory);
        merged.barbers = normalizeBarbers(state?.barbers);
        merged.clients = state?.clients || [];
        if (cloudMode()) {
            merged.appointments = state?.appointments || [];
            // v90: las reseñas importadas de Booksy (source: 'booksy') se
            // retiraron por orden del dueño; los dispositivos que corrieron
            // versiones viejas las guardaron en su estado local y las seguían
            // enseñando aunque el archivo ya no existe. Se filtran SIEMPRE
            // al normalizar: solo quedan las reseñas enviadas desde la página.
            merged.reviews = (state?.reviews || []).filter(item => item.source !== 'booksy');
            merged.activity = state?.activity || [];
        } else {
            // Se quitan las citas y resenas de demostracion que existian en versiones anteriores.
            merged.appointments = (state?.appointments || []).filter(item => !DEMO_APPOINTMENT_CODES.includes(item.code));
            merged.reviews = (state?.reviews || []).filter(item => !DEMO_REVIEW_IDS.includes(item.id) && item.source !== 'booksy');
            if (!merged.settings.firstReviewSeeded) {
                if (!merged.reviews.some(item => item.id === FIRST_REVIEW.id)) merged.reviews.push(clone(FIRST_REVIEW));
                merged.settings.firstReviewSeeded = true;
            }
        }
        merged.news = normalizeNews(state?.news);
        merged.providers = state?.providers?.length ? state.providers : clone(defaultState.providers);
        merged.gallery = state?.gallery?.length ? state.gallery : clone(defaultState.gallery);
        merged.services = normalizeServices(state?.services);
        merged.products = normalizeProducts(state?.products);
        if (!cloudMode()) merged.activity = (state?.activity || []).filter(item => !DEMO_ACTIVITY_IDS.includes(item.id));
        merged.barberApplications = state?.barberApplications || [];
        merged.memos = state?.memos || [];
        merged.payments = state?.payments || [];
        merged.discounts = state?.discounts || [];
        merged.loyaltyAccounts = state?.loyaltyAccounts || [];
        merged.clientChangeLog = state?.clientChangeLog || [];
        // El nombre del negocio es Goat Style Salón (antes se guardaba "Gaby Style Barber Studio").
        if (/gaby style/i.test(merged.settings.business.name || '')) merged.settings.business.name = 'Goat Style Salón';
        return removeClientAccountData(merged);
    }

    // v100 (2026-12-23): caché de lectura del estado. Antes, CADA
    // getState() releía el localStorage, re-parseaba el JSON completo,
    // re-normalizaba todo el estado y lo serializaba DOS veces más para
    // comparar — y un solo pintado del panel hace decenas de lecturas
    // (getDb() en cada getter), así que cada toque de botón y cada
    // refresco pagaban ese coste decenas de veces. Ahora el estado
    // normalizado se cachea por el texto exacto guardado: si el texto no
    // cambió, se devuelve una COPIA del cacheado (cada lectura sigue
    // recibiendo su propio objeto, como antes; mutarlo no contamina la
    // siguiente lectura).
    // OJO — la normalización se aplica AL LEER, no al guardar: hay
    // código (y la migración de perfil v2, y el orden fijo de barberos)
    // que guarda con saveState() un estado SIN normalizar y espera que
    // la próxima lectura lo normalice. Por eso saveState() NO alimenta
    // la caché: la invalida. La primera lectura tras cada guardado
    // re-parsea y re-normaliza exactamente como siempre; las decenas de
    // lecturas siguientes del mismo pintado salen de la caché.
    let stateCacheRaw = null;
    let stateCacheValue = null;

    // ---------------------------------------------------------------------
    // v103 (2026-12-23): huella estructural del estado + contador de
    // revisión. La huella recorre el objeto UNA vez combinando dos
    // hashes (djb2 + FNV-1a) por valor — sin construir el texto JSON
    // entero ni re-parsearlo — y sirve para dos cosas:
    //   (1) saveState(skipIfUnchanged) compara HUELLAS en vez de clonar
    //       + normalizar + serializar el estado completo (~258 KB) en
    //       cada refresco de pull(): la comparación vieja pagaba tres
    //       pasadas completas antes de poder pintar nada.
    //   (2) la revisión (un número que sube en cada guardado real)
    //       viaja en el detalle de 'gabydatachange' — SIN el clon del
    //       estado que el evento llevaba hasta la v102 y que ningún
    //       listener usaba — para que el panel sepa si lo que va a
    //       repintar ya está pintado y se ahorre el repintado.
    // La huella guardada es la del estado TAL CUAL se guarda; la del
    // candidato de pull() es la de su forma normalizada. Como lo que se
    // guarda sale de getState() (ya normalizado), ambas coinciden en el
    // caso común; si un guardado concreto difiriera de su forma
    // normalizada, la primera lectura siguiente lo re-guarda ya
    // normalizado (getState lo hace desde siempre) y la huella se
    // corrige sola en ese mismo guardado.
    // ---------------------------------------------------------------------
    function mixHash(h, text) {
        let a = h[0], b = h[1];
        for (let i = 0; i < text.length; i++) {
            const c = text.charCodeAt(i);
            a = ((a << 5) - a + c) | 0;
            b = Math.imul(b ^ c, 16777619);
        }
        h[0] = a; h[1] = b;
    }
    function hashInto(value, h) {
        if (value === null) { mixHash(h, 'n;'); return; }
        const t = typeof value;
        if (t === 'string') { mixHash(h, `s${value.length}:${value};`); return; }
        if (t === 'number' || t === 'boolean') { mixHash(h, `v${String(value)};`); return; }
        if (t === 'undefined') { mixHash(h, 'u;'); return; }
        if (Array.isArray(value)) {
            mixHash(h, `a${value.length}[`);
            for (let i = 0; i < value.length; i++) hashInto(value[i], h);
            mixHash(h, ']');
            return;
        }
        if (t === 'object') {
            const keys = Object.keys(value).sort();
            mixHash(h, `o${keys.length}{`);
            for (let i = 0; i < keys.length; i++) { mixHash(h, `k${keys[i]}=`); hashInto(value[keys[i]], h); }
            mixHash(h, '}');
            return;
        }
        mixHash(h, `x${String(value)};`);
    }
    function stateFingerprint(state) {
        const h = [5381, 2166136261];
        hashInto(state, h);
        return `${(h[0] >>> 0).toString(36)}.${(h[1] >>> 0).toString(36)}`;
    }

    const FINGERPRINT_KEY = 'gs_crm_fp';
    let stateRevision = 0;
    let savedFingerprint = null;
    function storedFingerprint() {
        if (savedFingerprint !== null) return savedFingerprint;
        try { savedFingerprint = localStorage.getItem(FINGERPRINT_KEY); } catch (_) { savedFingerprint = null; }
        return savedFingerprint;
    }

    // ---------------------------------------------------------------------
    // v103-fix (2026-12-24): un guardado local NUNCA puede tumbar la app.
    // CAUSA PROBADA en el iPhone del dueño (previa diagnóstica): al entrar
    // Gabriel (admin, la cuenta que más datos descarga), pull() llamaba a
    // saveState() y el setItem del estado reventaba con QuotaExceededError
    // — la cuota de localStorage de iOS estaba llena — y el error subía
    // hasta matar el inicio de sesión («No se pudo iniciar sesión.»).
    // Desde este arreglo, si el setItem falla por cuota:
    //   (1) se podan las claves locales prescindibles (ver abajo),
    //   (2) se reintenta el guardado UNA vez,
    //   (3) si aun así no cabe, el estado vive SOLO EN MEMORIA durante la
    //       sesión (memoryOnlyRaw, que getState consulta primero) y se
    //       marca window.__gsSaveFailed = true — pero saveState NO lanza.
    // Un error que NO sea de cuota conserva el comportamiento anterior
    // (se propaga, como siempre).
    // ---------------------------------------------------------------------
    let memoryOnlyRaw = null;

    function isQuotaError(error) {
        return Boolean(error) && (error.name === 'QuotaExceededError' || error.code === 22 || error.code === 1014);
    }

    // Poda de emergencia ante cuota llena. Inventario de claves según el
    // código (grep de localStorage.setItem en toda la app):
    //   PODABLES:
    //   - 'gs_my_appointments_history' (booking-engine.js): el propio
    //     código la define como «copia de respaldo en este dispositivo»
    //     de las citas ya cerradas; la fuente principal del historial es
    //     el servidor (RPC my_appointments). Perderla solo deja al perfil
    //     sin respaldo sin conexión en este aparato.
    //   - 'gs_read_notices' (notifications.js): marcas de «leído» de los
    //     avisos SOLO de este dispositivo (caché de lectura); si se poda,
    //     los avisos vuelven a verse como no leídos en este aparato y
    //     nada más — el servidor no se toca.
    //   - Cualquier clave con patrón de respaldo/legado/caché (backup,
    //     respaldo, _bak, cache, legacy, legado) que no esté protegida:
    //     cubre claves que versiones viejas de la app hubieran dejado en
    //     el teléfono y que el código actual ya no escribe.
    //   PROTEGIDAS (jamás se podan): la clave principal del estado
    //   (STORAGE_KEY), su huella (FINGERPRINT_KEY), el token de sesión de
    //   Supabase (sb-*-auth-token), la sesión del personal
    //   (gs_staff_session), el token push (gs_push_token_id), la cuenta y
    //   las citas activas del cliente en el aparato (gs_my_account,
    //   gs_my_accounts, gs_my_appointments) y las preferencias pequeñas
    //   (idioma, consentimiento, sellos de hora).
    const PRUNE_EXACT_KEYS = ['gs_my_appointments_history', 'gs_read_notices'];
    const PRUNE_KEY_PATTERN = /(backup|respaldo|_bak|cache|legacy|legado)/i;
    const PROTECTED_KEYS = new Set([
        STORAGE_KEY, FINGERPRINT_KEY,
        'gs_my_appointments', 'gs_my_account', 'gs_my_accounts',
        'gs_push_token_id', 'gs_staff_session',
        'gs_dev_session', 'gs_dev_throttle',
        'gs_cookie_consent', 'goat-legal-accepted', 'gs_language_chosen',
        'gs_push_staff_at', 'gs_last_pull_ok_at'
    ]);
    function pruneLocalStorageForQuota() {
        const removed = [];
        try {
            PRUNE_EXACT_KEYS.forEach(key => {
                if (localStorage.getItem(key) !== null) { localStorage.removeItem(key); removed.push(key); }
            });
            const present = [];
            for (let i = 0; i < localStorage.length; i++) present.push(localStorage.key(i));
            present.forEach(key => {
                if (!key || PROTECTED_KEYS.has(key) || removed.indexOf(key) !== -1) return;
                if (/^sb-.*-auth-token$/.test(key)) return;
                if (PRUNE_KEY_PATTERN.test(key)) { localStorage.removeItem(key); removed.push(key); }
            });
        } catch (_) { /* si ni podar se puede, el guardado irá solo a memoria */ }
        return removed;
    }

    // v106: la purga de ARRANQUE va con condición de presión. Podar en
    // cada carga sin mirar sería peor que la enfermedad: el historial
    // local del perfil del cliente (gs_my_appointments_history) es el
    // respaldo diseñado cuando la RPC no responde, y las marcas de
    // leído son del aparato — en un teléfono sano no hay nada que curar
    // y no se toca nada. La sonda intenta guardar 8 KB y borrarlos al
    // instante: si cabe, el almacenamiento respira (el token de sesión
    // y los guardados normales tienen sitio) y no se poda; si la sonda
    // revienta por cuota, el teléfono SÍ está lleno y se poda antes de
    // que el login tropiece. Las podas de saveState, del adaptador de
    // Auth y del inicio de cloudLogin no cambian: esas ya nacen de un
    // fallo real o de un login en curso.
    const BOOT_PROBE_KEY = '__gs_quota_probe__';
    function pruneAtBootIfStorageFull() {
        let probeError = null;
        try {
            localStorage.setItem(BOOT_PROBE_KEY, 'x'.repeat(8192));
            localStorage.removeItem(BOOT_PROBE_KEY);
            return false;
        } catch (error) {
            probeError = error;
        }
        try { localStorage.removeItem(BOOT_PROBE_KEY); } catch (_) { /* la sonda no dejó nada */ }
        if (isQuotaError(probeError)) { pruneLocalStorageForQuota(); return true; }
        return false;
    }

    function saveState(state, options) {
        // Solo lo pide pull() en sus refrescos: si lo descargado no
        // cambia nada, no se reescribe el almacenamiento ni se dispara
        // 'gabydatachange' — nadie tiene que repintar el panel por un
        // refresco sin cambios. La comparación se hace entre formas
        // NORMALIZADAS: lo guardado siempre es el estado ya normalizado
        // por una lectura, mientras que lo que trae pull() son las filas
        // crudas del servidor (sin el relleno de semilla ni los ajustes
        // que la normalización aplica al leer). Comparar crudo contra
        // normalizado nunca coincidiría; normalizar el candidato
        // (ensureStateShape es pura y determinista) compara como con
        // como. Si hay CUALQUIER diferencia real, se guarda el estado
        // tal cual llegó, como siempre. (v103: la comparación es por
        // huella estructural, no por serialización completa.)
        if (options && options.skipIfUnchanged) {
            const settled = ensureStateShape(state);
            if (stateFingerprint(settled) === storedFingerprint()) return state;
        }
        const serialized = JSON.stringify(state);
        // v103-fix: el setItem va protegido (ver la nota sobre
        // memoryOnlyRaw). Cuota llena ⇒ poda + un reintento; si sigue sin
        // caber, el estado queda solo en memoria y NO se lanza: ningún
        // fallo de guardado local puede tumbar un login ni otra operación.
        // Un error que no sea de cuota se propaga como siempre.
        let persisted = false;
        try {
            localStorage.setItem(STORAGE_KEY, serialized);
            persisted = true;
        } catch (error) {
            if (!isQuotaError(error)) throw error;
            pruneLocalStorageForQuota();
            try {
                localStorage.setItem(STORAGE_KEY, serialized);
                persisted = true;
            } catch (retryError) {
                if (!isQuotaError(retryError)) throw retryError;
                persisted = false;
            }
        }
        if (persisted) {
            memoryOnlyRaw = null;
        } else {
            memoryOnlyRaw = serialized;
            window.__gsSaveFailed = true;
        }
        stateCacheRaw = null;
        stateCacheValue = null;
        stateRevision += 1;
        savedFingerprint = stateFingerprint(state);
        try { localStorage.setItem(FINGERPRINT_KEY, savedFingerprint); } catch (_) { /* la huella en memoria basta en esta sesión */ }
        window.dispatchEvent(new CustomEvent('gabydatachange', {
            detail: {
                key: STORAGE_KEY,
                revision: stateRevision,
                // v103: los guardados que nacen de un commit de ESTA
                // pestaña van marcados: el panel ya pintó el cambio de
                // forma optimista dentro del propio toque y no necesita
                // que el aviso le mande un repintado completo detrás.
                own: Boolean(options && options.ownChange)
            }
        }));
        return state;
    }

    function getState() {
        // v103-fix: si el último guardado no cupo en localStorage, el
        // estado vigente vive en memoria (memoryOnlyRaw) y manda sobre lo
        // viejo que haya quedado guardado.
        const stored = memoryOnlyRaw !== null ? memoryOnlyRaw : localStorage.getItem(STORAGE_KEY);
        if (!stored) {
            // ensureStateShape decide si van datos de demostración (solo sin Supabase).
            return saveState(ensureStateShape({}));
        }
        if (stored === stateCacheRaw && stateCacheValue) {
            return clone(stateCacheValue);
        }

        try {
            const parsed = JSON.parse(stored);
            const normalized = ensureStateShape(parsed);

            if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
                return saveState(normalized);
            }

            stateCacheRaw = stored;
            stateCacheValue = normalized;
            return clone(normalized);
        } catch (error) {
            return saveState(clone(defaultState));
        }
    }

    // Funciones que se ejecutan después de cada cambio guardado (por ejemplo, la sincronización
    // con Supabase en supabase-sync.js). Reciben (estadoAnterior, estadoNuevo) y pueden devolver una promesa.
    const commitHooks = [];
    let lastCommitPromise = Promise.resolve();

    function addCommitHook(hook) {
        commitHooks.push(hook);
    }

    function updateState(mutator) {
        const previous = getState();
        const state = clone(previous);
        mutator(state);
        state.settings.updatedAt = new Date().toISOString();
        saveState(state, { ownChange: true });
        lastCommitPromise = Promise.all(commitHooks.map(hook => hook(previous, state)));
        // Evita avisos de "promesa no manejada" cuando el cambio no se hizo con commit().
        lastCommitPromise.catch(() => {});
        return state;
    }

    // Guarda un cambio y muestra un mensaje de éxito o error.
    // Uso: GabyData.commit(state => {...}, { success: 'Cambios guardados', error: 'No se pudo guardar' })
    // Devuelve una promesa con true/false. Si success es null no se muestra mensaje de éxito.
    async function commit(mutator, messages) {
        const options = messages || {};
        const previous = getState();
        let submitted = null;
        try {
            submitted = JSON.stringify(updateState(mutator));
            await lastCommitPromise;
            if (options.success !== null) toast(options.success || 'Cambios guardados correctamente.', 'success');
            return true;
        } catch (error) {
            // Un rechazo del servidor no debe dejar una cita o reseña ficticia guardada.
            // No sobrescribir otro cambio que haya ocurrido mientras se guardaba este.
            if (submitted && localStorage.getItem(STORAGE_KEY) === submitted) {
                saveState(previous);
                if (window.GabyCloud?.enabled) {
                    try { await window.GabyCloud.pull(); } catch (_) { /* conservar el último estado local válido */ }
                }
            }
            console.error(error);
            const detail = error && error.name === 'QuotaExceededError'
                ? ' El almacenamiento del navegador esta lleno (prueba con una foto más liviana).'
                : (error && error.userMessage ? ` ${error.userMessage}` : '');
            toast(`${options.error || 'No se pudo guardar el cambio.'}${detail}`, 'error');
            return false;
        }
    }

    // ---------------------------------------------------------------------
    // Mensajes emergentes (toasts) para confirmar guardados, errores y avisos.
    // ---------------------------------------------------------------------
    function ensureToastHost() {
        let host = document.getElementById('gaby-toasts');
        if (host) return host;
        if (!document.getElementById('gaby-toast-styles')) {
            const style = document.createElement('style');
            style.id = 'gaby-toast-styles';
            style.textContent = `
                #gaby-toasts { position: fixed; z-index: 6000; top: 1rem; right: 1rem; left: auto; display: grid; gap: .6rem; width: min(380px, calc(100vw - 2rem)); pointer-events: none; font-family: 'Inter', system-ui, sans-serif; }
                @media (max-width: 968px) { #gaby-toasts { left: 1rem; right: 1rem; width: auto; } }
                .gaby-toast { pointer-events: auto; display: grid; grid-template-columns: auto 1fr auto; gap: .75rem; align-items: start; padding: .9rem 1rem; border-radius: 16px; background: #151515; color: #f5f1e8; border: 1px solid rgba(255,255,255,.12); border-left: 4px solid #d4af37; box-shadow: 0 16px 40px rgba(0,0,0,.45); font-size: .9rem; line-height: 1.45; animation: gaby-toast-in .22s ease-out; }
                body.light-mode .gaby-toast { background: #fff; color: #111; border-color: rgba(0,0,0,.1); box-shadow: 0 14px 34px rgba(16,24,40,.16); }
                .gaby-toast.success { border-left-color: #4ecb71; }
                .gaby-toast.error { border-left-color: #e5484d; }
                .gaby-toast.warning { border-left-color: #f1be5d; }
                .gaby-toast-icon { font-weight: 800; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: .8rem; color: #111; background: #d4af37; }
                .gaby-toast.success .gaby-toast-icon { background: #4ecb71; }
                .gaby-toast.error .gaby-toast-icon { background: #e5484d; color: #fff; }
                .gaby-toast.warning .gaby-toast-icon { background: #f1be5d; }
                .gaby-toast a { color: inherit; font-weight: 700; text-decoration: underline; }
                .gaby-toast-close { background: none; border: 0; color: inherit; opacity: .6; cursor: pointer; font-size: 1.1rem; line-height: 1; padding: 0 .1rem; }
                .gaby-toast-close:hover { opacity: 1; }
                @keyframes gaby-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
            `;
            document.head.appendChild(style);
        }
        host = document.createElement('div');
        host.id = 'gaby-toasts';
        host.setAttribute('role', 'status');
        host.setAttribute('aria-live', 'polite');
        document.body.appendChild(host);
        return host;
    }

    // type: 'success' | 'error' | 'warning' | 'info'. El mensaje puede incluir un enlace (HTML de confianza).
    function toast(message, type, options) {
        if (!document.body) return;
        const kind = type || 'info';
        const icons = { success: '✓', error: '!', warning: '!', info: 'i' };
        const host = ensureToastHost();
        const item = document.createElement('div');
        item.className = `gaby-toast ${kind}`;
        if (kind === 'error') item.setAttribute('role', 'alert');
        item.innerHTML = `<span class="gaby-toast-icon" aria-hidden="true">${icons[kind] || 'i'}</span><div></div><button type="button" class="gaby-toast-close" aria-label="Cerrar">&times;</button>`;
        item.querySelector('div').innerHTML = message;
        item.querySelector('button').addEventListener('click', () => item.remove());
        host.appendChild(item);
        const duration = (options && options.duration) || (kind === 'error' ? 8000 : 4500);
        window.setTimeout(() => item.remove(), duration);
    }

    window.GabyToast = { show: toast };

    function makeId(prefix) {
        return `${prefix}-${crypto.randomUUID()}`;
    }

    // Ubicación de la barbería: cuando tengas la dirección exacta, escribela en `address`
    // (y si quieres, las coordenadas). Los botones "Cómo llegar" de todo el sitio usan esto.
    const SHOP_LOCATION = {
        name: 'Goat Style Salón',
        address: 'PR-156, Barranquitas, Puerto Rico',
        fallbackQuery: 'Barranquitas, Puerto Rico',
        lat: 18.189427,
        lng: -66.325464
    };

    function getShopDestination() {
        if (SHOP_LOCATION.lat !== null && SHOP_LOCATION.lng !== null) return `${SHOP_LOCATION.lat},${SHOP_LOCATION.lng}`;
        return SHOP_LOCATION.address || SHOP_LOCATION.fallbackQuery;
    }

    function getDirectionsLinks() {
        const destination = encodeURIComponent(getShopDestination());
        return {
            google: `https://www.google.com/maps/dir/?api=1&destination=${destination}`,
            waze: `https://waze.com/ul?q=${destination}&navigate=yes`,
            apple: `https://maps.apple.com/?daddr=${destination}`,
            embed: `https://www.google.com/maps?q=${destination}&output=embed`
        };
    }

    // v106 (2026-12-24): PURGA DE ARRANQUE — al cargar shared-data.js se
    // comprueba si el almacenamiento está lleno (sonda de 8 KB) y SOLO
    // si lo está se podan las claves prescindibles, para que el login
    // encuentre espacio libre sin que nadie tenga que borrar datos a
    // mano y sin tocar los respaldos locales en los teléfonos sanos.
    // Va en try/catch total: si el almacenamiento ni siquiera responde,
    // la carga continúa igual (el estado caerá a memoria en saveState).
    try { pruneAtBootIfStorageFull(); } catch (_) { /* la purga jamás rompe la carga */ }

    // v106 (2026-12-24): la purga de arriba deja de ser solo de emergencia
    // dentro de saveState y pasa a ser una pieza reutilizable del sistema
    // de autocuración del almacenamiento:
    //   - se exporta como GabyData.pruneExpendableStorage() para que
    //     supabase-sync.js (adaptador de Auth) y security.js (antes del
    //     login) liberen espacio SIN duplicar la lista de claves;
    //   - corre UNA vez al cargar este archivo (purga de arranque,
    //     justo aquí arriba): un teléfono que amanece con la cuota
    //     llena se cura solo al abrir la app, antes de cualquier
    //     intento de login.
    // saveState() sigue llamando a la MISMA función interna.
    window.GabyData = {
        STORAGE_KEY,
        SHOP_LOCATION,
        getDirectionsLinks,
        defaultState,
        clone,
        getState,
        saveState,
        pruneExpendableStorage: pruneLocalStorageForQuota,
        // v103: revisión del estado guardado (sube en cada guardado
        // real). El panel la usa para no repintar lo que ya pintó.
        getStateRevision: () => stateRevision,
        // v103: huella estructural (la usa supabase-sync para comparar
        // registros sin serializarlos enteros en cada diff).
        fingerprint: stateFingerprint,
        updateState,
        commit,
        addCommitHook,
        toast,
        makeId,
        serviceDisplayName,
        displayServiceString
    };
})();






