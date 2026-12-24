(function () {
    // =========================================================================
    // GabyBooking: motor de citas (sin pagos en linea; los precios son informativos).
    // - Disponibilidad real: horario del barbero, horario de la barberia, descansos,
    //   dias libres, vacaciones, bloqueos manuales, duracion del servicio y citas existentes.
    // - Citas con historial de cambios, cancelaciones (quien/cuando/motivo), reprogramacion
    //   sin duplicar, completadas y no-shows con reglas configurables.
    // - Reservas en linea: el cliente escribe su nombre y correo al reservar; al
    //   confirmar se le crea su cuenta automática (sin contraseña ni login).
    // - Bloqueo de clientes, resenas publicas, notificaciones del personal y estadisticas.
    // Todas las funciones que cambian datos reciben el "state" dentro de GabyData.updateState/commit.
    // =========================================================================
    const ACTIVE = ['PENDIENTE', 'APROBADA'];
    const STATUS_LABELS = {
        PENDIENTE: 'Pendiente',
        APROBADA: 'Confirmada',
        COMPLETADA: 'Completada',
        CANCELADA: 'Cancelada',
        NO_SHOW: 'No-Show',
        RECHAZADA: 'Rechazada'
    };
    const STATUS_LABELS_EN = {
        PENDIENTE: 'Pending',
        APROBADA: 'Confirmed',
        COMPLETADA: 'Completed',
        CANCELADA: 'Cancelled',
        NO_SHOW: 'No-Show',
        RECHAZADA: 'Rejected'
    };
    // Idioma activo de la app (Configuración → Idioma). Solo cambia textos
    // mostrados; los valores internos de estado nunca cambian.
    function lang() {
        try { return (window.GabyData && window.GabyData.getState().settings.defaultLanguage) === 'en' ? 'en' : 'es'; } catch (_) { return 'es'; }
    }
    const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const DEFAULT_MINUTES = 40;
    const BLOCKED_MESSAGE = 'No es posible realizar una reservación online en este momento. Comunícate con la barbería para recibir asistencia.';
    const BLOCKED_MESSAGE_EN = 'Online booking is not available right now. Please contact the barbershop for assistance.';

    // Correo del cliente (PR #17, E): obligatorio en reservas en línea. La misma
    // regla vive en el servidor (trigger guard_online_appointment): si el correo
    // no es válido, la reserva no se guarda.
    const EMAIL_MAX = 120;
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    function cleanEmail(email) { return String(email || '').trim().toLowerCase().slice(0, EMAIL_MAX); }
    function isValidEmail(email) { return EMAIL_RE.test(cleanEmail(email)); }

    // Preferencias de avisos (PR #17, D): tabla notification_preferences, reflejada
    // en state.notificationPreferences por supabase-sync.js. Sin fila, todo activo
    // (los interruptores nacen encendidos). El aviso del barbero solo se apaga para
    // reservas y cancelaciones de sus citas ('nueva', 'cancelada'); los demás avisos
    // (reseñas, transferencias, alertas) siguen igual. El aviso del cliente se apaga
    // entero cuando bookingAlerts es falso (recordatorios incluidos).
    const BARBER_BOOKING_NOTICE_TYPES = ['nueva', 'cancelada'];
    function barberPref(state, barberId) { return (state.notificationPreferences || []).find(p => p.barberId === barberId) || null; }
    function clientPref(state, code) { return (state.notificationPreferences || []).find(p => p.appointmentCode === code) || null; }
    function barberWantsBookingNotice(state, barberId) { const p = barberPref(state, barberId); return !p || p.bookingAlerts !== false; }
    function clientWantsNotice(state, code, type) {
        const p = clientPref(state, code);
        if (!p) return true;
        if (p.bookingAlerts === false) return false;
        if ((type === 'recordatorio-3h' || type === 'recordatorio-24h' || type === 'recordatorio-1h') && p.reminders === false) return false;
        if ((type === 'manual' || type === 'mensaje') && p.messages === false) return false;
        return true;
    }

    const db = () => window.GabyData.getState();
    const pad = n => String(n).padStart(2, '0');
    const toMin = hhmm => {
        const [h, m] = String(hhmm || '0:0').split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    };
    const fromMin = minutes => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const parseKey = key => {
        const [y, m, d] = String(key).split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
    };
    const parseLocal = value => {
        if (!value) return null;
        const [datePart, timePart = '00:00'] = String(value).split('T');
        const [y, m, d] = datePart.split('-').map(Number);
        const [hh, mm] = timePart.split(':').map(Number);
        const date = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
        return Number.isNaN(date.getTime()) ? null : date;
    };
    const addDays = (date, days) => { const copy = new Date(date); copy.setDate(copy.getDate() + days); return copy; };
    const uid = prefix => window.GabyData.makeId(prefix);
    const nowIso = () => new Date().toISOString();

    function settings(state) {
        const s = (state || db()).settings;
        return { booking: s.booking || {}, business: s.business || {} };
    }

    // ---------------------------------------------------------------------
    // Formatos
    // ---------------------------------------------------------------------
    function formatTime(hhmm) {
        const minutes = toMin(hhmm);
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        const suffix = h >= 12 ? 'PM' : 'AM';
        return `${((h + 11) % 12) + 1}:${pad(m)} ${suffix}`;
    }

    function formatDate(key, options) {
        const date = typeof key === 'string' ? parseKey(key) : key;
        return date.toLocaleDateString(lang() === 'en' ? 'en-US' : 'es-PR', options || { weekday: 'long', day: 'numeric', month: 'long' });
    }

    function relativeDay(key) {
        const today = dateKey(new Date());
        if (key === today) return lang() === 'en' ? 'Today' : 'Hoy';
        if (key === dateKey(addDays(new Date(), 1))) return lang() === 'en' ? 'Tomorrow' : 'Mañana';
        return formatDate(key, { weekday: 'short', day: 'numeric', month: 'short' });
    }

    function formatDuration(minutes) {
        const m = Number(minutes) || 0;
        if (lang() === 'en') {
            if (m < 60) return `${m} minutes`;
            const hEn = Math.floor(m / 60);
            const restEn = m % 60;
            return `${hEn} hour${hEn === 1 ? '' : 's'}${restEn ? ` ${restEn} min` : ''}`;
        }
        if (m < 60) return `${m} minutos`;
        const h = Math.floor(m / 60);
        const rest = m % 60;
        return `${h} hora${h === 1 ? '' : 's'}${rest ? ` ${rest} min` : ''}`;
    }

    const statusLabel = status => (lang() === 'en' ? STATUS_LABELS_EN[status] : STATUS_LABELS[status]) || status || '—';

    // ---------------------------------------------------------------------
    // Servicios y duracion
    // ---------------------------------------------------------------------
    function serviceMinutes(service) {
        return Number(service && service.minutes) || DEFAULT_MINUTES;
    }

    // Opcion "No sé cómo se llama el recorte": no es un servicio publicado, solo existe al reservar.
    // El barbero define el recorte en la barbería (puede cambiarlo al editar la cita).
    const UNKNOWN_CUT = 'No sé cómo se llama el recorte';
    const isUnknownCut = name => name === UNKNOWN_CUT;

    function unknownCutService(state) {
        return {
            id: 'unknown-cut', name: UNKNOWN_CUT, category: 'Cortes', barbers: [], active: true, unknownCut: true,
            minutes: Number(settings(state).booking.unknownCutMinutes) || DEFAULT_MINUTES,
            price: 'A consultar', duration: lang() === 'en' ? 'The barber helps you choose it' : 'El barbero te ayuda a escogerlo',
            description: lang() === 'en' ? 'Pick this option if you do not know the name of the cut. You can upload a reference photo.' : 'Escoge esta opción si no sabes el nombre del recorte. Puedes subir una foto de referencia.'
        };
    }

    // ---------------------------------------------------------------------
    // Bebidas: catálogo fijo de la barbería. Al reservar, el cliente escoge
    // UNA (opcional) y queda guardada en la cita para que el barbero la
    // tenga lista cuando el cliente llegue. La bebida SE COBRA: su precio
    // (el que Gabriel pone en Panel → Bebidas, guardado en
    // shop_settings.drink_costs y descargado a settings.drinkCosts) se suma
    // al total de la cita — un solo total, sin línea aparte. Los servicios
    // de niños/bebés NO ofrecen bebida: si la cita incluye uno, la bebida
    // se descarta aunque venga pedida.
    // ---------------------------------------------------------------------
    const DRINKS = [
        { name: 'Café', en: 'Coffee', icon: 'fa-mug-hot' },
        { name: 'Jugo', en: 'Juice', icon: 'fa-blender' },
        { name: 'Agua', en: 'Water', icon: 'fa-glass-water' },
        { name: 'Cerveza', en: 'Beer', icon: 'fa-beer-mug-empty', alcohol: true },
        { name: 'Whisky', en: 'Whiskey', icon: 'fa-whiskey-glass', alcohol: true }
    ];
    // Bebidas alcohólicas: al reservar en línea exigen foto de identificación
    // que pruebe la mayoría de edad (18+ en Puerto Rico). Sin foto no hay
    // reserva con esa bebida; el barbero ve la foto en su panel y verifica la
    // edad cuando el cliente llega.
    function isAlcoholDrink(name) {
        const drink = DRINKS.find(item => item.name === name);
        return !!(drink && drink.alcohol);
    }
    // Edad desde una fecha de nacimiento (YYYY-MM-DD): años cumplidos y si
    // es mayor de edad (18 cumplidos; quien cumple 18 HOY ya es mayor).
    // Fechas imposibles devuelven null: formato inválido, fecha futura o
    // más de 120 años. Misma regla que «Mi perfil» (profile.html).
    function ageFromBirthDate(value) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
        if (!match) return null;
        const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
        const birth = new Date(year, month - 1, day);
        if (birth.getFullYear() !== year || birth.getMonth() !== month - 1 || birth.getDate() !== day) return null;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (birth > today) return null;
        let age = today.getFullYear() - year;
        if (today.getMonth() < month - 1 || (today.getMonth() === month - 1 && today.getDate() < day)) age -= 1;
        if (age > 120) return null;
        return { age, adult: age >= 18 };
    }
    function isMinorBirthDate(value) {
        const info = ageFromBirthDate(value);
        return !!(info && !info.adult);
    }
    const KIDS_SERVICE_IDS = ['service-4', 'service-5']; // Kids Premium y Baby Cut del catálogo sembrado.
    function isKidsService(service) {
        if (!service) return false;
        if (KIDS_SERVICE_IDS.includes(service.id)) return true;
        return /kid|baby|niñ|beb[eé]|infantil/i.test(String(service.name || ''));
    }
    function drinkApplies(services) {
        return Array.isArray(services) && services.length > 0 && !services.some(isKidsService);
    }
    function cleanDrink(value, services) {
        const name = String(value || '').trim();
        if (!name || !drinkApplies(services)) return '';
        return DRINKS.some(drink => drink.name === name) ? name : '';
    }
    function drinkLabel(name) {
        const drink = DRINKS.find(item => item.name === name);
        if (!drink) return name || '';
        return lang() === 'en' ? drink.en : drink.name;
    }
    function drinkIcon(name) {
        const drink = DRINKS.find(item => item.name === name);
        return drink ? drink.icon : 'fa-mug-hot';
    }

    function findServices(names, state) {
        const services = (state || db()).services;
        // v91: también casa por el nombre en español — las citas y reseñas
        // guardadas antes de la v91 traen textos como «Hidratación Capilar»
        // (entonces era el `name` del servicio) y deben seguir resolviendo
        // al mismo servicio del catálogo.
        return (names || []).map(name => (isUnknownCut(name) ? unknownCutService(state) : services.find(service => service.name === name || (service.nameEs && service.nameEs === name)))).filter(Boolean);
    }

    // v91 · Nombre visible de un servicio en el idioma activo de la app
    // (delegado al resolvedor único de shared-data.js). El valor interno
    // (service.name, el que se guarda en las citas) nunca cambia.
    function serviceDisplayName(service) {
        if (!service) return '';
        if (window.GabyData && window.GabyData.serviceDisplayName) return window.GabyData.serviceDisplayName(service, lang());
        return lang() === 'es' ? (service.nameEs || service.name || '') : (service.name || service.nameEs || '');
    }

    // v91 · Traduce para mostrar el texto de servicios de una cita o reseña
    // ya guardada («A + B»), casando cada parte con el catálogo por cualquiera
    // de los dos nombres. El dato guardado no se reescribe.
    function displayServiceNames(text, state) {
        const services = (state || db()).services;
        if (window.GabyData && window.GabyData.displayServiceString) return window.GabyData.displayServiceString(text, lang(), services);
        return String(text || '');
    }

    function appointmentServiceNames(appointment) {
        if (Array.isArray(appointment.services) && appointment.services.length) return appointment.services;
        return String(appointment.service || '').split(' + ').map(s => s.trim()).filter(Boolean);
    }

    function appointmentDuration(appointment, state) {
        if (Number(appointment.duration)) return Number(appointment.duration);
        const services = findServices(appointmentServiceNames(appointment), state);
        return services.length ? services.reduce((sum, service) => sum + serviceMinutes(service), 0) : DEFAULT_MINUTES;
    }

    function totalMinutes(services) {
        return services.reduce((sum, service) => sum + serviceMinutes(service), 0) || DEFAULT_MINUTES;
    }

    // Precio que se le cobra al cliente por una bebida, según el precio
    // vigente en drink_costs (settings.drinkCosts). Sin precio puesto (o
    // precio 0) devuelve 0: la bebida no suma y nada se rompe. Si Gabriel
    // cambia el precio en su panel, el total de las reservas nuevas cambia
    // con él, porque el precio se lee en el momento de calcular.
    function drinkPrice(name, state) {
        if (!name) return 0;
        const costs = (((state || db()).settings || {}).drinkCosts) || {};
        const value = Number(costs[name]);
        return Number.isFinite(value) && value > 0 ? value : 0;
    }

    // Etiqueta del precio TOTAL de la cita: servicios + la bebida escogida
    // (un solo total; la bebida nunca sale como cargo aparte).
    function priceLabel(services, drinkName, state) {
        const extra = drinkPrice(drinkName, state);
        if (window.GabyForms) return window.GabyForms.estimateTotal(services, extra).label;
        if (!extra) return services.map(s => s.price).join(' + ');
        const amounts = services.map(s => {
            const match = String(s.price || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
            return match ? Number(match[1]) : null;
        });
        if (amounts.some(amount => amount === null)) return services.map(s => s.price).join(' + ');
        const total = amounts.reduce((sum, amount) => sum + amount, 0) + extra;
        return `$${total % 1 ? total.toFixed(2) : total}`;
    }

    function barberOffers(barber, service) {
        return !service.barbers || !service.barbers.length || service.barbers.includes(barber.id);
    }

    function barbersForServices(services, state) {
        // Papelera (Fase 1): un barbero en la papelera no se ofrece para reservar.
        return (state || db()).barbers.filter(barber => barber.active !== false && !barber.deletedAt && services.every(service => barberOffers(barber, service)));
    }

    // ---------------------------------------------------------------------
    // Horarios
    // ---------------------------------------------------------------------
    // Horario de la barbería, igual para todos los barberos (0 = domingo). null = cerrado.
    // Martes a jueves 8 AM – 6 PM, viernes 8 AM – 8 PM y sábado 7 AM – 5 PM. Domingo y lunes cerrado.
    // Es el horario POR DEFECTO y el respaldo: desde la v98 manda el horario
    // guardado de cada barbero (su entrada y su salida, también fuera de este
    // horario); el del local solo gobierna a quien no ha guardado el suyo.
    const SHOP_HOURS = [null, null, { open: '08:00', close: '18:00' }, { open: '08:00', close: '18:00' }, { open: '08:00', close: '18:00' }, { open: '08:00', close: '20:00' }, { open: '07:00', close: '17:00' }];
    const CLOSED_MESSAGE = 'La barbería está cerrada los domingos y lunes. Abrimos martes a jueves de 8:00 AM a 6:00 PM, viernes de 8:00 AM a 8:00 PM y sábado de 7:00 AM a 5:00 PM.';
    const CLOSED_MESSAGE_EN = 'The barbershop is closed on Sundays and Mondays. We are open Tuesday to Thursday from 8:00 AM to 6:00 PM, Friday from 8:00 AM to 8:00 PM and Saturday from 7:00 AM to 5:00 PM.';

    function shopHoursFor(key) {
        return SHOP_HOURS[parseKey(key).getDay()] || null;
    }

    function isShopOpen(key) {
        return Boolean(shopHoursFor(key));
    }

    function shopHoursSummary() {
        return lang() === 'en'
            ? 'Tuesday to Thursday 8:00 AM – 6:00 PM · Friday 8:00 AM – 8:00 PM · Saturday 7:00 AM – 5:00 PM'
            : 'Martes a jueves 8:00 AM – 6:00 PM · Viernes 8:00 AM – 8:00 PM · Sábado 7:00 AM – 5:00 PM';
    }

    function defaultWeek() {
        return SHOP_HOURS.map(hours => hours
            ? { off: false, start: hours.open, end: hours.close, breaks: [] }
            : { off: true, start: '08:00', end: '18:00', breaks: [] });
    }

    function weeklySchedule(barber) {
        return Array.isArray(barber && barber.weeklySchedule) && barber.weeklySchedule.length === 7 ? barber.weeklySchedule : defaultWeek();
    }

    function scheduleSummary(barber) {
        const week = weeklySchedule(barber);
        const groups = [];
        [1, 2, 3, 4, 5, 6, 0].forEach(day => {
            const d = week[day];
            const label = d.off ? 'No disponible' : `${formatTime(d.start)} – ${formatTime(d.end)}`;
            const last = groups[groups.length - 1];
            if (last && last.label === label) last.days.push(day);
            else groups.push({ label, days: [day] });
        });
        const short = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
        return groups.filter(g => g.label !== 'No disponible')
            .map(g => `${short[g.days[0]]}${g.days.length > 1 ? `–${short[g.days[g.days.length - 1]]}` : ''} ${g.label}`)
            .join(' · ') || 'Horario por confirmar';
    }

    // Bloqueos que afectan a un barbero en una fecha (vacaciones, dias libres, citas personales).
    function blocksFor(barberId, key, state) {
        return ((state || db()).timeBlocks || []).filter(block =>
            (block.barberId === barberId || block.barberId === 'all') && key >= block.startDate && key <= (block.endDate || block.startDate));
    }

    // EL resolvedor de un día concreto (v99, 2026-12-22 — orden del
    // dueño): devuelve la entrada de horario que manda en la fecha
    // `key` ("YYYY-MM-DD") para este barbero. Precedencia:
    //   1. el horario de ESE DÍA ESPECÍFICO (scheduleOverrides[key]) si
    //      el barbero lo guardó — manda solo en esa fecha;
    //   2. la entrada semanal de ese día de semana (weeklySchedule);
    //   3. dentro de la semana ya normalizada (shared-data.js) va el
    //      respaldo del local para quien no ha guardado la suya.
    // Lo usan dayWindow (y con él getSlots, durationGrid, availableDates
    // y validateBooking) y el panel «Horarios y bloqueos», que rellena el
    // editor de día específico con lo que este resolvedor devuelve: una
    // sola verdad para la reserva y para el panel. Un override con
    // off=true cierra SOLO esa fecha aunque la semana atienda ese día.
    // La limpieza fina del dato guardado vive en shared-data.js
    // (normalizeScheduleOverrides); aquí solo se valida la forma antes
    // de usarla, igual que dayWindow ya validaba la semana.
    function daySchedule(barber, key) {
        const overrides = (barber && barber.scheduleOverrides && typeof barber.scheduleOverrides === 'object' && !Array.isArray(barber.scheduleOverrides))
            ? barber.scheduleOverrides : {};
        const raw = overrides[key];
        if (raw && typeof raw === 'object') {
            if (raw.off === true) return { off: true, start: raw.start, end: raw.end, breaks: [] };
            const start = toMin(raw.start);
            const end = toMin(raw.end);
            if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
                const breaks = (Array.isArray(raw.breaks) ? raw.breaks : [])
                    .filter(br => br && Number.isFinite(toMin(br.start)) && Number.isFinite(toMin(br.end)) && toMin(br.start) >= start && toMin(br.end) <= end && toMin(br.start) < toMin(br.end))
                    .map(br => ({ start: br.start, end: br.end, label: br.label || 'Descanso' }));
                return { off: false, start: raw.start, end: raw.end, breaks };
            }
            // Override con horas inválidas: se ignora y manda la semana.
        }
        return weeklySchedule(barber)[parseKey(key).getDay()];
    }

    // Ventana de trabajo del dia o null si no trabaja.
    // v98 (2026-12-22, regla del dueño): la ventana es la del BARBERO, sin
    // cruzar con el horario del local. Si él pone su salida a las 20:00 un
    // día que el local cierra a las 18:00, su ventana llega a las 20:00 y
    // getSlots ofrece espacios hasta que la cita completa quepa antes de
    // las 20:00; y si entra antes de la apertura, hay espacios desde su
    // entrada. El horario del local solo entra como respaldo dentro de la
    // semana ya normalizada (shared-data.js): quien no ha guardado horario
    // propio trae la semana del local, con sus días de cierre en «off», así
    // que para él esta ventana sigue siendo exactamente la del local.
    // v99: la entrada del día sale del resolvedor daySchedule — un horario
    // de día específico manda sobre la semana SOLO en su fecha.
    function dayWindow(barber, key, state) {
        const day = daySchedule(barber, key);
        if (!day || day.off) return null;
        const blocks = blocksFor(barber.id, key, state);
        if (blocks.some(block => block.allDay)) return null;
        const start = toMin(day.start);
        const end = toMin(day.end);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
        const busy = (day.breaks || []).map(br => ({ start: toMin(br.start), end: toMin(br.end), label: br.label || 'Descanso' }));
        blocks.forEach(block => busy.push({ start: toMin(block.startTime), end: toMin(block.endTime), label: block.reason || 'Bloqueado' }));
        return { start, end, busy };
    }

    function appointmentsFor(barberId, key, state, excludeCode) {
        return (state || db()).appointments.filter(item =>
            item.barber === barberId && ACTIVE.includes(item.status) && item.code !== excludeCode && String(item.dateTime || '').slice(0, 10) === key);
    }

    // Intervalos ocupados de un barbero en una fecha: descansos y bloqueos de
    // su horario, sus citas activas (cada una con SU duración) y la ocupación
    // que reporta el servidor sin datos de otros clientes. Devuelve también la
    // ventana de trabajo, o null si ese día no trabaja / no existe el barbero.
    function busyIntervals(barberId, key, state, excludeCode) {
        const barber = state.barbers.find(item => item.id === barberId);
        if (!barber || barber.active === false) return null;
        const win = dayWindow(barber, key, state);
        if (!win) return null;
        const busy = win.busy.slice();
        appointmentsFor(barberId, key, state, excludeCode).forEach(item => {
            const start = toMin(String(item.dateTime).slice(11, 16));
            busy.push({ start, end: start + appointmentDuration(item, state) });
        });
        // Ocupación del servidor sin nombres, teléfonos ni datos de otros clientes.
        (state.busySlots || []).filter(item => item.barber === barberId && item.code !== excludeCode && String(item.dateTime).slice(0, 10) === key).forEach(item => {
            const start = toMin(String(item.dateTime).slice(11, 16));
            busy.push({ start, end: start + Number(item.duration || DEFAULT_MINUTES) });
        });
        return { win, busy };
    }

    // ¿Cabe el intervalo [start, start+minutes) dentro del horario del barbero
    // sin chocar con nada ocupado? Lo usa la validación del personal, que puede
    // colocar una cita a cualquier hora libre (no solo en la rejilla pública).
    function intervalFree(barberId, key, start, minutes, state, excludeCode) {
        const found = busyIntervals(barberId, key, state, excludeCode);
        if (!found) return false;
        const end = start + minutes;
        if (start < found.win.start || end > found.win.end) return false;
        return !found.busy.some(b => start < b.end && end > b.start);
    }

    // Horas disponibles (HH:MM) para un barbero, fecha y duracion.
    function getSlots(barberId, key, duration, options) {
        const state = (options && options.state) || db();
        const found = busyIntervals(barberId, key, state, options && options.excludeCode);
        if (!found) return [];
        const { win, busy } = found;
        const rules = settings(state).booking;
        // Regla del dueño (v88, 2026-12-21): los espacios avanzan según la
        // duración TOTAL de los servicios escogidos, anclados a la apertura.
        // Si el recorte dura 40 minutos: 8:00, 8:40, 9:20… Si dura 1:20:
        // 8:00, 9:20, 10:40… Sin servicio escogido manda el default (40).
        const minutes = Number(duration) || DEFAULT_MINUTES;
        const now = new Date();
        const ignoreRules = options && options.staff;
        const earliest = ignoreRules ? null : new Date(now.getTime() + (Number(rules.minNoticeHours) || 0) * 3600000);
        const lastDay = ignoreRules ? null : addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), Number(rules.maxAdvanceDays) || 30);
        if (lastDay && parseKey(key) > lastDay) return [];
        // Candidatos: la rejilla por duración desde la apertura y, ademas, justo
        // cuando termina otra cita o descanso (ej. si una cita termina 2:40 PM,
        // se ofrece 2:40 PM y no se pierde tiempo).
        const candidates = new Set();
        for (let start = win.start; start + minutes <= win.end; start += minutes) candidates.add(start);
        busy.forEach(b => { if (b.end >= win.start && b.end + minutes <= win.end) candidates.add(b.end); });
        const slots = [];
        for (const start of [...candidates].sort((a, b) => a - b)) {
            const end = start + minutes;
            if (busy.some(b => start < b.end && end > b.start)) continue;
            const at = parseLocal(`${key}T${fromMin(start)}`);
            if (earliest && at < earliest) continue;
            if (ignoreRules && at < now) continue;
            slots.push(fromMin(start));
        }
        return slots;
    }

    // La rejilla por duración de un día: las horas de inicio que salen de
    // avanzar desde la apertura de la ventana del barbero de duración en
    // duración (40 min → 8:00, 8:40, 9:20…). Son las candidatas «de rejilla»
    // de getSlots; los demás espacios libres que getSlots ofrece (los que
    // nacen justo cuando termina otra cita o el almuerzo) NO están aquí.
    // La usa el paso 3 de la reserva (v92) para separar los «Horarios
    // recomendados» (los de la rejilla) de los que sobran («Más horarios»).
    function durationGrid(barberId, key, duration, state) {
        const s = state || db();
        const barber = s.barbers.find(item => item.id === barberId);
        if (!barber || barber.active === false) return [];
        const win = dayWindow(barber, key, s);
        if (!win) return [];
        const minutes = Number(duration) || DEFAULT_MINUTES;
        const grid = [];
        for (let start = win.start; start + minutes <= win.end; start += minutes) grid.push(fromMin(start));
        return grid;
    }

    function nextAvailable(barberId, duration, state) {
        const rules = settings(state).booking;
        const today = new Date();
        for (let i = 0; i <= (Number(rules.maxAdvanceDays) || 30); i += 1) {
            const key = dateKey(addDays(today, i));
            const slots = getSlots(barberId, key, duration, { state });
            if (slots.length) return { date: key, time: slots[0] };
        }
        return null;
    }

    function availableDates(barberId, duration, state, excludeCode) {
        const rules = settings(state).booking;
        const s = state || db();
        const barber = s.barbers.find(item => item.id === barberId);
        const today = new Date();
        const days = [];
        for (let i = 0; i <= (Number(rules.maxAdvanceDays) || 30); i += 1) {
            const key = dateKey(addDays(today, i));
            // v98: «cerrado» solo si el local cierra ese día Y este barbero
            // no puso horario propio; si el barbero atiende ese día, el día
            // se ofrece aunque el local esté cerrado.
            const closed = !isShopOpen(key) && !(barber && dayWindow(barber, key, s));
            days.push({ key, closed, count: getSlots(barberId, key, duration, { state, excludeCode }).length });
        }
        return days;
    }

    // ---------------------------------------------------------------------
    // Clientes: estadisticas, no-shows y bloqueos
    // ---------------------------------------------------------------------
    function clientAppointments(clientId, state) {
        const s = state || db();
        const client = s.clients.find(item => item.id === clientId);
        // Papelera (Fase 1): una cita en la papelera no cuenta en el expediente
        // ni en las estadísticas del cliente, como si no existiera.
        return s.appointments.filter(item => !item.deletedAt && (item.clientId === clientId || (client && item.clientEmail && item.clientEmail === client.email)));
    }

    function mostCommon(values) {
        const counts = {};
        values.filter(Boolean).forEach(v => { counts[v] = (counts[v] || 0) + 1; });
        return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    }

    function clientStats(clientId, state) {
        const s = state || db();
        const list = clientAppointments(clientId, s).slice().sort((a, b) => String(a.dateTime).localeCompare(String(b.dateTime)));
        const now = new Date();
        const upcoming = list.filter(item => ACTIVE.includes(item.status) && parseLocal(item.dateTime) >= now);
        const completed = list.filter(item => item.status === 'COMPLETADA');
        const last = completed[completed.length - 1] || null;
        const visits = completed.length;
        return {
            total: list.length,
            completed: visits,
            cancelled: list.filter(item => item.status === 'CANCELADA').length,
            noShows: list.filter(item => item.status === 'NO_SHOW').length,
            upcoming,
            next: upcoming[0] || null,
            last,
            history: list.slice().reverse(),
            frequentBarber: mostCommon(completed.map(item => item.barber)),
            frequentService: mostCommon(completed.flatMap(appointmentServiceNames)),
            isFrequent: visits >= (Number(settings(s).booking.frequentClientVisits) || 5)
        };
    }

    function noShowLevel(count, state) {
        const rules = settings(state).booking.noShowRules || {};
        if (!rules.enabled || !count) return { level: 'normal', label: 'Normal' };
        if (count >= rules.blockAt) return { level: 'bloqueo', label: 'Reservas online bloqueadas' };
        if (count >= rules.alertAt) return { level: 'alerta', label: 'Alerta para el administrador' };
        if (count >= rules.warnAt) return { level: 'advertencia', label: 'Advertencia' };
        return { level: 'normal', label: 'Normal' };
    }

    function activeBlock(clientId, state) {
        return ((state || db()).clientBlocks || []).find(block => block.clientId === clientId && block.active) || null;
    }

    // ---------------------------------------------------------------------
    // Notificaciones (centro de avisos: notificaciones.html)
    // audience 'staff' (panel del personal, como hasta ahora) o 'client' (el
    // cliente lo ve por su código de cita). Las llamadas actuales no pasan
    // audience y siguen siendo avisos del personal.
    // ---------------------------------------------------------------------
    function notify(state, { barberId, clientId, audience, type, title, body, code }) {
        // PR #17 (D): si el barbero apagó sus avisos de reservas/cancelaciones, o el
        // cliente apagó los avisos de sus citas, el aviso no se crea. Devuelve null
        // para que quien llama pueda saberlo; los avisos que ya existen no se borran.
        if ((!audience || audience === 'staff') && barberId && BARBER_BOOKING_NOTICE_TYPES.includes(type) && !barberWantsBookingNotice(state, barberId)) return null;
        if (audience === 'client' && code && !clientWantsNotice(state, code, type)) return null;
        state.notifications = state.notifications || [];
        const notice = {
            id: uid('ntf'), audience: audience || 'staff', barberId: barberId || null, clientId: clientId || null,
            type, title, body, appointmentCode: code || null, createdAt: nowIso(), readAt: null
        };
        state.notifications.unshift(notice);
        if (state.notifications.length > 500) state.notifications.length = 500;
        return notice;
    }

    // Textos de los avisos al cliente en el idioma de este navegador (es/en).
    function clientText(state, es, en) {
        return settings(state).defaultLanguage === 'en' ? en : es;
    }

    function describe(appointment) {
        const key = String(appointment.dateTime).slice(0, 10);
        const time = String(appointment.dateTime).slice(11, 16);
        return `${displayServiceNames(appointment.service)} · ${formatDate(key)} a las ${formatTime(time)}`;
    }

    function pushHistory(appointment, action, by, detail) {
        appointment.history = appointment.history || [];
        appointment.history.push({ at: nowIso(), action, by: by || 'Sistema', detail: detail || '' });
    }

    function barberLabel(state, barberId) {
        const barber = state.barbers.find(item => item.id === barberId);
        if (!barber) return barberId || '';
        return barber.alias && barber.alias !== barber.name ? `${barber.name} (${barber.alias})` : barber.name;
    }

    // Enlace de Google Calendar con la cita ya rellenada (no hacen falta
    // credenciales: abre calendar.google.com con el evento listo para guardar).
    // La hora guardada es local (Puerto Rico); se pasa a UTC para el enlace.
    function googleCalendarUrl(appointment, state) {
        const start = parseLocal(appointment.dateTime);
        if (!start) return '';
        const end = new Date(start.getTime() + appointmentDuration(appointment, state) * 60000);
        const fmt = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
        const q = `action=TEMPLATE&text=${encodeURIComponent(`Cita GOAT Style Salón — ${appointment.client} (${appointment.service})`)}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(`${appointment.service} con ${appointment.barberName || barberLabel(state, appointment.barber)} · Código ${appointment.code} · Pago presencial en la barbería.`)}&location=${encodeURIComponent('GOAT Style Salón, Barranquitas, Puerto Rico')}`;
        return `https://calendar.google.com/calendar/render?${q}`;
    }

    // ---------------------------------------------------------------------
    // Nombre del cliente en reservas en linea (se escribe al reservar)
    // ---------------------------------------------------------------------
    const NAME_MAX = 80;

    function normalizeName(name) {
        return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
    }

    function cleanName(name) {
        return String(name || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
    }

    // Si el nombre coincide con una sola ficha de cliente, la cita se une a esa ficha
    // (historial, no-shows y bloqueos). Si hay varias o ninguna, la cita queda sin ficha.
    function matchClientByName(state, name) {
        const key = normalizeName(name);
        if (!key) return null;
        const found = (state.clients || []).filter(client => normalizeName(client.name) === key);
        return found.length === 1 ? found[0] : null;
    }

    // ---------------------------------------------------------------------
    // Validaciones y operaciones de citas
    // ---------------------------------------------------------------------
    function validateBooking({ clientId, barberId, services, date, time, excludeCode, staff }, state) {
        const s = state || db();
        if (!services || !services.length) return 'Escoge al menos un servicio.';
        const barber = s.barbers.find(item => item.id === barberId);
        if (!barber || barber.active === false) return 'Ese barbero no está disponible.';
        if (!services.every(service => barberOffers(barber, service))) return `${barber.alias || barber.name} no ofrece uno de los servicios escogidos.`;
        // v98: manda la ventana DEL BARBERO (su horario guardado; el del
        // local es solo el respaldo de quien no ha guardado el suyo, y su
        // semana normalizada ya lo trae). Un barbero puede atender fuera
        // del horario del local — y hasta un día que el local cierra — si
        // así lo puso en su horario; la cita completa tiene que caber en
        // SU ventana.
        const win = date ? dayWindow(barber, date, s) : null;
        if (!win) {
            if (!date || !isShopOpen(date)) return lang() === 'en' ? CLOSED_MESSAGE_EN : CLOSED_MESSAGE;
            return `${barber.alias || barber.name} no atiende ese día.`;
        }
        if (!time || toMin(time) < win.start || toMin(time) + totalMinutes(services) > win.end) {
            return `Ese horario está fuera del horario de ${barber.alias || barber.name}. Ese día atiende de ${formatTime(fromMin(win.start))} a ${formatTime(fromMin(win.end))}.`;
        }
        if (!staff && clientId) {
            if (activeBlock(clientId, s)) return lang() === 'en' ? BLOCKED_MESSAGE_EN : BLOCKED_MESSAGE;
            const rules = settings(s).booking;
            const future = clientStats(clientId, s).upcoming.filter(item => item.code !== excludeCode).length;
            if (!excludeCode && rules.maxFutureAppointments && future >= rules.maxFutureAppointments) {
                return `Ya hay ${future} cita${future === 1 ? '' : 's'} próxima${future === 1 ? '' : 's'} a este nombre. Se permiten hasta ${rules.maxFutureAppointments} a la vez. Comunícate con la barbería.`;
            }
        }
        const total = totalMinutes(services);
        if (staff) {
            // El personal puede colocar la cita a cualquier hora libre (la
            // rejilla por duración es la oferta para el cliente en línea):
            // basta que el intervalo completo [hora, hora+duración) quepa sin
            // chocar con otra cita, un descanso o un bloqueo, y que no sea en
            // el pasado. La doble reserva sigue imposible: el mismo choque
            // que saca un espacio de la rejilla rechaza aquí la cita.
            const at = parseLocal(`${date}T${time}`);
            if (!at || at < new Date() || !intervalFree(barberId, date, toMin(time), total, s, excludeCode)) {
                return 'Ese horario ya no está disponible. Escoge otra hora.';
            }
        } else {
            const slots = getSlots(barberId, date, total, { state: s, excludeCode, staff });
            if (!slots.includes(time)) return 'Ese horario ya no está disponible. Escoge otra hora.';
        }
        return null;
    }

    function uniqueCode(state) {
        let code;
        do { code = `GS-${Math.floor(100000 + Math.random() * 900000)}`; } while (state.appointments.some(item => item.code === code));
        return code;
    }

    // Crea la cita (online o manual). Devuelve el objeto de la cita.
    // - Online: walkIn.name es el nombre completo que escribe el cliente al reservar.
    // - Manual (personal): client es una ficha existente o walkIn trae nombre y teléfono.
    function createAppointment(state, { client, walkIn, barberId, services, date, time, vipDetails, drink, drinkIdPhoto, notes, referencePhoto, by, source, accountBirthDate }) {
        const rules = settings(state).booking;
        const manual = source === 'manual';
        const typedName = cleanName(walkIn && walkIn.name);
        if (!manual && !client && typedName.length < 2) throw Object.assign(new Error('name'), { userMessage: 'Escribe tu nombre completo.' });
        // PR #17 (E): en línea el correo es obligatorio y con formato válido. En
        // citas manuales (personal) sigue siendo opcional: el personal puede no tenerlo.
        const typedEmail = cleanEmail(walkIn && walkIn.email);
        if (!manual && !isValidEmail(typedEmail)) throw Object.assign(new Error('email'), { userMessage: 'Escribe un correo electrónico válido para confirmar tu cita.' });
        let record = client || (!manual ? matchClientByName(state, typedName) : null);
        const error = validateBooking({ clientId: record && record.id, barberId, services, date, time, staff: manual }, state);
        if (error) throw Object.assign(new Error('booking'), { userMessage: error });
        // Bebida ya depurada (fuera del catálogo o con servicio de
        // niños/bebés queda ''). La foto de identificación se valida igual que
        // la foto de referencia: imagen comprimida en data URL, con tope de peso.
        const chosenDrink = cleanDrink(drink, services);
        const idPhoto = /^data:image\/(jpeg|png|webp);base64,/.test(String(drinkIdPhoto || '')) && drinkIdPhoto.length <= 400000 ? drinkIdPhoto : '';
        // Menor de edad = NUNCA alcohol (v55): si la cuenta o el formulario
        // traen una fecha de nacimiento de menor, la reserva con bebida
        // alcohólica se rechaza aquí también, aunque la interfaz fallara.
        if (!manual && isAlcoholDrink(chosenDrink) && isMinorBirthDate(accountBirthDate)) throw Object.assign(new Error('drink-minor'), { userMessage: 'Los menores de edad no pueden pedir bebidas alcohólicas. Escoge otra bebida, por favor.' });
        // Alcohol en línea = identificación obligatoria (18+). En citas manuales
        // el personal verifica la edad en persona y no se exige la foto.
        if (!manual && isAlcoholDrink(chosenDrink) && !idPhoto) throw Object.assign(new Error('drink-id'), { userMessage: 'Para reservar con una bebida alcohólica debes subir una foto de tu identificación (18+), o escoger otra bebida.' });
        // Si nadie reservó antes con ese nombre, se crea su ficha de cliente para
        // que aparezca en Clientes con su historial, no-shows y bloqueos. SOLO en
        // citas manuales (personal): en línea NO se crea ficha local — la cita y
        // el aviso salen con clientId null, como antes del PR #15, y la ficha la
        // registra el servidor por RPC después de guardar la reserva. Si la ficha
        // entrara en el push anónimo, la inserción en clients fallaría por RLS y
        // la confirmación mostraría "No tienes permiso para hacer este cambio";
        // y el aviso llevaría un client_id local que la FK rechazaría. En línea
        // solo se conoce el nombre; el teléfono llega cuando lo escribe el
        // personal (o en la cita manual sin ficha).
        if (!record && manual) {
            record = {
                id: uid('cl'), name: typedName, email: '', phone: (walkIn && walkIn.phone) || '',
                birthDate: '', haircut: '', beard: '', preferredBarber: barberId,
                photo: '', consent: null, marketingConsent: null,
                registeredAt: nowIso(), status: 'Activo', address: '', altPhones: [], lastModifiedAt: null
            };
            state.clients = state.clients || [];
            state.clients.push(record);
        }
        // PR #17 (E): la ficha que ya existía sin correo se completa con el de esta reserva.
        if (record && typedEmail && !record.email) record.email = typedEmail;
        const code = uniqueCode(state);
        const status = manual || rules.autoConfirm ? 'APROBADA' : 'PENDIENTE';
        const appointment = {
            code,
            clientId: record ? record.id : null,
            client: typedName || (record && record.name) || 'Cliente',
            clientEmail: (!manual && typedEmail) ? typedEmail : (record ? record.email || '' : ''),
            clientPhone: record ? record.phone || '' : (walkIn && walkIn.phone) || '',
            service: services.map(s => s.name).join(' + '),
            services: services.map(s => s.name),
            duration: totalMinutes(services),
            price: priceLabel(services, chosenDrink, state),
            barber: barberId,
            barberName: barberLabel(state, barberId),
            status,
            dateTime: `${date}T${time}`,
            vipDetails: vipDetails || null,
            drink: chosenDrink,
            drinkIdPhoto: isAlcoholDrink(chosenDrink) ? idPhoto : '',
            // v55: constancia de que esta cita exige verificar la
            // identificación del cliente al llegar (bebida alcohólica).
            // El panel lo muestra junto a la bebida; también se deduce de
            // la propia bebida, así que no depende de una columna nueva.
            idCheckRequired: isAlcoholDrink(chosenDrink),
            notes: notes || '',
            referencePhoto: /^data:image\/(jpeg|png|webp);base64,/.test(String(referencePhoto || '')) && referencePhoto.length <= 400000 ? referencePhoto : '',
            unknownCut: services.some(s => isUnknownCut(s.name)),
            source: source || 'online',
            policyAcceptance: manual ? null : { version: (window.GabyLegal && window.GabyLegal.value('bookingPolicyVersion')) || '', acceptedAt: nowIso() },
            createdAt: nowIso(),
            history: []
        };
        pushHistory(appointment, 'Creada', by || (manual ? 'Personal' : 'Cliente'), `${statusLabel(status)} · ${describe(appointment)}`);
        state.appointments.push(appointment);
        notify(state, { barberId, type: 'nueva', code, title: 'Nueva cita', body: `${appointment.client}: ${describe(appointment)}.${appointment.drink ? ` Bebida: ${appointment.drink} (tenerla lista).` : ''}` });
        // Aviso al cliente: confirmada, o recibida y pendiente de aprobación del barbero.
        notify(state, {
            audience: 'client', clientId: appointment.clientId, code,
            type: status === 'APROBADA' ? 'aprobada' : 'nueva',
            title: clientText(state, status === 'APROBADA' ? 'Cita confirmada' : 'Cita recibida', status === 'APROBADA' ? 'Appointment confirmed' : 'Appointment received'),
            body: `${describe(appointment)} con ${appointment.barberName}.${status === 'APROBADA' ? '' : clientText(state, ' Te avisaremos cuando el barbero la confirme.', ' We will let you know when the barber confirms it.')}`
        });
        state.activity = state.activity || [];
        state.activity.unshift({ id: uid('act'), type: 'booking', text: `${appointment.client} reservó ${appointment.service} con ${appointment.barberName}.`, createdAt: nowIso() });
        return appointment;
    }

    // Consulta de estado con el codigo de la cita (no hace falta cuenta).
    // Con Supabase se pregunta al servidor; sin servidor se busca en los datos de este navegador.
    async function lookupByCode(code) {
        const key = String(code || '').trim().toUpperCase();
        if (!/^GS-\d{6}$/.test(key)) return null;
        if (window.GabyCloud && window.GabyCloud.enabled) return window.GabyCloud.appointmentStatus(key);
        // Papelera (Fase 1): localmente, una cita en la papelera responde
        // como «no encontrada». OJO: la RPC appointment_status en vivo
        // TODAVÍA la resuelve — la migración 20261220110000 no la parcheó;
        // queda como micro-arreglo pendiente (ver informe de la Fase 1).
        const found = db().appointments.find(item => item.code === key && !item.deletedAt);
        return found ? { code: found.code, status: found.status, service: found.service, dateTime: found.dateTime, barberName: found.barberName || barberLabel(db(), found.barber) } : null;
    }

    // ---------------------------------------------------------------------
    // "Mi cita": las citas reservadas desde este navegador (no hay cuentas).
    // Solo se guarda el código y lo necesario para mostrarla; el estado se consulta con el código.
    // ---------------------------------------------------------------------
    const MY_KEY = 'gs_my_appointments';

    function readMine() {
        try {
            const list = JSON.parse(localStorage.getItem(MY_KEY) || '[]');
            return Array.isArray(list) ? list.filter(item => item && item.code) : [];
        } catch (_) {
            return [];
        }
    }

    function saveMine(list) {
        try { localStorage.setItem(MY_KEY, JSON.stringify(list)); } catch (_) { /* almacenamiento bloqueado */ }
        window.dispatchEvent(new CustomEvent('gabymyappointments'));
    }

    function rememberMyAppointment(appointment) {
        if (!appointment || !appointment.code) return;
        const entry = {
            code: appointment.code, status: appointment.status, service: appointment.service,
            dateTime: appointment.dateTime, barberName: appointment.barberName || '', drink: appointment.drink || '', savedAt: nowIso()
        };
        // Una cita que llega con estado final (p. ej. la acaba de cancelar el
        // propio cliente) va DIRECTA al historial local del perfil: no entra
        // (ni se queda) en la lista principal de este dispositivo.
        if (MAIN_HIDDEN_STATUSES.includes(entry.status)) {
            archiveToHistory([entry]);
            saveMine(readMine().filter(item => item.code !== appointment.code));
            return;
        }
        saveMine([entry, ...readMine().filter(item => item.code !== appointment.code)].slice(0, 10));
    }

    function forgetMyAppointment(code) {
        // «Eliminar de esta sesión»: sale de la lista de este dispositivo SIN
        // cancelar ni borrar la cita real. La entrada se conserva en el
        // historial local (gs_my_appointments_history) para que el perfil la
        // siga mostrando en este aparato; en el servidor no se toca nada.
        const entry = readMine().find(item => item.code === code);
        if (entry) archiveToHistory([entry]);
        saveMine(readMine().filter(item => item.code !== code));
        return entry || null;
    }

    // Estados que YA no se muestran en la vista principal «Mi cita» (orden del
    // dueño, 2026-12-10): una cita cancelada o completada sale de la lista
    // principal y vive en el historial del perfil. La RECHAZADA se sigue
    // mostrando aquí para que el cliente vea el resultado y pueda sacar otra.
    const MAIN_HIDDEN_STATUSES = ['CANCELADA', 'COMPLETADA', 'NO_SHOW'];

    // Citas de la vista principal: futuras y sin estado final (ver arriba).
    function myActiveAppointments() {
        const now = Date.now();
        return readMine()
            .filter(item => !MAIN_HIDDEN_STATUSES.includes(item.status))
            .filter(item => { const start = parseLocal(item.dateTime); return start && start.getTime() > now; })
            .sort((a, b) => String(a.dateTime).localeCompare(String(b.dateTime)));
    }

    // ---------------------------------------------------------------------
    // Historial local del perfil: copia de respaldo en este dispositivo de
    // las citas que ya salieron de la lista principal (canceladas,
    // completadas o eliminadas de la sesión). La fuente principal del
    // historial es el servidor (RPC my_appointments por la cuenta); esto es
    // el respaldo sin conexión y mientras la RPC no esté aplicada.
    // ---------------------------------------------------------------------
    const HISTORY_KEY = 'gs_my_appointments_history';

    function readHistory() {
        try {
            const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
            return Array.isArray(list) ? list.filter(item => item && item.code) : [];
        } catch (_) {
            return [];
        }
    }

    function archiveToHistory(entries) {
        if (!entries || !entries.length) return;
        const byCode = new Map(readHistory().map(item => [item.code, item]));
        entries.forEach(entry => { if (entry && entry.code) byCode.set(entry.code, { ...byCode.get(entry.code), ...entry }); });
        const list = [...byCode.values()]
            .sort((a, b) => String(b.dateTime).localeCompare(String(a.dateTime)))
            .slice(0, 30);
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (_) { /* almacenamiento bloqueado */ }
    }

    // Historial completo conocido en este dispositivo (principal + archivo),
    // la más reciente primero. Lo usa el perfil cuando el servidor no
    // responde o la RPC my_appointments aún no está aplicada.
    function myAppointmentsHistory() {
        const byCode = new Map();
        readHistory().forEach(item => byCode.set(item.code, item));
        readMine().forEach(item => byCode.set(item.code, { ...byCode.get(item.code), ...item }));
        return [...byCode.values()].sort((a, b) => String(b.dateTime).localeCompare(String(a.dateTime)));
    }

    // Citas que todavía no han pasado, la más cercana primero (todos los
    // estados; la vista principal usa myActiveAppointments, que esconde las
    // de estado final).
    function myUpcomingAppointments() {
        const now = Date.now();
        return readMine()
            .filter(item => { const start = parseLocal(item.dateTime); return start && start.getTime() > now; })
            .sort((a, b) => String(a.dateTime).localeCompare(String(b.dateTime)));
    }

    // Actualiza el estado de cada cita guardada consultando su código.
    async function refreshMyAppointments() {
        const list = readMine();
        let changed = false;
        for (const item of list) {
            try {
                const found = await lookupByCode(item.code);
                if (!found) continue;
                ['status', 'service', 'dateTime', 'barberName'].forEach(key => {
                    if (found[key] && found[key] !== item[key]) { item[key] = found[key]; changed = true; }
                });
            } catch (_) { /* sin conexión: se muestra lo último que se sabía */ }
        }
        const now = Date.now();
        // Antes de podar la lista principal, las citas con estado final se
        // archivan en el historial local del perfil: no se pierde su rastro
        // en este dispositivo aunque ya no salgan en «Mi cita».
        archiveToHistory(list.filter(item => MAIN_HIDDEN_STATUSES.includes(item.status)));
        const kept = list
            .filter(item => !MAIN_HIDDEN_STATUSES.includes(item.status))
            .filter(item => { const start = parseLocal(item.dateTime); return start && start.getTime() > now - 86400000; });
        if (changed || kept.length !== list.length) saveMine(kept);
        return myActiveAppointments();
    }

    // ---------------------------------------------------------------------
    // "Mi cuenta": la cuenta automática del cliente (2026-12-09). Al
    // confirmar una cita, el servidor crea la cuenta con su nombre, correo y
    // el servicio escogido (RPC register_client_account, sin contraseña ni
    // login). Aquí solo se recuerda EN ESTE DISPOSITIVO lo necesario para
    // SUGERIRLE sus datos la próxima vez (nunca se pre-llena a la fuerza) y
    // para leer los avisos dirigidos a su cuenta.
    // ---------------------------------------------------------------------
    const ACCOUNT_KEY = 'gs_my_account';

    function rememberMyAccount(account) {
        if (!account || !isValidEmail(account.email || '')) return null;
        // Foto y cumpleaños (opcionales): si la llamada no los trae, se
        // conserva lo que ya hubiera guardado de antes (p. ej. al volver a
        // reservar no se borra la foto que el cliente añadió en Configuración).
        const previous = myAccount();
        const sameEmail = previous && cleanEmail(account.email) === previous.email;
        const entry = {
            name: String(account.name || '').trim(),
            email: cleanEmail(account.email),
            lastService: String(account.lastService || account.last_service || '').trim(),
            preferredBarber: account.preferredBarber || account.preferred_barber || null,
            clientId: account.clientId || account.client_id || null,
            photoUrl: String(account.photoUrl || account.photo_url || (sameEmail ? previous.photoUrl : '') || ''),
            birthDate: String(account.birthDate || account.birth_date || (sameEmail ? previous.birthDate : '') || ''),
            savedAt: nowIso()
        };
        // La lista de cuentas del dispositivo (v78): la cuenta anterior no
        // se pierde al recordar una nueva (p. ej. dispositivos de antes de
        // la v78, donde la lista aún no existía).
        if (previous && previous.email !== entry.email) upsertAccountList(previous);
        try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(entry)); } catch (_) { /* almacenamiento bloqueado */ }
        upsertAccountList(entry);
        return entry;
    }

    function myAccount() {
        try {
            const parsed = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
            if (!parsed || !isValidEmail(parsed.email || '')) return null;
            return {
                name: String(parsed.name || ''),
                email: cleanEmail(parsed.email),
                lastService: String(parsed.lastService || ''),
                preferredBarber: parsed.preferredBarber || null,
                clientId: parsed.clientId || null,
                photoUrl: String(parsed.photoUrl || ''),
                birthDate: String(parsed.birthDate || ''),
                savedAt: parsed.savedAt || null
            };
        } catch (_) {
            return null;
        }
    }

    // Sugerencia local: solo si el correo escrito coincide EXACTO con el de la
    // cuenta recordada en este dispositivo (sin coincidencia no se sugiere
    // nada, igual que la RPC find_client_account en el servidor).
    function accountSuggestion(email) {
        const account = myAccount();
        if (!account) return null;
        if (cleanEmail(email || '') !== account.email) return null;
        return account;
    }

    // ---------------------------------------------------------------------
    // VARIAS CUENTAS EN ESTE DISPOSITIVO (v78, cambio 4 de Ángel): además
    // de la cuenta activa (gs_my_account) se conserva la LISTA de cuentas
    // con las que la persona ha reservado desde este dispositivo
    // (gs_my_accounts, una por correo — igual que el servidor). La lista
    // alimenta el selector «¿Con cuál cuenta quieres entrar?» del perfil y
    // permite conservar la cuenta anterior cuando, al reservar con otro
    // nombre u otro correo, el cliente escoge «agregar otra cuenta».
    // ---------------------------------------------------------------------
    const ACCOUNTS_KEY = 'gs_my_accounts';

    function normalizeAccountEntry(raw) {
        if (!raw || !isValidEmail(raw.email || '')) return null;
        return {
            name: String(raw.name || ''),
            email: cleanEmail(raw.email),
            lastService: String(raw.lastService || raw.last_service || ''),
            preferredBarber: raw.preferredBarber || raw.preferred_barber || null,
            clientId: raw.clientId || raw.client_id || null,
            photoUrl: String(raw.photoUrl || raw.photo_url || ''),
            birthDate: String(raw.birthDate || raw.birth_date || ''),
            savedAt: raw.savedAt || null
        };
    }

    function readAccountsList() {
        try {
            const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
            if (!Array.isArray(parsed)) return [];
            const seen = new Set();
            const list = [];
            parsed.forEach(item => {
                const entry = normalizeAccountEntry(item);
                if (entry && !seen.has(entry.email)) { seen.add(entry.email); list.push(entry); }
            });
            return list;
        } catch (_) {
            return [];
        }
    }

    function writeAccountsList(list) {
        try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch (_) { /* almacenamiento bloqueado */ }
    }

    function upsertAccountList(entry) {
        if (!entry || !entry.email) return;
        const list = readAccountsList().filter(item => item.email !== entry.email);
        list.push(entry);
        writeAccountsList(list);
    }

    // La lista de cuentas de este dispositivo. Si la lista aún no existe
    // (dispositivo de antes de la v78), nace de la cuenta activa guardada.
    function myAccounts() {
        const list = readAccountsList();
        const active = myAccount();
        if (active && !list.some(item => item.email === active.email)) {
            list.unshift(active);
            writeAccountsList(list);
        }
        return list;
    }

    // Cambia la cuenta activa a otra de la lista (selector del perfil).
    function setActiveAccount(email) {
        const target = cleanEmail(email || '');
        const entry = myAccounts().find(item => item.email === target);
        if (!entry) return null;
        try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(entry)); } catch (_) { /* almacenamiento bloqueado */ }
        return entry;
    }

    // Quita una cuenta de este dispositivo (la elección «eliminar» del
    // aviso al reservar). Si era la activa y quedan otras, la primera de
    // la lista pasa a ser la activa; si no queda ninguna, el dispositivo
    // se queda sin cuenta activa. El borrado en el servidor es suave y lo
    // pide el widget por su vía (GabyCloud.deleteMyClientAccount).
    function removeAccount(email) {
        const target = cleanEmail(email || '');
        const list = readAccountsList().filter(item => item.email !== target);
        writeAccountsList(list);
        const active = myAccount();
        if (active && active.email === target) {
            if (list.length) {
                try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(list[0])); } catch (_) { /* almacenamiento bloqueado */ }
            } else {
                try { localStorage.removeItem(ACCOUNT_KEY); } catch (_) { /* almacenamiento bloqueado */ }
            }
        }
        return list;
    }

    function hoursUntil(appointment) {
        const start = parseLocal(appointment.dateTime);
        return start ? (start.getTime() - Date.now()) / 3600000 : 0;
    }

    // Cancelacion hecha por el personal (el cliente llama o escribe a la barberia).
    function cancelAppointment(state, code, { by, actor, reason }) {
        const appointment = state.appointments.find(item => item.code === code);
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        if (!ACTIVE.includes(appointment.status)) throw Object.assign(new Error('appt'), { userMessage: 'Esta cita ya no está activa.' });
        appointment.status = 'CANCELADA';
        appointment.canceledBy = by;
        appointment.canceledAt = nowIso();
        appointment.cancelReason = reason || '';
        appointment.cancellationAlertSeenBy = [];
        appointment.lateCancellation = hoursUntil(appointment) < (Number(settings(state).booking.cancelPolicyHours) || 0);
        pushHistory(appointment, 'Cancelada', actor || by, reason ? `Motivo: ${reason}` : '');
        notify(state, { barberId: appointment.barber, type: 'cancelada', code, title: 'Cita cancelada', body: `${appointment.client} · ${describe(appointment)} (por ${by}).` });
        // Si canceló la barbería, el cliente debe enterarse (si canceló el cliente, ya lo sabe).
        if (by !== 'cliente') {
            notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'cancelada',
                title: clientText(state, 'Cita cancelada', 'Appointment cancelled'),
                body: clientText(state, `Tu cita ${describe(appointment)} con ${appointment.barberName} fue cancelada por la barbería.`, `Your appointment ${describe(appointment)} with ${appointment.barberName} was cancelled by the barbershop.`)
            });
        }
        return appointment;
    }

    // Reprogramacion hecha por el personal.
    function rescheduleAppointment(state, code, { date, time, by, actor, services, barberId }) {
        const appointment = state.appointments.find(item => item.code === code);
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        const newServices = services || findServices(appointmentServiceNames(appointment), state);
        const newBarber = barberId || appointment.barber;
        const error = validateBooking({ clientId: appointment.clientId, barberId: newBarber, services: newServices, date, time, excludeCode: code, staff: true }, state);
        if (error) throw Object.assign(new Error('slot'), { userMessage: error });
        const before = describe(appointment);
        appointment.dateTime = `${date}T${time}`;
        appointment.barber = newBarber;
        appointment.barberName = barberLabel(state, newBarber);
        appointment.services = newServices.map(s => s.name);
        appointment.service = appointment.services.join(' + ');
        appointment.unknownCut = appointment.services.some(isUnknownCut);
        appointment.duration = totalMinutes(newServices);
        appointment.price = priceLabel(newServices, appointment.drink, state);
        pushHistory(appointment, 'Reprogramada', actor || by, `Antes: ${before} · Ahora: ${describe(appointment)} con ${appointment.barberName}`);
        notify(state, { barberId: newBarber, type: 'reprogramada', code, title: 'Cita reprogramada', body: `${appointment.client}: ${before} → ${describe(appointment)}.` });
        notify(state, {
            audience: 'client', clientId: appointment.clientId, code, type: 'reprogramada',
            title: clientText(state, 'Cita reprogramada', 'Appointment rescheduled'),
            body: `${before} → ${describe(appointment)} con ${appointment.barberName}.`
        });
        return appointment;
    }

    // Cambios de estado del personal: confirmar, rechazar, completar, no-show.
    function setStatus(state, code, status, { actor, reason }) {
        const appointment = state.appointments.find(item => item.code === code);
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        const previous = appointment.status;
        if (status === 'CANCELADA') return cancelAppointment(state, code, { by: 'barbería', actor, reason });
        appointment.status = status;
        if (status === 'COMPLETADA') appointment.completedAt = nowIso();
        if (status === 'NO_SHOW') appointment.noShowAt = nowIso();
        pushHistory(appointment, statusLabel(status), actor || 'Personal', previous !== status ? `Antes: ${statusLabel(previous)}${reason ? ` · ${reason}` : ''}` : '');
        if (status === 'APROBADA' && previous !== 'APROBADA') {
            notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'aprobada',
                title: clientText(state, 'Cita confirmada', 'Appointment confirmed'),
                body: `${describe(appointment)} con ${appointment.barberName}.`
            });
        }
        if (status === 'RECHAZADA' && previous !== 'RECHAZADA') {
            notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'rechazada',
                title: clientText(state, 'Cita no aprobada', 'Appointment not approved'),
                body: clientText(state, `${describe(appointment)} con ${appointment.barberName} no pudo confirmarse. Comunícate con la barbería para buscar otro horario.`, `${describe(appointment)} with ${appointment.barberName} could not be confirmed. Contact the barbershop to find another time.`)
            });
        }
        if (status === 'PENDIENTE' && previous !== 'PENDIENTE') {
            notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'pendiente',
                title: clientText(state, 'Cita pendiente de confirmación', 'Appointment pending confirmation'),
                body: clientText(state, `${describe(appointment)} con ${appointment.barberName} está pendiente de confirmación. Te avisaremos en cuanto el barbero la confirme.`, `${describe(appointment)} with ${appointment.barberName} is pending confirmation. We will let you know as soon as the barber confirms it.`)
            });
        }
        if (status === 'COMPLETADA') {
            notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'completada',
                title: clientText(state, '¡Gracias por tu visita!', 'Thanks for your visit!'),
                body: `${describe(appointment)} con ${appointment.barberName}.`
            });
            // Reseña automática: al completar la cita se le pide la reseña una sola vez,
            // salvo que ya la haya dejado o ya se le haya pedido para esta cita.
            if (previous !== 'COMPLETADA') {
                const yaReseno = (state.reviews || []).some(r => r.appointmentCode === code);
                const yaPedida = (state.notifications || []).some(n => n.type === 'resena' && n.appointmentCode === code);
                if (!yaReseno && !yaPedida) {
                    notify(state, {
                        audience: 'client', clientId: appointment.clientId, code, type: 'resena',
                        title: clientText(state, '¿Cómo quedó tu corte?', 'How did your cut turn out?'),
                        body: clientText(state, `Tu opinión ayuda a ${appointment.barberName} y a la barbería a seguir creciendo. Deja tu reseña en la sección de Reseñas de la app: toma menos de un minuto.`, `Your opinion helps ${appointment.barberName} and the shop keep growing. Leave your review in the Reviews section of the app: it takes less than a minute.`)
                    });
                }
            }
            // Hito de cliente frecuente: 5 visitas completadas (settings.booking.frequentClientVisits).
            // La fidelidad real es esa; no existe ningún "GOAT Club".
            if (appointment.clientId) {
                const visits = clientStats(appointment.clientId, state).completed;
                const goal = Number(settings(state).booking.frequentClientVisits) || 5;
                if (visits === goal) {
                    notify(state, {
                        audience: 'client', clientId: appointment.clientId, code, type: 'fidelidad',
                        title: clientText(state, '¡Ya eres cliente frecuente!', 'You are now a frequent client!'),
                        body: clientText(state, `Completaste ${goal} visitas en GOAT Style Salón. ¡Gracias por tu confianza!`, `You completed ${goal} visits at GOAT Style Salón. Thank you for your trust!`)
                    });
                }
            }
        }
        if (status === 'NO_SHOW' && appointment.clientId) applyNoShowRules(state, appointment);
        return appointment;
    }

    function applyNoShowRules(state, appointment) {
        const clientId = appointment.clientId;
        const count = clientStats(clientId, state).noShows;
        const rules = settings(state).booking.noShowRules || {};
        const client = state.clients.find(item => item.id === clientId);
        const name = client ? client.name : 'Cliente';
        if (!rules.enabled) return;
        // v58: estas alertas iban SIN destinatario (barberId null) y por eso
        // le aparecían a TODOS los barberos, en el panel y por push. Son del
        // barbero de la cita que faltó: van dirigidas a él, con la ficha del
        // cliente enlazada.
        if (count >= rules.alertAt) {
            notify(state, { barberId: appointment.barber || null, clientId, type: 'alerta-noshow', title: 'Alerta de no-shows', body: `${name} tiene ${count} no-show(s).` });
        }
        if (count >= rules.blockAt && !activeBlock(clientId, state)) {
            state.clientBlocks.push({ id: uid('blk'), clientId, reason: `Múltiples no-shows (${count})`, at: nowIso(), by: 'Sistema (regla automática)', active: true, automatic: true });
            notify(state, { barberId: appointment.barber || null, clientId, type: 'bloqueo', title: 'Cliente bloqueado automáticamente', body: `${name} no puede reservar en línea por ${count} no-shows. Puedes desbloquearlo en Clientes.` });
        }
    }

    // Transferir un cliente a otro barbero: pasa a ser su barbero asignado y, si se pide,
    // sus citas próximas se mueven al nuevo barbero a la misma hora cuando está libre.
    // Las que chocan con otra cita del nuevo barbero se quedan como estaban (se informan).
    function transferClient(state, clientId, { toBarberId, by, moveUpcoming }) {
        const client = state.clients.find(item => item.id === clientId);
        if (!client) throw Object.assign(new Error('client'), { userMessage: 'No encontramos ese cliente.' });
        const target = state.barbers.find(item => item.id === toBarberId && item.active !== false);
        if (!target) throw Object.assign(new Error('barber'), { userMessage: 'Escoge el barbero que recibirá al cliente.' });
        const from = client.preferredBarber || '';
        if (from === toBarberId && !moveUpcoming) throw Object.assign(new Error('same'), { userMessage: `${client.name} ya está asignado a ${target.alias || target.name}.` });
        client.preferredBarber = toBarberId;
        client.lastModifiedAt = nowIso();
        const moved = [];
        const kept = [];
        if (moveUpcoming) {
            clientStats(clientId, state).upcoming.filter(item => item.barber !== toBarberId).forEach(item => {
                const appointment = state.appointments.find(a => a.code === item.code);
                const services = findServices(appointmentServiceNames(appointment), state);
                const date = String(appointment.dateTime).slice(0, 10);
                const time = String(appointment.dateTime).slice(11, 16);
                const error = services.every(service => barberOffers(target, service))
                    ? validateBooking({ clientId, barberId: toBarberId, services, date, time, excludeCode: appointment.code, staff: true }, state)
                    : `${target.alias || target.name} no ofrece ese servicio.`;
                if (error) { kept.push({ code: appointment.code, reason: error }); return; }
                rescheduleAppointment(state, appointment.code, { date, time, barberId: toBarberId, services, by: 'barbería', actor: by });
                moved.push(appointment.code);
            });
        }
        const fromLabel = from ? barberLabel(state, from) : 'sin barbero';
        notify(state, { barberId: toBarberId, type: 'transferencia', title: 'Te transfirieron un cliente', body: `${client.name} ahora es tu cliente (antes: ${fromLabel}).${moved.length ? ` Se movieron ${moved.length} cita(s) próxima(s) contigo.` : ''}` });
        state.activity = state.activity || [];
        state.activity.unshift({ id: uid('act'), type: 'client', text: `${by} transfirió a ${client.name} de ${fromLabel} a ${barberLabel(state, toBarberId)}.`, createdAt: nowIso() });
        state.clientChangeLog = state.clientChangeLog || [];
        state.clientChangeLog.unshift({ id: uid('chg'), clientId, field: 'Barbero asignado', oldValue: fromLabel, newValue: barberLabel(state, toBarberId), changedBy: by, changedAt: nowIso() });
        return { moved, kept };
    }

    // Transferencia INMEDIATA (v1, PR #15). El panel ya no la usa para citas:
    // desde la v2 (PR #17) pedir una transferencia crea una solicitud que el
    // receptor debe aceptar (requestTransfer/respondTransfer). Se conserva
    // para compatibilidad; no borrar.
    // Transferir UNA cita a otro barbero (no al cliente entero): la cita pasa a
    // la lista del barbero nuevo a la misma fecha y hora, y ambos (barbero nuevo
    // y cliente) reciben un aviso. Es idempotente: si la cita ya está con ese
    // barbero (por ejemplo, el servidor ya aplicó la transferencia y se
    // reintenta), no vuelve a moverla ni a duplicar el historial; solo crea
    // los avisos si todavía no existen para ese barbero.
    function transferAppointment(state, code, { toBarberId, by, actor }) {
        const appointment = state.appointments.find(item => item.code === code);
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        const target = state.barbers.find(item => item.id === toBarberId && item.active !== false);
        if (!target) throw Object.assign(new Error('barber'), { userMessage: 'Escoge el barbero que recibirá la cita.' });
        if (!ACTIVE.includes(appointment.status)) throw Object.assign(new Error('status'), { userMessage: 'Solo se puede transferir una cita pendiente o confirmada.' });
        const toLabel = barberLabel(state, toBarberId);
        if (appointment.barber !== toBarberId) {
            const services = findServices(appointmentServiceNames(appointment), state);
            if (!services.every(service => barberOffers(target, service))) throw Object.assign(new Error('service'), { userMessage: `${target.alias || target.name} no ofrece uno de los servicios de esta cita.` });
            const date = String(appointment.dateTime).slice(0, 10);
            const time = String(appointment.dateTime).slice(11, 16);
            const error = validateBooking({ clientId: appointment.clientId, barberId: toBarberId, services, date, time, excludeCode: code, staff: true }, state);
            if (error) throw Object.assign(new Error('slot'), { userMessage: error });
            const fromLabel = barberLabel(state, appointment.barber);
            const last = (appointment.history || [])[(appointment.history || []).length - 1];
            appointment.barber = toBarberId;
            appointment.barberName = toLabel;
            if (!last || last.action !== 'Transferida' || !String(last.detail || '').includes(`Ahora: ${toLabel}`)) {
                pushHistory(appointment, 'Transferida', actor || by, `Antes: ${fromLabel} · Ahora: ${toLabel}`);
            }
        }
        let staffNotice = (state.notifications || []).find(n => n.type === 'transferencia' && n.appointmentCode === code && n.barberId === toBarberId);
        if (!staffNotice) {
            staffNotice = notify(state, { barberId: toBarberId, type: 'transferencia', code, title: 'Te transfirieron una cita', body: `${appointment.client}: ${describe(appointment)} con ${toLabel}.` });
        }
        let clientNotice = (state.notifications || []).find(n => n.type === 'transferencia' && n.audience === 'client' && n.appointmentCode === code && String(n.body || '').includes(toLabel));
        if (!clientNotice) {
            clientNotice = notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'transferencia',
                title: clientText(state, 'Tu cita cambió de barbero', 'Your appointment changed barber'),
                body: clientText(state, `Tu cita ${describe(appointment)} ahora es con ${toLabel}. La fecha y la hora no cambian.`, `Your appointment ${describe(appointment)} is now with ${toLabel}. The date and time stay the same.`)
            });
        }
        return { appointment, staffNotice, clientNotice };
    }


    // ---------------------------------------------------------------------
    // Transferencia v2 (PR #17): solicitud con aceptación del receptor.
    // - requestTransfer: el barbero que transfiere CREA UNA SOLICITUD. La cita
    //   NO cambia de barbero; queda "Transferencia pendiente" (ver
    //   transferStatusFor) hasta que el receptor responda.
    // - respondTransfer: al ACEPTAR, la cita cambia de barbero; al RECHAZAR,
    //   todo queda como estaba. En ambos casos se avisa al barbero original
    //   y al cliente.
    // - `server`: cuando la llamada viene de la RPC (supabase-sync.js), trae
    //   { request, appointment?, notifications } ya creados en el servidor.
    //   El espejo local usa ESOS ids: si se generaran otros, el próximo pull
    //   duplicaría los avisos. Sin `server` (sin nube) se genera todo en local.
    // ---------------------------------------------------------------------
    function transferRequestsOf(state) {
        return (state || db()).transferRequests || [];
    }

    function transferRequestFromServer(row) {
        return {
            id: row.id, appointmentCode: row.appointment_code,
            fromBarber: row.from_barber_id, toBarber: row.to_barber_id,
            status: row.status, requestedBy: row.requested_by || '',
            reason: row.reason || '', createdAt: row.created_at,
            decidedAt: row.decided_at, decidedBy: row.decided_by || ''
        };
    }

    function transferNoticeFromServer(row) {
        return {
            id: row.id, audience: row.audience, barberId: row.barber_id,
            clientId: row.client_id, type: row.type, title: row.title,
            body: row.body, appointmentCode: row.appointment_code,
            readAt: row.read_at, createdAt: row.created_at
        };
    }

    function mirrorTransferNotices(state, rows) {
        state.notifications = state.notifications || [];
        const notices = (rows || []).map(transferNoticeFromServer);
        notices.forEach(n => {
            if (!state.notifications.some(item => item.id === n.id)) state.notifications.unshift(n);
        });
        return notices;
    }

    function pendingTransferRequest(state, code) {
        return transferRequestsOf(state).find(r => r.appointmentCode === code && r.status === 'pendiente') || null;
    }

    function acceptedTransferRequest(state, code) {
        return transferRequestsOf(state).find(r => r.appointmentCode === code && r.status === 'aceptada') || null;
    }

    // Estado de transferencia de una cita, DERIVADO de transferRequests (sin
    // columna en appointments: una sola fuente de verdad).
    // 'pendiente' = hay solicitud sin responder; 'transferida' = hay una
    // aceptada; null = nunca se pidió (o solo hay rechazadas).
    function transferStatusFor(state, code) {
        if (pendingTransferRequest(state, code)) return 'pendiente';
        if (acceptedTransferRequest(state, code)) return 'transferida';
        return null;
    }

    function incomingTransferRequests(state, barberId) {
        return transferRequestsOf(state)
            .filter(r => r.toBarber === barberId && r.status === 'pendiente')
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    }

    function outgoingTransferRequests(state, barberId) {
        return transferRequestsOf(state)
            .filter(r => r.fromBarber === barberId && r.status === 'pendiente')
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    }

    function requestTransfer(state, code, { toBarberId, reason, by, server } = {}) {
        const appointment = state.appointments.find(item => item.code === code);
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        const target = state.barbers.find(item => item.id === toBarberId && item.active !== false);
        if (!target) throw Object.assign(new Error('barber'), { userMessage: 'Escoge el barbero que recibirá la cita.' });
        if (server && server.request) {
            const request = transferRequestFromServer(server.request);
            state.transferRequests = state.transferRequests || [];
            if (!state.transferRequests.some(r => r.id === request.id)) state.transferRequests.unshift(request);
            const notifications = mirrorTransferNotices(state, server.notifications);
            return { request, staffNotice: notifications.find(n => n.audience === 'staff') || null, notifications };
        }
        if (!ACTIVE.includes(appointment.status)) throw Object.assign(new Error('status'), { userMessage: 'Solo se puede transferir una cita pendiente o confirmada.' });
        if (appointment.barber === toBarberId) throw Object.assign(new Error('same'), { userMessage: 'Esa cita ya es de ese barbero.' });
        if (pendingTransferRequest(state, code)) throw Object.assign(new Error('dup'), { userMessage: 'Ya hay una solicitud de transferencia pendiente para esta cita.' });
        const services = findServices(appointmentServiceNames(appointment), state);
        if (!services.every(service => barberOffers(target, service))) throw Object.assign(new Error('service'), { userMessage: `${target.alias || target.name} no ofrece uno de los servicios de esta cita.` });
        const date = String(appointment.dateTime).slice(0, 10);
        const time = String(appointment.dateTime).slice(11, 16);
        const error = validateBooking({ clientId: appointment.clientId, barberId: toBarberId, services, date, time, excludeCode: code, staff: true }, state);
        if (error) throw Object.assign(new Error('slot'), { userMessage: error });
        const request = {
            id: uid('trf'), appointmentCode: code, fromBarber: appointment.barber, toBarber: toBarberId,
            status: 'pendiente', requestedBy: by || '', reason: String(reason || '').trim().slice(0, 300),
            createdAt: nowIso(), decidedAt: null, decidedBy: ''
        };
        state.transferRequests = state.transferRequests || [];
        state.transferRequests.unshift(request);
        const staffNotice = notify(state, {
            barberId: toBarberId, type: 'transferencia-solicitud', code,
            title: 'Solicitud de transferencia',
            body: `${appointment.client}: ${describe(appointment)} — te la quiere pasar ${barberLabel(state, appointment.barber)}.${request.reason ? ` Motivo: ${request.reason}` : ''} Acéptala o recházala en Transferencias.`
        });
        return { request, staffNotice, notifications: [staffNotice] };
    }

    function respondTransfer(state, requestId, { accept, by, server } = {}) {
        state.transferRequests = state.transferRequests || [];
        const request = state.transferRequests.find(r => r.id === requestId);
        if (!request) throw Object.assign(new Error('request'), { userMessage: 'No encontramos esa solicitud.' });
        const appointment = state.appointments.find(item => item.code === request.appointmentCode);
        if (server && server.request) {
            const updated = transferRequestFromServer(server.request);
            Object.assign(request, updated);
            if (server.appointment && appointment) {
                appointment.barber = server.appointment.barber_id;
                appointment.barberName = server.appointment.barber_name;
                // La RPC marca APROBADA la cita pendiente al aceptar la
                // transferencia: el espejo local copia también el estado.
                if (server.appointment.status) appointment.status = server.appointment.status;
                if (Array.isArray(server.appointment.history)) appointment.history = server.appointment.history;
            }
            const notifications = mirrorTransferNotices(state, server.notifications);
            return { request, appointment: appointment || null, notifications };
        }
        if (request.status !== 'pendiente') throw Object.assign(new Error('decided'), { userMessage: 'Esa solicitud ya fue respondida.' });
        if (!appointment) throw Object.assign(new Error('appt'), { userMessage: 'No encontramos esa cita.' });
        if (!ACTIVE.includes(appointment.status)) throw Object.assign(new Error('status'), { userMessage: 'Esa cita ya no está activa.' });
        const code = request.appointmentCode;
        const fromLabel = barberLabel(state, request.fromBarber);
        const toLabel = barberLabel(state, request.toBarber);
        const notices = [];
        if (accept) {
            const target = state.barbers.find(item => item.id === request.toBarber && item.active !== false);
            if (!target) throw Object.assign(new Error('barber'), { userMessage: 'Escoge el barbero que recibirá la cita.' });
            const services = findServices(appointmentServiceNames(appointment), state);
            if (!services.every(service => barberOffers(target, service))) throw Object.assign(new Error('service'), { userMessage: `${target.alias || target.name} no ofrece uno de los servicios de esta cita.` });
            const date = String(appointment.dateTime).slice(0, 10);
            const time = String(appointment.dateTime).slice(11, 16);
            const error = validateBooking({ clientId: appointment.clientId, barberId: request.toBarber, services, date, time, excludeCode: code, staff: true }, state);
            if (error) throw Object.assign(new Error('slot'), { userMessage: error });
            appointment.barber = request.toBarber;
            appointment.barberName = toLabel;
            pushHistory(appointment, 'Transferida', by, `Antes: ${fromLabel} · Ahora: ${toLabel} (solicitud aceptada)`);
            // Aceptar la transferencia ES aceptar la cita: si estaba
            // PENDIENTE queda APROBADA y ningún cambio posterior (hora,
            // servicio, notas) la devuelve a pendiente; el barbero no
            // tiene que aprobarla una segunda vez.
            if (appointment.status === 'PENDIENTE') {
                appointment.status = 'APROBADA';
                pushHistory(appointment, 'Aprobada', by, 'Se aprobó al aceptar la transferencia.');
            }
            request.status = 'aceptada';
            request.decidedAt = nowIso();
            request.decidedBy = by || '';
            notices.push(notify(state, {
                barberId: request.fromBarber, type: 'transferencia-aceptada', code,
                title: 'Transferencia aceptada',
                body: `${toLabel} aceptó tu cita ${code} (${appointment.client}, ${describe(appointment)}). Ya está en su lista.`
            }));
            notices.push(notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'transferencia',
                title: clientText(state, 'Tu cita cambió de barbero', 'Your appointment changed barber'),
                body: clientText(state, `Tu cita ${describe(appointment)} ahora es con ${toLabel}. La fecha y la hora no cambian.`, `Your appointment ${describe(appointment)} is now with ${toLabel}. The date and time stay the same.`)
            }));
        } else {
            request.status = 'rechazada';
            request.decidedAt = nowIso();
            request.decidedBy = by || '';
            notices.push(notify(state, {
                barberId: request.fromBarber, type: 'transferencia-rechazada', code,
                title: 'Transferencia rechazada',
                body: `${toLabel} rechazó recibir tu cita ${code} (${appointment.client}, ${describe(appointment)}). Sigue contigo a la misma hora.`
            }));
            notices.push(notify(state, {
                audience: 'client', clientId: appointment.clientId, code, type: 'transferencia',
                title: clientText(state, 'Tu cita sigue con el mismo barbero', 'Your appointment stays with the same barber'),
                body: clientText(state, `La transferencia de tu cita ${describe(appointment)} no se hizo. Sigue con ${fromLabel} a la misma fecha y hora.`, `The transfer of your appointment ${describe(appointment)} did not go through. It stays with ${fromLabel} at the same date and time.`)
            }));
        }
        return { request, appointment, notifications: notices };
    }

    function blockClient(state, clientId, { reason, by }) {
        if (!reason) throw Object.assign(new Error('reason'), { userMessage: 'Escribe el motivo del bloqueo.' });
        if (activeBlock(clientId, state)) throw Object.assign(new Error('dup'), { userMessage: 'El cliente ya está bloqueado.' });
        state.clientBlocks.push({ id: uid('blk'), clientId, reason, at: nowIso(), by, active: true });
    }

    function unblockClient(state, clientId, { by }) {
        const block = activeBlock(clientId, state);
        if (!block) return;
        block.active = false;
        block.removedAt = nowIso();
        block.removedBy = by;
    }

    // ---------------------------------------------------------------------
    // Resenas: cualquier visitante escribe su nombre, el servicio y su opinion.
    // Quedan pendientes hasta que la barberia las publique desde el panel.
    // ---------------------------------------------------------------------
    function addPublicReview(state, { name, service, barberId, rating, text, clientPhoto = '', publish }) {
        const clientName = cleanName(name);
        if (clientName.length < 2) throw Object.assign(new Error('name'), { userMessage: 'Escribe tu nombre completo.' });
        const serviceName = String(service || '').trim();
        if (!serviceName) throw Object.assign(new Error('service'), { userMessage: 'Escoge el servicio que te hiciste.' });
        const barber = state.barbers.find(item => item.id === barberId);
        if (!barber) throw Object.assign(new Error('barber'), { userMessage: 'Escoge tu barbero.' });
        const value = Number(rating);
        if (!Number.isInteger(value) || value < 1 || value > 5) throw Object.assign(new Error('rating'), { userMessage: 'Escoge de 1 a 5 estrellas.' });
        if (typeof publish !== 'boolean') throw Object.assign(new Error('consent'), { userMessage: 'Indica si permites que publiquemos tu reseña en la página.' });
        const comment = String(text || '').trim();
        if (comment.length > 600) throw Object.assign(new Error('text'), { userMessage: 'El comentario debe tener como máximo 600 caracteres.' });
        if (clientPhoto && (clientPhoto.length > 24000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(clientPhoto))) {
            throw Object.assign(new Error('photo'), { userMessage: 'No se pudo guardar la foto de la reseña.' });
        }
        const review = {
            id: uid('review'), clientName, clientPhoto,
            barberId: barber.id, barber: barberLabel(state, barber.id),
            service: serviceName, rating: value, text: comment, publishConsent: publish,
            status: 'PENDIENTE', createdAt: nowIso()
        };
        state.reviews.unshift(review);
        notify(state, { barberId: barber.id, type: 'resena', title: 'Nueva reseña por revisar', body: `${clientName} dio ${value} estrella(s) a ${serviceName}.${publish ? ' Publícala desde Reseñas.' : ' No autorizó publicarla en la página.'}` });
        return review;
    }

    // Servicio que se muestra en una resena publica: se omite si el cliente no sabia el nombre del recorte.
    // v91: el nombre se pinta en el idioma activo, casando el texto guardado con el catálogo.
    function reviewServiceLabel(review) {
        const names = String(review.service || '').split(' + ').map(n => n.trim()).filter(n => n && !isUnknownCut(n));
        return displayServiceNames(names.join(' + '));
    }

    // Resenas anteriores al permiso de publicacion: se dejaron con el formulario viejo (sin cita ni permiso)
    // y la barberia ya las habia aprobado, asi que se siguen mostrando como antes.
    function isLegacyReview(review) {
        return (review.publishConsent === undefined || review.publishConsent === null) && !review.appointmentCode;
    }

    // Resenas visibles en la pagina publica: aprobadas y con permiso del cliente (o anteriores ya aprobadas).
    function setReviewStatus(review, status) {
        const wasPublic = publicReviews({ reviews: [review] }).length > 0;
        review.status = status;
        if (!wasPublic && publicReviews({ reviews: [review] }).length) {
            review.publishedAt ||= nowIso();
        }
    }

    function publicReviews(state) {
        return (state || db()).reviews.filter(review => review.status === 'APROBADA' && (review.publishConsent === true || isLegacyReview(review)));
    }

    // Barbero de una resena: las anteriores guardaban el id ("gabriel") en vez del nombre.
    function reviewBarber(review, state) {
        const s = state || db();
        const barber = s.barbers.find(item => item.id === review.barberId || item.id === review.barber) ||
            s.barbers.find(item => barberLabel(s, item.id) === review.barber);
        return barber || null;
    }

    function barberRating(barberId, state) {
        const s = state || db();
        const barber = s.barbers.find(item => item.id === barberId);
        const label = barber ? barberLabel(s, barberId) : '';
        const list = publicReviews(s).filter(review => review.barberId === barberId || review.barber === barberId || (label && review.barber === label));
        const avg = list.length ? list.reduce((sum, review) => sum + Number(review.rating || 0), 0) / list.length : 0;
        return { count: list.length, avg, list };
    }

    // ---------------------------------------------------------------------
    // Estadisticas (datos reales del sistema; sin pagos en linea)
    // ---------------------------------------------------------------------
    function priceNumber(appointment, state) {
        // Precio foto (Fase 1, migración 20261220110000): si la cita trae la
        // foto del total tomada al reservar (price_total del servidor), los
        // reportes leen ESA cifra: cambiar un precio del catálogo ya no
        // mueve los ingresos de las citas viejas. Solo las citas anteriores
        // a la migración (foto en blanco) caen al cálculo con precios
        // actuales, como siempre.
        if (appointment && appointment.priceTotal !== null && appointment.priceTotal !== undefined && appointment.priceTotal !== '') {
            const snapshot = Number(appointment.priceTotal);
            if (!Number.isNaN(snapshot)) return snapshot;
        }
        const services = findServices(appointmentServiceNames(appointment), state);
        return services.reduce((sum, service) => {
            const match = String(service.price || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
            return sum + (match ? Number(match[1]) : 0);
        }, 0);
    }

    function stats(state, { barberId, from, to } = {}) {
        const s = state || db();
        const list = s.appointments.filter(item => !item.deletedAt && (!barberId || item.barber === barberId) && item.dateTime &&
            (!from || String(item.dateTime).slice(0, 10) >= from) && (!to || String(item.dateTime).slice(0, 10) <= to));
        const byStatus = status => list.filter(item => item.status === status).length;
        const count = (keyFn, items) => {
            const out = {};
            (items || list).forEach(item => { [].concat(keyFn(item)).filter(Boolean).forEach(key => { out[key] = (out[key] || 0) + 1; }); });
            return Object.entries(out).sort((a, b) => b[1] - a[1]);
        };
        const valid = list.filter(item => item.status !== 'CANCELADA' && item.status !== 'RECHAZADA');
        const clientFirst = {};
        s.appointments.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).forEach(item => {
            if (item.clientId && !clientFirst[item.clientId]) clientFirst[item.clientId] = String(item.dateTime).slice(0, 10);
        });
        const clientsInRange = [...new Set(list.map(item => item.clientId).filter(Boolean))];
        return {
            total: list.length,
            confirmed: byStatus('APROBADA'),
            pending: byStatus('PENDIENTE'),
            completed: byStatus('COMPLETADA'),
            cancelled: byStatus('CANCELADA'),
            noShows: byStatus('NO_SHOW'),
            byDay: count(item => String(item.dateTime).slice(0, 10), valid).sort((a, b) => a[0].localeCompare(b[0])),
            byWeekday: count(item => DAY_NAMES[parseLocal(item.dateTime).getDay()], valid),
            byHour: count(item => formatTime(`${String(item.dateTime).slice(11, 13)}:00`), valid),
            services: count(item => appointmentServiceNames(item), valid),
            barbers: count(item => barberLabel(s, item.barber), valid),
            newClients: clientsInRange.filter(id => (!from || clientFirst[id] >= from) && (!to || clientFirst[id] <= to)).length,
            returningClients: clientsInRange.filter(id => clientStats(id, s).completed > 1).length,
            estimatedIncome: list.filter(item => item.status === 'COMPLETADA').reduce((sum, item) => sum + priceNumber(item, s), 0)
        };
    }

    // ---------------------------------------------------------------------
    // v104 — Cifras GLOBALES de completadas (pedido del dueño, 2026-12-24):
    // el panel mostraba en cada barbero una cifra distinta porque cada uno
    // contaba desde SU estado local y SU alcance. Estas dos funciones puras
    // reciben las filas COMPLETADA ya leídas de la base compartida
    // (GabyCloud.shopCompletedStats) y calculan lo mismo para todos:
    //   · completedOn(rows, key): cuántas completadas hay ese día (toda la
    //     barbería).
    //   · topCompletedBarber(rows, barbers, fromKey, toKey): el barbero con
    //     más COMPLETADAS en la ventana [fromKey, toKey] (fechas locales).
    //     DESEMPATE determinista (siempre el mismo ganador, en cualquier
    //     panel y cualquier día en que se consulte):
    //       1) mayor número de completadas;
    //       2) la completada MÁS RECIENTE dentro de la ventana gana
    //          (quien completó por última vez, más arriba);
    //       3) nombre visible del barbero, orden alfabético (es);
    //       4) id del barbero, orden alfabético (último recurso estable).
    //     Devuelve null si nadie tiene completadas en la ventana.
    // ---------------------------------------------------------------------
    const diaDeFila = r => String((r && r.dateTime) || '').slice(0, 10);
    function completedOn(rows, key) {
        return (rows || []).filter(r => r && r.status === 'COMPLETADA' && !r.deletedAt && diaDeFila(r) === key).length;
    }

    function topCompletedBarber(rows, barbers, fromKey, toKey) {
        const byId = {};
        (rows || []).forEach(r => {
            if (!r || r.status !== 'COMPLETADA' || r.deletedAt || !r.barber) return;
            const key = diaDeFila(r);
            if (key < fromKey || key > toKey) return;
            const slot = byId[r.barber] || (byId[r.barber] = { barberId: r.barber, count: 0, last: '' });
            slot.count += 1;
            if (String(r.dateTime || '') > slot.last) slot.last = String(r.dateTime || '');
        });
        const nameOf = id => {
            const b = (barbers || []).find(x => x.id === id);
            return b ? b.name : id;
        };
        const list = Object.values(byId);
        list.sort((a, b) =>
            (b.count - a.count) ||
            (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) ||
            nameOf(a.barberId).localeCompare(nameOf(b.barberId), 'es') ||
            String(a.barberId).localeCompare(String(b.barberId)));
        if (!list.length) return null;
        const top = list[0];
        return { barberId: top.barberId, name: nameOf(top.barberId), count: top.count, last: top.last };
    }

    window.GabyBooking = {
        ACTIVE, STATUS_LABELS, DAY_NAMES, BLOCKED_MESSAGE, SHOP_HOURS, CLOSED_MESSAGE, isShopOpen, shopHoursFor, shopHoursSummary, UNKNOWN_CUT, isUnknownCut, unknownCutService,
        toMin, fromMin, dateKey, parseKey, parseLocal, addDays,
        formatTime, formatDate, formatDuration, relativeDay, statusLabel,
        serviceMinutes, totalMinutes, priceLabel, findServices, serviceDisplayName, displayServiceNames, appointmentServiceNames, appointmentDuration,
        barberOffers, barbersForServices, weeklySchedule, scheduleSummary, blocksFor, dayWindow, daySchedule,
        getSlots, durationGrid, intervalFree, nextAvailable, availableDates,
        clientAppointments, clientStats, noShowLevel, activeBlock, blockClient, unblockClient, transferClient, transferAppointment,
        requestTransfer, respondTransfer, pendingTransferRequest, acceptedTransferRequest, transferStatusFor, incomingTransferRequests, outgoingTransferRequests,
        validateBooking, createAppointment, cancelAppointment, rescheduleAppointment, setStatus, hoursUntil, matchClientByName, lookupByCode,
        rememberMyAppointment, forgetMyAppointment, myUpcomingAppointments, myActiveAppointments, myAppointmentsHistory, refreshMyAppointments,
        rememberMyAccount, myAccount, accountSuggestion, myAccounts, setActiveAccount, removeAccount,
        addPublicReview, setReviewStatus, publicReviews, isLegacyReview, reviewBarber, barberRating, reviewServiceLabel,
        stats, completedOn, topCompletedBarber, notify, describe, barberLabel, googleCalendarUrl,
        isValidEmail, cleanEmail, barberWantsBookingNotice, clientWantsNotice, barberPref, clientPref,
        DRINKS, isKidsService, drinkApplies, cleanDrink, drinkLabel, drinkIcon, drinkPrice, isAlcoholDrink, ageFromBirthDate, isMinorBirthDate
    };
})();
