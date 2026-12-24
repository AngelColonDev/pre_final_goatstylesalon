(function () {
    const app = document.getElementById('admin-app');
    const config = window.AdminPortalConfig || {};
    // Menu agrupado en el orden del trabajo diario. adminOnly: solo lo ve el administrador general.
    const NAV_GROUPS = ['Agenda', 'Clientes', 'Barbería'];
    // PR #18 (super admin): `area` es el área que controla area_permissions
    // (Citas, Calendario, Clientes, Servicios y precios, Pagos, Reportes,
    // Notificaciones, Configuración). Las secciones sin `area` (Inicio,
    // Reseñas, Horarios y bloqueos, Barberos, Negocio) no se bloquean por
    // permisos. 'Pagos' no tiene sección propia en el panel (el pago es
    // presencial): se controla en el servidor (RLS) y en el mantenimiento
    // de la app pública. 'Reportes' vive dentro de Negocio (ver
    // appendBusinessSections) y se bloquea ahí.
    // PR #18 sobre PR #17: la sección 'transfers' (nueva en PR #17) queda
    // bajo el área 'citas': las transferencias son operaciones sobre citas.
    const sections = [
        { id: 'dashboard', label: 'Inicio', icon: 'fa-house', group: 'Agenda' },
        { id: 'appointments', label: 'Citas', icon: 'fa-calendar-check', group: 'Agenda', area: 'citas' },
        { id: 'transfers', label: 'Transferencias', icon: 'fa-arrow-right-arrow-left', group: 'Agenda', area: 'citas' },
        { id: 'calendar', label: 'Calendario', icon: 'fa-calendar-days', group: 'Agenda', area: 'calendario' },
        { id: 'clients', label: 'Clientes', icon: 'fa-users', group: 'Clientes', area: 'clientes' },
        { id: 'reviews', label: 'Reseñas', icon: 'fa-star', group: 'Clientes' },
        { id: 'notifications', label: 'Notificaciones', icon: 'fa-bell', group: 'Clientes', area: 'notificaciones' },
        { id: 'schedule', label: 'Horarios y bloqueos', icon: 'fa-clock', group: 'Barbería' },
        { id: 'services', label: 'Servicios', icon: 'fa-scissors', group: 'Barbería', area: 'servicios' },
        { id: 'profile', label: 'Barberos', icon: 'fa-id-card', group: 'Barbería', adminOnly: true },
        { id: 'inventory', label: 'Negocio', icon: 'fa-boxes-stacked', group: 'Barbería' },
        { id: 'drinks', label: 'Bebidas', icon: 'fa-glass-water', group: 'Barbería', adminOnly: true },
        { id: 'settings', label: 'Configuración', icon: 'fa-gear', group: 'Barbería', area: 'configuracion' }
    ];

    function visibleSections() {
        return sections.filter(section => (!section.adminOnly || isAdmin()) && sectionAllowed(section));
    }

    // ¿Puede este barbero ver la sección? Sin GabySuperAdmin cargado o sin
    // permisos cargados aún, se permite (fail-open): al llegar los permisos
    // se vuelve a dibujar el menú (ver applyPermissionVisibility). El super
    // admin siempre puede entrar. La validación real vive en el servidor.
    function sectionAllowed(section) {
        if (!section.area) return true;
        if (!window.GabySuperAdmin) return true;
        return window.GabySuperAdmin.canAccess(section.area);
    }

    // Oculta o muestra los botones del menú según los permisos, sin redibujar
    // todo el panel (para no borrar lo que el barbero esté escribiendo). Si la
    // sección abierta quedó sin acceso, se muestra el aviso de bloqueo.
    function applyPermissionVisibility() {
        if (!window.GabySuperAdmin || !document.querySelector('.admin-shell')) return;
        app.querySelectorAll('.nav-btn[data-section]').forEach(button => {
            const section = sections.find(item => item.id === button.dataset.section);
            button.style.display = sectionAllowed(section || {}) ? '' : 'none';
        });
        app.querySelectorAll('.nav-group').forEach(group => {
            const buttons = group.querySelectorAll('.nav-btn[data-section]');
            if (!buttons.length) return;
            const anyVisible = Array.from(buttons).some(button => button.style.display !== 'none');
            group.style.display = anyVisible ? '' : 'none';
        });
        if (sectionBlockReason(currentSection)) renderSection();
        // 'Reportes' vive dentro de Negocio (ver appendBusinessSections): si
        // cambia su permiso, la sección en sí no se bloquea pero el bloque de
        // reportes sí, así que Negocio se vuelve a dibujar también.
        else if (currentSection === 'inventory') renderSection();
    }

    // null si la sección se puede abrir; si no, por qué está bloqueada.
    function sectionBlockReason(id) {
        const section = sections.find(item => item.id === id);
        if (!section || !section.area || !window.GabySuperAdmin) return null;
        if (window.GabySuperAdmin.isSuperAdmin && window.GabySuperAdmin.isSuperAdmin()) return null;
        if (!window.GabySuperAdmin.canAccess(section.area)) {
            return { kind: 'denied', label: section.label };
        }
        const maintenance = window.GabySuperAdmin.maintenanceFor
            ? window.GabySuperAdmin.maintenanceFor(section.area) : null;
        if (maintenance) return { kind: 'maintenance', label: section.label, message: maintenance.message, endsAt: maintenance.endsAt };
        return null;
    }

    function renderBlockedSection(blocked) {
        const host = document.getElementById('admin-section-content');
        if (!host) return;
        const eta = blocked.endsAt ? new Date(blocked.endsAt).toLocaleString('es-PR', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '';
        host.innerHTML = blocked.kind === 'maintenance'
            ? `<section class="card" role="status"><div class="section-title">${blocked.label} en mantenimiento</div><p class="item-meta">${blocked.message || 'Esta área no está disponible en este momento. Estamos trabajando para habilitarla pronto.'}</p>${eta ? `<p class="item-meta">Regresa: ${eta}.</p>` : ''}<div class="form-actions"><button class="btn btn-primary" type="button" data-back-dashboard>Volver al inicio</button></div></section>`
            : `<section class="card" role="status"><div class="section-title">No tienes acceso a esta área</div><p class="item-meta">El área ${blocked.label} no está habilitada para tu cuenta. Si crees que es un error, comunícate con la barbería.</p><div class="form-actions"><button class="btn btn-primary" type="button" data-back-dashboard>Volver al inicio</button></div></section>`;
        host.querySelector('[data-back-dashboard]')?.addEventListener('click', () => goToSection('dashboard'));
    }


    function sectionLabel(id) {
        return (sections.find(section => section.id === id) || sections[0]).label;
    }

    let currentSection = 'dashboard';
    let editingClientId = '';
    let editingReviewId = '';
    let editingServiceId = '';
    let editingNewsId = '';
    let editingBarberId = '';
    let selectedClientId = '';
    let editingAppointmentCode = '';
    let viewingAppointmentCode = '';
    let showingNewReview = false;
    let showingNewService = false;
    let showingNewNews = false;
    let showingNewBarber = false;

    function getDb() {
        return window.GabyData.getState();
    }

    // Guarda y muestra un mensaje de éxito o error. message: texto de éxito, o null para no mostrar nada.
    function updateDb(mutator, message) {
        window.GabyData.commit(mutator, {
            success: message === undefined ? 'Cambios guardados correctamente.' : message,
            error: 'No se pudo guardar el cambio. Intenta de nuevo.'
        });
        return getDb();
    }

    // ------------------------------------------------------------------
    // Papelera (Fase 1 del Centro de Soporte): popup de motivo obligatorio
    // para los paneles, la misma regla que el Centro (motivo de la lista +
    // detalles, mínimo 10 caracteres en el motivo final; la RPC
    // soft_delete_record_v2 lo vuelve a exigir en el servidor). Resuelve
    // con el motivo (string) o con null si se cancela. Quien llama registra
    // el motivo en GabyCloud (trashReason) ANTES de quitar el registro del
    // estado: sin motivo, la sincronización no lo manda a la papelera y el
    // cambio se deshace solo. También lo usa admin-pro.js
    // (window.GabyTrashReason).
    // ------------------------------------------------------------------
    const TRASH_REASONS = [
        'Registro duplicado',
        'Error de captura',
        'Contenido incorrecto o desactualizado',
        'Era una prueba del sistema',
        'Ya no se necesita',
        'Otro motivo'
    ];
    function ensureTrashStyles() {
        if (document.getElementById('gt-trash-styles')) return;
        const style = document.createElement('style');
        style.id = 'gt-trash-styles';
        style.textContent = `
            .gt-trash-backdrop { position: fixed; inset: 0; z-index: 7000; background: rgba(0,0,0,.66); display: grid; place-items: center; padding: 1rem; }
            .gt-trash-dialog { width: min(480px, 100%); background: #141414; color: #f5f1e8; border: 1px solid rgba(212,175,55,.35); border-radius: 18px; padding: 1.4rem; box-shadow: 0 24px 60px rgba(0,0,0,.55); font-family: 'Inter', system-ui, sans-serif; }
            .gt-trash-dialog h3 { margin: 0 0 .5rem; font-size: 1.15rem; color: #fff; }
            .gt-trash-dialog p { margin: 0 0 1rem; color: #b9b2a2; font-size: .92rem; line-height: 1.5; }
            .gt-trash-dialog label { display: grid; gap: .4rem; margin-bottom: .9rem; font-size: .85rem; font-weight: 600; color: #e8e2d2; }
            .gt-trash-dialog select, .gt-trash-dialog textarea { background: #0d0d0d; color: #f5f1e8; border: 1px solid rgba(255,255,255,.18); border-radius: 10px; padding: .65rem .75rem; font: inherit; font-weight: 400; width: 100%; box-sizing: border-box; }
            .gt-trash-dialog select:focus, .gt-trash-dialog textarea:focus { outline: 2px solid rgba(212,175,55,.6); border-color: #d4af37; }
            .gt-trash-count { font-size: .78rem !important; margin-top: -.4rem !important; }
            .gt-trash-actions { display: flex; gap: .6rem; justify-content: flex-end; margin-top: 1.1rem; }
            .gt-trash-actions button { border-radius: 10px; padding: .65rem 1.1rem; font: inherit; font-weight: 700; cursor: pointer; border: 1px solid transparent; }
            .gt-trash-cancel { background: transparent; color: #e8e2d2; border-color: rgba(255,255,255,.25) !important; }
            .gt-trash-ok { background: #b3261e; color: #fff; }
            .gt-trash-ok:disabled { opacity: .45; cursor: not-allowed; }
        `;
        document.head.appendChild(style);
    }
    function askTrashReason(options) {
        const opts = options || {};
        ensureTrashStyles();
        return new Promise(resolve => {
            const backdrop = document.createElement('div');
            backdrop.className = 'gt-trash-backdrop';
            backdrop.innerHTML = `
                <div class="gt-trash-dialog" role="dialog" aria-modal="true" aria-label="Enviar a la papelera">
                    <h3></h3>
                    <p class="gt-trash-body"></p>
                    <label>Motivo
                        <select class="gt-trash-select">${TRASH_REASONS.map(r => `<option value="${r}">${r}</option>`).join('')}</select>
                    </label>
                    <label>Detalles
                        <textarea class="gt-trash-text" rows="3" placeholder="Detalles del motivo (obligatorio si eliges «Otro motivo»)…"></textarea>
                    </label>
                    <p class="gt-trash-count"></p>
                    <div class="gt-trash-actions">
                        <button type="button" class="gt-trash-cancel">Cancelar</button>
                        <button type="button" class="gt-trash-ok" disabled>Enviar a la papelera</button>
                    </div>
                </div>`;
            backdrop.querySelector('h3').textContent = opts.title || 'Enviar a la papelera';
            backdrop.querySelector('.gt-trash-body').textContent = opts.body || 'No se borrará de verdad: quedará en la Papelera del Centro de Soporte con tu motivo registrado y el super administrador podrá restaurarlo.';
            const select = backdrop.querySelector('.gt-trash-select');
            const text = backdrop.querySelector('.gt-trash-text');
            const count = backdrop.querySelector('.gt-trash-count');
            const okBtn = backdrop.querySelector('.gt-trash-ok');
            if (opts.confirmText) okBtn.textContent = opts.confirmText;
            const done = value => { backdrop.remove(); resolve(value); };
            const composed = () => {
                const preset = select.value;
                const extra = text.value.trim();
                if (preset === 'Otro motivo') return extra;
                return extra ? `${preset} — ${extra}` : preset;
            };
            const validate = () => {
                const reason = composed();
                const ok = reason.trim().length >= 10;
                okBtn.disabled = !ok;
                count.textContent = `${reason.trim().length} / 10 caracteres mínimo del motivo`;
                return ok ? reason.trim() : null;
            };
            select.addEventListener('change', validate);
            text.addEventListener('input', validate);
            backdrop.querySelector('.gt-trash-cancel').addEventListener('click', () => done(null));
            okBtn.addEventListener('click', () => { const r = validate(); if (r) done(r); });
            backdrop.addEventListener('click', event => { if (event.target === backdrop) done(null); });
            document.body.appendChild(backdrop);
            validate();
            try { select.focus(); } catch (_) { /* sin foco no pasa nada */ }
        });
    }
    window.GabyTrashReason = askTrashReason;

    function isAdmin() {
        return config.mode === 'admin';
    }

    function barberLabel(barber) {
        return barber.alias && barber.alias !== barber.name ? `${barber.name} (${barber.alias})` : barber.name;
    }

    function barberName(id) {
        const barber = getDb().barbers.find(item => item.id === id);
        return barber ? barberLabel(barber) : id;
    }

    function toNumber(value) {
        const match = String(value || '').replace(/[^\d.]/g, '');
        return Number(match || 0);
    }

    function formatDateTime(value) {
        if (!value) return '-';
        return new Date(value).toLocaleString('es-PR', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        });
    }

    function daysWithBarbershop(client) {
        if (!client?.registeredAt) return 0;
        return Math.max(1, Math.floor((Date.now() - new Date(client.registeredAt).getTime()) / 86400000));
    }

    function parseLocalDate(dateStr) {
        if (!dateStr) return null;
        const [year, month, day] = String(dateStr).split('-').map(Number);
        if (!year || !month || !day) return null;
        const date = new Date(year, month - 1, day);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function calculateAge(birthDate) {
        const birth = parseLocalDate(birthDate);
        if (!birth) return null;
        const today = new Date();
        let age = today.getFullYear() - birth.getFullYear();
        const monthDiff = today.getMonth() - birth.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age -= 1;
        return age;
    }

    function isClientMinor(client) {
        const age = calculateAge(client?.birthDate);
        return age !== null && age < 18;
    }

    // Sello llamativo de MENOR DE EDAD (v55): el mismo que ve el cliente en
    // su perfil. El ⓘ lleva al Protocolo de menores del personal. Devuelve
    // '' si el cliente no es menor o no se conoce su fecha de nacimiento.
    function minorStampHtml(client, compact = false) {
        if (!isClientMinor(client)) return '';
        return `<span class="minor-stamp${compact ? ' minor-stamp-sm' : ''}"><span>Menor de edad</span><a href="../../protocolo-menores.html" aria-label="Protocolo de menores" title="Protocolo de menores">ⓘ</a></span>`;
    }

    // Cliente de una cita buscando también por nombre/correo (la ficha de
    // las reservas en línea puede no estar enlazada por id todavía).
    function clientForAppointment(appointment) {
        if (!appointment) return null;
        const db = getDb();
        return db.clients.find(client => client.id === appointment.clientId)
            || db.clients.find(client => client.name === appointment.client)
            || (appointment.clientEmail ? db.clients.find(client => client.email && client.email === appointment.clientEmail) : null)
            || null;
    }

    function daysUntilBirthday(birthDate) {
        const birth = parseLocalDate(birthDate);
        if (!birth) return null;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        let next = new Date(today.getFullYear(), birth.getMonth(), birth.getDate());
        if (next < today) next = new Date(today.getFullYear() + 1, birth.getMonth(), birth.getDate());
        return Math.round((next - today) / 86400000);
    }

    function formatBirthdayCountdown(birthDate) {
        const days = daysUntilBirthday(birthDate);
        if (days === null) return '';
        if (days === 0) return 'Es hoy';
        if (days === 1) return 'Es mañana';
        return `Faltan ${days} días`;
    }

    function formatBirthDate(birthDate) {
        const birth = parseLocalDate(birthDate);
        if (!birth) return '-';
        return birth.toLocaleDateString('es-PR', { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function formatMembershipDuration(days) {
        if (!days || days < 1) return 'Nuevo cliente';
        if (days < 30) return `${days} día${days === 1 ? '' : 's'}`;
        const years = Math.floor(days / 365);
        const months = Math.floor((days % 365) / 30);
        const remDays = Math.floor((days % 365) % 30);
        if (years > 0) {
            return months > 0 ? `${years} año${years === 1 ? '' : 's'}, ${months} mes${months === 1 ? '' : 'es'}` : `${years} año${years === 1 ? '' : 's'}`;
        }
        return remDays > 0 ? `${months} mes${months === 1 ? '' : 'es'}, ${remDays} día${remDays === 1 ? '' : 's'}` : `${months} mes${months === 1 ? '' : 'es'}`;
    }

    function getAppointments() {
        const db = getDb();
        return isAdmin() ? db.appointments : db.appointments.filter(item => item.barber === config.role);
    }

    function getClients() {
        const db = getDb();
        if (isAdmin()) return db.clients;
        const ids = new Set(getAppointments().map(item => item.clientId));
        return db.clients.filter(client => ids.has(client.id) || client.preferredBarber === config.role);
    }

    // Identidad canónica del barbero (2026-12-16): el rol del panel es el id
    // público ('gaby', 'darialex', 'wilo'); el id de la base de datos sale de
    // la colección barbers ('gabriel', 'darialex', 'wilo'): primero por id
    // exacto; si no, por alias/slug/primer nombre. Sin nombres a mano.
    function dbBarberId() {
        const role = String(config.role || '');
        const barbers = getDb().barbers || [];
        const byId = barbers.find(item => item.id === role);
        if (byId) return byId.id;
        const wanted = role.toLowerCase();
        const match = barbers.find(item => String(item.slug || '').toLowerCase() === wanted
            || String(item.alias || '').toLowerCase() === wanted
            || String(item.name || '').toLowerCase().split(/\s+/)[0] === wanted);
        return match ? match.id : role;
    }

    function getReviews() {
        // Regla del dueño (2026-12-16): cada barbero ve SOLO sus reseñas
        // (barber_id = su id de la base de datos), también el administrador
        // general en su panel. Fuera el filtro por nombre («includes»).
        const db = getDb();
        const mine = dbBarberId();
        return db.reviews.filter(item => item.barberId === mine);
    }

    // Cada barbero vende y administra sus propios productos; el admin general ve todos.
    function getProducts() {
        const products = getDb().products || [];
        return isAdmin() ? products : products.filter(item => item.barberId === config.role);
    }

    function absoluteUrl(path) {
        try {
            return new URL(path, window.location.href).href;
        } catch (error) {
            return path;
        }
    }

    function renderDirectLinkCard({ title, description, path, icon, shareText }) {
        const url = absoluteUrl(path);
        const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText || title}: ${url}`)}`;
        return `
            <div class="direct-link-card">
                <div class="direct-link-icon"><i class="fas ${icon || 'fa-link'}"></i></div>
                <div>
                    <div class="direct-link-title">${title}</div>
                    <div class="direct-link-desc">${description}</div>
                </div>
                <div class="direct-link-url" title="${escapeAttr(url)}"><i class="fas fa-link"></i><span>${url}</span></div>
                <div class="direct-link-actions">
                    <button class="btn btn-ghost" type="button" data-copy-link="${escapeAttr(url)}"><i class="fas fa-copy"></i><span>Copiar link</span></button>
                    <a class="btn btn-whatsapp" href="${whatsappHref}" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp"></i><span>Compartir</span></a>
                    <a class="btn btn-primary" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square"></i><span>Abrir</span></a>
                </div>
            </div>
        `;
    }

    function renderBarberDirectLinks() {
        const barber = getBarbers().find(item => item.id === config.role);
        const name = barber ? (barber.alias || barber.name) : 'tu perfil';
        return `
            <section class="card" style="margin-top: 18px;">
                <div class="section-title">Tus links directos</div>
                <div class="direct-links">
                    ${renderDirectLinkCard({ title: 'Perfil público', description: `Comparte el perfil de ${name} con fotos, contacto, productos y reseñas.`, path: `../../barber.html?id=${config.role}`, icon: 'fa-id-badge', shareText: `Mira el perfil de ${name} en Goat Style Salón` })}
                    ${renderDirectLinkCard({ title: 'Reservar contigo', description: `Abre la página de reservas con ${name} ya seleccionado.`, path: `../../booking.html?barber=${config.role}`, icon: 'fa-calendar-check', shareText: `Reserva tu cita con ${name}` })}
                </div>
            </section>
        `;
    }

    async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return;
        }
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
    }

    document.addEventListener('click', event => {
        const button = event.target.closest('[data-copy-link]');
        if (!button) return;
        copyText(button.dataset.copyLink).then(() => {
            const label = button.querySelector('span');
            button.classList.add('copied');
            if (label) label.textContent = 'Copiado';
            window.setTimeout(() => {
                button.classList.remove('copied');
                if (label) label.textContent = 'Copiar link';
            }, 1800);
        }).catch(() => window.prompt('Copia este link:', button.dataset.copyLink));
    });

    // Si un formulario no se envia por un campo obligatorio vacio, se avisa con un mensaje.
    let lastInvalidAt = 0;
    document.addEventListener('invalid', event => {
        if (Date.now() - lastInvalidAt < 800) return;
        lastInvalidAt = Date.now();
        const label = event.target.closest('.form-group')?.querySelector('.form-label')?.textContent?.trim();
        window.GabyData.toast(`Completa el campo obligatorio${label ? `: <strong>${label}</strong>` : ''}.`, 'warning');
    }, true);

    // Leyenda de campos obligatorios en los formularios del panel.
    function addRequiredLegends() {
        document.querySelectorAll('#admin-app form').forEach(form => {
            if (!form.querySelector('[required]') || form.querySelector('.required-legend')) return;
            const legend = document.createElement('p');
            legend.className = 'required-legend';
            legend.innerHTML = 'Los campos marcados con <b>*</b> son obligatorios.';
            form.insertBefore(legend, form.firstElementChild);
        });
    }

    function getProviders() {
        return getDb().providers;
    }

    function getServices() {
        return getDb().services;
    }

    // v91: nombre de los servicios de una cita tal como se MUESTRA (idioma
    // activo de la app); el texto guardado en la cita no se toca.
    function svcLabel(text) {
        return (window.GabyBooking && window.GabyBooking.displayServiceNames) ? window.GabyBooking.displayServiceNames(text, getDb()) : (text || '');
    }

    function getNews() {
        const db = getDb();
        return isAdmin() ? db.news : db.news.filter(item => item.authorId === config.role);
    }

    function getBarbers() {
        return getDb().barbers;
    }

    function makeStatus(status) {
        if (status === 'APROBADA' || status === 'Activo' || status === 'online') return 'online';
        if (status === 'PENDIENTE') return 'pending';
        return 'offline';
    }

    function getClientById(id) {
        return getDb().clients.find(client => client.id === id);
    }

    function getAppointmentByCode(code) {
        return getDb().appointments.find(appointment => appointment.code === code) || null;
    }

    function getClientFromAppointment(code) {
        const appointment = getAppointmentByCode(code);
        if (!appointment) return null;
        const db = getDb();
        return db.clients.find(client => client.id === appointment.clientId || client.name === appointment.client || client.email === appointment.email) || null;
    }

    function normalizePhoneNumber(phone) {
        const digits = String(phone || '').replace(/\D/g, '');
        if (!digits) return '';
        if (digits.length === 10) return `1${digits}`;
        if (digits.length === 11 && digits.startsWith('1')) return digits;
        return digits;
    }

    function buildAppointmentNotification(appointment, client) {
        const firstName = (appointment.client || 'cliente').split(' ')[0];
        const status = appointment.status || 'PENDIENTE';
        const service = appointment.service ? svcLabel(appointment.service) : 'tu servicio';
        const barber = barberName(appointment.barber);
        const dateTime = formatDateTime(appointment.dateTime);
        const messages = {
            APROBADA: `Hola ${firstName}, te confirmamos que tu cita para ${service} con ${barber}, pautada para ${dateTime}, ha sido aprobada. Te esperamos en GOAT Style Salón. Si necesitas algún ajuste, respondeme a la mayor brevedad.`,
            RECHAZADA: `Hola ${firstName}, queremos informarte que tu solicitud de cita para ${service} con ${barber}, pautada para ${dateTime}, fue rechazada. Si deseas, puedes comunicarte con nosotros para coordinar una nueva fecha disponible.`,
            CANCELADA: `Hola ${firstName}, te notificamos que tu cita para ${service} con ${barber}, pautada para ${dateTime}, ha sido cancelada. Si deseas reprogramarla, con gusto podemos ayudarte a encontrar otro espacio.`,
            PENDIENTE: `Hola ${firstName}, tu cita para ${service} con ${barber}, pautada para ${dateTime}, se encuentra pendiente de confirmación. Te estaremos notificando tan pronto tengamos el estatus final.`,
            COMPLETADA: `Hola ${firstName}, gracias por visitarnos para ${service} con ${barber}. Si quieres, deja tu reseña en la página (sección Reseñas). ¡Te esperamos pronto!`,
            NO_SHOW: `Hola ${firstName}, te esperábamos para ${service} con ${barber} el ${dateTime} y no pudimos atenderte. Si deseas reprogramar, con gusto te ayudamos.`
        };
        return messages[status] || messages.PENDIENTE;
    }

    function notifyAppointmentClient(code) {
        const appointment = getAppointmentByCode(code);
        if (!appointment) {
            window.alert('No se encontro la cita seleccionada.');
            return;
        }
        const client = getClientFromAppointment(code);
        const message = buildAppointmentNotification(appointment, client);
        const phone = normalizePhoneNumber(client?.phone || appointment.clientPhone);
        if (phone) {
            window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
            return;
        }
        if (client?.email) {
            const subject = encodeURIComponent(`Actualización de cita ${appointment.code}`);
            window.location.href = `mailto:${client.email}?subject=${subject}&body=${encodeURIComponent(message)}`;
            return;
        }
        window.alert('Esta cita no tiene teléfono ni email registrado para enviar una notificación.');
    }

    function buildCancellationChargeMessage(appointment, client) {
        const firstName = (appointment.client || 'cliente').split(' ')[0];
        const service = appointment.service ? svcLabel(appointment.service) : 'tu servicio';
        return `Hola ${firstName}, registramos la cancelación de tu cita para ${service}. Según nuestras políticas, esta cancelación puede generar cargos por cancelación tardía. Si deseas revisar el balance o reprogramar, comunícate con nosotros a la mayor brevedad.`;
    }

    function contactAppointmentClient(code) {
        const client = getClientFromAppointment(code);
        const appointment = getAppointmentByCode(code);
        const phone = normalizePhoneNumber(client?.phone || appointment?.clientPhone);
        if (phone) {
            window.location.href = `tel:+${phone}`;
            return;
        }
        if (client?.email) {
            const subject = encodeURIComponent(`Contacto sobre cita ${appointment?.code || ''}`);
            window.location.href = `mailto:${client.email}?subject=${subject}`;
            return;
        }
        window.alert('Este cliente no tiene teléfono ni email registrado para contactarlo.');
    }

    function sendCancellationChargeMessage(code) {
        const appointment = getAppointmentByCode(code);
        if (!appointment) {
            window.alert('No se encontro la cita seleccionada.');
            return;
        }
        const client = getClientFromAppointment(code);
        const message = buildCancellationChargeMessage(appointment, client);
        const phone = normalizePhoneNumber(client?.phone || appointment.clientPhone);
        if (phone) {
            window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
            return;
        }
        if (client?.email) {
            const subject = encodeURIComponent(`Cargo por cancelación de cita ${appointment.code}`);
            window.location.href = `mailto:${client.email}?subject=${subject}&body=${encodeURIComponent(message)}`;
            return;
        }
        window.alert('Este cliente no tiene teléfono ni email registrado para enviar el mensaje de cancelación.');
    }

    function cancellationAlertKey() {
        return isAdmin() ? 'admin' : (config.role || 'staff');
    }

    function getPendingCancellationAlert() {
        const key = cancellationAlertKey();
        return getAppointments()
            .filter(item => item.status === 'CANCELADA' && item.canceledByClient && !(item.cancellationAlertSeenBy || []).includes(key))
            .slice()
            .sort((a, b) => new Date(b.canceledAt || b.dateTime || 0) - new Date(a.canceledAt || a.dateTime || 0))[0] || null;
    }

    function getLatestClientCancellation() {
        return getAppointments()
            .filter(item => item.status === 'CANCELADA' && item.canceledByClient)
            .slice()
            .sort((a, b) => new Date(b.canceledAt || b.dateTime || 0) - new Date(a.canceledAt || a.dateTime || 0))[0] || null;
    }

    function renderPersistentCancellationNotice() {
        const pending = getPendingCancellationAlert();
        const appointment = pending || getLatestClientCancellation();
        if (!appointment) return '';
        // Si ya no está pendiente para este usuario es porque ya tocó OK:
        // no se le vuelve a mostrar el mismo aviso.
        if (!pending && (appointment.cancellationAlertSeenBy || []).includes(cancellationAlertKey())) return '';
        const client = getClientFromAppointment(appointment.code);
        return `
            <div class="cancel-persistent-alert">
                <div class="cancel-persistent-copy">
                    <span class="cancel-persistent-emoji">⚠️</span>
                    <div>
                        <strong>${appointment.client || 'Cliente'}</strong>
                        <p>El cliente ha cancelado su cita.</p>
                        <div class="item-meta">${svcLabel(appointment.service)} · ${formatDateTime(appointment.canceledAt || appointment.dateTime)}</div>
                        <div class="item-meta">${client?.phone || client?.email || 'Sin contacto registrado'}</div>
                    </div>
                </div>
                <div class="cancel-persistent-actions">
                    <button class="btn btn-ghost" type="button" data-persistent-cancel-ok="${appointment.code}">OK</button>
                    <button class="btn btn-ghost" type="button" data-persistent-cancel-contact="${appointment.code}">Contactar al cliente</button>
                    <button class="btn btn-primary" type="button" data-persistent-cancel-message="${appointment.code}">Mandar mensaje</button>
                </div>
            </div>
        `;
    }

    function markCancellationAlertSeen(code) {
        const key = cancellationAlertKey();
        updateDb(db => {
            const appointment = db.appointments.find(item => item.code === code);
            if (!appointment) return;
            if (!Array.isArray(appointment.cancellationAlertSeenBy)) appointment.cancellationAlertSeenBy = [];
            if (!appointment.cancellationAlertSeenBy.includes(key)) appointment.cancellationAlertSeenBy.push(key);
        }, null);
    }

    function closeCancellationAlert(acknowledge = false) {
        const overlay = document.getElementById('cancellation-alert-modal');
        if (!overlay) return;
        const code = overlay.dataset.code;
        if (acknowledge && code) {
            markCancellationAlertSeen(code);
        }
        overlay.setAttribute('hidden', 'hidden');
        overlay.classList.remove('active');
        overlay.style.display = 'none';
        overlay.dataset.code = '';
    }

    function showCancellationAlertPopup() {
        const overlay = document.getElementById('cancellation-alert-modal');
        if (!overlay) return;
        const appointment = getPendingCancellationAlert();
        if (!appointment) {
            overlay.setAttribute('hidden', 'hidden');
            overlay.classList.remove('active');
            overlay.style.display = 'none';
            overlay.dataset.code = '';
            return;
        }
        const client = getClientFromAppointment(appointment.code);
        document.getElementById('cancellation-alert-name').innerText = appointment.client || 'Cliente';
        document.getElementById('cancellation-alert-copy').innerText = 'El cliente ha cancelado su cita.';
        document.getElementById('cancellation-alert-details').innerText = `${svcLabel(appointment.service)} · ${formatDateTime(appointment.canceledAt || appointment.dateTime)}`;
        document.getElementById('cancellation-alert-contact').innerText = client?.phone || client?.email || 'Sin contacto registrado';
        overlay.dataset.code = appointment.code;
        overlay.removeAttribute('hidden');
        overlay.style.display = 'flex';
        overlay.classList.add('active');
    }
    function renderCancellationAlertBanner() {
        const host = document.getElementById('admin-section-content');
        if (!host) return;
        const appointment = getPendingCancellationAlert();
        const existing = document.getElementById('cancellation-inline-alert');
        if (!appointment) {
            if (existing) existing.remove();
            return;
        }
        const client = getClientFromAppointment(appointment.code);
        const markup = `
            <div class="cancel-inline-alert" id="cancellation-inline-alert">
                <div class="cancel-inline-alert-copy">
                    <div class="cancel-inline-alert-emoji">⚠️</div>
                    <div>
                        <strong>${appointment.client || 'Cliente'}</strong>
                        <p>El cliente ha cancelado su cita.</p>
                        <div class="item-meta">${svcLabel(appointment.service)} · ${formatDateTime(appointment.canceledAt || appointment.dateTime)}</div>
                        <div class="item-meta">${client?.phone || client?.email || 'Sin contacto registrado'}</div>
                    </div>
                </div>
                <div class="cancel-inline-alert-actions">
                    <button class="btn btn-ghost" type="button" data-inline-cancel-ok="${appointment.code}">OK</button>
                    <button class="btn btn-ghost" type="button" data-inline-cancel-contact="${appointment.code}">Contactar al cliente</button>
                    <button class="btn btn-primary" type="button" data-inline-cancel-message="${appointment.code}">Mandar mensaje</button>
                </div>
            </div>
        `;
        if (existing) {
            existing.outerHTML = markup;
        } else {
            host.insertAdjacentHTML('afterbegin', markup);
        }
        document.querySelector('[data-inline-cancel-ok]')?.addEventListener('click', event => {
            markCancellationAlertSeen(event.currentTarget.dataset.inlineCancelOk);
            renderSection();
        });
        document.querySelector('[data-inline-cancel-contact]')?.addEventListener('click', event => {
            contactAppointmentClient(event.currentTarget.dataset.inlineCancelContact);
        });
        document.querySelector('[data-inline-cancel-message]')?.addEventListener('click', event => {
            sendCancellationChargeMessage(event.currentTarget.dataset.inlineCancelMessage);
        });
    }

    function bindCancellationAlertActions() {
        const overlay = document.getElementById('cancellation-alert-modal');
        if (!overlay) return;
        const ok = document.getElementById('cancellation-alert-ok');
        const contact = document.getElementById('cancellation-alert-contact-btn');
        const message = document.getElementById('cancellation-alert-message-btn');
        const close = document.getElementById('cancellation-alert-close');
        if (ok) ok.onclick = () => { closeCancellationAlert(true); renderSection(); };
        if (close) close.onclick = () => { closeCancellationAlert(true); renderSection(); };
        if (contact) contact.onclick = () => {
            const code = overlay.dataset.code;
            if (!code) return;
            contactAppointmentClient(code);
        };
        if (message) message.onclick = () => {
            const code = overlay.dataset.code;
            if (!code) return;
            sendCancellationChargeMessage(code);
        };
    }

    function escapeAttr(value) {
        return String(value || '').replace(/"/g, '&quot;');
    }

    function topEfficientBarbers() {
        const appointments = getDb().appointments;
        const barbers = getDb().barbers;
        return barbers.map(barber => {
            const ownAppointments = appointments.filter(item => item.barber === barber.id);
            const approved = ownAppointments.filter(item => item.status === 'APROBADA').length;
            const pending = ownAppointments.filter(item => item.status === 'PENDIENTE').length;
            const efficiency = ownAppointments.length ? Math.round((approved / ownAppointments.length) * 100) : 0;
            const revenue = ownAppointments.reduce((sum, item) => sum + toNumber(item.service?.includes('VIP') ? 99 : 35), 0);
            return {
                id: barber.id,
                name: barberLabel(barber),
                approved,
                pending,
                total: ownAppointments.length,
                efficiency,
                revenue
            };
        }).sort((a, b) => b.efficiency - a.efficiency || b.approved - a.approved);
    }

    function topProducts() {
        return getProducts().slice().sort((a, b) => b.sold - a.sold);
    }

    function topClients() {
        const clients = getDb().clients;
        const appointments = getDb().appointments;
        return clients.map(client => {
            const ownAppointments = appointments.filter(item => item.clientId === client.id || item.client === client.name);
            return {
                id: client.id,
                name: client.name,
                phone: client.phone || '-',
                total: ownAppointments.length,
                days: daysWithBarbershop(client),
                favoriteService: ownAppointments[0]?.service || client.haircut || '-'
            };
        }).sort((a, b) => b.total - a.total).slice(0, 5);
    }

    function renderShell() {
        app.innerHTML = `
            <div class="admin-shell">
                <aside class="sidebar">
                    <div class="brand-block">
                        <img class="brand-logo" src="https://res.cloudinary.com/dtw3qx4qq/image/upload/f_auto,q_auto,w_160/v1783972135/b3a13ac1-cac2-4367-9c0d-5946397d4ff9-removebg-preview_xhkncw.png" alt="Logo GOAT Style Salón">
                        <h1>${config.role === 'darialex' ? 'Darialex Style' : config.role === 'miguel' ? 'Miguelo Style' : config.role === 'bombe' ? 'Bombe Style' : 'Goat Style Salón'}</h1>
                        <p>${config.title}</p>
                    </div>
                    <nav class="side-nav" aria-label="Menú del panel">
                        ${NAV_GROUPS.map(group => {
                            const items = visibleSections().filter(section => section.group === group);
                            return items.length ? `
                                <div class="nav-group">
                                    <div class="nav-group-label">${group}</div>
                                    ${items.map(section => `
                                        <button class="nav-btn ${section.id === currentSection ? 'active' : ''}" type="button" data-section="${section.id}" ${section.id === currentSection ? 'aria-current="page"' : ''}>
                                            <i class="fas ${section.icon}"></i>
                                            <span>${section.label}</span>
                                            ${navBadge(section.id)}
                                        </button>
                                    `).join('')}
                                </div>` : '';
                        }).join('')}
                    </nav>
                    <div class="nav-footer">
                        <a class="nav-btn" href="../../index.html"><i class="fas fa-arrow-left"></i><span>Página principal</span></a>
                        <div class="nav-group ap-panels">
                            <div class="nav-group-label">Paneles</div>
                            <button class="nav-btn ap-panels-btn" type="button" data-panels-open aria-haspopup="dialog"><i class="fas fa-user-tie"></i><span>Todos los paneles</span><i class="fas fa-chevron-right ap-panels-chevron" aria-hidden="true"></i></button>
                        </div>
                        <button class="nav-btn nav-logout" type="button" data-staff-logout><i class="fas fa-right-from-bracket"></i><span>Cerrar sesión</span></button>
                    </div>
                </aside>
                <div class="nav-backdrop" data-nav-close></div>
                <main class="content">
                    <div class="mobile-bar">
                        <button class="mobile-menu-btn" type="button" data-nav-open aria-label="Abrir menú"><i class="fas fa-bars"></i></button>
                        <strong class="mobile-bar-title">${sectionLabel(currentSection)}</strong>
                        ${pendingBadgeTotal() ? `<button class="mobile-bar-pending" type="button" data-section-jump="appointments" aria-label="Citas por aprobar">${pendingBadgeTotal()}</button>` : ''}
                        <button class="mobile-bar-refresh" type="button" data-panel-refresh aria-label="Actualizar los datos del panel"><i class="fas fa-arrows-rotate" aria-hidden="true"></i></button>
                    </div>
                    <div class="topbar">
                        <div>
                            <div class="topbar-title">${config.title}</div>
                            <div class="topbar-subtitle">${config.subtitle}</div>
                        </div>
                        <div class="topbar-actions">
                            <button class="btn btn-ghost panel-refresh-btn" type="button" data-panel-refresh aria-label="Actualizar los datos del panel"><i class="fas fa-arrows-rotate" aria-hidden="true"></i> Actualizar</button>
                            <a class="btn btn-primary btn-back-home" href="../../index.html">Regresar a la página principal</a>
                        </div>
                    </div>
                    ${renderPersistentCancellationNotice()}<div id="admin-section-content"></div>
                </main>
            </div>
            <div class="cancel-modal-overlay" id="cancellation-alert-modal" hidden>
                <div class="cancel-modal-card">
                    <button class="cancel-modal-close" id="cancellation-alert-close" type="button"><i class="fas fa-times"></i></button>
                    <div class="cancel-modal-emoji">⚠️</div>
                    <h2 id="cancellation-alert-name"></h2>
                    <p id="cancellation-alert-copy"></p>
                    <div class="cancel-modal-meta" id="cancellation-alert-details"></div>
                    <div class="cancel-modal-meta" id="cancellation-alert-contact"></div>
                    <div class="cancel-modal-actions">
                        <button class="btn btn-ghost" id="cancellation-alert-ok" type="button">OK</button>
                        <button class="btn btn-ghost" id="cancellation-alert-contact-btn" type="button">Contactar al cliente</button>
                        <button class="btn btn-primary" id="cancellation-alert-message-btn" type="button">Mandar mensaje</button>
                    </div>
                </div>
            </div>
        `;

        app.querySelectorAll('.nav-btn[data-section]').forEach(button => {
            button.addEventListener('click', () => goToSection(button.dataset.section));
        });
        app.querySelector('[data-section-jump]')?.addEventListener('click', event => goToSection(event.currentTarget.dataset.sectionJump));
        app.querySelector('[data-nav-open]')?.addEventListener('click', () => setNavOpen(true));
        app.querySelector('[data-nav-close]')?.addEventListener('click', () => setNavOpen(false));
        app.querySelector('[data-staff-logout]')?.addEventListener('click', staffLogout);
        app.querySelector('[data-panels-open]')?.addEventListener('click', openPanelsSelector);
        bindCancellationAlertActions();
        bindPersistentCancellationNotice();
    }

    // Botones del aviso persistente de cancelación (el que se ve al entrar
    // al panel). Se enlazan tras pintar el shell, igual que los de la
    // ventana modal: OK marca el aviso como visto por este usuario y lo
    // quita; Contactar llama al teléfono del cliente; Mandar mensaje abre
    // WhatsApp con el mensaje de cancelación ya escrito.
    function bindPersistentCancellationNotice() {
        app.querySelector('[data-persistent-cancel-ok]')?.addEventListener('click', event => {
            markCancellationAlertSeen(event.currentTarget.dataset.persistentCancelOk);
            renderShell();
            renderSection();
        });
        app.querySelector('[data-persistent-cancel-contact]')?.addEventListener('click', event => {
            contactAppointmentClient(event.currentTarget.dataset.persistentCancelContact);
        });
        app.querySelector('[data-persistent-cancel-message]')?.addEventListener('click', event => {
            sendCancellationChargeMessage(event.currentTarget.dataset.persistentCancelMessage);
        });
    }

    // PR #17 (A): un solo botón "Todos los paneles" que abre un selector con
    // los 5 paneles. Antes eran 3 botones siempre visibles en el pie del menú.
    // Cada panel es una página distinta y valida su propia sesión al entrar,
    // así que el login por barbero no cambia.
    const PANELS = [
        { folder: 'gaby', label: 'Panel de Gaby', role: 'gabriel', note: 'Gabriel Andrés Ortiz (Gaby) · Administrador general' },
        { folder: 'darialex', label: 'Panel de Darialex', role: 'darialex', note: 'Darialex Rivera Aponte (Tazmania)' },
        { folder: 'bombe', label: 'Panel de Bombe', role: 'bombe', note: 'Ángel Yadiel Berríos Maldonado (Bombe)' },
        { folder: 'wilo', label: 'Panel de Wilo', role: 'wilo', note: 'Wilo' },
        { folder: 'miguel', label: 'Panel de Miguelo', role: 'miguel', note: 'Miguel A. Robles Bernardi (Miguelo)' }
    ];

    function openPanelsSelector() {
        closePanelsSelector();
        const overlay = document.createElement('div');
        overlay.className = 'admin-modal-overlay active ap-panels-modal';
        overlay.id = 'ap-panels-modal';
        overlay.innerHTML = `<div class="admin-modal-card" role="dialog" aria-modal="true" aria-label="Todos los paneles">
            <button class="admin-modal-close" type="button" data-panels-close aria-label="Cerrar"><i class="fas fa-times"></i></button>
            <div class="section-title">Todos los paneles</div>
            <p class="item-meta" style="margin-bottom:14px;">Cambia de panel. Cada panel pide su propia sesión.</p>
            <div class="ap-panels-list">
                ${PANELS.map(panel => `<a class="nav-btn ap-panels-item ${config.role === panel.role ? 'active' : ''}" href="../${panel.folder}/index.html" ${config.role === panel.role ? 'aria-current="page"' : ''}><i class="fas fa-user-tie"></i><span><strong>${panel.label}</strong><small>${panel.note}</small></span>${config.role === panel.role ? '<em class="ap-panels-current">Actual</em>' : ''}</a>`).join('')}
            </div>
        </div>`;
        document.body.appendChild(overlay);
        overlay.querySelector('[data-panels-close]').addEventListener('click', closePanelsSelector);
        overlay.addEventListener('click', event => { if (event.target === overlay) closePanelsSelector(); });
        document.addEventListener('keydown', onPanelsEscape);
        setNavOpen(false);
    }

    function onPanelsEscape(event) {
        if (event.key === 'Escape') closePanelsSelector();
    }

    function closePanelsSelector() {
        document.getElementById('ap-panels-modal')?.remove();
        document.removeEventListener('keydown', onPanelsEscape);
    }

    function pendingBadgeTotal() {
        if (!window.GabyAdminPro || !window.GabyBooking) return 0;
        return window.GabyAdminPro.badge('appointments', proContext());
    }

    // Menu lateral en el celular (se abre con el boton de tres rayas).
    function setNavOpen(open) {
        document.body.classList.toggle('nav-open', open);
        const toggle = app.querySelector('[data-nav-open]');
        if (toggle) toggle.setAttribute('aria-expanded', String(open));
    }

    // Cambia de seccion sin redibujar el menu: el menu no se mueve ni vuelve arriba.
    function goToSection(id) {
        if (!visibleSections().some(section => section.id === id)) return;
        const changed = id !== currentSection;
        currentSection = id;
        app.querySelectorAll('.nav-btn[data-section]').forEach(button => {
            const active = button.dataset.section === id;
            button.classList.toggle('active', active);
            if (active) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
        const title = app.querySelector('.mobile-bar-title');
        if (title) title.textContent = sectionLabel(id);
        const wasOpen = document.body.classList.contains('nav-open');
        setNavOpen(false);
        renderSection();
        // En el celular el menu se cierra y se muestra el inicio de la seccion escogida.
        if (wasOpen && changed) window.scrollTo(0, 0);
    }

    async function staffLogout() {
        if (!window.confirm('¿Cerrar sesión en este dispositivo?')) return;
        if (window.GabyCloud && window.GabyCloud.enabled) await window.GabyCloud.signOut();
        window.GabySecurity.endStaffSession();
        document.body.classList.remove('nav-open');
        window.GabyData.toast('Sesión cerrada.', 'success');
        window.setTimeout(() => { window.location.href = '../../index.html'; }, 600);
    }

    // Redibuja todo (por ejemplo, al guardar o al llegar datos nuevos) sin mover la pagina ni el menu.
    // v101 (2026-12-23): firma del aviso fijo de cancelación que el shell
    // mostraría AHORA ('' si no mostraría ninguno). Si coincide con lo que
    // ya hay pintado, el shell no hace falta reconstruirlo.
    function cancellationSignature() {
        const alert = getPendingCancellationAlert();
        if (alert) return String(alert.appointmentCode || '');
        const latest = getLatestClientCancellation();
        if (latest && !hasSeenCancellation(latest)) return String(latest.code || '');
        return '';
    }
    function domCancellationSignature() {
        const button = document.querySelector('[data-persistent-cancel-ok]');
        return button ? String(button.getAttribute('data-persistent-cancel-ok') || '') : '';
    }

    // v101: actualiza SOLO los contadores del shell (insignias de la
    // navegación y de la barra móvil) sin tocar el resto del DOM.
    // Devuelve false cuando la estructura tendría que cambiar (la
    // insignia móvil aparece o desaparece): entonces manda el repintado
    // completo de siempre.
    function patchShellBadges() {
        if (!app || !app.querySelector('.admin-shell')) return false;
        const total = pendingBadgeTotal();
        let mobile = app.querySelector('.mobile-bar-pending');
        // v103: la insignia móvil de pendientes se inserta o se retira
        // EN SITIO (en la v101 su aparición/desaparición devolvía false
        // y obligaba a reconstruir el shell entero en pleno toque). El
        // nodo nuevo es el mismo que pinta renderShell(), con su mismo
        // salto a «Citas», y su texto es el número, como en el shell.
        if (total && !mobile) {
            const refresh = app.querySelector('.mobile-bar .mobile-bar-refresh');
            if (!refresh) return false;
            refresh.insertAdjacentHTML('beforebegin', `<button class="mobile-bar-pending" type="button" data-section-jump="appointments" aria-label="Citas por aprobar">${total}</button>`);
            mobile = app.querySelector('.mobile-bar-pending');
            mobile.addEventListener('click', event => goToSection(event.currentTarget.dataset.sectionJump));
        } else if (!total && mobile) {
            mobile.remove();
            mobile = null;
        }
        if (mobile) mobile.textContent = String(total);
        app.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
            const count = window.GabyAdminPro && typeof window.GabyAdminPro.badge === 'function'
                ? window.GabyAdminPro.badge(btn.getAttribute('data-section'), proContext()) : 0;
            const span = btn.querySelector('.ap-nav-badge');
            if (count) {
                if (span) span.textContent = String(count);
                else btn.insertAdjacentHTML('beforeend', `<span class="ap-nav-badge">${count}</span>`);
            } else if (span) span.remove();
        });
        return true;
    }

    // v101: refresco del shell EN SITIO. Devuelve true si bastó con
    // parchear los contadores (el caso común al tocar un botón: solo
    // cambian los números). Si el aviso fijo de cancelación cambió o la
    // estructura de insignias no cuadra, devuelve false y refreshPanel()
    // reconstruye el shell como siempre.
    function refreshShellInPlace() {
        // v106 (2026-12-24) — CAMBIO E: esta función NUNCA lanza. Su
        // contrato ya era «false = reconstruir el shell»; si algo dentro
        // revienta (firma de cancelación, insignias, insignia de un
        // barbero…), se devuelve false y manda la reconstrucción, en vez
        // de matar el refresco entero antes de repintar la sección.
        try {
            if (!app || !app.querySelector('.admin-shell')) return false;
            if (cancellationSignature() !== domCancellationSignature()) return false;
            return patchShellBadges();
        } catch (error) {
            console.warn('[Panel] El parche del shell falló; se reconstruye el shell:', error);
            return false;
        }
    }

    function refreshPanel() {
        const navScroll = app.querySelector('.side-nav')?.scrollTop || 0;
        const pageScroll = window.scrollY;
        const navOpen = document.body.classList.contains('nav-open');
        // v101: si solo cambiaron los contadores, el shell se parchea en
        // sitio (sin innerHTML: no se pierde el foco, no parpadea la barra
        // y no se reconstruye la navegación por cada toque).
        // v106 (2026-12-24) — CAMBIO E: el refresco del shell va AISLADO
        // del repintado de la sección. Antes, cualquier excepción en esta
        // mitad (shell) abortaba refreshPanel() ANTES de renderSection()
        // y la vista abierta se quedaba con los datos viejos hasta que el
        // barbero navegaba a otra sección y volvía — el arranque y la
        // navegación pintan la sección directamente, por eso solo se
        // notaba en la vista actual. Ahora la sección se repinta SIEMPRE.
        try {
            if (!refreshShellInPlace()) renderShell();
        } catch (error) {
            console.warn('[Panel] No se pudo refrescar el shell; la sección se repinta igualmente:', error);
            try { renderShell(); } catch (_) { /* la sección se repinta abajo igualmente */ }
        }
        renderSection();
        const sideNav = app.querySelector('.side-nav');
        if (sideNav) sideNav.scrollTop = navScroll;
        if (navOpen) setNavOpen(true);
        window.scrollTo(0, pageScroll);
    }

    function renderDashboard() {
        const appointments = getAppointments();
        const clients = getClients();
        const reviews = getReviews();
        const products = topProducts();
        const barbers = topEfficientBarbers();
        const topRequestedClients = topClients();
        const activeServices = getServices().filter(service => service.active).length;
        const approvedRevenue = appointments
            .filter(item => item.status === 'APROBADA')
            .reduce((sum, item) => sum + (item.services || [item.service]).reduce((subtotal, name) => subtotal + toNumber(getServices().find(service => service.name === name || service.nameEs === name)?.price || 0), 0), 0);
        const monthlyTrend = [22, 28, 31, 36, 30, 40, 44];
        const serviceMix = getServices().slice(0, 4);
        const peakPoints = topRequestedClients.map((client, index) => ({
            x: 26 + (index * 52),
            y: Math.max(34, 150 - (client.total * 18))
        }));
        const approvedCount = appointments.filter(item => item.status === 'APROBADA').length;
        const pendingCount = appointments.filter(item => item.status === 'PENDIENTE').length;
        const otherCount = appointments.length - approvedCount - pendingCount;
        const cancellationAlerts = appointments
            .filter(item => item.status === 'CANCELADA' && item.canceledByClient)
            .slice()
            .sort((a, b) => new Date(b.canceledAt || b.dateTime || 0) - new Date(a.canceledAt || a.dateTime || 0))
            .slice(0, 5);
        const approvedDeg = (approvedCount / Math.max(appointments.length, 1)) * 360;
        const pendingDeg = ((approvedCount + pendingCount) / Math.max(appointments.length, 1)) * 360;

        document.getElementById('admin-section-content').innerHTML = `
            <div class="stats-grid">
                <div class="card stat">Citas visibles<strong>${appointments.length}</strong></div>
                <div class="card stat">Pendientes<strong>${appointments.filter(item => item.status === 'PENDIENTE').length}</strong></div>
                <div class="card stat">Clientes activos<strong>${clients.length}</strong></div>
                <div class="card stat">Ingresos aprobados<strong>$${approvedRevenue}</strong></div>
            </div>
            <div class="two-col" style="margin-top: 18px;">
                <section class="card">
                    <div class="section-title">Alertas de cancelación</div>
                    <div class="list-grid">
                        ${cancellationAlerts.length ? cancellationAlerts.map(item => `
                            <div class="mini-card">
                                <strong>${item.client}</strong>
                                <div class="item-meta" style="margin-top: 8px;">Canceló ${svcLabel(item.service)}</div>
                                <div class="item-meta" style="margin-top: 8px;">${barberName(item.barber)} · ${formatDateTime(item.canceledAt || item.dateTime)}</div>
                                <div class="item-meta" style="margin-top: 8px;">Código ${item.code}</div>
                            </div>
                        `).join('') : '<div class="empty">No hay cancelaciones recientes hechas por clientes.</div>'}
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">Barberos más eficientes</div>
                    <div class="grid-cards">
                        ${barbers.map(item => `
                            <div class="mini-card">
                                <strong>${item.name}</strong>
                                <div class="item-meta" style="margin-top: 8px;">Eficiencia ${item.efficiency}%</div>
                                <div class="item-meta" style="margin-top: 8px;">Aprobadas ${item.approved} · Pendientes ${item.pending}</div>
                                <div class="item-meta" style="margin-top: 8px;">Ingresos estimados $${item.revenue}</div>
                            </div>
                        `).join('')}
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">Productos más vendidos</div>
                    <div class="grid-cards">
                        ${products.slice(0, 4).map(item => `
                            <div class="mini-card">
                                <strong>${item.name}</strong>
                                <div class="item-meta" style="margin-top: 8px;">Vendidos ${item.sold}</div>
                                <div class="item-meta" style="margin-top: 8px;">Stock ${item.stock} · ${item.price}</div>
                            </div>
                        `).join('')}
                    </div>
                </section>
            </div>
            <div class="two-col" style="margin-top: 18px;">
                <section class="card">
                    <div class="section-title">Clientes que más solicitan servicios</div>
                    <div class="list-grid">
                        ${topRequestedClients.map(item => `
                            <div class="mini-card">
                                <strong>${item.name}</strong>
                                <div class="item-meta" style="margin-top: 8px;">Solicitudes ${item.total} · ${item.phone}</div>
                                <div class="item-meta" style="margin-top: 8px;">${item.days} días con la barbería · ${item.favoriteService}</div>
                            </div>
                        `).join('')}
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">Estadísticas generales</div>
                    <div class="grid-cards">
                        <div class="mini-card"><strong>${reviews.length}</strong><div class="item-meta" style="margin-top: 8px;">Reseñas recibidas</div></div>
                        <div class="mini-card"><strong>${reviews.filter(item => item.status === 'PENDIENTE').length}</strong><div class="item-meta" style="margin-top: 8px;">Reseñas pendientes</div></div>
                        <div class="mini-card"><strong>${activeServices}</strong><div class="item-meta" style="margin-top: 8px;">Servicios activos</div></div>
                        <div class="mini-card"><strong>${getDb().news.length}</strong><div class="item-meta" style="margin-top: 8px;">Publicaciones en noticias</div></div>
                        <div class="mini-card"><strong>${getProviders().length}</strong><div class="item-meta" style="margin-top: 8px;">Proveedores registrados</div></div>
                    </div>
                </section>
            </div>
            <div class="two-col" style="margin-top: 18px;">
                <section class="card">
                    <div class="section-title">Gráfica lineal de reservas</div>
                    <svg class="chart-svg" viewBox="0 0 360 180" role="img" aria-label="Tendencia de reservas">
                        <polyline class="chart-line" points="${monthlyTrend.map((value, index) => `${24 + (index * 52)},${158 - (value * 2.4)}`).join(' ')}"></polyline>
                        ${monthlyTrend.map((value, index) => `<circle class="chart-point" cx="${24 + (index * 52)}" cy="${158 - (value * 2.4)}" r="5"></circle>`).join('')}
                    </svg>
                </section>
                <section class="card">
                    <div class="section-title">Gráfica de puntos de clientes</div>
                    <svg class="chart-svg" viewBox="0 0 360 180" role="img" aria-label="Clientes frecuentes">
                        ${peakPoints.map(point => `<circle class="chart-scatter" cx="${point.x}" cy="${point.y}" r="7"></circle>`).join('')}
                    </svg>
                    <div class="item-meta" style="margin-top: 12px;">Cada punto representa un cliente frecuente y su intensidad de visitas.</div>
                </section>
            </div>
            <div class="two-col" style="margin-top: 18px;">
                <section class="card">
                    <div class="section-title">Barras de servicios más pedidos</div>
                    <div class="bars compact-bars">
                        ${serviceMix.map(service => `<div class="bar compact-bar" style="height: ${Math.max(56, service.requests * 3)}px;"><span>${window.GabyData.serviceDisplayName(service).split(' ')[0]}</span></div>`).join('')}
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">Gráfica circular de estados</div>
                    <div class="donut-wrap">
                        <div class="donut-chart" style="background: conic-gradient(var(--accent) 0deg ${approvedDeg}deg, #f1be5d ${approvedDeg}deg ${pendingDeg}deg, #e16666 ${pendingDeg}deg 360deg);">
                            <div class="donut-center">${appointments.length}</div>
                        </div>
                        <div class="list-grid" style="flex: 1;">
                            <div class="item-meta">Aprobadas: ${approvedCount}</div>
                            <div class="item-meta">Pendientes: ${pendingCount}</div>
                            <div class="item-meta">Rechazadas/otras: ${otherCount}</div>
                        </div>
                    </div>
                </section>
            </div>
            ${renderBarberDirectLinks()}
        `;
    }

    function renderClients() {
        const clients = getClients();
        const selected = selectedClientId ? getClientById(selectedClientId) : null;

        document.getElementById('admin-section-content').innerHTML = `
            <div class="two-col">
                <section class="card">
                    <div class="section-title">Clientes</div>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Nombre</th><th>Teléfono</th><th>Días</th><th>Barbero</th><th>Acciones</th></tr></thead>
                            <tbody>
                                ${clients.length ? clients.map(client => `
                                    <tr>
                                        <td>${client.name}${isClientMinor(client) ? ' <span class="status-pill offline" style="padding: 2px 8px;">Menor</span>' : ''}</td>
                                        <td>${client.phone || '-'}</td>
                                        <td>${daysWithBarbershop(client)}</td>
                                        <td>${barberName(client.preferredBarber || 'gabriel')}</td>
                                        <td>
                                            <button class="action-btn approve" data-client-edit="${client.id}">Editar</button>
                                            <button class="action-btn reject" data-client-view="${client.id}">Ver</button>
                                        </td>
                                    </tr>
                                `).join('') : '<tr><td colspan="5" class="empty">No hay clientes.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">${editingClientId ? 'Editar cliente' : selected ? 'Detalle del cliente' : 'Selecciona un cliente'}</div>
                    ${editingClientId ? renderClientForm(clients.find(client => client.id === editingClientId)) : selected ? renderClientDetails(selected) : '<div class="empty">Pulsa editar o ver para trabajar con un cliente.</div>'}
                </section>
            </div>
        `;
        bindClientActions();
    }

    function renderClientForm(client) {
        if (!client) return '<div class="empty">Cliente no encontrado.</div>';
        return `
            <form id="client-form" class="form-grid">
                <div class="form-group"><label class="form-label">Nombre completo</label><input class="form-input" id="client-name" value="${escapeAttr(client.name)}"></div>
                <div class="form-group"><label class="form-label">Correo</label><input class="form-input" id="client-email" value="${escapeAttr(client.email)}"></div>
                <div class="form-group"><label class="form-label">Teléfono</label><input class="form-input" id="client-phone" value="${escapeAttr(client.phone || '')}"></div>
                <div class="form-group"><label class="form-label">Fecha de nacimiento</label><input class="form-input" type="date" id="client-birthdate" value="${escapeAttr(client.birthDate || '')}"></div>
                <div class="form-group"><label class="form-label">Recorte</label><input class="form-input" id="client-haircut" value="${escapeAttr(client.haircut || '')}"></div>
                <div class="form-group"><label class="form-label">Barba</label><input class="form-input" id="client-beard" value="${escapeAttr(client.beard || '')}"></div>
                <div class="form-group full">
                    <label class="form-label">Barbero asignado</label>
                    <select class="form-input" id="client-barber">
                        ${getBarbers().map(barber => `<option value="${barber.id}" ${client.preferredBarber === barber.id ? 'selected' : ''}>${barberLabel(barber)}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group full"><div class="item-meta">${daysWithBarbershop(client)} días con la barbería</div></div>
                <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">Guardar cliente</button><button class="btn btn-ghost" type="button" id="cancel-client-edit">Cancelar</button></div></div>
            </form>
        `;
    }

    function renderClientDetails(client) {
        const appointments = getDb().appointments.filter(item => item.clientId === client.id || item.client === client.name);
        const age = calculateAge(client.birthDate);
        const phone = normalizePhoneNumber(client.phone);
        const minor = age !== null && age < 18;
        return `
            <div class="list-grid">
                <div class="mini-card">
                    <strong>${client.name}</strong>
                    <div class="item-meta" style="margin-top: 8px;">${client.email}</div>
                    <div class="item-meta" style="margin-top: 8px;">${client.phone || 'Sin teléfono registrado'}</div>
                    ${phone ? `
                        <div class="status-row" style="margin-top: 10px;">
                            <a class="action-btn approve" href="tel:+${phone}">Llamar</a>
                            <a class="action-btn notify" href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
                        </div>
                    ` : ''}
                </div>
                <div class="mini-card">
                    <strong>Edad y cumpleaños</strong>
                    <div class="item-meta" style="margin-top: 8px;">
                        ${age !== null ? `Edad ${age} años` : 'Edad no disponible'}
                        ${age !== null ? `<span class="status-pill ${minor ? 'offline' : 'online'}" style="margin-left: 8px; padding: 2px 8px;">${minor ? 'Menor de edad' : 'Mayor de edad'}</span>` : ''}
                    </div>
                    <div class="item-meta" style="margin-top: 8px;">${client.birthDate ? `Nacio el ${formatBirthDate(client.birthDate)} · ${formatBirthdayCountdown(client.birthDate)}` : 'Fecha de nacimiento no disponible'}</div>
                    ${minor ? `<div style="margin-top: 10px;">${minorStampHtml(client)}</div>` : ''}
                    ${minor ? '<div class="status-pill offline" style="margin-top: 10px; display: block;">Aviso: cliente menor de edad. Evita lenguaje fuerte y temas delicados frente a esta persona.</div>' : ''}
                </div>
                <div class="mini-card"><strong>Perfil</strong><div class="item-meta" style="margin-top: 8px;">Recorte ${client.haircut || '-'}</div><div class="item-meta" style="margin-top: 8px;">Barba ${client.beard || '-'}</div><div class="item-meta" style="margin-top: 8px;">Miembro desde hace ${formatMembershipDuration(daysWithBarbershop(client))} (${daysWithBarbershop(client)} días)</div></div>
                <div class="mini-card"><strong>Historial</strong>${appointments.length ? appointments.map(item => `<div class="item-meta" style="margin-top: 8px;">${svcLabel(item.service)} · ${item.status} · ${formatDateTime(item.dateTime)}</div>`).join('') : '<div class="item-meta" style="margin-top: 8px;">Sin citas registradas.</div>'}</div>
            </div>
        `;
    }

    function bindClientActions() {
        document.querySelectorAll('[data-client-edit]').forEach(button => {
            button.addEventListener('click', () => {
                editingClientId = button.dataset.clientEdit;
                selectedClientId = '';
                renderSection();
            });
        });
        document.querySelectorAll('[data-client-view]').forEach(button => {
            button.addEventListener('click', () => {
                selectedClientId = button.dataset.clientView;
                editingClientId = '';
                renderSection();
            });
        });
        const form = document.getElementById('client-form');
        if (form) {
            form.addEventListener('submit', event => {
                event.preventDefault();
                updateDb(db => {
                    const client = db.clients.find(item => item.id === editingClientId);
                    if (!client) return;
                    client.name = document.getElementById('client-name').value.trim();
                    client.email = document.getElementById('client-email').value.trim();
                    client.phone = document.getElementById('client-phone').value.trim();
                    client.birthDate = document.getElementById('client-birthdate').value;
                    client.haircut = document.getElementById('client-haircut').value.trim();
                    client.beard = document.getElementById('client-beard').value.trim();
                    client.preferredBarber = document.getElementById('client-barber').value;
                });
                editingClientId = '';
                renderSection();
            });
            document.getElementById('cancel-client-edit').addEventListener('click', () => {
                editingClientId = '';
                renderSection();
            });
        }
    }

    function renderReviewsSection() {
        const reviews = getReviews();
        const editing = reviews.find(item => item.id === editingReviewId);
        const formOpen = Boolean(editing) || showingNewReview;
        document.getElementById('admin-section-content').innerHTML = `
            <section class="card">
                <div class="section-title-row">
                    <div class="section-title">Moderación de reseñas</div>
                    <button class="btn btn-primary" type="button" id="toggle-new-review">+ Añadir reseña</button>
                </div>
                <div class="direct-links" style="margin-top: 6px;">
                    ${renderDirectLinkCard({ title: 'Link directo para reseñas', description: 'Envíalo a tus clientes después del servicio para que dejen su reseña.', path: '../../index.html#resenas', icon: 'fa-star', shareText: 'Cuéntanos cómo te fue en Goat Style Salón y deja tu reseña' })}
                </div>
                <div class="list-grid" style="margin-top: 14px;">
                    ${reviews.map(item => `
                        <article class="feed-card">
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
                                <div>
                                    <h4>${item.clientName}</h4>
                                    <div class="item-meta">${item.barber} · ${formatDateTime(item.createdAt)}</div>
                                </div>
                                <span class="status-pill ${makeStatus(item.status || 'PENDIENTE')}">${item.status || 'PENDIENTE'}</span>
                            </div>
                            <p>${item.text}</p>
                            <div class="form-actions">
                                <button class="action-btn approve" data-review-status="${item.id}:APROBADA">Aceptar</button>
                                <button class="action-btn reject" data-review-status="${item.id}:RECHAZADA">Rechazar</button>
                                <button class="action-btn approve" data-review-edit="${item.id}">Editar</button>
                            </div>
                        </article>
                    `).join('')}
                </div>
            </section>
            <div class="admin-modal-overlay ${formOpen ? 'active' : ''}" id="review-modal">
                <div class="admin-modal-card">
                    <button class="admin-modal-close" type="button" id="close-review-modal"><i class="fas fa-times"></i></button>
                    <div class="section-title">${editing ? 'Editar reseña' : 'Añadir reseña manualmente'}</div>
                    <form id="review-form-admin" class="form-grid">
                        <div class="form-group"><label class="form-label">Cliente</label><input class="form-input" id="review-client-name" value="${escapeAttr(editing?.clientName || '')}" required></div>
                        <div class="form-group"><label class="form-label">Barbero</label><input class="form-input" id="review-barber-name" value="${escapeAttr(editing?.barber || barberName(config.role))}" required></div>
                        <div class="form-group"><label class="form-label">Puntuación</label><input class="form-input" id="review-rating-admin" type="number" min="1" max="5" value="${escapeAttr(editing?.rating || 5)}" required></div>
                        <div class="form-group"><label class="form-label">Estado</label><select class="form-input" id="review-status-admin"><option value="PENDIENTE">Pendiente</option><option value="APROBADA">Aprobada</option><option value="RECHAZADA">Rechazada</option></select></div>
                        <div class="form-group full"><label class="form-label">Texto</label><textarea class="form-input" id="review-text-admin" rows="5" required>${editing?.text || ''}</textarea></div>
                        <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">${editing ? 'Guardar reseña' : 'Crear reseña'}</button><button class="btn btn-ghost" type="button" id="cancel-review-edit">Cancelar</button></div></div>
                    </form>
                </div>
            </div>
        `;
        document.getElementById('review-status-admin').value = editing?.status || 'APROBADA';
        bindReviewActions();
    }

    function setReviewStatus(review, status) {
        if (window.GabyBooking) {
            window.GabyBooking.setReviewStatus(review, status);
        } else {
            const eligible = review.publishConsent === true || (review.publishConsent == null && !review.appointmentCode);
            if (eligible && review.status !== 'APROBADA' && status === 'APROBADA') review.publishedAt ||= new Date().toISOString();
            review.status = status;
        }
    }

    function bindReviewActions() {
        document.querySelectorAll('[data-review-status]').forEach(button => {
            button.addEventListener('click', () => {
                const [id, status] = button.dataset.reviewStatus.split(':');
                updateDb(db => {
                    const review = db.reviews.find(item => item.id === id);
                    if (review) setReviewStatus(review, status);
                }, `Reseña marcada como ${status}.`);
                renderSection();
            });
        });
        document.querySelectorAll('[data-review-edit]').forEach(button => {
            button.addEventListener('click', () => {
                editingReviewId = button.dataset.reviewEdit;
                renderSection();
            });
        });
        const toggleNew = document.getElementById('toggle-new-review');
        if (toggleNew) toggleNew.addEventListener('click', () => {
            showingNewReview = true;
            renderSection();
        });
        const closeModal = () => {
            editingReviewId = '';
            showingNewReview = false;
            renderSection();
        };
        const closeBtn = document.getElementById('close-review-modal');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        const modalOverlay = document.getElementById('review-modal');
        if (modalOverlay) modalOverlay.addEventListener('click', event => {
            if (event.target === modalOverlay) closeModal();
        });
        const form = document.getElementById('review-form-admin');
        if (form) form.addEventListener('submit', event => {
            event.preventDefault();
            updateDb(db => {
                const payload = {
                    clientName: document.getElementById('review-client-name').value.trim(),
                    barber: document.getElementById('review-barber-name').value.trim(),
                    rating: document.getElementById('review-rating-admin').value,
                    text: document.getElementById('review-text-admin').value.trim(),
                    status: document.getElementById('review-status-admin').value
                };
                if (editingReviewId) {
                    const review = db.reviews.find(item => item.id === editingReviewId);
                    if (review) {
                        setReviewStatus(review, payload.status);
                        Object.assign(review, payload);
                    }
                } else {
                    const review = { ...payload, id: window.GabyData.makeId('review'), createdAt: new Date().toISOString(), status: 'PENDIENTE' };
                    setReviewStatus(review, payload.status);
                    db.reviews.unshift(review);
                }
            });
            editingReviewId = '';
            showingNewReview = false;
            renderSection();
        });
        const cancel = document.getElementById('cancel-review-edit');
        if (cancel) cancel.addEventListener('click', () => {
            editingReviewId = '';
            showingNewReview = false;
            renderSection();
        });
    }

    function renderAppointmentsSection() {
        const appointments = getAppointments();
        const selectedClient = selectedClientId ? getClientById(selectedClientId) : null;
        document.getElementById('admin-section-content').innerHTML = `
            <div class="two-col">
                <section class="card">
                    <div class="section-title-row"><div class="section-title">Citas</div><button class="btn btn-ghost" type="button" data-panel-refresh><i class="fas fa-arrows-rotate"></i> Actualizar</button></div>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Código</th><th>Cliente</th><th>Servicio</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead>
                            <tbody>
                                ${appointments.map(item => `
                                    <tr>
                                        <td>${item.code}</td>
                                        <td>${item.client}</td>
                                        <td>${svcLabel(item.service)}</td>
                                        <td>${formatDateTime(item.dateTime)}</td>
                                        <td><span class="status-pill ${makeStatus(item.status)}">${item.status}</span></td>
                                        <td>
                                            <div class="appointment-action-stack">
                                                <div class="appointment-quick-actions">
                                                    <button class="action-btn approve" data-appointment-status="${item.code}:APROBADA">Aceptar</button>
                                                    <button class="action-btn reject" data-appointment-status="${item.code}:RECHAZADA">Rechazar</button>
                                                    <button class="action-btn pending" data-appointment-status="${item.code}:PENDIENTE">Pendiente</button>
                                                </div>
                                                <div class="appointment-extra-actions">
                                                    <button class="action-btn approve" data-appointment-edit="${item.code}">Editar</button>
                                                    <button class="action-btn reject" data-appointment-client="${item.code}">Ver cliente</button>
                                                    <button class="action-btn notify" data-appointment-notify="${item.code}">Notificar cliente</button>
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </section>
                <section class="card">
                    <div class="section-title">Gestión de cita</div>
                    ${renderAppointmentSide(selectedClient)}
                </section>
            </div>
        `;
        bindAppointmentActions();
    }

    function renderAppointmentSide(client) {
        const appointment = editingAppointmentCode ? getAppointmentByCode(editingAppointmentCode) : null;
        const appointmentForClient = viewingAppointmentCode ? getAppointmentByCode(viewingAppointmentCode) : null;
        if (appointment) {
            return `
                <form id="appointment-form" class="form-grid">
                    <div class="form-group"><label class="form-label">Servicio</label><input class="form-input" id="appointment-service" value="${escapeAttr(appointment.service)}"></div>
                    <div class="form-group"><label class="form-label">Fecha</label><input class="form-input" id="appointment-date" type="datetime-local" value="${escapeAttr(appointment.dateTime)}"></div>
                    <div class="form-group"><label class="form-label">Estado</label><select class="form-input" id="appointment-status"><option value="PENDIENTE">Pendiente</option><option value="APROBADA">Aprobada</option><option value="RECHAZADA">Rechazada</option><option value="CANCELADA">Cancelada</option></select></div>
                    <div class="form-group"><label class="form-label">Barbero</label><select class="form-input" id="appointment-barber">${getBarbers().map(barber => `<option value="${barber.id}" ${barber.id === appointment.barber ? 'selected' : ''}>${barberLabel(barber)}</option>`).join('')}</select></div>
                    <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">Guardar cita</button><button class="btn btn-ghost" type="button" id="cancel-appointment-edit">Cancelar</button><button class="btn btn-ghost" type="button" id="notify-appointment-client">Notificar cliente</button></div></div>
                </form>
            `;
        }
        if (client) return renderClientDetails(client);
        if (appointmentForClient) {
            return `
                <div class="list-grid">
                    <div class="mini-card"><strong>${appointmentForClient.client}</strong><div class="item-meta" style="margin-top: 8px;">Teléfono: ${client?.phone || 'No registrado'}</div><div class="item-meta" style="margin-top: 8px;">Barbero: ${barberName(appointmentForClient.barber)}</div></div>
                    <div class="mini-card"><strong>Cita seleccionada</strong><div class="item-meta" style="margin-top: 8px;">${svcLabel(appointmentForClient.service)}</div><div class="item-meta" style="margin-top: 8px;">${formatDateTime(appointmentForClient.dateTime)}</div><div class="item-meta" style="margin-top: 8px;">Estado ${appointmentForClient.status}</div></div>
                    <div class="mini-card"><strong>Código</strong><div class="item-meta" style="margin-top: 8px;">${appointmentForClient.code}</div><div class="item-meta" style="margin-top: 8px;">Cliente sin perfil completo, pero la cita sigue visible.</div></div>
                </div>
            `;
        }
        return '<div class="empty">Usa "Ver cliente" o "Editar" para gestionar una cita.</div>';
    }

    function bindAppointmentActions() {
        document.querySelectorAll('[data-appointment-edit]').forEach(button => {
            button.addEventListener('click', () => {
                editingAppointmentCode = button.dataset.appointmentEdit;
                viewingAppointmentCode = '';
                selectedClientId = '';
                renderSection();
            });
        });
        document.querySelectorAll('[data-appointment-client]').forEach(button => {
            button.addEventListener('click', () => {
                viewingAppointmentCode = button.dataset.appointmentClient;
                const client = getClientFromAppointment(viewingAppointmentCode);
                selectedClientId = client?.id || '';
                editingAppointmentCode = '';
                renderSection();
            });
        });
        document.querySelectorAll('[data-appointment-notify]').forEach(button => {
            button.addEventListener('click', () => {
                notifyAppointmentClient(button.dataset.appointmentNotify);
            });
        });
        document.querySelectorAll('[data-appointment-status]').forEach(button => {
            button.addEventListener('click', () => {
                const [code, status] = button.dataset.appointmentStatus.split(':');
                updateDb(db => {
                    const appointment = db.appointments.find(item => item.code === code);
                    if (!appointment) return;
                    appointment.status = status;
                    appointment.barberName = barberName(appointment.barber);
                }, `Cita ${code} marcada como ${status}.`);
                renderSection();
            });
        });
        const form = document.getElementById('appointment-form');
        if (form) {
            const appointment = getAppointmentByCode(editingAppointmentCode);
            document.getElementById('appointment-status').value = appointment?.status || 'PENDIENTE';
            form.addEventListener('submit', event => {
                event.preventDefault();
                updateDb(db => {
                    const target = db.appointments.find(item => item.code === editingAppointmentCode);
                    if (!target) return;
                    target.service = document.getElementById('appointment-service').value.trim();
                    target.dateTime = document.getElementById('appointment-date').value;
                    target.status = document.getElementById('appointment-status').value;
                    target.barber = document.getElementById('appointment-barber').value;
                    target.barberName = barberName(target.barber);
                });
                editingAppointmentCode = '';
                renderSection();
            });
            document.getElementById('cancel-appointment-edit').addEventListener('click', () => {
                editingAppointmentCode = '';
                renderSection();
            });
            const notifyButton = document.getElementById('notify-appointment-client');
            if (notifyButton) {
                notifyButton.addEventListener('click', () => {
                    notifyAppointmentClient(editingAppointmentCode);
                });
            }
        }
    }

    function renderCalendar() {
        const appointments = getAppointments().slice().sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
        document.getElementById('admin-section-content').innerHTML = `
            <section class="card">
                <div class="section-title">Calendario</div>
                <div class="list-grid">
                    ${appointments.length ? appointments.map(item => `
                        <div class="mini-card">
                            <strong>${formatDateTime(item.dateTime)}</strong>
                            <div class="item-meta" style="margin-top: 8px;">${item.client} · ${svcLabel(item.service)}</div>
                            <div class="item-meta" style="margin-top: 8px;">${barberName(item.barber)} · ${item.status}</div>
                        </div>
                    `).join('') : '<div class="empty">No hay eventos en calendario.</div>'}
                </div>
            </section>
        `;
    }

    function renderServicesSection() {
        const services = getServices();
        const editing = services.find(item => item.id === editingServiceId);
        const formOpen = Boolean(editing) || showingNewService;
        document.getElementById('admin-section-content').innerHTML = `
            <section class="card">
                <div class="section-title-row">
                    <div class="section-title">Servicios</div>
                    <button class="btn btn-primary" type="button" id="toggle-new-service">+ Añadir servicio</button>
                </div>
                <div class="grid-cards">
                    ${services.map(item => `
                        <div class="mini-card">
                            <strong>${window.GabyData.serviceDisplayName(item)}</strong>
                            <div class="item-meta" style="margin-top: 8px;">${item.price} · ${item.duration} · Duración: ${Number(item.minutes) || 40} min</div>
                            <div class="item-meta" style="margin-top: 8px;">Solicitudes ${item.requests || 0}</div>
                            <div class="form-actions">
                                <button class="action-btn approve" data-service-edit="${item.id}">Editar</button>
                                <button class="action-btn approve" data-service-toggle="${item.id}">${item.active ? 'Desactivar' : 'Activar'}</button>
                                <button class="action-btn reject" data-service-delete="${item.id}">Papelera</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </section>
            <div class="admin-modal-overlay ${formOpen ? 'active' : ''}" id="service-modal">
                <div class="admin-modal-card">
                    <button class="admin-modal-close" type="button" id="close-service-modal"><i class="fas fa-times"></i></button>
                    <div class="section-title">${editing ? 'Editar servicio' : 'Añadir servicio'}</div>
                    <form id="service-form" class="form-grid">
                        <div class="form-group"><label class="form-label">Nombre</label><input class="form-input" id="service-name" value="${escapeAttr(editing?.name || '')}" required></div>
                        <div class="form-group"><label class="form-label">Nombre en español</label><input class="form-input" id="service-name-es" value="${escapeAttr(editing?.nameEs || '')}"></div>
                        <div class="form-group"><label class="form-label">Precio</label><input class="form-input" id="service-price" value="${escapeAttr(editing?.price || '')}" required></div>
                        <div class="form-group"><label class="form-label">Duración</label><input class="form-input" id="service-duration" value="${escapeAttr(editing?.duration || '')}" required></div>
                        <div class="form-group"><label class="form-label">Duración (min)</label><input class="form-input" id="service-minutes" type="number" min="5" max="600" step="5" value="${escapeAttr(editing?.minutes || 40)}" required></div>
                        <div class="form-group"><label class="form-label">Solicitudes</label><input class="form-input" id="service-requests" type="number" value="${escapeAttr(editing?.requests || 0)}"></div>
                        <div class="form-group full"><label class="form-label">Descripción</label><textarea class="form-input" id="service-description" rows="4">${editing?.description || ''}</textarea></div>
                        <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">${editing ? 'Guardar servicio' : 'Crear servicio'}</button><button class="btn btn-ghost" type="button" id="cancel-service-edit">Cancelar</button></div></div>
                    </form>
                </div>
            </div>
        `;
        bindServiceActions();
    }

    function bindServiceActions() {
        document.querySelectorAll('[data-service-edit]').forEach(button => button.addEventListener('click', () => {
            editingServiceId = button.dataset.serviceEdit;
            renderSection();
        }));
        document.querySelectorAll('[data-service-toggle]').forEach(button => button.addEventListener('click', () => {
            updateDb(db => {
                const service = db.services.find(item => item.id === button.dataset.serviceToggle);
                if (service) service.active = !service.active;
            });
            renderSection();
        }));
        document.querySelectorAll('[data-service-delete]').forEach(button => button.addEventListener('click', async () => {
            // Papelera (Fase 1): antes de quitarlo se pide el motivo; la
            // sincronización lo manda a la Papelera, no lo borra de verdad.
            const reason = await askTrashReason({ title: 'Enviar servicio a la papelera' });
            if (!reason) return;
            if (window.GabyCloud) window.GabyCloud.trashReason('services', button.dataset.serviceDelete, reason);
            updateDb(db => {
                db.services = db.services.filter(item => item.id !== button.dataset.serviceDelete);
            }, 'Servicio enviado a la papelera.');
            renderSection();
        }));
        const toggleNew = document.getElementById('toggle-new-service');
        if (toggleNew) toggleNew.addEventListener('click', () => {
            showingNewService = true;
            renderSection();
        });
        const closeServiceModal = () => {
            editingServiceId = '';
            showingNewService = false;
            renderSection();
        };
        const closeServiceBtn = document.getElementById('close-service-modal');
        if (closeServiceBtn) closeServiceBtn.addEventListener('click', closeServiceModal);
        const serviceOverlay = document.getElementById('service-modal');
        if (serviceOverlay) serviceOverlay.addEventListener('click', event => {
            if (event.target === serviceOverlay) closeServiceModal();
        });
        const form = document.getElementById('service-form');
        if (form) form.addEventListener('submit', event => {
            event.preventDefault();
            updateDb(db => {
                const payload = {
                    name: document.getElementById('service-name').value.trim(),
                    nameEs: document.getElementById('service-name-es').value.trim(),
                    price: document.getElementById('service-price').value.trim(),
                    duration: document.getElementById('service-duration').value.trim(),
                    description: document.getElementById('service-description').value.trim(),
                    requests: Number(document.getElementById('service-requests').value || 0),
                    // v88: duración en minutos (entero 5–600); si el valor no
                    // es válido se conserva la del servicio (o el default 40).
                    minutes: (() => { const m = Number(document.getElementById('service-minutes')?.value); const prev = editingServiceId ? db.services.find(item => item.id === editingServiceId)?.minutes : null; return Number.isInteger(m) && m >= 5 && m <= 600 ? m : (Number(prev) || 40); })(),
                    active: editingServiceId ? db.services.find(item => item.id === editingServiceId)?.active !== false : true
                };
                if (editingServiceId) {
                    const service = db.services.find(item => item.id === editingServiceId);
                    if (service) Object.assign(service, payload);
                } else {
                    db.services.push({ id: window.GabyData.makeId('service'), ...payload });
                }
            });
            editingServiceId = '';
            showingNewService = false;
            renderSection();
        });
        const cancel = document.getElementById('cancel-service-edit');
        if (cancel) cancel.addEventListener('click', () => {
            editingServiceId = '';
            showingNewService = false;
            renderSection();
        });
    }

    function renderNewsSection(target) {
        const news = getNews();
        const editing = news.find(item => item.id === editingNewsId);
        const formOpen = Boolean(editing) || showingNewNews;
        target.innerHTML = `
            <section class="card">
                <div class="section-title-row">
                    <div class="section-title">Noticias de la barbería</div>
                    <button class="btn btn-primary" type="button" id="toggle-new-news">+ Nueva noticia</button>
                </div>
                <div class="list-grid">
                    ${news.map(item => `
                        <article class="feed-card">
                            <h4>${item.title}</h4>
                            <div class="item-meta">${item.authorName} · ${formatDateTime(item.createdAt)}</div>
                            ${item.image ? `<img src="${item.image}" alt="${item.title}" style="width: 100%; margin-top: 12px; border-radius: 16px; max-height: 220px; object-fit: cover;">` : ''}
                            <p style="margin-top: 12px;">${item.body}</p>
                            <div class="form-actions">
                                <button class="action-btn approve" data-news-edit="${item.id}">Editar</button>
                                <button class="action-btn reject" data-news-delete="${item.id}">Eliminar</button>
                            </div>
                        </article>
                    `).join('')}
                </div>
            </section>
            <div class="admin-modal-overlay ${formOpen ? 'active' : ''}" id="news-modal">
                <div class="admin-modal-card">
                    <button class="admin-modal-close" type="button" id="close-news-modal"><i class="fas fa-times"></i></button>
                    <div class="section-title">${editing ? 'Editar noticia' : 'Nueva noticia'}</div>
                    <form id="news-form" class="form-grid">
                        <div class="form-group"><label class="form-label">Titulo</label><input class="form-input" id="news-title" value="${escapeAttr(editing?.title || '')}" required></div>
                        <div class="form-group"><label class="form-label">Link de imagen</label><input class="form-input" id="news-image-link" value="${escapeAttr(editing?.image || '')}" placeholder="https://res.cloudinary.com/..."></div>
                        <div class="form-group full"><label class="form-label">Subir imagen desde celular</label><input class="form-input" id="news-image-file" type="file" accept="image/*"></div>
                        <div class="form-group full"><label class="form-label">Contenido</label><textarea class="form-input" id="news-body" rows="5" required>${editing?.body || ''}</textarea></div>
                        <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">${editing ? 'Guardar noticia' : 'Publicar noticia'}</button><button class="btn btn-ghost" type="button" id="cancel-news-edit">Cancelar</button></div></div>
                    </form>
                </div>
            </div>
        `;
        bindNewsActions();
    }

    function bindNewsActions() {
        document.querySelectorAll('[data-news-edit]').forEach(button => button.addEventListener('click', () => {
            editingNewsId = button.dataset.newsEdit;
            renderSection();
        }));
        document.querySelectorAll('[data-news-delete]').forEach(button => button.addEventListener('click', () => {
            updateDb(db => {
                db.news = db.news.filter(item => item.id !== button.dataset.newsDelete);
            });
            renderSection();
        }));
        const toggleNew = document.getElementById('toggle-new-news');
        if (toggleNew) toggleNew.addEventListener('click', () => {
            showingNewNews = true;
            renderSection();
        });
        const closeNewsModal = () => {
            editingNewsId = '';
            showingNewNews = false;
            renderSection();
        };
        const closeNewsBtn = document.getElementById('close-news-modal');
        if (closeNewsBtn) closeNewsBtn.addEventListener('click', closeNewsModal);
        const newsOverlay = document.getElementById('news-modal');
        if (newsOverlay) newsOverlay.addEventListener('click', event => {
            if (event.target === newsOverlay) closeNewsModal();
        });
        const newsForm = document.getElementById('news-form');
        if (newsForm) newsForm.addEventListener('submit', event => {
            event.preventDefault();
            const save = image => {
                updateDb(db => {
                    const barber = db.barbers.find(item => item.id === config.role) || db.barbers[0];
                    const payload = {
                        title: document.getElementById('news-title').value.trim(),
                        body: document.getElementById('news-body').value.trim(),
                        image,
                        authorId: barber.id,
                        authorName: barberLabel(barber),
                        role: barber.isAdmin ? 'Admin General' : 'Barbero',
                        likes: editingNewsId ? db.news.find(item => item.id === editingNewsId)?.likes || 0 : 0,
                        comments: editingNewsId ? db.news.find(item => item.id === editingNewsId)?.comments || 0 : 0
                    };
                    if (editingNewsId) {
                        const news = db.news.find(item => item.id === editingNewsId);
                        if (news) Object.assign(news, payload);
                    } else {
                        db.news.unshift({ id: window.GabyData.makeId('news'), createdAt: new Date().toISOString(), ...payload });
                    }
                    if (payload.body.toLowerCase().includes('cerrada')) db.settings.closureNotice = payload.body;
                });
                editingNewsId = '';
                showingNewNews = false;
                renderSection();
            };
            const file = document.getElementById('news-image-file').files[0];
            const link = document.getElementById('news-image-link').value.trim();
            if (file) {
                const reader = new FileReader();
                reader.onload = () => save(reader.result);
                reader.readAsDataURL(file);
                return;
            }
            save(link);
        });
        const cancel = document.getElementById('cancel-news-edit');
        if (cancel) cancel.addEventListener('click', () => {
            editingNewsId = '';
            showingNewNews = false;
            renderSection();
        });
    }

    function renderSettingsSection() {
        const barber = getDb().barbers.find(item => item.id === config.role) || getDb().barbers[0];
        document.getElementById('admin-section-content').innerHTML = `
            <section class="card">
                <div class="section-title">Configuración de la página principal</div>
                <div class="mini-card" style="margin-bottom: 18px;">
                    <strong>Regresar</strong>
                    <div class="item-meta" style="margin-top: 8px;">Usa este boton para volver rápido a la página principal.</div>
                    <div class="form-actions" style="justify-content: flex-start;">
                        <a class="btn btn-primary btn-back-home" href="../../index.html">Regresar a la página principal</a>
                    </div>
                </div>
                <form id="settings-form" class="form-grid">
                    <div class="form-group"><label class="form-label">Nombre</label><input class="form-input" id="settings-name" value="${escapeAttr(barber.name)}"></div>
                    <div class="form-group"><label class="form-label">Alias</label><input class="form-input" id="settings-alias" value="${escapeAttr(barber.alias)}"></div>
                    <div class="form-group"><label class="form-label">Teléfono</label><input class="form-input" id="settings-phone" value="${escapeAttr(barber.phone)}"></div>
                    <div class="form-group"><label class="form-label">Horario</label><input class="form-input" id="settings-schedule" value="${escapeAttr(barber.schedule || '')}"></div>
                    <div class="form-group"><label class="form-label">Instagram</label><input class="form-input" id="settings-instagram" value="${escapeAttr(barber.socials?.instagram || '')}"></div>
                    <div class="form-group"><label class="form-label">Facebook</label><input class="form-input" id="settings-facebook" value="${escapeAttr(barber.socials?.facebook || '')}"></div>
                    <div class="form-group full"><label class="form-label">Biografía</label><textarea class="form-input" id="settings-bio" rows="4">${barber.bio || ''}</textarea></div>
                    <div class="form-group full"><label class="form-label">Aviso principal</label><textarea class="form-input" id="settings-closure" rows="3">${getDb().settings.closureNotice || ''}</textarea></div>
                    <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">Guardar configuración</button></div></div>
                </form>
            </section>
        `;
        document.getElementById('settings-form').addEventListener('submit', event => {
            event.preventDefault();
            updateDb(db => {
                const target = db.barbers.find(item => item.id === config.role) || db.barbers[0];
                target.name = document.getElementById('settings-name').value.trim();
                target.alias = document.getElementById('settings-alias').value.trim();
                target.phone = document.getElementById('settings-phone').value.trim();
                target.schedule = document.getElementById('settings-schedule').value.trim();
                target.bio = document.getElementById('settings-bio').value.trim();
                target.socials = {
                    instagram: document.getElementById('settings-instagram').value.trim(),
                    facebook: document.getElementById('settings-facebook').value.trim()
                };
                db.settings.closureNotice = document.getElementById('settings-closure').value.trim();
            });
            renderSection();
        });
    }

    function renderProfileSection() {
        // Papelera (Fase 1): un barbero en la papelera no se lista aquí;
        // solo aparece en la Papelera del Centro de Soporte.
        const barbers = getBarbers().filter(barber => !barber.deletedAt);
        const editing = barbers.find(item => item.id === editingBarberId);
        const formOpen = Boolean(editing) || showingNewBarber;
        document.getElementById('admin-section-content').innerHTML = `
            <section class="card">
                <div class="section-title-row">
                    <div class="section-title">Barberos y logins</div>
                    ${isAdmin() ? `<button class="btn btn-primary" type="button" id="toggle-new-barber">+ Añadir barbero</button>` : ''}
                </div>
                ${isAdmin() ? '' : '<div class="empty">Solo el admin general puede modificar la lista de barberos.</div>'}
                <div class="grid-cards">
                    ${barbers.map(barber => `
                        <div class="mini-card">
                            <strong>${barber.name}</strong>
                            <div class="item-meta" style="margin-top: 8px;">Estado: <span class="status-pill ${makeStatus(barber.active !== false ? 'Activo' : 'Desactivado')}">${barber.active !== false ? 'Activo' : 'Desactivado'}</span></div>
                            <div class="item-meta" style="margin-top: 8px;">${barber.email}</div>
                            <div class="item-meta" style="margin-top: 8px;">${barber.phone}</div>
                            <div class="item-meta" style="margin-top: 8px;">${barber.bio}</div>
                            <div class="form-actions">
                                <button class="action-btn approve" data-barber-edit="${barber.id}">Editar</button>
                                ${isAdmin() ? `<button class="action-btn reject" data-barber-delete="${barber.id}">Papelera</button>` : ''}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </section>
            ${isAdmin() ? `
                <div class="admin-modal-overlay ${formOpen ? 'active' : ''}" id="barber-modal">
                    <div class="admin-modal-card">
                        <button class="admin-modal-close" type="button" id="close-barber-modal"><i class="fas fa-times"></i></button>
                        <div class="section-title">${editing ? 'Editar barbero' : 'Añadir barbero'}</div>
                        <form id="barber-form" class="form-grid">
                            <div class="form-group"><label class="form-label">Nombre completo</label><input class="form-input" id="barber-name" value="${escapeAttr(editing?.name || '')}" required></div>
                            <div class="form-group"><label class="form-label">Alias</label><input class="form-input" id="barber-alias" value="${escapeAttr(editing?.alias || '')}"></div>
                            <div class="form-group"><label class="form-label">Correo login</label><input class="form-input" id="barber-email" value="${escapeAttr(editing?.email || '')}" required></div>
                            <div class="form-group"><label class="form-label">Teléfono</label><input class="form-input" id="barber-phone" value="${escapeAttr(editing?.phone || '')}" required></div>
                            <div class="form-group full"><label class="form-label">Biografía</label><textarea class="form-input" id="barber-bio" rows="4">${editing?.bio || ''}</textarea></div>
                            <div class="form-group full"><div class="form-actions"><button class="btn btn-primary" type="submit">${editing ? 'Guardar barbero' : 'Crear barbero'}</button><button class="btn btn-ghost" type="button" id="cancel-barber-edit">Cancelar</button></div></div>
                        </form>
                    </div>
                </div>
            ` : ''}
        `;
        bindProfileActions();
    }

    function bindProfileActions() {
        document.querySelectorAll('[data-barber-edit]').forEach(button => button.addEventListener('click', () => {
            editingBarberId = button.dataset.barberEdit;
            renderSection();
        }));
        document.querySelectorAll('[data-barber-delete]').forEach(button => button.addEventListener('click', async () => {
            // Papelera (Fase 1): antes de quitarlo se pide el motivo; la
            // sincronización lo manda a la Papelera, no lo borra de verdad.
            const reason = await askTrashReason({ title: 'Enviar barbero a la papelera' });
            if (!reason) return;
            if (window.GabyCloud) window.GabyCloud.trashReason('barbers', button.dataset.barberDelete, reason);
            updateDb(db => {
                db.barbers = db.barbers.filter(item => item.id !== button.dataset.barberDelete);
            }, 'Barbero enviado a la papelera.');
            renderSection();
        }));
        const toggleNew = document.getElementById('toggle-new-barber');
        if (toggleNew) toggleNew.addEventListener('click', () => {
            showingNewBarber = true;
            renderSection();
        });
        const closeBarberModal = () => {
            editingBarberId = '';
            showingNewBarber = false;
            renderSection();
        };
        const closeBarberBtn = document.getElementById('close-barber-modal');
        if (closeBarberBtn) closeBarberBtn.addEventListener('click', closeBarberModal);
        const barberOverlay = document.getElementById('barber-modal');
        if (barberOverlay) barberOverlay.addEventListener('click', event => {
            if (event.target === barberOverlay) closeBarberModal();
        });
        const form = document.getElementById('barber-form');
        if (!form) return;
        form.addEventListener('submit', event => {
            event.preventDefault();
            updateDb(db => {
                const payload = {
                    name: document.getElementById('barber-name').value.trim(),
                    alias: document.getElementById('barber-alias').value.trim(),
                    email: document.getElementById('barber-email').value.trim(),
                    phone: document.getElementById('barber-phone').value.trim(),
                    bio: document.getElementById('barber-bio').value.trim()
                };
                if (editingBarberId) {
                    const barber = db.barbers.find(item => item.id === editingBarberId);
                    if (barber) Object.assign(barber, payload);
                } else {
                    db.barbers.push({
                        id: (payload.alias || payload.name).toLowerCase().replace(/\s+/g, ''),
                        specialty: [],
                        avatar: 'https://i.pravatar.cc/200?img=18',
                        isAdmin: false,
                        yearsExperience: 1,
                        vipClients: 0,
                        schedule: '8AM - 6PM',
                        socials: {},
                        gallery: [],
                        ...payload
                    });
                }
            });
            editingBarberId = '';
            showingNewBarber = false;
            renderSection();
        });
        const cancel = document.getElementById('cancel-barber-edit');
        if (cancel) cancel.addEventListener('click', () => {
            editingBarberId = '';
            showingNewBarber = false;
            renderSection();
        });
    }

    // Contexto que reciben las secciones de admin-pro.js
    function proContext() {
        return {
            config,
            isAdmin,
            getDb,
            commit: (mutator, messages) => window.GabyData.commit(mutator, messages),
            rerender: () => renderSection(),
            go: id => goToSection(id),
            logout: staffLogout,
            barberLabel,
            barberName,
            actorName: barberName(config.role),
            calculateAge,
            isClientMinor,
            minorStampHtml,
            clientForAppointment,
            renderBarberDirectLinks,
            notifyAppointmentClient,
            renderReviewLink: () => `<div class="direct-links">${renderDirectLinkCard({ title: 'Link para pedir reseñas', description: 'Envíalo después del servicio: el cliente escribe su nombre, el servicio y su opinión. Tú la publicas desde aquí.', path: '../../index.html#resenas', icon: 'fa-star', shareText: 'Cuéntanos cómo te fue y deja tu reseña' })}</div>`,
            bindReviewLink: () => {}
        };
    }

    function navBadge(sectionId) {
        if (!window.GabyAdminPro || !window.GabyBooking) return '';
        const count = window.GabyAdminPro.badge(sectionId, proContext());
        return count ? `<span class="ap-nav-badge">${count}</span>` : '';
    }

    const businessOpen = { reports: false, news: false };

    function appendBusinessSections() {
        const page = document.getElementById('admin-section-content');
        for (const [id, label] of [['reports', 'Reportes'], ['news', 'Noticias']]) {
            const details = document.createElement('details');
            details.className = 'card ap-business-section';
            details.open = businessOpen[id];
            details.innerHTML = '<summary class="section-title">' + label + '</summary><div></div>';
            details.addEventListener('toggle', () => { businessOpen[id] = details.open; });
            page.appendChild(details);
            const panel = details.lastElementChild;
            // PR #18: Reportes es un área controlada por area_permissions.
            if (id === 'reports' && window.GabySuperAdmin && !window.GabySuperAdmin.canAccess('reportes')) {
                panel.innerHTML = '<p class="item-meta">No tienes acceso a esta área.</p>';
                continue;
            }
            if (id === 'reports') window.GabyAdminPro.renderReports(proContext(), panel);
            else renderNewsSection(panel);
        }
    }

    // v103: revisión del estado que el panel YA tiene pintada. El
    // aviso 'gabydatachange' trae la revisión de cada guardado (sin el
    // clon del estado que llevaba hasta la v102): si no avanzó desde la
    // última pintura, repintar sería pintar lo mismo dos veces — el
    // «doble pintado» que se notaba al abrir secciones y al tocar.
    let paintedRevision = -1;
    function notePainted() {
        if (window.GabyData && typeof window.GabyData.getStateRevision === 'function') {
            paintedRevision = window.GabyData.getStateRevision();
        }
    }

    function renderSection() {
        // PR #18: área sin permiso o en mantenimiento: aviso claro, sin dibujar
        // la sección (y sin intentar leer sus datos).
        const blocked = sectionBlockReason(currentSection);
        if (blocked) {
            renderBlockedSection(blocked);
            addRequiredLegends();
            renderCancellationAlertBanner();
            notePainted();
            return;
        }
        // Si el dibujo de una sección falla (datos incompletos, por ejemplo),
        // se muestra un aviso en vez de dejar la sección anterior en pantalla
        // como si nada hubiera pasado: el usuario ve que algo falló y puede reintentar.
        try {
            if (window.GabyAdminPro && window.GabyAdminPro.has(currentSection)) {
                window.GabyAdminPro.render(currentSection, proContext());
                if (currentSection === 'inventory') appendBusinessSections();
            } else {
                const renderers = {
                    dashboard: renderDashboard,
                    clients: renderClients,
                    reviews: renderReviewsSection,
                    appointments: renderAppointmentsSection,
                    calendar: renderCalendar,
                    services: renderServicesSection,
                    settings: renderSettingsSection,
                    profile: renderProfileSection
                };
                renderers[currentSection]();
            }
        } catch (error) {
            console.error('[Panel] No se pudo mostrar la sección:', error);
            const host = document.getElementById('admin-section-content');
            if (host) {
                host.innerHTML = `<section class="card"><div class="section-title">No se pudo mostrar esta sección</div><p class="item-meta">Intenta de nuevo: vuelve a tocar la sección en el menú. Si sigue pasando, recarga la página.</p><div class="form-actions"><button class="btn btn-primary" type="button" data-retry-section>Reintentar</button></div></section>`;
                host.querySelector('[data-retry-section]')?.addEventListener('click', () => renderSection());
            }
        }
        mountStaffPushCard();
        addRequiredLegends();
        renderCancellationAlertBanner();
        notePainted();
        window.setTimeout(showCancellationAlertPopup, 80);
    }

    // Si llega un cambio mientras el dedo o el mouse esta presionando un boton, se espera a soltarlo:
    // redibujar en ese momento borraba el boton y el clic se perdia.
    let pointerIsDown = false;
    let refreshPending = false;
    // v103: revisión del aviso diferido mientras el dedo estaba puesto.
    let pendingRevision = null;
    document.addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
    ['pointerup', 'pointercancel'].forEach(type => document.addEventListener(type, () => {
        pointerIsDown = false;
        if (refreshPending) window.setTimeout(() => {
            if (pointerIsDown || !refreshPending) return;
            // v103: si lo diferido ya se pintó por otro camino (el
            // propio toque pinta su fila al instante), el flush no
            // repinta lo recién pintado.
            if (pendingRevision !== null && pendingRevision <= paintedRevision) {
                refreshPending = false;
                pendingRevision = null;
                return;
            }
            pendingRevision = null;
            handleRealtimeAdminUpdate();
        }, 120);
    }, true));

    function handleRealtimeAdminUpdate(event) {
        // Solo se redibuja si el panel esta abierto (no sobre la pantalla de "Inicia sesión").
        if (!document.querySelector('.admin-shell')) return;
        // v103: aviso de un guardado que YA está pintado (su revisión no
        // avanzó desde la última pintura) y sin pista de fila pendiente:
        // no hay nada nuevo que mostrar y se ahorra el repintado entero.
        // Es el caso del eco del guardado propio de un toque cuando el
        // panel ya pintó el cambio por su cuenta.
        const eventRevision = event && event.detail && typeof event.detail.revision === 'number' ? event.detail.revision : null;
        if (eventRevision !== null && eventRevision <= paintedRevision && !window.GabyRowUpdateHint) {
            refreshPending = false;
            pendingRevision = null;
            return;
        }
        if (pointerIsDown) { refreshPending = true; if (eventRevision !== null) pendingRevision = eventRevision; return; }
        refreshPending = false;
        // v101 (2026-12-23): si el cambio viene de tocar un botón sobre
        // UNA cita (la pista la deja staff/admin-pro.js en
        // window.GabyRowUpdateHint justo durante el guardado local), se
        // actualiza solo ESA fila y los contadores del shell, en vez de
        // repintar el panel entero. Si la fila ya no está pintada o algo
        // no cuadra, se cae al repintado completo de siempre. Cuando el
        // guardado en red FALLA, el estado se revierte con otro guardado
        // local — ya sin pista — y el panel se repinta entero mostrando
        // el estado real (nada de éxitos falsos).
        const hint = window.GabyRowUpdateHint;
        if (hint && window.GabyAdminPro && typeof window.GabyAdminPro.updateAppointmentRow === 'function') {
            let rowDone = false;
            try { rowDone = window.GabyAdminPro.updateAppointmentRow(hint) === true; } catch (_) { rowDone = false; }
            if (rowDone) {
                if (!refreshShellInPlace()) renderShell();
                notePainted();
                return;
            }
        }
        refreshPanel();

    }

    window.addEventListener('gabydatachange', handleRealtimeAdminUpdate);

    // v106 (2026-12-24) — CAMBIO E (segunda red): la vista actual TAMBIÉN
    // se repinta cuando una descarga de la nube TERMINA, no solo cuando
    // saveState avisa. pull() anuncia cada descarga completa con
    // 'gabycloudready' (el mismo aviso que super-admin.js ya escucha) y
    // este panel no lo escuchaba: si el aviso 'gabydatachange' se perdía
    // (llegó antes de que el panel existiera en una primera carga lenta)
    // o su repintado moría a mitad, nada volvía a comprobar si lo pintado
    // iba por detrás de los datos — y la vista se quedaba vieja hasta
    // navegar a otra sección y volver. Aquí se compara la revisión del
    // estado con la revisión pintada: si van a la par, no se toca nada
    // (los refrescos sin cambios siguen mudos, como diseñó la v100); si
    // el estado va por delante, se repinta la sección ACTUAL por el
    // mismo camino de siempre (handleRealtimeAdminUpdate, con su espera
    // a soltar el dedo y su vía rápida de fila).
    // Lo que el barbero esté haciendo manda: con un campo en edición,
    // una ventana modal o el menú ⋮ abiertos, el repintado se POSPONE
    // y se reintenta a los 3 s — jamás se destruye lo que está tocando
    // o escribiendo (el mismo cuidado anti-destrucción de la v103).
    let cloudReadyRepaintTimer = null;
    function repaintCurrentViewIfBehind() {
        if (!document.querySelector('.admin-shell')) return;
        if (!window.GabyData || typeof window.GabyData.getStateRevision !== 'function') return;
        if (window.GabyData.getStateRevision() <= paintedRevision) return;
        const shell = document.querySelector('.admin-shell');
        const active = document.activeElement;
        const typing = Boolean(active && shell.contains(active)
            && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable));
        const busy = typing
            || Boolean(document.querySelector('.admin-modal-overlay.active'))
            || Boolean(document.querySelector('.ap-more-menu'));
        if (busy) {
            if (cloudReadyRepaintTimer === null) {
                cloudReadyRepaintTimer = window.setTimeout(() => {
                    cloudReadyRepaintTimer = null;
                    repaintCurrentViewIfBehind();
                }, 3000);
            }
            return;
        }
        handleRealtimeAdminUpdate();
    }
    window.addEventListener('gabycloudready', repaintCurrentViewIfBehind);
    window.addEventListener('gabysuperadminpermissions', applyPermissionVisibility);
    window.addEventListener('focus', () => window.setTimeout(showCancellationAlertPopup, 80));

    // Actualizar desde la nube (botón «Actualizar» de las secciones): el panel
    // solo descargaba los datos al abrirse, así que una cita que entraba con
    // el panel abierto no aparecía hasta recargar la página a mano. El botón
    // fuerza un pull() nuevo y repinta la sección; también se vuelve a
    // descargar al recuperar el foco (con margen de 20 s y sin interrumpir si
    // hay un formulario abierto), y el aviso 'gabydatachange' que dispara el
    // propio pull() repinta la lista con lo nuevo.
    let panelRefreshInFlight = false;
    async function refreshPanelFromCloud(button) {
        if (panelRefreshInFlight) return;
        panelRefreshInFlight = true;
        // v56 (dueño, 2026-12-11): además de los botones de algunas secciones,
        // el shell trae un «Actualizar» SIEMPRE visible (barra superior en
        // escritorio y barra móvil en la app instalada, donde recargar a mano
        // es complicado). Ese botón vive fuera de #admin-section-content, así
        // que sobrevive al repintado de la sección: hay que devolverlo a su
        // estado normal al terminar, o quedaría girando y desactivado.
        const buttonOriginal = button ? button.innerHTML : null;
        if (button) {
            button.disabled = true;
            button.innerHTML = button.classList.contains('mobile-bar-refresh')
                ? '<i class="fas fa-arrows-rotate fa-spin"></i>'
                : '<i class="fas fa-arrows-rotate fa-spin"></i> Actualizando…';
        }
        let refreshed = true;
        try {
            if (window.GabyCloud && window.GabyCloud.enabled) await window.GabyCloud.pull();
            else refreshed = false;
        } catch (error) {
            refreshed = false;
            console.warn('[Panel] No se pudieron actualizar los datos:', error);
        }
        panelRefreshInFlight = false;
        renderSection();
        if (button && buttonOriginal !== null && button.isConnected) {
            button.disabled = false;
            button.innerHTML = buttonOriginal;
        }
        if (window.GabyData && typeof window.GabyData.toast === 'function') {
            window.GabyData.toast(refreshed ? 'Datos actualizados.' : 'No se pudo actualizar. Revisa tu conexión.', refreshed ? 'success' : 'warning');
        }
    }
    document.addEventListener('click', event => {
        const button = event.target && event.target.closest ? event.target.closest('[data-panel-refresh]') : null;
        if (!button) return;
        event.preventDefault();
        refreshPanelFromCloud(button);
    });
    let lastPanelFocusPull = 0;
    window.addEventListener('focus', () => {
        const nowMs = Date.now();
        if (nowMs - lastPanelFocusPull < 20000) return;
        if (!window.GabyCloud || !window.GabyCloud.enabled) return;
        if (!document.querySelector('.admin-shell')) return;
        if (document.querySelector('.admin-modal-overlay.active')) return;
        lastPanelFocusPull = nowMs;
        window.GabyCloud.pull().catch(() => { /* si falla, el botón Actualizar lo reintenta */ });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) window.setTimeout(showCancellationAlertPopup, 80); });

    // Auto-actualización SILENCIOSA cada 10 segundos (dueño, 2026-12-09):
    // con el panel abierto, los datos se vuelven a descargar de la nube sin
    // recargar la página ni mostrar avisos, para que una cita nueva aparezca
    // sola y cualquier dato que no hubiera subido se corrija desde la base
    // de datos. El pull() dispara 'gabydatachange' y el panel se repinta con
    // handleRealtimeAdminUpdate(), que ya espera a que se suelte el dedo o
    // el mouse para no robar clics. No se interrumpe al barbero: se salta el
    // ciclo si la pestaña no se ve, si hay una ventana modal abierta, si ya
    // hay una actualización en curso o si está escribiendo en un campo (el
    // próximo ciclo, o el pull al recuperar el foco, lo trae).
    window.setInterval(() => {
        if (document.hidden) return;
        if (!window.GabyCloud || !window.GabyCloud.enabled) return;
        if (!document.querySelector('.admin-shell')) return;
        if (document.querySelector('.admin-modal-overlay.active')) return;
        if (panelRefreshInFlight) return;
        const active = document.activeElement;
        if (active && document.querySelector('.admin-shell').contains(active)
            && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)) return;
        lastPanelFocusPull = Date.now();
        window.GabyCloud.pull().catch(() => { /* si falla, el próximo ciclo lo reintenta */ });
    }, 10000);

    window.addEventListener('storage', event => {
        if (event.key === 'gs_crm') {
            handleRealtimeAdminUpdate();
        }
    });

    window.setInterval(() => {
        const pendingAlert = getPendingCancellationAlert();
        const overlay = document.getElementById('cancellation-alert-modal');
        if (pendingAlert && overlay && !overlay.classList.contains('active')) {
            showCancellationAlertPopup();
        }
    }, 1500);

    function renderStaffLoginRequired() {
        app.innerHTML = `
            <div style="min-height: 100vh; display: grid; place-items: center; padding: 24px;">
                <div class="card" style="max-width: 460px; text-align: center; display: grid; gap: 14px; position: relative;">
                    <a class="staff-login-close" href="../../index.html" aria-label="Cerrar"><i class="fas fa-times"></i></a>
                    <div class="section-title">Inicia sesión</div>
                    <p class="item-meta">Para entrar a este panel debes iniciar sesión con tu cuenta del personal.</p>
                    <a class="btn btn-primary" href="../../index.html?acceso=personal">Ir al inicio de sesión</a>
                </div>
            </div>
        `;
    }

    // La X de la tarjeta de acceso también se puede activar con Escape:
    // vuelve a la página principal. Solo mientras la tarjeta está en pantalla.
    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        const closeLink = document.querySelector('.staff-login-close');
        if (closeLink) window.location.href = closeLink.href;
    });

    // Sesion local del personal (security.js). Con Supabase la sesion la valida GabyCloud.
    function currentStaffSession() {
        return window.GabySecurity ? window.GabySecurity.getStaffSession() : null;
    }

    function staffSessionAllowed() {
        const session = currentStaffSession();
        if (!session) return false;
        if (session.isAdmin) return true;
        return !isAdmin() && session.barberId === config.role;
    }

    // ---------------------------------------------------------------------
    // Notificaciones push en el teléfono del barbero.
    // REGLA (dueño, 2026-12-02): un teléfono solo recibe los avisos de un
    // barbero si alguien tocó DELIBERADAMENTE el botón «Activar
    // notificaciones en este teléfono» de ESTE panel en ESE teléfono.
    // Iniciar sesión en el panel NO vincula nada: antes, al cargar el panel
    // se volvía a registrar el token en silencio y la RPC deducía el
    // barbero de la sesión, así que el teléfono de quien solo entraba a
    // probar el panel (el dueño, en el de Gaby) quedaba atado a ese barbero
    // y recibía sus avisos. Por eso aquí NO hay registro silencioso al
    // cargar: el único registro con vinculación sale del botón, que pasa el
    // barbero de este panel como reclamo explícito a enablePush()
    // ({ barberId: config.role }); la RPC lo valida contra la sesión (debe
    // ser el barbero de la propia sesión) antes de vincular.
    // ---------------------------------------------------------------------
    const STAFF_PUSH_STAMP_KEY = 'gs_push_staff_at';
    let staffNotificationsPromise = null;

    // Carga notifications.js una sola vez (el mismo patrón con el que app.js
    // carga este archivo). Si ya está en la página, no se vuelve a cargar.
    function loadStaffNotifications() {
        if (window.GabyNotifications) return Promise.resolve(window.GabyNotifications);
        if (staffNotificationsPromise) return staffNotificationsPromise;
        staffNotificationsPromise = new Promise(resolve => {
            const script = document.createElement('script');
            script.src = '../../notifications.js?v=20261216f';
            script.onload = () => resolve(window.GabyNotifications || null);
            script.onerror = () => { staffNotificationsPromise = null; resolve(null); };
            document.head.appendChild(script);
        });
        return staffNotificationsPromise;
    }

    function staffPushStamp() {
        try { return localStorage.getItem(STAFF_PUSH_STAMP_KEY) || null; } catch (_) { return null; }
    }

    function staffPushSetStamp() {
        try { localStorage.setItem(STAFF_PUSH_STAMP_KEY, new Date().toISOString()); } catch (_) { /* almacenamiento bloqueado */ }
    }

    // Estado de la tarjeta sin cargar Firebase: bastan el API del navegador
    // y el id del token guardado en este aparato (gs_push_token_id, la misma
    // clave que usa notifications.js). La detección de iPhone replica la de
    // notifications.js (isIOS/isStandalone) para poder pintar antes de que
    // el módulo termine de cargar.
    function staffPushState() {
        const supported = ('Notification' in window) && ('serviceWorker' in navigator) && ('PushManager' in window);
        const permission = ('Notification' in window) ? Notification.permission : 'unsupported';
        let tokenId = null;
        try { tokenId = localStorage.getItem('gs_push_token_id'); } catch (_) { /* almacenamiento bloqueado */ }
        const ua = navigator.userAgent || '';
        const isIOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
        const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
        return { supported, permission, enabled: Boolean(tokenId), isIOS, standalone, stamp: staffPushStamp() };
    }

    function staffPushStatusHtml(state) {
        if (state.isIOS && !state.standalone) {
            // Mismo aviso que la app pública: en iPhone el push exige la app
            // instalada en la pantalla de inicio (guía de settings-notifications).
            return 'En iPhone las notificaciones solo funcionan con la app instalada: abre esta página en Safari, toca el botón Compartir (el cuadrado con la flecha hacia arriba) y «Añadir a pantalla de inicio». Después abre el panel desde el icono y activa las notificaciones aquí.';
        }
        if (!state.supported) return 'Este navegador no soporta notificaciones push.';
        if (state.permission === 'denied') {
            return 'Permiso denegado. Puedes activarlo en los ajustes del navegador: permite las notificaciones para este sitio y vuelve aquí para tocar «Activar notificaciones».';
        }
        if (state.enabled) {
            const when = state.stamp ? new Date(state.stamp) : null;
            const stamp = when && !isNaN(when.getTime()) ? ` · Registrado: ${when.toLocaleString('es-PR', { dateStyle: 'medium', timeStyle: 'short' })}` : '';
            return `<strong>Activadas ✓</strong>${stamp}`;
        }
        if (state.permission === 'granted') return 'El navegador ya dio el permiso, pero este teléfono aún no está registrado. Toca «Activar notificaciones» para registrarlo.';
        return 'Sin activar. Toca el botón y acepta el permiso que pide el navegador.';
    }

    function paintStaffPushCard(card) {
        const state = staffPushState();
        const status = card.querySelector('[data-staff-push-status]');
        if (status) status.innerHTML = staffPushStatusHtml(state);
        const button = card.querySelector('[data-staff-push-activate]');
        if (button) {
            // En iPhone sin instalar o en un navegador sin soporte el botón
            // no puede hacer nada: se oculta y el texto ya explica el paso.
            button.hidden = (state.isIOS && !state.standalone) || !state.supported;
            button.disabled = false;
            const active = state.enabled && state.permission !== 'denied';
            button.textContent = active ? 'Actualizar registro' : 'Activar notificaciones';
            button.className = `btn ${active ? 'btn-ghost' : 'btn-primary'}`;
        }
    }

    async function activateStaffPush(card) {
        const button = card.querySelector('[data-staff-push-activate]');
        const status = card.querySelector('[data-staff-push-status]');
        if (button) { button.disabled = true; button.textContent = 'Activando…'; }
        const N = await loadStaffNotifications();
        if (!N || typeof N.enablePush !== 'function') {
            if (status) status.textContent = 'No se pudo cargar el servicio de notificaciones. Revisa tu conexión e inténtalo de nuevo.';
            if (button) { button.disabled = false; button.textContent = 'Activar notificaciones'; }
            return;
        }
        // ÚNICA vía de vinculación: el reclamo explícito lleva el barbero de
        // este panel (start() ya validó con requireStaff() que la sesión es
        // la de este barbero, y la RPC lo vuelve a validar en el servidor).
        const result = await N.enablePush({ barberId: config.role }).catch(() => null);
        if (result && result.ok) {
            staffPushSetStamp();
            window.GabyData.toast('Notificaciones activadas en este teléfono.', 'success');
            paintStaffPushCard(card);
            return;
        }
        // Los mismos textos por causa que usa la app pública en
        // settings-notifications.html (denied / no-config / sdk / token).
        const messages = {
            denied: 'No diste permiso para las notificaciones. Puedes activarlo en los ajustes del navegador.',
            'no-config': 'No se pudo cargar la configuración de Firebase. Revisa tu conexión e inténtalo de nuevo.',
            sdk: 'No se pudo cargar el servicio de notificaciones. Revisa tu conexión e inténtalo de nuevo.',
            token: 'El teléfono no pudo generar el código de las notificaciones. Inténtalo de nuevo.',
            unsupported: 'Este navegador no soporta notificaciones push.'
        };
        if (status) status.textContent = messages[result && result.reason] || 'No se pudo activar el push. Inténtalo de nuevo.';
        if (button) { button.disabled = false; button.textContent = 'Activar notificaciones'; }
    }

    // Monta la tarjeta: arriba en Notificaciones y al final de Inicio. Se
    // llama en cada renderSection() porque la sección se redibuja seguido
    // (la tarjeta se vuelve a montar sobre el contenido nuevo).
    function mountStaffPushCard() {
        if (currentSection !== 'notifications' && currentSection !== 'dashboard') return;
        const host = document.getElementById('admin-section-content');
        if (!host || host.querySelector('[data-staff-push-card]')) return;
        const card = document.createElement('section');
        card.className = 'card';
        card.dataset.staffPushCard = '1';
        card.innerHTML = `
            <div class="section-title">Notificaciones en este teléfono</div>
            <p class="item-meta">Recibe en este aparato los avisos de tus citas: reservas nuevas, cancelaciones y recordatorios. Al activarlas, este teléfono queda registrado como el teléfono de ${barberName(config.role)}, y los avisos dirigidos a ese barbero llegarán aquí aunque el panel esté cerrado.</p>
            <p class="item-meta" data-staff-push-status></p>
            <div class="form-actions"><button class="btn btn-primary" type="button" data-staff-push-activate>Activar notificaciones</button></div>
        `;
        if (currentSection === 'notifications') {
            card.style.marginBottom = '18px';
            host.prepend(card);
        } else {
            card.style.marginTop = '18px';
            host.appendChild(card);
        }
        paintStaffPushCard(card);
        card.querySelector('[data-staff-push-activate]')?.addEventListener('click', () => activateStaffPush(card));
    }

    // SIN registro silencioso al cargar el panel (eliminado a propósito):
    // la versión anterior volvía a registrar el token con la sesión de este
    // panel en cuanto se abría, y eso vinculaba el teléfono a este barbero
    // sin que nadie tocara el botón — justo lo que la regla del dueño
    // prohíbe. La tarjeta solo PINTA el estado local (staffPushState lee el
    // id guardado en este aparato, sin escribir nada en el servidor); la
    // vinculación ocurre únicamente en activateStaffPush(), con el toque
    // deliberado del botón.

    async function start() {
        // v103 (2026-12-23): ENTRADA INMEDIATA. Si este dispositivo ya
        // descargó el estado alguna vez, el shell se pinta AL INSTANTE
        // desde el estado local y la validación de sesión/rol corre en
        // paralelo detrás. Si la validación falla, la pantalla de
        // acceso sustituye a lo pintado (renderStaffLoginRequired): la
        // seguridad es la misma de siempre — sin rol válido no hay
        // acceso ni acciones — solo que la pintura ya no espera a la
        // descarga entera (el «tarda 10 segundos en subir» del dueño).
        // Sin estado local descargado, el flujo es el de siempre.
        const canPaintLocal = Boolean(window.GabyCloud && window.GabyCloud.enabled
            && typeof window.GabyCloud.hasLocalDownloadedState === 'function'
            && window.GabyCloud.hasLocalDownloadedState());
        let paintedEarly = false;
        if (canPaintLocal) {
            renderShell();
            renderSection();
            paintedEarly = true;
        }
        if (window.GabyCloud && window.GabyCloud.enabled) {
            const allowed = await window.GabyCloud.requireStaff(config.role, isAdmin());
            if (!allowed) {
                renderStaffLoginRequired();
                return;
            }
        } else if (!staffSessionAllowed()) {
            renderStaffLoginRequired();
            return;
        }
        if (!paintedEarly) {
            renderShell();
            renderSection();
        }
        const entry = new URLSearchParams(window.location.search);
        const requestedSection = entry.get('section');
        const section = ['products', 'providers', 'reports', 'news'].includes(requestedSection) ? 'inventory'
            : requestedSection === 'mode' ? 'dashboard' : requestedSection;
        if (requestedSection === 'reports' || requestedSection === 'news') businessOpen[requestedSection] = true;
        if (section && window.GabyAdminPro?.has(section)) {
            goToSection(section);
            if (section === 'appointments' && entry.get('action') === 'new') {
                const clientId = entry.get('client');
                const client = getDb().clients.find(item => item.id === clientId);
                if (client) window.GabyAdminPro.openNewAppointment(proContext(), { clientId: client.id });
                window.history.replaceState(null, '', window.location.pathname);
            }
        }
    }

    // Si la cuenta se bloquea o la sesion vence mientras el panel esta abierto, se cierra el acceso.
    window.setInterval(() => {
        if (window.GabyCloud && window.GabyCloud.enabled) return;
        if (!staffSessionAllowed() && document.querySelector('.admin-shell')) renderStaffLoginRequired();
    }, 30000);

    start();
})();
































