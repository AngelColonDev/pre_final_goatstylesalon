-- ============================================================================
-- GOAT Style Salón — NOTAS SQL DE LAS FASES 2 A 10 DEL CENTRO DE SOPORTE
-- ----------------------------------------------------------------------------
-- ⚠️ DOCUMENTO DE PENDIENTES — NO APLICAR TODAVÍA — NO APLICADO ⚠️
--
-- La ronda v79 (2026-12-20) construyó TODO el frontend de las Fases 2–10
-- por orden de Ángel («todo lo que sea visual Frontend puedes ponerlo
-- desde ahora; lo que requiera base de datos lo hacemos después»).
-- Este archivo reúne, en orden, TODO lo que falta del lado del servidor
-- para que cada pieza quede 100% funcional, en el mismo estilo que la
-- nota 20261220120000. Nada de lo que sigue está aplicado: la interfaz ya
-- está en la vista previa y degrada con honestidad («No conectado» o el
-- error visible) donde falta alguna de estas piezas.
--
-- ORDEN DE APLICACIÓN EN LA VENTANA CON ÁNGEL:
--   1) 20261220110000_fase1_centro_soporte.sql        (Fase 1, ya preparada)
--   2) 20261220120000_cuentas_cliente_borrado_suave   (nota v78, ya preparada)
--   3) Este documento, nota por nota, en orden.
-- Antes de aplicar: respaldo completo de la base de datos (la misma
-- rutina de la Fase 1). Todo lo de aquí es aditivo (columnas, tablas,
-- índices, políticas) salvo donde se diga lo contrario.
-- ============================================================================


-- ============================================================================
-- NOTA F2-1 (Fase 2 · Papelera universal e Historial)
-- La Papelera v2 y list_trash_v2 llegan con la Fase 1 (20261220110000).
-- La restauración en cascada del Centro lee deleted_at directo de
-- appointments/products filtrando por barber_id: sin SQL nuevo, pero el
-- índice siguiente la hace rápida cuando la papelera crezca.
-- ============================================================================
create index if not exists idx_appointments_barber_deleted
    on public.appointments (barber_id) where deleted_at is not null;
create index if not exists idx_products_barber_deleted
    on public.products (barber_id) where deleted_at is not null;

-- La vista de Historial lee audit_log ordenado por fecha (limit 200):
create index if not exists idx_audit_log_created
    on public.audit_log (created_at desc);
create index if not exists idx_audit_log_target
    on public.audit_log (target_type, target_id);


-- ============================================================================
-- NOTA F3-1 (Fase 3 · Días bloqueados de barberos en el servidor)
-- HOY los días bloqueados viven SOLO en el dispositivo de cada barbero
-- (colección local timeBlocks del panel, sin sincronizar). Por eso el
-- Centro los muestra «No conectado»: no hay tabla que leer.
-- Esta tabla los sube al servidor para que el Centro (y cualquier
-- dispositivo del barbero) los vea igual. El panel del barbero deberá
-- empezar a escribir aquí (cambio de código aparte, NO de esta nota).
-- ============================================================================
create table if not exists public.barber_blocked_days (
    id          uuid primary key default gen_random_uuid(),
    barber_id   text not null,
    day         date not null,
    reason      text,
    created_by  text,
    created_at  timestamptz not null default now(),
    unique (barber_id, day)
);
alter table public.barber_blocked_days enable row level security;
-- Lectura: personal autenticado. Escritura: el barbero dueño o admin
-- (el patrón exacto de políticas se decide al conectar el panel).
create policy barber_blocked_days_read on public.barber_blocked_days
    for select to authenticated using (true);


-- ============================================================================
-- NOTA F4-1 (Fase 4 · Bloqueo real de clientes)
-- La ficha de cliente NO tiene columna de bloqueo: el Centro solo puede
-- dejar la nota en el expediente (memo de soporte). Con estas columnas,
-- el bloqueo queda en la ficha y el motor de reservas podrá rechazar
-- nuevas reservas del cliente bloqueado (el rechazo en el motor es un
-- cambio de código aparte que se hace DESPUÉS de aplicar esta nota).
-- ============================================================================
alter table public.clients add column if not exists blocked boolean not null default false;
alter table public.clients add column if not exists blocked_reason text;
alter table public.clients add column if not exists blocked_at timestamptz;
alter table public.clients add column if not exists blocked_by text;


-- ============================================================================
-- NOTA F5-1 (Fase 5 · Historial de precios e inventario)
-- Los movimientos de inventario ya quedan en audit_log porque el Centro
-- escribe log_audit con la foto antes/después. Cuando la Fase 1 se
-- aplique, el trigger de auditoría también registrará products con su
-- before/after (incluye el precio): el «restaurar precio anterior» del
-- Centro lee de ahí. Sin SQL nuevo obligatorio.
-- OPCIONAL (solo si se quiere historial de precios dedicado):
-- ============================================================================
-- create table if not exists public.product_price_history (
--     id         uuid primary key default gen_random_uuid(),
--     product_id text not null,
--     old_price  text,
--     new_price  text,
--     changed_by text,
--     created_at timestamptz not null default now()
-- );
-- alter table public.product_price_history enable row level security;


-- ============================================================================
-- NOTA F6-1 (Fase 6 · Errores de Firebase) — ⚠️ TOCA EL SISTEMA DE
-- NOTIFICACIONES: NO APLICAR SIN ORDEN EXPRESA DE ÁNGEL ⚠️
-- Hoy NADA guarda los errores de entrega de FCM: la función send-push no
-- escribe el resultado por dispositivo en ninguna tabla consultable, así
-- que el Centro muestra «No conectado» en ese panel.
-- Para tenerlos habría que (a) crear esta tabla y (b) MODIFICAR la
-- función send-push para que escriba aquí cada fallo — y send-push está
-- CONGELADA por orden de Ángel (2026-12-16). Esta nota queda escrita
-- solo como diseño; la tabla sola, sin el cambio en la función, no
-- serviría de nada y NO debe crearse «por si acaso».
-- ============================================================================
-- create table if not exists public.push_delivery_errors (
--     id              uuid primary key default gen_random_uuid(),
--     notification_id uuid,
--     token_hint      text,        -- últimos 6 caracteres, nunca el token
--     error_code      text,        -- código FCM (p. ej. registration-token-not-registered)
--     error_message   text,
--     created_at      timestamptz not null default now()
-- );
-- alter table public.push_delivery_errors enable row level security;
-- (La escritura la haría SOLO la función send-push con su llave de
--  servicio; lectura solo super admin. Políticas al aplicar, si se aplica.)


-- ============================================================================
-- NOTA F6-2 (Fase 6 · Dispositivos por usuario)
-- El Centro intenta contar push_tokens por barber_id y degrada a
-- «No conectado» si la política de la tabla no deja leerla al personal
-- (hoy los tokens se escriben SOLO por la RPC register_push_token y su
-- lectura está restringida). Si se quiere el conteo en el Centro, la
-- política de lectura para el personal admin sería:
-- ============================================================================
-- create policy push_tokens_admin_read on public.push_tokens
--     for select to authenticated
--     using (exists (select 1 from public.profiles p
--                    where p.id = auth.uid() and p.role in ('admin','super_admin')));
-- (Comentada a propósito: cambia quién puede LEER la tabla de tokens.
--  Se decide con Ángel; el Centro funciona sin ella mostrando el conteo
--  solo si la lectura está permitida.)


-- ============================================================================
-- NOTA F7-1 (Fase 7 · Recolector de errores en páginas públicas)
-- El recolector (error-collector.js) ya guarda en error_logs desde el
-- Centro, donde hay sesión del personal. Para que también guarde desde
-- las páginas públicas (sin sesión), haría falta una política de
-- INSERCIÓN anónima y acotada sobre error_logs. Es una decisión de
-- seguridad (cualquiera podría insertar filas falsas), por eso NO se
-- aplica sola: alternativas = dejar el recolector solo en el Centro y
-- en los paneles con sesión (estado actual), o aplicar esta política
-- con un límite por página/usuario en el propio recolector (ya trae
-- tope de 5 envíos por carga y agrupación de repetidos).
-- ============================================================================
-- create policy error_logs_anon_insert on public.error_logs
--     for insert to anon
--     with check (char_length(mensaje) <= 500 and char_length(coalesce(stack,'')) <= 2000);


-- ============================================================================
-- NOTA F8-1 (Fase 8 · Sesiones del personal)
-- La tabla staff_sessions YA existe (migración 20261208000000) y el
-- Centro la lee para la lista de sesiones. Si la lectura rebota por
-- políticas en la ventana de aplicación, la política de lectura para
-- personal admin sería:
-- ============================================================================
-- create policy staff_sessions_admin_read on public.staff_sessions
--     for select to authenticated
--     using (exists (select 1 from public.profiles p
--                    where p.id = auth.uid() and p.role in ('admin','super_admin')));
-- El «cierre forzado» usa la RPC close_user_sessions que ya existe
-- (marca la cuenta para re-entrar; NO es un cierre instantáneo: la
-- interfaz ya lo dice así, sin prometer otra cosa).


-- ============================================================================
-- NOTA F8-2 (Fase 8 · 2FA para cuentas admin)
-- Sin SQL: la verificación en dos pasos la provee Supabase Auth
-- (auth.mfa). Activarla es un cambio de CONFIGURACIÓN del proyecto y de
-- enrolamiento por cuenta (cada admin escanea su código con su
-- teléfono). Se hace en sesión con Ángel, cuenta por cuenta; el Centro
-- solo trae la preparación visual y esta nota.
-- ============================================================================


-- ============================================================================
-- NOTA F9-1 (Fase 9 · Áreas de mantenimiento que faltan)
-- Los interruptores REALES de la Fase 9 usan las áreas que site-guard y
-- los paneles ya conocen (reservas, tienda, pagos, avisos, resenas,
-- panel, global). Tres funciones de la especificación NO tienen área ni
-- bloque que las consuma hoy: REGISTRO de clientes, LOGIN y GALERÍA.
-- Sus interruptores quedan «No conectado» en la interfaz. Para
-- conectarlas hay dos caminos (decisión de Ángel):
--   A) Ampliar AREA_ALIASES/GUARD_SECTION de super-admin.js y
--      site-guard.js con áreas nuevas ('registro', 'login', 'galeria')
--      y bloques data-maintenance-section en las páginas públicas —
--      cambio de CÓDIGO, sin SQL (la tabla maintenance ya guarda
--      cualquier texto en «area»).
--   B) Crear la tabla feature_flags dedicada (abajo). Más limpia a
--      largo plazo, pero exige que el sitio y los paneles la lean.
-- ============================================================================
-- create table if not exists public.feature_flags (
--     key        text primary key,
--     enabled    boolean not null default true,
--     message    text,
--     updated_by text,
--     updated_at timestamptz not null default now()
-- );
-- alter table public.feature_flags enable row level security;
-- insert into public.feature_flags (key, enabled) values
--   ('reservas', true), ('registro', true), ('login', true),
--   ('venta_productos', true), ('pagos', true), ('notificaciones', true),
--   ('galeria', true), ('resenas', true), ('panel_barberos', true),
--   ('acceso_publico', true)
-- on conflict (key) do nothing;


-- ============================================================================
-- NOTA F10-1 (Fase 10 · Sesión de Soporte)
-- Sin SQL: la sesión de soporte es una capa visual de solo lectura sobre
-- datos que el Centro ya puede leer, y su inicio/cierre se registran con
-- log_audit (acciones soporte.sesion_inicio / soporte.sesion_fin) en
-- cuanto el historial de la Fase 1 esté activo.
-- ============================================================================

-- FIN DEL DOCUMENTO DE PENDIENTES — NADA DE ESTO ESTÁ APLICADO.
