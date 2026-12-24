(function () {
    // =========================================================================
    // GabyCloud: puente entre los datos locales (shared-data.js) y Supabase.
    // - Si supabase-config.js esta vacio: no hace nada (GabyCloud.enabled = false).
    // - Si esta configurado:
    //     * al abrir una página descarga lo que el usuario puede ver (RLS decide) y lo pone en el estado local;
    //     * cada cambio guardado con GabyData.updateState/commit se compara con el estado anterior
    //       y se envia a Supabase (upsert de lo nuevo/cambiado, delete de lo borrado);
    //     * el inicio y cierre de sesión del personal pasan por Supabase Auth
    //       (las contraseñas nunca se guardan en el navegador);
    //     * los clientes no inician sesión: al reservar se les crea una cuenta
    //       automática sin contraseña (client_accounts, migración 20261209).
    // =========================================================================
    const config = window.GABY_SUPABASE || {};
    const enabled = Boolean(config.url && config.anonKey);
    const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';

    let clientPromise = null;
    let applyingRemote = false;

    // ---------------------------------------------------------------------
    // v106 (2026-12-24): almacenamiento de Auth que NUNCA tumba el login.
    // CAUSA PROBADA (24 Dec, iPhone del dueño): con la cuota de
    // localStorage llena, el setItem con el que supabase-js guarda el
    // token de sesión dentro de signInWithPassword lanzaba
    // QuotaExceededError y el login moría ANTES del pull, con el mensaje
    // genérico «No se pudo iniciar sesión.» — la v105 protegió
    // saveState(), pero este guardado es de la librería y quedaba fuera.
    // Este adaptador se le pasa a createClient como auth.storage:
    //   - setItem: intenta localStorage; si falla, ejecuta la purga de
    //     claves prescindibles de shared-data.js y reintenta; si aun así
    //     no cabe, el valor vive en un mapa EN MEMORIA (la sesión dura
    //     mientras la app esté abierta). NUNCA lanza.
    //   - getItem: el mapa en memoria manda si la clave cayó ahí; si
    //     no, localStorage.
    //   - removeItem: borra de ambos sitios.
    // ---------------------------------------------------------------------
    const authMemoryStore = new Map();
    const resilientAuthStorage = {
        getItem(key) {
            if (authMemoryStore.has(key)) return authMemoryStore.get(key);
            try { return localStorage.getItem(key); } catch (_) { return null; }
        },
        setItem(key, value) {
            try {
                localStorage.setItem(key, value);
                authMemoryStore.delete(key);
                return;
            } catch (firstError) { /* cuota llena u otro fallo: se purga y se reintenta */ }
            try {
                if (window.GabyData && typeof window.GabyData.pruneExpendableStorage === 'function') {
                    window.GabyData.pruneExpendableStorage();
                }
            } catch (_) { /* la purga tampoco puede tumbar el guardado */ }
            try {
                localStorage.setItem(key, value);
                authMemoryStore.delete(key);
                return;
            } catch (secondError) { /* sigue sin caber: la sesión vive en memoria */ }
            authMemoryStore.set(key, value);
        },
        removeItem(key) {
            authMemoryStore.delete(key);
            try { localStorage.removeItem(key); } catch (_) { /* nada que borrar */ }
        }
    };

    function loadLibrary() {
        if (window.supabase && window.supabase.createClient) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = SUPABASE_JS;
            script.onload = () => resolve();
            script.onerror = () => reject(withMessage(new Error('supabase-js'), 'No se pudo conectar con el servidor. Revisa tu conexion a internet.'));
            document.head.appendChild(script);
        });
    }

    function getClient() {
        if (!enabled) return Promise.resolve(null);
        if (!clientPromise) {
            clientPromise = loadLibrary().then(() => window.supabase.createClient(config.url, config.anonKey, {
                auth: { storage: resilientAuthStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
            }));
        }
        return clientPromise;
    }

    function withMessage(error, message) {
        error.userMessage = message;
        return error;
    }

    // Traduce errores comunes de Supabase a mensajes claros para el usuario.
    function friendly(error) {
        const raw = String((error && (error.message || error.error_description)) || error || '');
        // Anti-doble-reserva (2026-12-10): la restricción appointments_no_overlap
        // rechaza (23P01) cualquier cita que se cruce con otra activa del mismo
        // barbero. El cliente debe leer UN mensaje claro, no el error técnico;
        // commit() en shared-data.js deshace el cambio local (sin cita fantasma)
        // y muestra este userMessage.
        if ((error && error.code === '23P01') || /appointments_no_overlap|exclusion constraint/i.test(raw)) return 'Esa hora ya fue ocupada. Escoge otra hora, por favor.';
        if (/Invalid login credentials/i.test(raw)) return 'Correo o contraseña incorrectos.';
        if (/Password should be at least/i.test(raw)) return 'La contraseña es muy corta (mínimo 6 caracteres).';
        if (/row-level security|permission denied/i.test(raw)) return 'No tienes permiso para hacer este cambio.';
        if (/Failed to fetch|NetworkError/i.test(raw)) return 'No hay conexion con el servidor. Intenta de nuevo.';
        return raw || 'Ocurrio un error inesperado.';
    }

    function raise(error) {
        throw withMessage(error instanceof Error ? error : new Error(friendly(error)), friendly(error));
    }

    // -------------------------------------------------------------------------
    // Correspondencia entre colecciones locales y tablas de Supabase
    // -------------------------------------------------------------------------
    const toDate = value => (value ? new Date(value).toISOString() : null);
    const toLocalDateTime = value => {
        if (!value) return '';
        const d = new Date(value);
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    const tables = {
        barbers: {
            table: 'barbers', key: 'id', softDelete: true,
            toRow: b => ({ id: b.id, name: b.name, alias: b.alias || '', email: b.email || null, phone: b.phone || '', specialty: b.specialty || [], bio: b.bio || '', avatar_url: b.avatar || '', is_admin: Boolean(b.isAdmin), active: b.active !== false, years_experience: Number(b.yearsExperience || 0), vip_clients: Number(b.vipClients || 0), schedule: b.schedule || '', socials: b.socials || {}, certifications: b.certifications || [], before_after: b.beforeAfter || [], gallery: b.gallery || [], updated_at: new Date().toISOString() }),
            fromRow: r => ({ id: r.id, name: r.name, alias: r.alias, email: r.email, phone: r.phone, specialty: r.specialty || [], bio: r.bio, avatar: r.avatar_url, isAdmin: r.is_admin, active: r.active, yearsExperience: r.years_experience, vipClients: r.vip_clients, schedule: r.schedule, socials: r.socials || {}, certifications: r.certifications || [], beforeAfter: r.before_after || [], gallery: r.gallery || [], deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        services: {
            table: 'services', key: 'id', softDelete: true,
            toRow: s => ({ id: s.id, name: s.name, price: s.price || '', duration: s.duration || '', description: s.description || '', active: s.active !== false, requests: Number(s.requests || 0) }),
            fromRow: r => ({ id: r.id, name: r.name, price: r.price, duration: r.duration, description: r.description, active: r.active, requests: r.requests, deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        products: {
            table: 'products', key: 'id', softDelete: true,
            toRow: p => ({ id: p.id, barber_id: p.barberId, name: p.name, description: p.desc || '', price: p.price || '', stock: Number(p.stock || 0), sold: Number(p.sold || 0), image_url: p.image || '', active: p.active !== false }),
            fromRow: r => ({ id: r.id, barberId: r.barber_id, name: r.name, desc: r.description, price: r.price, stock: r.stock, sold: r.sold, image: r.image_url, active: r.active, deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        gallery: {
            table: 'gallery', key: 'id',
            toRow: g => ({ id: g.id, title: g.title || '', barber_id: g.barber || null, image_url: g.image }),
            fromRow: r => ({ id: r.id, title: r.title, barber: r.barber_id, image: r.image_url })
        },
        news: {
            table: 'news', key: 'id',
            toRow: n => ({ id: n.id, author_id: n.authorId || null, author_name: n.authorName || '', role: n.role || '', title: n.title, body: n.body || '', image_url: n.image || '', likes: Number(n.likes || 0), comments: Number(n.comments || 0), created_at: toDate(n.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, authorId: r.author_id, authorName: r.author_name, role: r.role, title: r.title, body: r.body, image: r.image_url, likes: r.likes, comments: r.comments, createdAt: r.created_at })
        },
        providers: {
            table: 'providers', key: 'id', staffOnly: true,
            toRow: p => ({ id: p.id, name: p.name, category: p.category || '', contact: p.contact || '', phone: p.phone || '', status: p.status || 'Activo' }),
            fromRow: r => ({ id: r.id, name: r.name, category: r.category, contact: r.contact, phone: r.phone, status: r.status })
        },
        clients: {
            // Fichas de clientes que maneja el personal (la cuenta automática
            // del cliente vive en client_accounts, no en esta tabla).
            // Sin sesión del personal, el visitante no intenta subir fichas por sync
            // (la política clients_staff_insert exige is_staff()): si la ficha de una
            // reserva en línea entrara en el push, toda la inserción fallaría por RLS
            // y la confirmación mostraría "No tienes permiso para hacer este cambio".
            // La ficha se registra después por RPC (registerClientForAppointment).
            // staffRole se lee en tiempo de llamada (diff/push), no en la definición,
            // así que no hay problema de TDZ aunque se declare después del mapa.
            table: 'clients', key: 'id', staffOnly: true, softDelete: true,
            filter: () => Boolean(staffRole),
            toRow: c => ({ id: c.id, name: c.name, email: c.email || '', phone: c.phone || '', birth_date: c.birthDate || null, haircut: c.haircut || '', beard: c.beard || '', preferred_barber: c.preferredBarber || null, photo_url: c.photo || '', consent: c.consent || null, marketing_consent: c.marketingConsent || null, registered_at: toDate(c.registeredAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, name: r.name, email: r.email, phone: r.phone, birthDate: r.birth_date || '', haircut: r.haircut, beard: r.beard, preferredBarber: r.preferred_barber, photo: r.photo_url, consent: r.consent, marketingConsent: r.marketing_consent, registeredAt: r.registered_at, deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        appointments: {
            // softDelete (Fase 1, migración 20261220110000): una cita jamás se
            // borra de verdad por sync; va a la Papelera por la RPC v2.
            // price_total / service_prices SOLO se leen (fromRow): la foto del
            // precio la escribe el trigger del servidor al crear la cita y
            // toRow NUNCA los devuelve, para no pisar la foto con datos viejos.
            // deleted_* tampoco viaja en toRow: la papelera se mueve solo por
            // las RPC (soft_delete_record_v2 / restore_record_v2).
            table: 'appointments', key: 'code', softDelete: true,
            toRow: a => ({ code: a.code, client_id: a.clientId || null, client_name: a.client || '', client_email: a.clientEmail || '', service: a.service, price: a.price || '', barber_id: a.barber || null, status: a.status || 'PENDIENTE', date_time: toDate(a.dateTime), vip_details: a.vipDetails || null, policy_acceptance: a.policyAcceptance || null, canceled_by_client: Boolean(a.canceledByClient), canceled_at: toDate(a.canceledAt), cancellation_alert_seen_by: a.cancellationAlertSeenBy || [], created_at: toDate(a.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ code: r.code, clientId: r.client_id, client: r.client_name, clientEmail: r.client_email, service: r.service, price: r.price, priceTotal: r.price_total ?? null, servicePrices: r.service_prices ?? null, barber: r.barber_id, status: r.status, dateTime: toLocalDateTime(r.date_time), vipDetails: r.vip_details, policyAcceptance: r.policy_acceptance, canceledByClient: r.canceled_by_client, canceledAt: r.canceled_at, cancellationAlertSeenBy: r.cancellation_alert_seen_by || [], createdAt: r.created_at, deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        reviews: {
            table: 'reviews', key: 'id',
            toRow: r => ({ id: r.id, client_id: r.clientId || null, client_name: r.clientName || 'Cliente', barber: r.barber || '', barber_id: r.barberId || null, appointment_code: r.appointmentCode || null, service: r.service || '', service_date: r.serviceDate || null, publish_consent: typeof r.publishConsent === 'boolean' ? r.publishConsent : null, hidden_reason: r.hiddenReason || '', hidden_by: r.hiddenBy || '', hidden_at: toDate(r.hiddenAt), rating: Number(r.rating), text: r.text || '', status: r.status || 'APROBADA', created_at: toDate(r.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, clientId: r.client_id, clientName: r.client_name, barber: r.barber, barberId: r.barber_id, appointmentCode: r.appointment_code, service: r.service, serviceDate: r.service_date, publishConsent: r.publish_consent, hiddenReason: r.hidden_reason, hiddenBy: r.hidden_by, hiddenAt: r.hidden_at, rating: r.rating, text: r.text, status: r.status, createdAt: r.created_at, publishedAt: r.published_at ?? null })
        },
        activity: {
            table: 'activity_log', key: 'id', staffOnly: true, noDelete: true,
            toRow: a => ({ id: a.id, type: a.type || '', text: a.text || '', created_at: toDate(a.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, type: r.type, text: r.text, createdAt: r.created_at })
        },
        barberApplications: {
            table: 'barber_applications', key: 'id', staffOnly: true, noDelete: true,
            toRow: a => ({ id: a.id, data: a, created_at: toDate(a.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ ...(r.data || {}), id: r.id })
        },
        memos: {
            table: 'memos', key: 'id', staffOnly: true, softDelete: true,
            toRow: m => ({ id: m.id, client_id: m.clientId || null, data: m, created_at: toDate(m.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ ...(r.data || {}), id: r.id, deletedAt: r.deleted_at || null, deletedBy: r.deleted_by || null, deletedReason: r.deleted_reason || null })
        },
        payments: {
            table: 'payments', key: 'id', staffOnly: true,
            toRow: p => ({ id: p.id, client_id: p.clientId || null, data: p, created_at: toDate(p.paidAt || p.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ ...(r.data || {}), id: r.id })
        },
        discounts: {
            table: 'discounts', key: 'id', staffOnly: true,
            toRow: d => ({ id: d.id, client_id: d.clientId || null, data: d, created_at: toDate(d.appliedAt || d.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ ...(r.data || {}), id: r.id })
        },
        notifications: {
            // Avisos del centro de notificaciones. El personal los ve todos por sync;
            // el cliente solo los suyos, por código de cita, con myNotifications() (RPC).
            // Sin sesión del personal, el visitante solo puede insertar avisos de cliente
            // (la política notifications_staff_insert exige is_staff()): si el aviso del
            // personal entrara en el push, toda la inserción fallaría por RLS y la reserva
            // no mostraría la confirmación. El aviso del personal se queda solo en local.
            // El aviso del cliente lleva el client_id de la ficha local ('cl-...'),
            // que no existe en el servidor: la FK de notifications.client_id lo
            // rechazaría y la inserción del aviso fallaría. Sin sesión del personal
            // se envía null (el aviso llega al cliente por su código de cita, no por
            // la ficha; igual que el trigger de citas en línea pone client_id a null
            // cuando el nombre no coincide con una única ficha). Con sesión se envía
            // el id real. staffRole se lee en tiempo de llamada (diff/push), como el
            // filtro de arriba, así que no hay problema de TDZ.
            table: 'notifications', key: 'id', staffOnly: true,
            filter: n => staffRole ? true : n.audience === 'client',
            toRow: n => ({ id: n.id, audience: n.audience || 'staff', barber_id: n.barberId || null, client_id: staffRole ? (n.clientId || null) : null, type: n.type || '', title: n.title || '', body: n.body || '', appointment_code: n.appointmentCode || null, read_at: toDate(n.readAt), created_at: toDate(n.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, audience: r.audience, barberId: r.barber_id, clientId: r.client_id, type: r.type, title: r.title, body: r.body, appointmentCode: r.appointment_code, readAt: r.read_at, createdAt: r.created_at })
        },
        pushTokens: {
            // Suscripciones push de cada dispositivo (FCM). Sin borrado por sync:
            // un token viejo se limpia en el servidor cuando FCM lo rechaza.
            table: 'push_tokens', key: 'id', staffOnly: true, noDelete: true,
            toRow: t => ({ id: t.id, endpoint: t.endpoint || '', keys_p256dh: (t.keys && t.keys.p256dh) || '', keys_auth: (t.keys && t.keys.auth) || '', appointment_codes: t.appointmentCodes || [], barber_id: t.barberId || null, user_agent: t.userAgent || '', created_at: toDate(t.createdAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, endpoint: r.endpoint, keys: { p256dh: r.keys_p256dh || '', auth: r.keys_auth || '' }, appointmentCodes: r.appointment_codes || [], barberId: r.barber_id, userAgent: r.user_agent || '', createdAt: r.created_at })
        },
        notificationPreferences: {
            // PR #17 (D): preferencias de avisos (tabla notification_preferences).
            // El personal sincroniza la suya por sync (RLS: cada barbero solo su
            // fila; el admin, todas). El cliente no la sincroniza: anon no puede
            // leer ni escribir la tabla y sus preferencias van por RPC
            // (my_notification_preferences / set_my_notification_preference).
            table: 'notification_preferences', key: 'id', staffOnly: true,
            filter: () => Boolean(staffRole),
            toRow: p => ({ id: p.id, barber_id: p.barberId || null, appointment_code: p.appointmentCode || null, booking_alerts: p.bookingAlerts !== false, reminders: p.reminders !== false, messages: p.messages !== false, created_at: toDate(p.createdAt) || new Date().toISOString(), updated_at: toDate(p.updatedAt) || new Date().toISOString() }),
            fromRow: r => ({ id: r.id, barberId: r.barber_id, appointmentCode: r.appointment_code, bookingAlerts: r.booking_alerts, reminders: r.reminders, messages: r.messages, createdAt: r.created_at, updatedAt: r.updated_at })
        }
    };

    // Campos de la plataforma de citas que el esquema anterior descartaba.
    // Se mapean explícitamente para no enviar contraseñas ni estado de sesión.
    function extendFields(collection, fields) {
        const map = tables[collection];
        const toRow = map.toRow;
        const fromRow = map.fromRow;
        map.toRow = item => {
            const row = toRow(item);
            fields.forEach(([local, remote, fallback]) => { row[remote] = item[local] ?? fallback; });
            return row;
        };
        map.fromRow = row => {
            const item = fromRow(row);
            fields.forEach(([local, remote, fallback]) => { item[local] = row[remote] ?? fallback; });
            return item;
        };
    }
    // v99: junto a la semana viaja el horario por días específicos
    // (scheduleOverrides ↔ schedule_overrides, objeto "YYYY-MM-DD" → día).
    extendFields('barbers', [['weeklySchedule', 'weekly_schedule', null], ['scheduleOverrides', 'schedule_overrides', {}]]);
    extendFields('reviews', [['clientPhoto', 'client_photo', '']]);
    extendFields('services', [['minutes', 'minutes', 40], ['category', 'category', 'Cortes'], ['image', 'image_url', ''], ['barbers', 'barber_ids', []]]);
    extendFields('clients', [['status', 'status', 'Activo'], ['address', 'address', ''], ['altPhones', 'alt_phones', []], ['lastModifiedAt', 'last_modified_at', null]]);
    extendFields('appointments', [
        ['duration', 'duration', 40], ['services', 'services', []], ['history', 'history', []],
        ['clientPhone', 'client_phone', ''], ['barberName', 'barber_name', ''], ['source', 'source', 'online'],
        ['notes', 'notes', ''], ['completedAt', 'completed_at', null], ['noShowAt', 'no_show_at', null],
        ['canceledBy', 'canceled_by', ''], ['cancelReason', 'cancel_reason', ''],
        ['lateCancellation', 'late_cancellation', false], ['reminderSentAt', 'reminder_sent_at', null],
        ['reminder1hSentAt', 'reminder_1h_sent_at', null],
        ['attendance', 'attendance', null], ['referencePhoto', 'reference_photo', ''], ['unknownCut', 'unknown_cut', false],
        ['drink', 'drink', ''], ['drinkIdPhoto', 'drink_id_url', '']
    ]);

    // Solicitudes de transferencia v2 (PR #17). NO van en `tables`: no hay
    // escritura por sync (RLS no tiene políticas de escritura; solo las RPCs
    // request_transfer/respond_transfer escriben). El panel las lee en pull()
    // y las refleja en local con los ids del servidor (ver requestTransfer
    // y respondTransfer abajo). Mapeo fila del servidor -> objeto local.
    function transferRequestFromRow(r) {
        return { id: r.id, appointmentCode: r.appointment_code, fromBarber: r.from_barber_id, toBarber: r.to_barber_id, status: r.status, requestedBy: r.requested_by || '', reason: r.reason || '', createdAt: r.created_at, decidedAt: r.decided_at, decidedBy: r.decided_by || '' };
    }

    // -------------------------------------------------------------------------
    // Descargar (pull)
    // -------------------------------------------------------------------------
    let staffRole = null; // { barber_id, is_admin } si el usuario es del personal
    // PR #18 (super admin): true cuando profiles.role = 'super_admin'. El super
    // admin nunca se bloquea por mantenimiento ni por permisos por área (eso lo
    // aplica GabySuperAdmin). Si la tabla profiles aún no existe o RLS no deja
    // leerla, queda en false y nada cambia.
    let superAdmin = false;

    // v101 (2026-12-23): el rol del personal se anuncia EN CUANTO se conoce
    // (sesión + staff_roles + profiles: UNA ronda de red), sin esperar a la
    // descarga completa de datos. requireStaff() lo usa para pintar el
    // panel desde el estado local cuando este dispositivo ya descargó hace
    // poco (ver la ventana de frescura abajo): cambiar de panel ya no
    // espera las ~3 rondas del pull() entero antes de mostrar nada. La
    // descarga sigue corriendo en segundo plano y aplica lo nuevo al
    // llegar (sin repintar si nada cambió, como dejó la v100).
    let settleStaffRoleReady = () => {};
    const staffRoleReady = new Promise(resolve => {
        let settled = false;
        settleStaffRoleReady = ok => { if (!settled) { settled = true; resolve(ok); } };
    });
    // Marca (en este dispositivo) de la última descarga COMPLETA buena.
    // v101 la usaba con una ventana de frescura de 60 s para pintar sin
    // esperar; la v103 quita la ventana (ver hasLocalDownloadedState).
    const LAST_PULL_OK_KEY = 'gs_last_pull_ok_at';
    // v103 (2026-12-23): el panel pinta desde el estado local SIEMPRE
    // que este dispositivo ya completó una descarga alguna vez — sin el
    // corte de 60 s de la v101, que era el «tarda 10 segundos en subir»
    // cada vez que el dueño volvía al panel pasados unos minutos. La
    // SEGURIDAD no cambia: requireStaff sigue validando sesión y rol
    // contra el servidor antes de dar acceso (el rol se conoce por una
    // ronda de red corta) y el refresco de fondo trae lo nuevo al
    // llegar, como siempre. Lo único que cambia es que la PINTURA no
    // espera a la descarga entera cuando ya hay datos de este negocio
    // en el dispositivo.
    function hasLocalDownloadedState() {
        try {
            if (!window.GabyData) return false;
            if (!localStorage.getItem(window.GabyData.STORAGE_KEY)) return false;
            return Number(localStorage.getItem(LAST_PULL_OK_KEY) || 0) > 0;
        } catch (_) { return false; }
    }

    async function loadStaffRole(client, userId) {
        if (!userId) return null;
        const { data } = await client.from('staff_roles').select('barber_id, is_admin, is_developer').eq('user_id', userId).maybeSingle();
        return data || null;
    }

    // -------------------------------------------------------------------------
    // v103 (2026-12-23): COORDINACIÓN PUSH/PULL con merge por registro.
    //
    // El defecto (INFORME-TOQUES-LENTOS): un refresco (auto-pull de 10 s
    // o de foco) que arrancaba ANTES de un toque pero aplicaba DESPUÉS
    // del guardado local optimista traía la foto VIEJA del servidor y la
    // aplicaba encima: la cita volvía a «Pendiente» en pantalla y el
    // dueño tenía que tocar otra vez («hay que darle varias veces»).
    // Además push() se cortaba en seco si un pull estaba aplicando
    // (`if (applyingRemote) return;`): el cambio ni siquiera subía.
    //
    // El arreglo, sin tocar qué se sube ni qué se baja — solo el ORDEN
    // de aplicación:
    //   · Cada push() anota los registros que toca en pendingWrites
    //     (colección + clave + si es borrado) ANTES de cualquier espera.
    //   · pull() no aplica su foto mientras haya un push en vuelo: lo
    //     espera. Y al aplicar, hace MERGE por registro: para un
    //     registro con escritura local que este pull no puede conocer
    //     (el pull arrancó antes de que el push aterrizara), manda el
    //     registro LOCAL; el resto baja normal. Un borrado local
    //     pendiente no resucita; una inserción local pendiente que la
    //     foto aún no trae se conserva.
    //   · Cuando un pull que arrancó DESPUÉS de que el push aterrizó
    //     aplica el registro, la entrada se limpia: desde ahí manda el
    //     servidor, como siempre.
    //   · Si el push FALLA, sus entradas se limpian al momento: commit()
    //     deshace el cambio local y ningún merge debe resucitarlo. El
    //     contrato de la v100 queda intacto (0 filas = error visible y
    //     reversa): la coordinación nunca convierte un fallo en éxito.
    //   · push() ya no se corta si un pull está aplicando: ESPERA a que
    //     la aplicación termine y sube detrás. Sin cola perdida.
    // -------------------------------------------------------------------------
    const pendingWrites = new Map();
    let pushInFlight = 0;
    let pushWaiters = [];
    let applyWaiters = [];

    function waitForPushesToSettle() {
        if (!pushInFlight) return Promise.resolve();
        return new Promise(resolve => pushWaiters.push(resolve));
    }
    function settlePushWaiters() {
        if (pushInFlight) return;
        const waiters = pushWaiters;
        pushWaiters = [];
        waiters.forEach(resolve => resolve());
    }
    function waitForRemoteApply() {
        if (!applyingRemote) return Promise.resolve();
        return new Promise(resolve => applyWaiters.push(resolve));
    }
    function settleApplyWaiters() {
        const waiters = applyWaiters;
        applyWaiters = [];
        waiters.forEach(resolve => resolve());
    }

    // Anota los registros que un push(previous → next) va a tocar y
    // devuelve las entradas propias de ESE push (con su versión: si otro
    // commit vuelve a tocar el mismo registro mientras tanto, la
    // confirmación del push viejo no marca como confirmado lo nuevo).
    function registerPendingWrites(allDiffs) {
        const mine = [];
        const now = Date.now();
        for (const [collection, map] of Object.entries(tables)) {
            const d = allDiffs.get(collection);
            if (!d) continue;
            const touch = (key, deleted) => {
                const id = `${collection}:${key}`;
                let entry = pendingWrites.get(id);
                if (!entry) {
                    entry = { id, collection, key, deleted: false, at: now, pushedAt: null, version: 0 };
                    pendingWrites.set(id, entry);
                }
                entry.deleted = deleted;
                entry.pushedAt = null;
                entry.version += 1;
                mine.push({ entry, version: entry.version });
            };
            d.inserts.forEach(row => touch(String(row[map.key]), false));
            d.updates.forEach(row => touch(String(row[map.key]), false));
            d.deletes.forEach(key => touch(String(key), true));
        }
        return mine;
    }
    function markPendingPushed(mine) {
        const now = Date.now();
        mine.forEach(({ entry, version }) => {
            if (entry.version === version && pendingWrites.get(entry.id) === entry) entry.pushedAt = now;
        });
    }
    function clearPending(mine) {
        mine.forEach(({ entry, version }) => {
            if (entry.version === version && pendingWrites.get(entry.id) === entry) pendingWrites.delete(entry.id);
        });
    }

    // Merge por registro al aplicar un pull: `serverRows` es la foto que
    // baja; `localRows` es lo que el estado local tiene AHORA (con los
    // cambios optimistas ya aplicados). pullStartedAt es cuándo arrancó
    // este pull: si arrancó antes de que una escritura local se
    // confirmara, su foto no puede mandar sobre ese registro.
    function mergePendingWrites(collection, serverRows, localRows, pullStartedAt) {
        const map = tables[collection];
        if (!map || !pendingWrites.size) return serverRows;
        // Confirmadas: el push aterrizó antes de que este pull arrancara
        // — su foto ya las trae; la entrada sobra y manda el servidor.
        pendingWrites.forEach(entry => {
            if (entry.collection === collection && entry.pushedAt && pullStartedAt >= entry.pushedAt) {
                pendingWrites.delete(entry.id);
            }
        });
        const keyOf = item => String(item[map.key]);
        const localByKey = new Map((localRows || []).map(item => [keyOf(item), item]));
        const seen = new Set();
        const out = [];
        serverRows.forEach(row => {
            const key = keyOf(row);
            seen.add(key);
            const entry = pendingWrites.get(`${collection}:${key}`);
            if (entry) {
                if (entry.deleted) return; // borrado local pendiente: no resucita
                if (localByKey.has(key)) { out.push(localByKey.get(key)); return; }
            }
            out.push(row);
        });
        // Inserciones locales pendientes que la foto aún no trae.
        pendingWrites.forEach(entry => {
            if (entry.collection !== collection || entry.deleted || seen.has(entry.key)) return;
            if (localByKey.has(entry.key)) out.push(localByKey.get(entry.key));
        });
        return out;
    }

    async function pull() {
        const pullStartedAt = Date.now();
        const client = await getClient();
        if (!client) { settleStaffRoleReady(false); return; }
        const { data: { session } } = await client.auth.getSession();
        const userId = session && session.user ? session.user.id : null;
        // v100 (2026-12-23): descargas en PARALELO. Antes esta función
        // esperaba cada llamada en cadena — sesión → rol → perfil →
        // ocupación → tablas → transferencias → leídos → registro de
        // sesión → ajustes → configuración (≈10 rondas de red seguidas):
        // con la señal pobre de la barbería eran los 5–10 segundos que el
        // panel tardaba en abrir, porque requireStaff() espera a que esta
        // descarga termine para pintar. Ahora el rol y el perfil salen
        // juntos, y todo lo demás viaja en UNA sola tanda en paralelo.
        // Los datos que se aplican al estado son exactamente los mismos
        // y se aplican en el mismo orden y con las mismas condiciones.
        let roleResult;
        let profileIsSuperAdmin;
        try {
            [roleResult, profileIsSuperAdmin] = await Promise.all([
                loadStaffRole(client, userId),
                (async () => {
                    if (!userId) return false;
                    try {
                        const { data: profile } = await client.from('profiles').select('role').eq('id', userId).maybeSingle();
                        return Boolean(profile && profile.role === 'super_admin');
                    } catch (_) { return false; }
                })()
            ]);
        } catch (roleError) {
            // v101: si la ronda del rol falla, requireStaff() no puede usar
            // el camino rápido: se avisa y la descarga sigue fallando como
            // siempre (el error lo maneja quien llamó a pull()).
            settleStaffRoleReady(false);
            throw roleError;
        }
        staffRole = roleResult;
        superAdmin = profileIsSuperAdmin
            || Boolean(staffRole && (staffRole.is_super_admin === true || staffRole.role === 'super_admin'));
        // v101: el rol ya se conoce — requireStaff() puede pintar el panel
        // desde el estado local fresco sin esperar al resto de la descarga,
        // que sigue su curso en segundo plano.
        settleStaffRoleReady(true);

        const results = {};
        let attempted = 0;
        let failed = 0;
        const [busyResult, transferRows, readRows, staffSessionDone, settingsRow, siteConfig, locks] = await Promise.all([
            client.rpc('booking_busy_slots').then(({ data, error }) => ({ data, error })),
            // Solicitudes de transferencia (v2): solo el personal las lee (RLS con
            // ámbito). Si la migración aún no se aplicó, la tabla no existe: se
            // avisa y se sigue con lo que haya en local.
            (async () => {
                if (!staffRole) return null;
                const { data, error } = await client.from('transfer_requests').select('*').order('created_at', { ascending: false });
                if (error) { console.warn('[GabyCloud] No se pudieron leer las solicitudes de transferencia:', error.message); return null; }
                return data;
            })(),
            // Leídos del personal (2026-12-08): el «leído» de cada barbero vive en
            // la base de datos (notification_reads), no en este navegador. Se baja
            // la lista de avisos que ESTE barbero ya leyó para pintarla en el
            // estado local (readBy) al aplicar la descarga: sin esto, lo marcado
            // como leído volvía como no leído en cada apertura del panel, porque
            // el readBy local nunca se subía al servidor. Si la migración aún no
            // se aplicó, la tabla no existe: se sigue como antes. (La lista solo
            // se APLICA si la colección de avisos bajó bien, como antes.)
            (async () => {
                if (!staffRole || !staffRole.barber_id) return null;
                const { data, error } = await client.from('notification_reads').select('notification_id').eq('barber_id', staffRole.barber_id);
                if (error) { console.warn('[GabyCloud] No se pudieron leer los avisos leídos:', error.message); return null; }
                return data;
            })(),
            // Sesión del personal registrada en la base de datos (2026-12-08):
            // cada inicio de sesión crea su fila en staff_sessions y las
            // descargas siguientes solo renuevan su última actividad. Corre
            // en paralelo con las descargas: nunca lanza (captura sus
            // errores dentro) y no bloquea la aplicación del estado.
            staffRole ? registerOrTouchStaffSession(client) : null,
            client.from('shop_settings').select('*').eq('id', 1).maybeSingle().then(({ data }) => data),
            // Modo mantenimiento global (lo cambia el desarrollador desde ops/).
            client.from('site_config').select('maintenance').eq('id', 1).maybeSingle().then(({ data }) => data),
            // Bloqueos de cuentas (solo el desarrollador puede leerlos).
            (async () => {
                if (!staffRole || !staffRole.is_developer) return null;
                const { data, error } = await client.rpc('locked_accounts');
                return error ? null : data;
            })(),
            Promise.all(Object.entries(tables).map(async ([collection, map]) => {
            if (map.staffOnly && !staffRole) return;
            attempted += 1;
            // Seguridad (2026-12-16): sin sesión del personal, los barberos
            // se leen de la VISTA pública barbers_public (sin el correo ni
            // el teléfono del personal); la tabla base ya no se puede leer
            // sin sesión. Con sesión se lee la tabla completa, como siempre.
            const readTable = (collection === 'barbers' && !staffRole) ? 'barbers_public' : map.table;
            const { data, error } = await client.from(readTable).select('*');
            if (error) {
                failed += 1;
                console.warn(`[GabyCloud] No se pudo leer ${map.table}:`, error.message);
                return;
            }
            results[collection] = data.map(map.fromRow);
            }))
        ]);
        const busySlots = busyResult.data;
        if (busyResult.error) console.warn('[GabyCloud] No se pudo actualizar la disponibilidad:', busyResult.error.message);
        // Si no se pudo leer nada, el servidor no está disponible: se mantienen los datos locales.
        if (attempted && failed === attempted) raise(new Error('Failed to fetch'));

        // La lista de leídos solo se aplica si la colección de avisos bajó
        // bien en esta descarga (la misma condición que antes gobernaba
        // su lectura): si los avisos no llegaron, se conserva el readBy
        // local tal cual (ver la rama «else if» al aplicar).
        let myReadIds = null;
        if (staffRole && staffRole.barber_id && results.notifications && readRows) {
            myReadIds = new Set((readRows || []).map(r => r.notification_id));
        }

        // v103: antes de aplicar la foto, se espera a que no quede
        // ningún push en vuelo: aplicar encima de una escritura a medias
        // era la otra mitad de la carrera. Con los pushes asentados, el
        // merge por registro de abajo sabe exactamente qué registros
        // locales este pull no puede pisar.
        await waitForPushesToSettle();
        applyingRemote = true;
        try {
            const state = window.GabyData.getState();
            state.busySlots = (busySlots || []).map(row => ({ barber: row.barber_id, dateTime: toLocalDateTime(row.date_time), duration: row.duration, code: row.own_code }));
            // Los readBy locales se capturan ANTES de reemplazar la colección:
            // las filas que baja fromRow no traen readBy, así que sin esta
            // copia una descarga sin la lista del servidor (notification_reads
            // falló o aún no hay staffRole) borraría lo marcado como leído en
            // este dispositivo y todo «resucitaría» como no leído.
            const localReadBy = new Map((state.notifications || [])
                .filter(n => Array.isArray(n.readBy) && n.readBy.length)
                .map(n => [n.id, n.readBy]));
            // v103: la aplicación ya NO sustituye cada colección por la
            // foto del servidor sin más: mergePendingWrites conserva,
            // por registro, el cambio local cuya escritura este pull no
            // pudo ver (arrancó antes de que el push aterrizara). Sin
            // escrituras pendientes, devuelve las filas tal cual.
            Object.entries(results).forEach(([collection, rows]) => { state[collection] = mergePendingWrites(collection, rows, state[collection], pullStartedAt); });
            // Papelera (Fase 1): el estado PÚBLICO nunca incluye registros en
            // la papelera — sin sesión del personal se descartan también aquí,
            // además de lo que ya filtran la vista barbers_public y las
            // políticas de lectura del servidor. El personal SÍ los recibe en
            // su estado (con deletedAt) y cada lista del panel los filtra al
            // pintar; la Papelera del Centro los lee del servidor (list_trash_v2).
            if (!staffRole) {
                Object.entries(tables).forEach(([collection, map]) => {
                    if (map.softDelete && Array.isArray(state[collection])) {
                        state[collection] = state[collection].filter(item => !item.deletedAt);
                    }
                });
            }
            if (transferRows) state.transferRequests = transferRows.map(transferRequestFromRow);
            else if (!staffRole) state.transferRequests = [];
            if (myReadIds && staffRole && staffRole.barber_id) {
                const readKey = `staff:${staffRole.barber_id}`;
                (state.notifications || []).forEach(n => {
                    if (n.audience !== 'staff') return;
                    // Unión, NUNCA resta (2026-12-16): marcar leído es
                    // monotónico en este sistema — nada «des-marca» un aviso
                    // del personal. Se conserva SIEMPRE la marca local que
                    // el panel ya tenía y se le suma la llave canónica si el
                    // servidor ya registró ese aviso en notification_reads.
                    // Antes la descarga REEMPLAZABA readBy solo con lo del
                    // servidor: una marca local recién hecha cuya RPC aún no
                    // había corrido (corre tras el commit y el panel vuelve
                    // a descargar cada ~10 s) se perdía en la descarga
                    // siguiente y el aviso «resucitaba» como no leído.
                    const merged = new Set(localReadBy.get(n.id) || []);
                    if (myReadIds.has(n.id)) merged.add(readKey);
                    n.readBy = [...merged];
                });
            } else if (results.notifications) {
                // La lista de leídos del servidor NO llegó en esta descarga:
                // se conserva el readBy que el panel ya tenía en local (con
                // la llave que sea, también las viejas) en vez de pisarlo.
                (state.notifications || []).forEach(n => {
                    if (n.audience === 'staff' && localReadBy.has(n.id)) n.readBy = localReadBy.get(n.id);
                });
            }
            if (!staffRole) Object.entries(tables).forEach(([collection, map]) => { if (map.staffOnly) state[collection] = []; });
            // Avisos del cliente: no puede leer la tabla; los pide por sus códigos de cita (RPC my_notifications).
            if (!staffRole) {
                const codes = myAppointmentCodes();
                // También sin códigos: la RPC devuelve los avisos generales
                // (audiencia 'app') aunque la lista venga vacía, así que un
                // visitante que nunca ha reservado también los ve.
                try { state.notifications = await myNotifications(codes); }
                catch (error) { console.warn('[GabyCloud] No se pudieron leer tus avisos:', error.message); }
                // Avisos dirigidos a su CUENTA automática (2026-12-09): si este
                // dispositivo recuerda la cuenta (gs_my_account), se traen
                // también los avisos enlazados a su ficha — por ejemplo, un
                // mensaje que un barbero le envió a ESE cliente — y se unen
                // sin duplicar. Solo llegan los suyos: la RPC filtra por su
                // ficha y por los códigos de sus citas. Si la migración aún
                // no está aplicada, la RPC no existe y se sigue como antes.
                try {
                    const account = localAccount();
                    if (account && account.email) {
                        const directed = await myAccountNotifications(account.email);
                        if (directed && directed.length) {
                            const seen = new Set((state.notifications || []).map(n => n.id));
                            const merged = [...(state.notifications || [])];
                            directed.forEach(n => { if (!seen.has(n.id)) merged.push(n); });
                            merged.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
                            state.notifications = merged;
                        }
                    }
                } catch (error) { console.warn('[GabyCloud] No se pudieron leer los avisos de tu cuenta:', error.message); }
            }
            // Preferencias del cliente (PR #17, D): por sus códigos de cita (RPC
            // my_notification_preferences), igual que sus avisos.
            if (!staffRole) {
                const codes = myAppointmentCodes();
                if (codes.length) {
                    try { state.notificationPreferences = await myNotificationPreferences(codes); }
                    catch (error) { console.warn('[GabyCloud] No se pudieron leer tus preferencias de avisos:', error.message); }
                }
            }
            if (!staffRole && !results.appointments) state.appointments = [];
            if (settingsRow) {
                state.settings.shopMode = settingsRow.shop_mode;
                state.settings.closureNotice = settingsRow.closure_notice || '';
                // Costos de bebidas (migración 20261216160000): si la columna
                // aún no existe en el servidor, settingsRow no la trae y el
                // ajuste queda vacío sin romper nada.
                if (settingsRow.drink_costs && typeof settingsRow.drink_costs === 'object') state.settings.drinkCosts = settingsRow.drink_costs;
                if (settingsRow.business && Object.keys(settingsRow.business).length) state.settings.business = { ...state.settings.business, ...settingsRow.business };
                if (settingsRow.booking && Object.keys(settingsRow.booking).length) {
                    const remoteBooking = settingsRow.booking;
                    state.settings.booking = {
                        ...state.settings.booking,
                        ...remoteBooking,
                        cancellationPolicyVersion: remoteBooking.cancellationPolicyVersion
                    };
                }
                if (settingsRow.service_categories?.length) state.settings.serviceCategories = settingsRow.service_categories;
            }
            if (siteConfig && siteConfig.maintenance && Object.keys(siteConfig.maintenance).length) {
                state.settings.maintenance = { ...state.settings.maintenance, ...siteConfig.maintenance };
            }
            if (locks) state.security.locks = locks;
            // v100 (2026-12-23): si la descarga trae exactamente lo que ya
            // hay en local (el caso común del refresco automático cada
            // 10 s, del foco y del botón «Actualizar»), saveState no
            // reescribe el almacenamiento ni dispara 'gabydatachange':
            // el panel NO se repinta entero por un refresco sin cambios.
            window.GabyData.saveState(state, { skipIfUnchanged: true });
            // v101: esta descarga COMPLETA terminó bien — se sella la hora
            // en este dispositivo para que requireStaff() pueda pintar el
            // panel desde el estado local en la próxima navegación cercana
            // (cambiar de panel) sin esperar otra descarga entera.
            try { localStorage.setItem(LAST_PULL_OK_KEY, String(Date.now())); } catch (_) { /* almacenamiento no disponible */ }
        } finally {
            applyingRemote = false;
            // v103: los pushes que llegaron mientras se aplicaba el pull
            // estaban esperando (ya no se cortan): se despiertan ahora.
            settleApplyWaiters();
        }
        window.dispatchEvent(new CustomEvent('gabycloudready', { detail: { userId, staffRole } }));
    }

    // Refresca SOLO la ocupación pública (busySlots) desde el servidor, sin
    // descargar todo el estado. El widget de reservas lo llama al mostrar los
    // horarios y justo antes de confirmar: pull() solo corre al abrir la
    // página, y una cita creada por otro cliente mientras tanto no se veía,
    // así que el horario ocupado se ofrecía como libre y el servidor
    // rechazaba la reserva al guardar (appointments_no_overlap).
    async function refreshBusySlots() {
        const client = await getClient();
        if (!client) return false;
        const { data, error } = await client.rpc('booking_busy_slots');
        if (error) {
            console.warn('[GabyCloud] No se pudo actualizar la disponibilidad:', error.message);
            return false;
        }
        if (!window.GabyData) return false;
        const state = window.GabyData.getState();
        state.busySlots = (data || []).map(row => ({ barber: row.barber_id, dateTime: toLocalDateTime(row.date_time), duration: row.duration, code: row.own_code }));
        window.GabyData.saveState(state);
        window.dispatchEvent(new CustomEvent('gabybusyslots'));
        return true;
    }

    // -------------------------------------------------------------------------
    // Subir cambios (push): se ejecuta después de cada updateState
    // -------------------------------------------------------------------------
    // v103: la comparación de registros usa la huella estructural de
    // shared-data (una pasada) en vez de serializar cada registro dos
    // veces por diff; sin GabyData se cae a la serialización de siempre.
    const itemFingerprint = item => (window.GabyData && window.GabyData.fingerprint)
        ? window.GabyData.fingerprint(item)
        : JSON.stringify(item);

    function diff(map, before, after) {
        const keyOf = item => item[map.key];
        const ok = item => !map.filter || map.filter(item);
        const prevById = new Map((before || []).filter(ok).map(item => [keyOf(item), item]));
        const nextById = new Map((after || []).filter(ok).map(item => [keyOf(item), item]));
        const inserts = [];
        const updates = [];
        const deletes = [];
        nextById.forEach((item, key) => {
            const prev = prevById.get(key);
            if (!prev) inserts.push(map.toRow(item));
            else if (itemFingerprint(prev) !== itemFingerprint(item)) updates.push(map.toRow(item));
        });
        if (!map.noDelete) prevById.forEach((item, key) => { if (!nextById.has(key)) deletes.push(key); });
        return { inserts, updates, deletes };
    }

    // Bebida de cortesía (migración 20261202020000): si la columna drink aún
    // no existe en appointments, PostgREST rechaza la fila entera de la cita.
    // Para que la reserva se guarde igual mientras la migración no se aplica,
    // el push reintenta las citas sin ese campo; la bebida empieza a viajar
    // al servidor en cuanto la columna exista.
    const missingDrinkColumn = error => /drink/i.test(String((error && error.message) || '')) && /column|schema cache/i.test(String((error && error.message) || ''));
    const withoutDrink = rows => rows.map(row => { const copy = { ...row }; delete copy.drink; delete copy.drink_id_url; return copy; });

    // -------------------------------------------------------------------------
    // Papelera (Fase 1 del Centro de Soporte, migración 20261220110000)
    // -------------------------------------------------------------------------
    // Las 6 tablas del negocio (barbers, services, products, clients,
    // appointments, memos) NUNCA se borran de verdad por sync: cuando un
    // registro desaparece del estado local, push() lo manda a la Papelera con
    // la RPC soft_delete_record_v2 en vez de emitir un DELETE. La RPC exige
    // el motivo (10+ caracteres): el panel lo pide ANTES de quitar el registro
    // del estado y lo registra aquí con trashReason(colección, id, motivo).
    // Sin motivo registrado, push() NO borra nada: anota un fallo visible y
    // commit() deshace el cambio local (el registro reaparece en el panel).
    const pendingTrashReasons = new Map();
    const trashKey = (collection, id) => `${collection}:${String(id)}`;
    function trashReason(collection, id, reason) {
        const clean = String(reason || '').trim();
        if (!clean) return false;
        pendingTrashReasons.set(trashKey(collection, id), clean);
        return true;
    }
    function takeTrashReason(collection, id) {
        const key = trashKey(collection, id);
        const reason = pendingTrashReasons.get(key) || null;
        if (reason) pendingTrashReasons.delete(key);
        return reason;
    }
    // Envío directo a la Papelera (lo usa el panel para las citas, que no se
    // quitan del estado por commit sino que se marcan deletedAt en el sitio).
    async function softDeleteRecord(table, id, reason) {
        const client = await getClient();
        if (!client) return false;
        const clean = String(reason || '').trim();
        if (clean.length < 10) raise(new Error('El motivo es obligatorio y debe tener al menos 10 caracteres.'));
        const { data, error } = await client.rpc('soft_delete_record_v2', { p_table: table, p_id: String(id), p_reason: clean });
        if (error) raise(error);
        return data || true;
    }

    // Tipos de aviso que la app pública puede crear directo (los mismos que
    // acepta el guardián del servidor, migración 20261216120100). Los del
    // panel ('manual', 'masiva', 'alerta-noshow', 'bloqueo') nacen con
    // sesión del personal y no pasan por este filtro.
    const PUBLIC_NOTICE_TYPES = new Set([
        'nueva', 'aprobada', 'cancelada', 'reprogramada', 'rechazada',
        'pendiente', 'completada', 'resena', 'fidelidad', 'transferencia',
        'recordatorio-3h', 'recordatorio-24h', 'recordatorio-1h'
    ]);

    // v103: push() es ahora el envoltorio de coordinación (ver el bloque
    // de pendingWrites más arriba): calcula los diffs UNA sola vez, anota
    // los registros tocados y marca el push en vuelo ANTES de esperar; si
    // un pull está aplicando, ESPERA en vez de cortarse; al terminar,
    // confirma sus entradas (o las limpia si falló — commit() deshace el
    // cambio local y ningún merge debe resucitarlo). El trabajo de subir,
    // intacto, vive en pushWrites().
    async function push(previous, next) {
        const allDiffs = new Map();
        for (const [collection, map] of Object.entries(tables)) {
            allDiffs.set(collection, diff(map, previous[collection], next[collection]));
        }
        const myPending = registerPendingWrites(allDiffs);
        pushInFlight += 1;
        let succeeded = false;
        try {
            await waitForRemoteApply();
            succeeded = await pushWrites(previous, next, allDiffs);
        } finally {
            pushInFlight -= 1;
            if (succeeded) markPendingPushed(myPending);
            else clearPending(myPending);
            settlePushWaiters();
        }
    }

    async function pushWrites(previous, next, allDiffs) {
        const client = await getClient();
        if (!client) return false;
        const failures = [];
        // Avisos de cliente recién insertados en este push: cuando el guardado
        // termina bien se les envía el push al teléfono (ver abajo).
        const newClientNotices = [];
        // Guardia de sesión (2026-12-16): si hay cambios DEL PERSONAL por
        // subir (barberos, servicios, productos, noticias, fichas, memos,
        // pagos, ajustes de la barbería, moderación de reseñas...) pero la
        // sesión de Supabase Auth ya no existe — el panel la pierde al
        // recargar y staffRole queda «creyendo» que sigue dentro — el
        // servidor rechaza todo con 401 y el cambio se pierde con un
        // «No tienes permiso» que no explica nada (le pasó a Gabriel al
        // añadir barberos y al editar datos: nunca se guardó nada y por eso
        // la página principal no cambiaba). Se corta aquí, antes de tocar
        // el servidor, con el mensaje que sí dice qué hacer. Los flujos
        // públicos sin sesión (reservar, dejar una reseña, avisos de cliente
        // por código) no llevan cambios de personal y nunca se cortan.
        {
            const staffWriteCollections = ['barbers', 'services', 'products', 'gallery', 'news',
                'providers', 'clients', 'memos', 'payments', 'discounts', 'notificationPreferences', 'barberApplications'];
            let hasStaffWrites = staffWriteCollections.some(collection => {
                const d = allDiffs.get(collection);
                return d.inserts.length || d.updates.length || d.deletes.length;
            });
            if (!hasStaffWrites) {
                // Moderar una reseña (cambiar su estado) es del personal;
                // enviar una reseña nueva es del visitante y no se corta.
                const d = allDiffs.get('reviews');
                hasStaffWrites = Boolean(d.updates.length || d.deletes.length);
            }
            if (!hasStaffWrites) {
                const d = allDiffs.get('notifications');
                hasStaffWrites = [...d.inserts, ...d.updates].some(row => row.audience === 'staff')
                    || Boolean(d.deletes.length && staffRole);
            }
            if (!hasStaffWrites && staffRole && staffRole.is_admin) {
                hasStaffWrites = ['shopMode', 'closureNotice', 'business', 'booking', 'serviceCategories']
                    .some(key => JSON.stringify(previous.settings[key]) !== JSON.stringify(next.settings[key]));
            }
            if (hasStaffWrites) {
                let session = null;
                try { session = (await client.auth.getSession()).data.session; } catch (_) { session = null; }
                if (!session || !session.user) {
                    raise(new Error('Tu sesión expiró. Vuelve a iniciar sesión para guardar cambios.'));
                }
            }
        }
        for (const [collection, map] of Object.entries(tables)) {
            const { inserts, updates, deletes } = allDiffs.get(collection);
            // insert para lo nuevo (algunas tablas solo permiten crear) y update fila por fila para lo cambiado.
            if (inserts.length) {
                let rowsToInsert = inserts;
                if (collection === 'notifications' && !staffRole) {
                    // Seguridad (2026-12-16): sin sesión, el servidor solo
                    // acepta avisos de cliente, de un tipo de la app pública
                    // y para una cita que existe (guardián de la migración
                    // 20261216120100). Se aparta aquí lo que rechazaría
                    // seguro — queda solo en este dispositivo — para que un
                    // aviso imposible no tumbe el guardado entero.
                    const knownCodes = new Set((next.appointments || []).map(a => String(a.code || '')));
                    rowsToInsert = inserts.filter(row => row.audience === 'client'
                        && PUBLIC_NOTICE_TYPES.has(row.type)
                        && row.appointment_code && knownCodes.has(String(row.appointment_code)));
                }
                if (rowsToInsert.length) {
                    let { error } = await client.from(map.table).insert(rowsToInsert);
                    if (error && collection === 'appointments' && missingDrinkColumn(error)) {
                        ({ error } = await client.from(map.table).insert(withoutDrink(rowsToInsert)));
                    }
                    if (error && collection === 'notifications' && /client_id_fkey|foreign key/i.test(String((error && error.message) || ''))) {
                        // v100 (2026-12-23): la ficha del aviso no existe en
                        // el servidor (vive solo en este dispositivo porque
                        // su subida falló en un guardado anterior). El aviso
                        // llega al cliente por el CÓDIGO de su cita, no por
                        // la ficha — por eso se reintenta sin client_id en
                        // vez de tumbar TODO el guardado. Antes, completar
                        // una cita así devolvía «No se pudo actualizar la
                        // cita» aunque la cita SÍ había cambiado en el
                        // servidor (reproducido en tests/v100-botones-citas).
                        ({ error } = await client.from(map.table).insert(rowsToInsert.map(r => ({ ...r, client_id: null }))));
                    }
                    if (error) failures.push(error);
                    else if (collection === 'notifications') {
                        // Solo avisos de cliente (los del personal no van al teléfono
                        // del cliente) y nunca los manuales: el compositor del panel
                        // ya les envía el push él mismo después de guardar
                        // (staff/admin-pro.js), y si lo hiciéramos aquí también el
                        // cliente recibiría el aviso dos veces.
                        rowsToInsert
                            .filter(row => row.audience === 'client' && row.type !== 'manual')
                            .forEach(row => newClientNotices.push({ id: row.id, code: row.appointment_code || null }));
                    }
                }
            }
            for (const row of updates) {
                if (collection === 'reviews') {
                    // Moderación de reseñas (2026-12-16): el trigger
                    // guard_review CONGELA las palabras del cliente — en un
                    // UPDATE solo permite cambiar status y hidden_reason
                    // (hidden_by/hidden_at los sella el propio trigger). Si
                    // se manda la fila entera, el viaje de ida y vuelta de
                    // created_at por toDate() recorta los microsegundos de
                    // PostgreSQL (.632108) a milisegundos (.632), el trigger
                    // lo ve como «cambiaste algo más» y rechaza con «La
                    // moderación no puede cambiar la opinión del cliente».
                    // Por eso moderar SOLO envía { status, hidden_reason }:
                    // ni created_at ni ninguna otra columna viaja en un
                    // update de reseña. Los INSERT sí van con la fila entera.
                    const moderation = { status: row.status, hidden_reason: row.hidden_reason };
                    const { error } = await client.from(map.table).update(moderation).eq(map.key, row[map.key]);
                    if (error) failures.push(error);
                    continue;
                }
                if (collection === 'barbers') {
                    // Barberos (2026-12-16): dos protecciones al guardar.
                    // (a) Un barbero que guarda SU fila nunca manda is_admin
                    //     ni active: esos campos solo los cambia el admin
                    //     (Gabriel) o el super_admin. La política RLS de
                    //     «cada barbero edita lo suyo» solo revisa el id, así
                    //     que sin esto el propio barbero podía reactivarse o
                    //     hacerse admin con un guardado artesanal. El candado
                    //     definitivo vive en el servidor (trigger de la
                    //     migración 20261216160000); esto es defensa extra.
                    // (b) Se pide la fila de vuelta (.select('id')) y si el
                    //     servidor devuelve CERO filas, el guardado NO ocurrió
                    //     (la RLS filtró la fila) y se anota como fallo
                    //     visible. Sin esto, PostgREST respondía «éxito» sin
                    //     tocar ninguna fila y el cambio se perdía en
                    //     silencio: el panel decía guardado y nada cambiaba.
                    const selfRow = staffRole && !staffRole.is_admin && staffRole.barber_id === row.id;
                    const payload = { ...row };
                    if (selfRow) { delete payload.is_admin; delete payload.active; }
                    const { data: touched, error: selfError } = await client.from(map.table).update(payload).eq(map.key, row[map.key]).select('id');
                    if (selfError) failures.push(selfError);
                    else if (!touched || !touched.length) failures.push(new Error(`No se guardaron los cambios de ${row.name || row.id}: el servidor no aceptó la fila (0 filas). Revisa que tu sesión siga activa y que sea tu propio perfil.`));
                    continue;
                }
                if (collection === 'appointments') {
                    // Citas (v100, 2026-12-23): el update pide la fila de
                    // vuelta (.select('code')) y CERO filas tocadas es un
                    // FALLO VISIBLE — la misma protección que los barberos
                    // tienen desde la v68. Sin esto, cuando
                    // appointments_staff_update no casa con la fila (la
                    // sesión es de otro barbero, el enlace de perfil no
                    // coincide, la cita fue reasignada en el servidor),
                    // PostgREST respondía «éxito» sin tocar ninguna fila:
                    // el panel enseñaba «Cita completada», el servidor
                    // seguía APROBADA y la próxima descarga revertía el
                    // estado en silencio — el botón de Completar «no
                    // funcionaba» sin mostrar error (reporte del dueño,
                    // 2026-12-22; reproducido en tests/v100-botones-citas).
                    let attempt = await client.from(map.table).update(row).eq(map.key, row[map.key]).select('code');
                    if (attempt.error && missingDrinkColumn(attempt.error)) {
                        attempt = await client.from(map.table).update(withoutDrink([row])[0]).eq(map.key, row[map.key]).select('code');
                    }
                    if (attempt.error) failures.push(attempt.error);
                    else if (!attempt.data || !attempt.data.length) failures.push(new Error(`No se guardó el cambio de la cita ${row[map.key]}: el servidor no aceptó la fila (0 filas). Revisa que tu sesión siga activa y que la cita sea de tu barbero.`));
                    continue;
                }
                let { error } = await client.from(map.table).update(row).eq(map.key, row[map.key]);
                if (error) failures.push(error);
            }
            if (deletes.length) {
                if (map.softDelete) {
                    // Papelera (Fase 1): jamás un DELETE real en estas tablas.
                    // Cada registro va a soft_delete_record_v2 con el motivo
                    // que el panel registró antes de quitarlo del estado. Sin
                    // motivo no se toca nada y el fallo deshace el cambio
                    // local (commit devuelve el registro a la lista).
                    for (const key of deletes) {
                        const reason = takeTrashReason(collection, key);
                        if (!reason) {
                            failures.push(new Error('Ese registro no se envió a la papelera: para eliminar hay que indicar el motivo desde el botón de eliminar del panel. El cambio no se guardó.'));
                            continue;
                        }
                        const { error } = await client.rpc('soft_delete_record_v2', { p_table: map.table, p_id: String(key), p_reason: reason });
                        if (error) failures.push(error);
                    }
                } else {
                    const { error } = await client.from(map.table).delete().in(map.key, deletes);
                    if (error) failures.push(error);
                }
            }
        }
        const settingsChanged = ['shopMode', 'closureNotice', 'business', 'booking', 'serviceCategories'].some(key => JSON.stringify(previous.settings[key]) !== JSON.stringify(next.settings[key]));
        if (settingsChanged && staffRole && staffRole.is_admin) {
            const { error } = await client.from('shop_settings').upsert({ id: 1, shop_mode: next.settings.shopMode, closure_notice: next.settings.closureNotice || '', business: next.settings.business, booking: next.settings.booking, service_categories: next.settings.serviceCategories, updated_at: new Date().toISOString() });
            if (error) failures.push(error);
        }
        const maintenanceChanged = JSON.stringify(previous.settings.maintenance) !== JSON.stringify(next.settings.maintenance);
        if (maintenanceChanged && staffRole && staffRole.is_developer) {
            const { error } = await client.from('site_config').upsert({ id: 1, maintenance: next.settings.maintenance, updated_at: new Date().toISOString() });
            if (error) failures.push(error);
        }
        if (failures.length) {
            console.error('[GabyCloud] Error al guardar en Supabase:', failures);
            raise(failures[0]);
        }
        // Push al teléfono (best-effort): el aviso ya está guardado y visible
        // en la app aunque el push falle o no haya dispositivo registrado.
        // No se espera la respuesta: no debe retrasar ni romper el guardado.
        // Solo se invoca cuando todo el guardado terminó bien, para no avisar
        // de un aviso que se deshizo por un error en otra tabla.
        if (newClientNotices.length && client.functions && typeof client.functions.invoke === 'function') {
            for (const notice of newClientNotices) {
                try {
                    // Seguridad (2026-12-16): send-push exige saber quién llama.
                    // Con sesión del personal basta el JWT; sin sesión (la app
                    // del cliente) hay que presentar el código de la cita del
                    // aviso como prueba de que es suyo (appointmentCode).
                    const sent = client.functions.invoke('send-push', { body: { mode: 'send', notificationId: notice.id, appointmentCode: notice.code } });
                    if (sent && typeof sent.catch === 'function') sent.catch(() => { /* el aviso en la app ya se envió */ });
                } catch (_) { /* el aviso en la app ya se envió */ }
            }
        }
        return true;
    }

    // -------------------------------------------------------------------------
    // Sesión del personal registrada en la base de datos (2026-12-08)
    // -------------------------------------------------------------------------
    // Al iniciar sesión, el acceso queda registrado en staff_sessions (qué
    // barbero, desde qué dispositivo, cuándo): la constancia vive en el
    // servidor, no en el almacenamiento de este navegador. El id devuelto se
    // guarda SOLO en memoria mientras la página está abierta (es el
    // comprobante de ESTA apertura, no la identidad: la identidad siempre se
    // resuelve en el servidor contra staff_roles por la sesión de Auth).
    // Las descargas siguientes renuevan la última actividad de la misma fila.
    // Si la migración aún no se aplicó, las RPC no existen: se sigue sin
    // registro y el panel funciona igual.
    let staffSessionId = null;
    let staffSessionAttempted = false;

    async function registerOrTouchStaffSession(client) {
        try {
            if (!staffRole) return;
            if (staffSessionId) {
                await client.rpc('touch_staff_session', { p_session_id: staffSessionId });
                return;
            }
            if (staffSessionAttempted) return;
            staffSessionAttempted = true;
            const { data, error } = await client.rpc('register_staff_session', { p_user_agent: navigator.userAgent || '' });
            if (!error && typeof data === 'string' && data) staffSessionId = data;
        } catch (_) { /* sin migración o sin red: el panel funciona igual */ }
    }

    // Marca avisos del personal como leídos PARA EL BARBERO DE LA SESIÓN en la
    // base de datos (RPC SECURITY DEFINER sobre notification_reads). Es la
    // persistencia que le faltaba al panel: el readBy del estado local no se
    // sincroniza (notifications no tiene esa columna), así que sin esta llamada
    // lo leído volvía como no leído en la próxima descarga. Nunca lanza: si
    // falla, el aviso queda marcado en este navegador y se reintentará.
    async function markStaffNotificationsRead(ids) {
        try {
            const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
            if (!list.length) return 0;
            const client = await getClient();
            if (!client) return 0;
            const { data, error } = await client.rpc('mark_staff_notifications_read', { p_ids: list });
            if (error) throw error;
            return typeof data === 'number' ? data : 0;
        } catch (error) {
            console.error('[GabyCloud] No se pudieron guardar los leídos del personal:', error);
            return 0;
        }
    }

    // -------------------------------------------------------------------------
    // Autenticación (solo personal)
    // -------------------------------------------------------------------------
    async function signIn(email, password) {
        const client = await getClient();
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) raise(error);
        // Sesión nueva: el registro en staff_sessions empieza de cero en la
        // descarga que hace pull() (registerOrTouchStaffSession).
        staffSessionId = null;
        staffSessionAttempted = false;
        await pull();
        return { user: data.user, staffRole };
    }

    async function signOut() {
        const client = await getClient();
        // Cierra primero el registro de la sesión en la base de datos.
        if (client && staffSessionId) {
            try { await client.rpc('end_staff_session', { p_session_id: staffSessionId }); } catch (_) { /* la fila queda abierta y se distingue por su última actividad */ }
        }
        staffSessionId = null;
        staffSessionAttempted = false;
        if (client) await client.auth.signOut();
        staffRole = null;
        superAdmin = false;
        await pull();
    }

    async function updatePassword(password) {
        const client = await getClient();
        const { error } = await client.auth.updateUser({ password });
        if (error) raise(error);
    }

    // Personal: inicia sesión y devuelve a que panel debe ir.
    async function staffSignIn(email, password) {
        const result = await signIn(email, password);
        if (!result.staffRole) {
            await signOut();
            throw withMessage(new Error('not staff'), 'Esta cuenta no pertenece al personal.');
        }
        const carpeta = { gabriel: 'gaby', darialex: 'darialex', wilo: 'wilo', bombe: 'bombe', miguel: 'miguel' }[result.staffRole.barber_id];
        // v89: un barbero SIN carpeta propia (los que el súper admin añada
        // desde el Centro de Soporte) entra por el panel genérico, que
        // lee su id de la URL y valida la sesión contra ese id. Antes el
        // respaldo apuntaba a staff/<id>/index.html — una carpeta que no
        // existe — y el barbero nuevo se quedaba sin panel.
        return { portal: carpeta ? `staff/${carpeta}/index.html` : `staff/panel/index.html?b=${encodeURIComponent(result.staffRole.barber_id)}`, role: result.staffRole };
    }

    // Verifica que la persona del panel tenga sesión de personal con el rol correcto.
    async function requireStaff(barberId, isAdminPanel) {
        // v101 (2026-12-23): camino rápido al cambiar de panel. Si la
        // descarga de arranque está en curso Y este dispositivo tiene un
        // estado local descargado hace menos de un minuto, basta con que
        // el ROL ya se conozca (una ronda de red) para validar el acceso y
        // pintar: los datos se pintan desde el estado local y la descarga
        // completa sigue en segundo plano, aplicando lo nuevo al llegar.
        // Las comprobaciones de rol de abajo son EXACTAMENTE las mismas;
        // solo cambia CUÁNTO se espera antes de hacerlas. Sin estado
        // local fresco (primera vez, otro teléfono, datos viejos) se
        // espera la descarga entera, como siempre.
        // v103: la ventana de 60 s desaparece — basta que el dispositivo
        // haya completado UNA descarga alguna vez (hasLocalDownloadedState).
        // La validación de rol y sesión es la misma de siempre.
        let roleKnown = false;
        if (bootPullStarted && hasLocalDownloadedState()) {
            roleKnown = await staffRoleReady;
        }
        if (!roleKnown) await ready;
        if (!staffRole) return false;
        if (staffRole.is_admin) return true;
        return !isAdminPanel && staffRole.barber_id === barberId;
    }

    // Estado de una cita por su código (los visitantes no pueden leer la tabla de citas).
    async function transferClient(clientId, toBarberId, expectedBarberId) {
        const client = await getClient();
        const { data, error } = await client.rpc('transfer_client', {
            p_client_id: clientId, p_to_barber_id: toBarberId, p_expected_barber_id: expectedBarberId || null
        });
        if (error) raise(error);
        const state = window.GabyData.getState();
        const record = state.clients.find(item => item.id === clientId);
        // Desde la auditoría pre-lanzamiento (2026-11-30) la RPC devuelve
        // jsonb { modified_at, notification }: el aviso al barbero que recibe
        // lo crea el servidor (antes no se creaba: el panel con nube solo
        // llamaba a la RPC y el aviso del motor local nunca se generaba).
        // Se refleja en local con saveState (sin commit, para no reinsertarlo
        // por sync) y se le envía el push al teléfono del receptor, igual que
        // en requestTransfer. Si la base de datos aún tiene la RPC anterior
        // (devuelve el timestamp), se usa tal cual y sin aviso.
        const modifiedAt = data && typeof data === 'object' ? data.modified_at : data;
        const serverNotice = data && typeof data === 'object' ? data.notification : null;
        if (record) {
            record.preferredBarber = toBarberId;
            record.lastModifiedAt = modifiedAt;
        }
        if (serverNotice && serverNotice.id) {
            state.notifications = state.notifications || [];
            if (!state.notifications.some(item => item.id === serverNotice.id)) {
                state.notifications.unshift(tables.notifications.fromRow(serverNotice));
            }
        }
        if (record || serverNotice) window.GabyData.saveState(state);
        if (serverNotice && serverNotice.id) sendPushForNotification(serverNotice.id);
        // Respaldo (2026-12-08): si la base de datos aún tiene la versión
        // anterior de transfer_client (la que devuelve solo la fecha, sin
        // aviso), la transferencia se hacía pero el barbero receptor no se
        // enteraba: ningún aviso se creaba en ningún sitio. En ese caso el
        // aviso se crea aquí por commit normal — el sync lo inserta en
        // notifications con la política del personal y queda guardado en el
        // servidor, dirigido SOLO al barbero que recibe — y se le envía el
        // push. Misma redacción que la RPC nueva y que el motor local.
        if (!serverNotice && record) {
            const fromBarber = (state.barbers || []).find(b => b.id === expectedBarberId);
            const fromLabel = !expectedBarberId ? 'sin barbero'
                : fromBarber ? (fromBarber.alias && fromBarber.alias !== fromBarber.name ? `${fromBarber.name} (${fromBarber.alias})` : fromBarber.name)
                : expectedBarberId;
            const notice = {
                id: window.GabyData.makeId('ntf'), audience: 'staff', barberId: toBarberId, clientId,
                type: 'transferencia-cliente', title: 'Te transfirieron un cliente',
                body: `${record.name} ahora es tu cliente (antes: ${fromLabel}).`,
                appointmentCode: null, createdAt: new Date().toISOString(), readAt: null
            };
            const saved = await window.GabyData.commit(stateNow => {
                stateNow.notifications = stateNow.notifications || [];
                if (!stateNow.notifications.some(item => item.id === notice.id)) stateNow.notifications.unshift(notice);
            }, { success: null, error: 'El cliente se transfirió, pero no se pudo crear el aviso para el barbero que lo recibe.' }).catch(() => false);
            if (saved) sendPushForNotification(notice.id);
        }
    }

    // Transfiere UNA cita a otro barbero (RPC SECURITY DEFINER: el personal no
    // puede cambiar el barbero por sync directo — la política
    // appointments_staff_update exige que la fila nueva sea del mismo barbero).
    // La RPC actualiza la cita y su historial en el servidor; aquí se refleja
    // el mismo cambio en local con saveState (sin commit) para que el próximo
    // commit no intente subirlo por sync. Los avisos los crea después el motor
    // (GabyBooking.transferAppointment) en un commit normal.
    // Devuelve la cita actualizada o null si no hay Supabase.
    async function transferAppointment(code, toBarberId, actorName) {
        const client = await getClient();
        if (!client) return null;
        const { data, error } = await client.rpc('transfer_appointment', {
            p_code: String(code || '').trim().toUpperCase(), p_to_barber_id: toBarberId, p_by: actorName || 'Personal'
        });
        if (error) raise(error);
        if (!data) return null;
        const row = tables.appointments.fromRow(data);
        const state = window.GabyData.getState();
        const local = (state.appointments || []).find(item => item.code === row.code);
        if (local) {
            local.barber = row.barber;
            local.barberName = row.barberName;
            local.history = row.history;
            window.GabyData.saveState(state);
        }
        return row;
    }

    // Transferencia v2 (PR #17): solicitud con aceptación.
    // request_transfer() crea la solicitud y el aviso al receptor en el
    // servidor; respond_transfer() mueve la cita solo al aceptar y avisa al
    // barbero original y al cliente. Aquí se refleja lo que la RPC devuelve
    // con saveState (sin commit): si pasara por commit, el push intentaría
    // volver a insertar los avisos (mismo id) y fallaría. El push al teléfono
    // se dispara por cada aviso devuelto (el guardado automático no empuja
    // avisos del personal, y estos avisos no pasan por él). Si el espejo
    // local falla (estado desactualizado), se hace pull() y la próxima
    // lectura ya trae lo del servidor.
    async function requestTransfer(code, toBarberId, reason, actorName) {
        const client = await getClient();
        if (!client) return null;
        const { data, error } = await client.rpc('request_transfer', {
            p_code: String(code || '').trim().toUpperCase(), p_to_barber_id: toBarberId, p_reason: String(reason || '').trim()
        });
        if (error) raise(error);
        if (!data) return null;
        // OJO: al motor se le pasa la fila del servidor TAL CUAL (snake_case);
        // es él quien la mapea a objeto local. Mapearla aquí dos veces
        // dejaría los campos en undefined.
        const server = {
            request: data.request,
            notifications: data.notifications || []
        };
        try {
            const state = window.GabyData.getState();
            if (window.GabyBooking?.requestTransfer) {
                window.GabyBooking.requestTransfer(state, String(code || '').trim().toUpperCase(), { toBarberId, reason, by: actorName || 'Personal', server });
                window.GabyData.saveState(state);
            }
        } catch (mirrorError) {
            console.warn('[GabyCloud] No se pudo reflejar la solicitud en local:', mirrorError);
            pull().catch(() => { /* se verá al recargar */ });
        }
        server.notifications.forEach(notice => { sendPushForNotification(notice.id); });
        return transferRequestFromRow(data.request);
    }

    async function respondTransfer(requestId, accept, actorName) {
        const client = await getClient();
        if (!client) return null;
        const { data, error } = await client.rpc('respond_transfer', { p_request_id: requestId, p_accept: Boolean(accept) });
        if (error) raise(error);
        if (!data) return null;
        const server = {
            request: data.request,
            appointment: data.appointment || null,
            notifications: data.notifications || []
        };
        try {
            const state = window.GabyData.getState();
            if (window.GabyBooking?.respondTransfer) {
                window.GabyBooking.respondTransfer(state, requestId, { accept: Boolean(accept), by: actorName || 'Personal', server });
                window.GabyData.saveState(state);
            }
        } catch (mirrorError) {
            console.warn('[GabyCloud] No se pudo reflejar la respuesta en local:', mirrorError);
            pull().catch(() => { /* se verá al recargar */ });
        }
        server.notifications.forEach(notice => { sendPushForNotification(notice.id); });
        return transferRequestFromRow(data.request);
    }


    // borrar citas por sync directo — appointments_admin_delete). Como en la
    // transferencia, el borrado local va por saveState (sin commit) para que el
    // próximo commit no intente borrarlo por sync.
    async function deleteAppointment(code) {
        const client = await getClient();
        if (!client) return false;
        const { data, error } = await client.rpc('delete_appointment', {
            p_code: String(code || '').trim().toUpperCase()
        });
        if (error) raise(error);
        if (!data) return false;
        const state = window.GabyData.getState();
        state.appointments = (state.appointments || []).filter(item => item.code !== code);
        state.notifications = (state.notifications || []).filter(item => item.appointmentCode !== code);
        window.GabyData.saveState(state);
        return true;
    }

    // Envía el push de UN aviso que ya existe (misma llamada que hace el
    // compositor de avisos). Best-effort: nunca lanza; el aviso en la app ya
    // está guardado aunque el push falle. Se usa para avisos del personal
    // (por ejemplo, la transferencia), que el guardado automático no empuja:
    // push() solo empuja avisos de cliente.
    async function sendPushForNotification(notificationId, appointmentCode) {
        try {
            const client = await getClient();
            if (!client || !client.functions || typeof client.functions.invoke !== 'function') return false;
            if (!notificationId) return false;
            // Seguridad (2026-12-16): sin sesión del personal, send-push solo
            // acepta disparar el aviso si se presenta el código de su cita
            // (appointmentCode). Con sesión (paneles) no hace falta.
            const body = { mode: 'send', notificationId };
            if (appointmentCode) body.appointmentCode = String(appointmentCode).trim().toUpperCase();
            await client.functions.invoke('send-push', { body });
            return true;
        } catch (error) {
            console.error('[GabyCloud] No se pudo enviar el push del aviso:', error);
            return false;
        }
    }

    // Códigos de las citas reservadas desde este navegador (sin cuenta).
    function myAppointmentCodes() {
        // Activas + historial local: los avisos de una cita cancelada o
        // completada (que ya salió de gs_my_appointments) siguen siendo del
        // cliente y la RPC my_notifications debe pedirlos también por ese
        // código; si no, la lista de avisos queda vacía aunque el servidor
        // los tenga (verificado 2026-12-15).
        const codes = new Set();
        ['gs_my_appointments', 'gs_my_appointments_history'].forEach(key => {
            try {
                const list = JSON.parse(localStorage.getItem(key) || '[]');
                if (Array.isArray(list)) list.forEach(item => { if (item && item.code) codes.add(item.code); });
            } catch (_) { /* almacenamiento bloqueado */ }
        });
        return [...codes];
    }

    // Cuenta automática recordada en este dispositivo. booking-engine.js no
    // está en todas las páginas (p. ej. notificaciones.html), así que si
    // GabyBooking no está disponible se lee gs_my_account directo, con el
    // mismo formato que guarda el motor de reservas (v61, 2026-12-16).
    function localAccount() {
        try {
            if (window.GabyBooking && typeof window.GabyBooking.myAccount === 'function') {
                const account = window.GabyBooking.myAccount();
                if (account) return account;
            }
        } catch (_) { /* sigue con la lectura directa */ }
        try {
            const parsed = JSON.parse(localStorage.getItem('gs_my_account') || 'null');
            if (!parsed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(parsed.email || ''))) return null;
            return {
                email: String(parsed.email || '').trim().toLowerCase(),
                clientId: parsed.clientId || parsed.client_id || null
            };
        } catch (_) { return null; }
    }

    // Avisos del cliente por sus códigos de cita (sin cuenta). El servidor solo
    // devuelve avisos de cliente de esos códigos (RPC my_notifications).
    async function myNotifications(codes) {
        const client = await getClient();
        if (!client || !codes) return [];
        const { data, error } = await client.rpc('my_notifications', { p_codes: codes });
        if (error) raise(error);
        return (data || []).map(tables.notifications.fromRow);
    }

    async function appointmentStatus(code) {
        const client = await getClient();
        const { data, error } = await client.rpc('appointment_status', { p_code: code });
        if (error) raise(error);
        const row = Array.isArray(data) ? data[0] : data;
        return row ? { code: row.code, status: row.status, service: row.service, dateTime: toLocalDateTime(row.date_time), barberName: row.barber_name || '' } : null;
    }

    // v104 — Cifras globales de completadas, leídas DIRECTO de la base
    // compartida (pedido del dueño, 2026-12-24): antes cada panel contaba
    // desde su estado local y su alcance, y el «barbero con más citas» y
    // las «completadas» salían distintos en cada panel. Esta lectura es de
    // SOLO LECTURA (select de tres columnas, sin escrituras) y devuelve
    // las filas COMPLETADA no borradas de TODA la barbería; el cálculo
    // (hoy / últimos 7 días / desempate) vive en booking-engine.js
    // (completedOn / topCompletedBarber) para que sea idéntico en todos
    // los paneles. Devuelve null si no hay cliente de Supabase.
    async function shopCompletedStats() {
        const client = await getClient();
        if (!client) return null;
        const { data, error } = await client.from('appointments')
            .select('barber_id, date_time, status')
            .eq('status', 'COMPLETADA')
            .is('deleted_at', null)
            .order('date_time', { ascending: false })
            .limit(5000);
        if (error) raise(error);
        return (data || []).map(row => ({
            barber: row.barber_id,
            dateTime: toLocalDateTime(row.date_time),
            status: row.status,
            deletedAt: null
        }));
    }

    // Marca avisos de cliente como leídos en la base de datos (RPC SECURITY
    // DEFINER: anon no puede hacer UPDATE directo sobre notifications bajo RLS,
    // aunque la política notifications_client_update lo permita; verificado en
    // vivo: el UPDATE devuelve 0 filas). Devuelve cuántos avisos se marcaron.
    // Nunca lanza: si falla, el aviso queda marcado solo en este navegador y se
    // reintentará la próxima vez que se abra la página. Sin configuración de
    // Supabase no hace nada.
    async function markNotificationsRead(ids, codes) {
        try {
            const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
            const known = Array.isArray(codes) ? codes.filter(Boolean) : [];
            if (!list.length || !known.length) return 0;
            const client = await getClient();
            if (!client) return 0;
            const { data, error } = await client.rpc('mark_my_notifications_read', { p_ids: list, p_codes: known });
            if (error) throw error;
            return Array.isArray(data) ? data.length : 0;
        } catch (error) {
            console.error('[GabyCloud] No se pudo marcar como leído en el servidor:', error);
            return 0;
        }
    }

    // Corrige el aviso del cliente de "Cita recibida" a "Cita confirmada"
    // cuando el servidor aprobó la cita solo (RPC SECURITY DEFINER
    // correct_my_booking_notice). Sustituye al UPDATE directo del navegador
    // sobre notifications: el guard de la tabla volvió a ser estricto (sin
    // sesión del personal solo cambia read_at), así ninguna redacción de un
    // aviso depende ya de escribir la tabla desde el cliente. Devuelve true
    // si el servidor corrigió el aviso. Nunca lanza: si la RPC aún no existe
    // o falla, devuelve false y quien llama conserva su camino anterior.
    async function correctBookingNotice(code) {
        try {
            const target = String(code || '').trim().toUpperCase();
            if (!target) return false;
            const client = await getClient();
            if (!client) return false;
            const { data, error } = await client.rpc('correct_my_booking_notice', { p_code: target });
            if (error) return false;
            return data === true;
        } catch (_) {
            return false;
        }
    }

    // Registra o renueva el token push de este dispositivo (RPC SECURITY
    // DEFINER: el visitante no puede mantener sus códigos al día con el sync
    // normal — pull() vacía pushTokens para anon, así que el UPDATE directo
    // nunca llega y cada activación insertaba otra fila con el mismo endpoint.
    // La RPC une los códigos por endpoint y borra duplicados). Devuelve el id
    // de la fila o null si no se pudo registrar. Nunca lanza: si falla, el
    // push queda como estaba y se reintentará en la próxima apertura.
    // Sin configuración de Supabase no hace nada.
    //
    // El cuarto argumento declara la INTENCIÓN de vinculación, y es la única
    // vía por la que un teléfono queda atado a un barbero:
    // - intent.barberClaim: id del barbero SOLO cuando quien llama es el
    //   botón «Activar notificaciones en este teléfono» del panel de ese
    //   barbero. La RPC lo valida contra la sesión (debe ser el barbero de
    //   la propia sesión); un reclamo ajeno no vincula.
    // - intent.clientIntent: true en la activación explícita como cliente
    //   (ajustes de la app). Desde la migración 20261216140000 ya NO
    //   desvincula: el vínculo con un barbero, una vez fijado, no lo borra
    //   ningún registro automático ni activación de cliente (solo se quita
    //   a mano); demasiados teléfonos de barbero quedaron «activados» pero
    //   sin vincular y sin recibir avisos por perder el vínculo en silencio.
    // - Sin intención (renovaciones automáticas): la RPC renueva códigos y
    //   agente sin crear ni quitar vinculación. Iniciar sesión como personal
    //   NUNCA vincula por sí solo: la sesión ya no se consulta para esto.
    async function registerPushToken(endpoint, codes, userAgent, intent) {
        try {
            if (!endpoint) return null;
            const list = Array.isArray(codes) ? codes.filter(Boolean) : [];
            const client = await getClient();
            if (!client) return null;
            const claim = (intent && typeof intent.barberClaim === 'string' && intent.barberClaim) ? intent.barberClaim : null;
            let result = await client.rpc('register_push_token', {
                p_endpoint: endpoint,
                p_codes: list,
                p_user_agent: userAgent || '',
                p_barber_claim: claim,
                p_client_intent: Boolean(intent && intent.clientIntent)
            });
            if (result.error) {
                // Con reclamo de barbero NO hay reintento silencioso: si el
                // servidor no acepta la llamada con el reclamo (p. ej. la
                // migración de vinculación aún no se aplicó en esa base), el
                // reintento de 3 argumentos registraría el teléfono SOLO como
                // cliente y la activación diría «Activadas ✓» con el teléfono
                // sin vincular — así quedaron los barberos sin recibir avisos
                // aunque «activaron» en su panel. Que falle a la vista (la
                // activación muestra el error) y se reintente cuando el
                // servidor esté listo.
                if (claim) throw result.error;
                // Migración aún no aplicada: la RPC vieja no conoce los
                // parámetros de intención y la llamada falla. Se reintenta
                // sin ellos para que el registro siga funcionando; la
                // vinculación queda gobernada por la migración en cuanto
                // se aplique (y el panel ya no registra en silencio).
                result = await client.rpc('register_push_token', { p_endpoint: endpoint, p_codes: list, p_user_agent: userAgent || '' });
            }
            if (result.error) throw result.error;
            return (typeof result.data === 'string' && result.data) ? result.data : null;
        } catch (error) {
            console.error('[GabyCloud] No se pudo registrar el token push en el servidor:', error);
            return null;
        }
    }

    // Registra la ficha del cliente de una reserva en línea (RPC SECURITY
    // DEFINER: el visitante no puede insertar en clients por sync — la política
    // clients_staff_insert exige is_staff() — y la cita quedaría huérfana con
    // client_id NULL. Se llama DESPUÉS de que la reserva se guardó bien, sin
    // await y sin mensajes). Solo recibe el código: el nombre y el barbero
    // los lee la RPC de la propia cita.
    // Devuelve la ficha (jsonb) o null si no se pudo registrar. Nunca lanza:
    // si falla, la cita ya está confirmada y la ficha se puede registrar
    // después. Sin configuración de Supabase no hace nada.
    async function registerClientForAppointment(code) {
        // v58: con REINTENTOS. La primera llamada salía a la vez que la cita
        // todavía se estaba guardando en el servidor (el push del sync tarda
        // ~1 s): la RPC respondía «No encontramos esa cita», el error se
        // tragaba y la ficha NUNCA se creaba — la cita quedaba con client_id
        // NULL y el cliente no aparecía en el panel (bug reportado por el
        // dueño el 2026-12-12, confirmado con la cita GS-767571). La RPC es
        // idempotente, así que reintentar es seguro: en cuanto la cita existe
        // en el servidor, la ficha se crea y se enlaza.
        const cleanCode = String(code || '').trim().toUpperCase();
        if (!cleanCode) return null;
        const delays = [0, 1500, 3000, 6000];
        let lastError = null;
        for (const wait of delays) {
            try {
                if (wait) await new Promise(resolve => setTimeout(resolve, wait));
                const client = await getClient();
                if (!client) return null;
                const { data, error } = await client.rpc('register_client_for_appointment', { p_code: cleanCode });
                if (error) throw error;
                return (data && typeof data === 'object') ? data : null;
            } catch (error) {
                lastError = error;
            }
        }
        console.error('[GabyCloud] No se pudo registrar la ficha del cliente en el servidor:', lastError);
        return null;
    }

    // Cuenta automática del cliente (migración 20261209): al confirmar la
    // reserva, el servidor crea/actualiza su cuenta con nombre, correo y el
    // servicio escogido (sin contraseña ni login) y la enlaza a su ficha.
    // Se llama DESPUÉS de guardar la reserva, sin bloquear la confirmación.
    // Si la cuenta se creó, se recuerda en este dispositivo (gs_my_account)
    // para sugerirle sus datos la próxima vez. Nunca lanza: si la RPC aún no
    // existe (migración sin aplicar) o falla, devuelve null y la reserva
    // sigue como antes.
    async function registerClientAccount(code) {
        try {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (!cleanCode) return null;
            // v58: misma carrera que la ficha — la RPC busca la cita por
            // código y la cita puede no haber llegado aún al servidor.
            // Reintentos cortos; la RPC es idempotente.
            let data = null;
            let error = null;
            for (const wait of [0, 1500, 3000]) {
                if (wait) await new Promise(resolve => setTimeout(resolve, wait));
                const client = await getClient();
                if (!client) return null;
                ({ data, error } = await client.rpc('register_client_account', { p_code: cleanCode }));
                if (!error) break;
            }
            if (error) throw error;
            const account = (data && typeof data === 'object') ? data : null;
            if (account && window.GabyBooking && typeof window.GabyBooking.rememberMyAccount === 'function') {
                window.GabyBooking.rememberMyAccount({
                    name: account.name, email: account.email,
                    lastService: account.last_service, preferredBarber: account.preferred_barber,
                    clientId: account.client_id,
                    photoUrl: account.photo_url, birthDate: account.birth_date
                });
            }
            return account;
        } catch (error) {
            console.warn('[GabyCloud] No se pudo crear la cuenta automática del cliente:', error && error.message ? error.message : error);
            return null;
        }
    }

    // El cliente cancela SU cita desde «Mi cita» (migración 20261210, RPC
    // cancel_my_appointment): la prueba de propiedad es el código de la cita;
    // el servidor marca la cita CANCELADA y avisa solo a su barbero. Devuelve
    // la cita actualizada (jsonb) o null si no se pudo cancelar. Nunca lanza:
    // si la RPC aún no existe (migración sin aplicar) o falla, devuelve null
    // y la vista conserva el camino de siempre (comunicarse con la barbería).
    async function cancelMyAppointment(code, reason) {
        try {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (!cleanCode) return null;
            const client = await getClient();
            if (!client) return null;
            const cleanReason = String(reason || '').trim().slice(0, 300);
            const { data, error } = await client.rpc('cancel_my_appointment', {
                p_code: cleanCode,
                p_reason: cleanReason || null
            });
            if (error) throw error;
            return (data && typeof data === 'object') ? data : null;
        } catch (error) {
            // Límite de intentos del código (migración 20261216120200): la
            // pantalla distingue este caso y enseña su propio mensaje.
            if (/DEMASIADOS_INTENTOS/.test(String((error && error.message) || ''))) return { blocked: true };
            console.warn('[GabyCloud] No se pudo cancelar la cita en el servidor:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Prueba de propiedad para las RPC de cuenta (migración
    // 20261216120400): el primer código de cita guardado en este
    // dispositivo. Sin códigos guardados devuelve null, y entonces el
    // servidor limita lo que devuelve o permite (la foto y el cumpleaños
    // no salen, el historial y los avisos de la cuenta no se abren y el
    // guardado del perfil se rechaza con su mensaje claro).
    function accountProofCode() {
        const codes = myAppointmentCodes();
        return codes.length ? codes[0] : null;
    }

    // ¿El error es «el servidor no conoce esta firma de la RPC»? Pasa
    // cuando una migración nueva aún no se ha aplicado: se reintenta con
    // la firma vieja para que la app siga funcionando mientras tanto (el
    // patrón de respaldo que ya usa este archivo).
    function rpcSignatureMissing(error) {
        if (!error) return false;
        return error.code === 'PGRST202' || /could not find the function/i.test(String(error.message || ''));
    }

    // Sugerencia al volver a reservar: busca la cuenta por correo EXACTO
    // (RPC find_client_account). Devuelve {found, name, email, lastService,
    // preferredBarber, photoUrl, birthDate} o null si no hay coincidencia o
    // la RPC no está disponible. Nunca lanza.
    async function findClientAccount(email) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean || !clean.includes('@')) return null;
            const client = await getClient();
            if (!client) return null;
            // Con la prueba (código de una cita suya guardada aquí) la RPC
            // devuelve también foto y cumpleaños; sin ella, ya no.
            const proof = accountProofCode();
            let { data, error } = await client.rpc('find_client_account', { p_email: clean, p_code: proof });
            if (error && rpcSignatureMissing(error)) {
                ({ data, error } = await client.rpc('find_client_account', { p_email: clean }));
            }
            if (error) throw error;
            if (!data || typeof data !== 'object' || !data.found) return null;
            return {
                found: true,
                name: data.name || '',
                email: data.email || clean,
                lastService: data.last_service || '',
                preferredBarber: data.preferred_barber || null,
                photoUrl: data.photo_url || '',
                birthDate: data.birth_date || ''
            };
        } catch (error) {
            console.warn('[GabyCloud] No se pudo buscar la cuenta del cliente:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Borrado SUAVE de la propia cuenta (v78, cambio 4): el cliente escogió
    // «eliminar mi cuenta actual» al reservar con otro nombre u otro
    // correo. Llama la RPC delete_my_client_account (migración
    // 20261220120000, EN LA NOTA DE SQL PENDIENTE de la misma ventana de
    // la Fase 1): marca deleted_at y la cuenta queda visible/restaurable
    // en la Papelera del Centro de Soporte. Mientras la migración no se
    // aplique, devuelve { ok: false, pending: true } y NUNCA lanza: la
    // reserva ya se creó y la cuenta del servidor se conserva intacta
    // hasta que el SQL exista. Con la prueba de propiedad (código de una
    // cita de esa cuenta guardada en este dispositivo) cuando la haya.
    async function deleteMyClientAccount(email) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean || !clean.includes('@')) return { ok: false, pending: false };
            const client = await getClient();
            if (!client) return { ok: false, pending: true };
            const proof = accountProofCode();
            let { error } = await client.rpc('delete_my_client_account', { p_email: clean, p_code: proof });
            if (error && rpcSignatureMissing(error)) {
                ({ error } = await client.rpc('delete_my_client_account', { p_email: clean }));
            }
            if (error) {
                if (rpcSignatureMissing(error)) return { ok: false, pending: true };
                console.warn('[GabyCloud] No se pudo eliminar la cuenta del cliente:', error.message || error);
                return { ok: false, pending: true };
            }
            return { ok: true, pending: false };
        } catch (error) {
            console.warn('[GabyCloud] No se pudo eliminar la cuenta del cliente:', error && error.message ? error.message : error);
            return { ok: false, pending: true };
        }
    }

    // Historial completo de citas de la cuenta de ese correo (RPC
    // my_appointments, migración 20261210010000): TODAS sus citas con su
    // estado (activas, canceladas y completadas), la más reciente primero.
    // Devuelve null si la RPC aún no está aplicada o no hay conexión, para
    // que el perfil degrade a la memoria local del dispositivo. Nunca lanza.
    async function myAppointments(email) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean || !clean.includes('@')) return null;
            const client = await getClient();
            if (!client) return null;
            // Sin la prueba de propiedad el servidor devuelve vacío a
            // propósito: se traduce a null para que el perfil use el
            // historial local del dispositivo, como cuando la RPC no está.
            const proof = accountProofCode();
            let { data, error } = await client.rpc('my_appointments', { p_email: clean, p_code: proof });
            if (error && rpcSignatureMissing(error)) {
                ({ data, error } = await client.rpc('my_appointments', { p_email: clean }));
            }
            if (error) throw error;
            if (!Array.isArray(data)) return null;
            if (!proof && data.length === 0) return null;
            return data.map(row => ({
                code: row.code || '',
                service: row.service || '',
                status: row.status || '',
                dateTime: row.date_time ? String(row.date_time).replace(' ', 'T') : '',
                barberName: row.barber_name || '',
                drink: row.drink || ''
            })).filter(item => item.code);
        } catch (error) {
            console.warn('[GabyCloud] No se pudo leer el historial de citas de la cuenta:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Datos OPCIONALES del perfil (foto y cumpleaños) de la cuenta de ese
    // correo (RPC update_client_account_profile). Si el perfil trae el nombre
    // del cliente (profile.name), se manda como p_name: con la migración
    // 20261210040000 la RPC es auto-reparable y, si la cuenta nunca nació en
    // el servidor (el registro al reservar es silencioso y pudo fallar), la
    // crea en el acto con ese nombre en vez de rebotar el guardado. Si la RPC
    // aún es la vieja (no conoce p_name), la llamada rebota y se reintenta
    // con la firma de siempre, para que las cuentas que sí existen sigan
    // guardando igual. Nunca lanza.
    async function updateClientAccountProfile(email, profile) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean) return null;
            const client = await getClient();
            if (!client) return null;
            const base = {
                p_email: clean,
                p_photo_url: profile && profile.photoUrl ? String(profile.photoUrl) : null,
                p_birth_date: profile && profile.birthDate ? String(profile.birthDate) : null
            };
            const name = profile && profile.name ? String(profile.name).trim() : '';
            // Prueba de propiedad (migración 20261216120400): sin el código
            // de una cita suya, el servidor rechaza el guardado. Si el
            // servidor aún no conoce el parámetro, se reintenta sin él.
            const proof = accountProofCode();
            const withProof = { ...base, p_code: proof };
            let result = name
                ? await client.rpc('update_client_account_profile', { ...withProof, p_name: name })
                : await client.rpc('update_client_account_profile', withProof);
            if (result.error && rpcSignatureMissing(result.error)) {
                result = name
                    ? await client.rpc('update_client_account_profile', { ...base, p_name: name })
                    : await client.rpc('update_client_account_profile', base);
            }
            if (result.error && name) {
                result = await client.rpc('update_client_account_profile', base);
            }
            if (result.error) throw result.error;
            const data = result.data;
            return (data && typeof data === 'object') ? data : null;
        } catch (error) {
            console.warn('[GabyCloud] No se pudo guardar el perfil de la cuenta:', error && error.message ? error.message : error);
            return null;
        }
    }


    // v55: editar el nombre y el correo de la cuenta (el lápiz de «Mi
    // perfil»). Llama a la MISMA RPC con los parámetros nuevos de la
    // migración 20261210050000 (p_new_name / p_new_email). Devuelve
    // { ok:true, account } o { ok:false, reason } con reason:
    // 'duplicate' (el correo nuevo ya tiene otra cuenta), 'unsupported'
    // (el servidor aún no conoce los parámetros nuevos: la migración no
    // se ha aplicado) o 'error'. Nunca lanza.
    async function updateClientAccountIdentity(email, identity) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean) return { ok: false, reason: 'error' };
            const client = await getClient();
            if (!client) return { ok: false, reason: 'error' };
            const identityArgs = {
                p_email: clean,
                p_photo_url: null,
                p_birth_date: null,
                p_name: null,
                p_new_name: identity && identity.newName ? String(identity.newName).trim() : null,
                p_new_email: identity && identity.newEmail ? String(identity.newEmail).trim().toLowerCase() : null
            };
            // Prueba de propiedad (migración 20261216120400): editar la
            // identidad también la exige; sin el parámetro (servidor sin la
            // migración) se reintenta con la firma anterior.
            let result = await client.rpc('update_client_account_profile', { ...identityArgs, p_code: accountProofCode() });
            if (result.error && rpcSignatureMissing(result.error)) {
                result = await client.rpc('update_client_account_profile', identityArgs);
            }
            if (result.error) {
                const message = String(result.error.message || '');
                if (/ya tiene una cuenta/i.test(message)) return { ok: false, reason: 'duplicate' };
                if (result.error.code === 'PGRST202' || /could not find the function|p_new_name|p_new_email/i.test(message)) return { ok: false, reason: 'unsupported' };
                console.warn('[GabyCloud] No se pudo editar la identidad de la cuenta:', message);
                return { ok: false, reason: 'error' };
            }
            const data = result.data;
            return { ok: true, account: (data && typeof data === 'object') ? data : null };
        } catch (error) {
            console.warn('[GabyCloud] No se pudo editar la identidad de la cuenta:', error && error.message ? error.message : error);
            return { ok: false, reason: 'error' };
        }
    }

    // Sube la foto de perfil (data URL comprimida del widget) al bucket
    // público «client-photos» y devuelve su URL pública. Si Storage no está
    // disponible o la migración no creó el bucket, devuelve null y la cuenta
    // queda sin foto (es opcional). Nunca lanza.
    async function uploadClientPhoto(dataUrl) {
        try {
            if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
            const client = await getClient();
            if (!client || !client.storage) return null;
            const blob = await (await fetch(dataUrl)).blob();
            const path = `perfiles/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
            const { error } = await client.storage.from('client-photos').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
            if (error) throw error;
            const { data } = client.storage.from('client-photos').getPublicUrl(path);
            return (data && data.publicUrl) ? data.publicUrl : null;
        } catch (error) {
            console.warn('[GabyCloud] No se pudo subir la foto de perfil:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Avisos dirigidos a la cuenta de ese correo (RPC my_account_notifications):
    // SOLO los de su ficha o de los códigos de sus citas. Devuelve null si la
    // RPC no está disponible, para distinguirlo de «sin avisos».
    async function myAccountNotifications(email) {
        try {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean) return null;
            const client = await getClient();
            if (!client) return null;
            // Sin la prueba de propiedad el servidor devuelve vacío a
            // propósito: null, para distinguirlo de «sin avisos» y que la
            // pantalla se quede con los avisos por código del dispositivo.
            const proof = accountProofCode();
            let { data, error } = await client.rpc('my_account_notifications', { p_email: clean, p_code: proof });
            if (error && rpcSignatureMissing(error)) {
                ({ data, error } = await client.rpc('my_account_notifications', { p_email: clean }));
            }
            if (error) throw error;
            if (!proof && Array.isArray(data) && data.length === 0) return null;
            return (data || []).map(tables.notifications.fromRow);
        } catch (error) {
            console.warn('[GabyCloud] No se pudieron leer los avisos de tu cuenta:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Marca como leídos SOLO los avisos de la cuenta de ese correo (RPC
    // mark_my_account_notifications_read). Nunca lanza.
    async function markAccountNotificationsRead(ids, email) {
        try {
            const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
            const clean = String(email || '').trim().toLowerCase();
            if (!list.length || !clean) return 0;
            const client = await getClient();
            if (!client) return 0;
            let { data, error } = await client.rpc('mark_my_account_notifications_read', { p_ids: list, p_email: clean, p_code: accountProofCode() });
            if (error && rpcSignatureMissing(error)) {
                ({ data, error } = await client.rpc('mark_my_account_notifications_read', { p_ids: list, p_email: clean }));
            }
            if (error) throw error;
            return Array.isArray(data) ? data.length : 0;
        } catch (error) {
            console.warn('[GabyCloud] No se pudieron marcar como leídos los avisos de tu cuenta:', error && error.message ? error.message : error);
            return 0;
        }
    }

    // Aviso al barbero de una reserva en línea (migración 20261202). El aviso
    // del personal que crea el motor al reservar solo vive en este navegador:
    // el sync anónimo no lo puede insertar (notifications_staff_insert exige
    // is_staff()) y sin él el barbero nunca se enteraba en su panel ni por
    // push. La RPC lo crea en el servidor dirigido SOLO al barbero de la cita
    // (idempotente y respetando su preferencia de avisos); aquí se refleja en
    // local con saveState (sin commit, para no reinsertarlo por sync — el
    // mismo patrón que transferClient) y se le envía el push a ese barbero.
    // Se llama DESPUÉS de guardar la reserva, sin bloquear la confirmación.
    // Nunca lanza: si la RPC aún no existe en la base de datos o falla, la
    // cita ya está guardada y el aviso local sigue en este dispositivo.
    async function notifyBarberOfBooking(code) {
        try {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (!cleanCode) return null;
            const client = await getClient();
            if (!client) return null;
            const { data, error } = await client.rpc('notify_barber_new_booking', { p_code: cleanCode });
            if (error) throw error;
            const row = (data && typeof data === 'object') ? data : null;
            if (!row || !row.id) return null;
            const notice = tables.notifications.fromRow(row);
            if (window.GabyData) {
                const state = window.GabyData.getState();
                state.notifications = state.notifications || [];
                // La copia local del aviso (id local) se sustituye por la del
                // servidor: así un guardado posterior desde este dispositivo
                // no lo duplica en la tabla.
                const localIdx = state.notifications.findIndex(n => n.audience === 'staff' && n.type === 'nueva' && n.appointmentCode === cleanCode);
                if (localIdx >= 0) state.notifications[localIdx] = { ...state.notifications[localIdx], ...notice };
                else if (!state.notifications.some(n => n.id === notice.id)) state.notifications.unshift(notice);
                window.GabyData.saveState(state);
            }
            await sendPushForNotification(notice.id, cleanCode);
            return notice;
        } catch (error) {
            console.warn('[GabyCloud] No se pudo crear el aviso del barbero en el servidor:', error && error.message ? error.message : error);
            return null;
        }
    }

    // Preferencias de avisos del cliente por sus códigos de cita (sin cuenta).
    // El servidor solo devuelve las de esos códigos (RPC my_notification_preferences).
    async function myNotificationPreferences(codes) {
        const client = await getClient();
        if (!client || !codes || !codes.length) return [];
        const { data, error } = await client.rpc('my_notification_preferences', { p_codes: codes });
        if (error) raise(error);
        return (data || []).map(tables.notificationPreferences.fromRow);
    }

    // Guarda la preferencia del cliente para UNA cita (RPC SECURITY DEFINER: el
    // visitante no puede escribir en notification_preferences por RLS). Actualiza
    // también el estado local para que la página la respete de inmediato. Nunca
    // lanza: si falla, la preferencia local sigue valiendo en este navegador y se
    // reintentará al abrir la página. Sin configuración de Supabase no hace nada.
    async function setMyNotificationPreference(code, patch) {
        try {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (!cleanCode) return null;
            const values = {
                bookingAlerts: patch && patch.bookingAlerts !== false,
                reminders: patch && patch.reminders !== false,
                messages: patch && patch.messages !== false
            };
            window.GabyData.updateState(state => {
                state.notificationPreferences = state.notificationPreferences || [];
                const row = state.notificationPreferences.find(p => p.appointmentCode === cleanCode);
                if (row) Object.assign(row, values, { updatedAt: new Date().toISOString() });
                else state.notificationPreferences.push({ id: `pref-${cleanCode}`, barberId: null, appointmentCode: cleanCode, ...values, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
            });
            const client = await getClient();
            if (!client) return null;
            const { data, error } = await client.rpc('set_my_notification_preference', {
                p_code: cleanCode,
                p_booking_alerts: values.bookingAlerts,
                p_reminders: values.reminders,
                p_messages: values.messages
            });
            if (error) throw error;
            return data || null;
        } catch (error) {
            console.error('[GabyCloud] No se pudo guardar tu preferencia de avisos en el servidor:', error);
            return null;
        }
    }

    // Guarda la preferencia del barbero con sesión (commit normal: el sync la sube
    // a notification_preferences; RLS solo le deja tocar su propia fila, salvo admin).
    // Devuelve true si se guardó. La usa el panel del personal (staff/admin-pro.js).
    async function saveBarberPreference(barberId, patch) {
        if (!barberId) return false;
        const values = {
            bookingAlerts: patch && patch.bookingAlerts !== false,
            reminders: patch && patch.reminders !== false,
            messages: patch && patch.messages !== false
        };
        return window.GabyData.commit(state => {
            state.notificationPreferences = state.notificationPreferences || [];
            const id = `pref-barber-${barberId}`;
            const row = state.notificationPreferences.find(p => p.id === id);
            if (row) Object.assign(row, values, { updatedAt: new Date().toISOString() });
            else state.notificationPreferences.push({ id, barberId, appointmentCode: null, ...values, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        }, { success: null, error: 'No se pudo guardar la preferencia.' });
    }

    // -------------------------------------------------------------------------
    let ready = Promise.resolve();
    // v101: true cuando la descarga de arranque SÍ se lanzó en esta página
    // (solo entonces el camino rápido de requireStaff tiene sentido: hay
    // una descarga en curso cuyo rol se puede esperar por separado).
    let bootPullStarted = false;
    // Páginas independientes (p. ej. super-admin.html) no cargan shared-data.js:
    // sin GabyData no hay sincronización local, pero GabyCloud debe existir
    // igualmente para el login (getClient/auth). Antes este bloque lanzaba un
    // error y window.GabyCloud nunca se asignaba ("Sin conexión con el servidor").
    if (enabled && window.GabyData && typeof window.GabyData.addCommitHook === 'function') {
        window.GabyData.addCommitHook(push);
        bootPullStarted = true;
        ready = pull().catch(error => {
            console.error('[GabyCloud] Error al descargar datos:', error);
            const warn = () => window.GabyToast && window.GabyToast.show('No se pudo conectar con el servidor. Algunos datos pueden no estar actualizados.', 'warning');
            if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', warn);
            else warn();
        });
    }

    window.GabyCloud = {
        enabled,
        get ready() { return ready; },
        get staffRole() { return staffRole; },
        get isSuperAdmin() { return superAdmin; },
        get superAdmin() { return superAdmin; },
        getClient,
        pull,
        refreshBusySlots,
        signIn,
        signOut,
        updatePassword,
        staffSignIn,
        requireStaff,
        // v103: el panel lo usa para pintar el shell desde el estado
        // local al instante mientras requireStaff valida en paralelo.
        hasLocalDownloadedState,
        appointmentStatus,
        shopCompletedStats,
        myNotifications,
        myNotificationPreferences,
        setMyNotificationPreference,
        saveBarberPreference,
        markNotificationsRead,
        markStaffNotificationsRead,
        get staffSessionId() { return staffSessionId; },
        correctBookingNotice,
        registerPushToken,
        registerClientForAppointment,
        registerClientAccount,
        cancelMyAppointment,
        findClientAccount,
        deleteMyClientAccount,
        myAppointments,
        updateClientAccountProfile,
        updateClientAccountIdentity,
        uploadClientPhoto,
        myAccountNotifications,
        markAccountNotificationsRead,
        notifyBarberOfBooking,
        myAppointmentCodes,
        transferClient,
        transferAppointment,
        requestTransfer,
        respondTransfer,
        deleteAppointment,
        trashReason,
        softDeleteRecord,
        sendPushForNotification,
        friendly
    };
})();
