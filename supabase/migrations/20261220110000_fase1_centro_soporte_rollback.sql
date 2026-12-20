-- =============================================================================
-- ROLLBACK de 20261220110000_fase1_centro_soporte.sql
--
-- Deshace la Fase 1 del Centro de Soporte (Papelera universal):
--   * Quita los triggers de auditoría (audit_*_change) y el de foto de
--     precio (appointments_price_snapshot) con sus funciones.
--   * Restaura la restricción anti-solape, booking_busy_slots y la vista
--     barbers_public SIN el filtro de papelera (definiciones originales de
--     20261210030000 y 20261216120300).
--   * Restaura las políticas tal como estaban (documento
--     FASE1-CENTRO-SOPORTE-2026-12-20.md §2): vuelve el borrado directo del
--     admin en citas y clientes, barbers_admin_write, services_staff_write,
--     products_owner_write y memos_staff (todas «for all»), y la lectura
--     pública de servicios y productos.
--   * Borra las RPC _v2 y las columnas deleted_*/price_total/service_prices.
--
-- ⚠️ services_read / products_read: la migración las recreó con la condición
--    de papelera y su definición anterior exacta no quedó copiada en el repo.
--    Abajo se restauran como `using (true)` (lectura pública, el patrón con
--    el que la web pública lee servicios y productos sin sesión). La foto de
--    pg_policies se toma ANTES de aplicar la migración (paso 1 del orden de
--    aplicación del documento de Fase 1): si esa foto dice otra cosa, usa ESA.
--
-- ⚠️ Los registros que estén EN LA PAPELERA al ejecutar este rollback
--    VUELVEN a ser visibles (el registro no se pierde; solo deja de estar
--    «en la papelera» al caer sus columnas deleted_*). Revisa la Papelera
--    antes de revertir. Y si una cita en la papelera liberó su hora y esa
--    hora se volvió a reservar, la restricción anti-solape original NO se
--    podrá recrear (chocan las dos citas): la transacción entera se detiene
--    sin cambiar nada; resuelve primero el choque y reintenta.
-- =============================================================================

begin;

-- ---------- 1. Triggers y funciones de la Fase 1 fuera ----------
drop trigger if exists audit_appointments_change on public.appointments;
drop trigger if exists audit_clients_change on public.clients;
drop trigger if exists audit_barbers_change on public.barbers;
drop trigger if exists audit_services_change on public.services;
drop trigger if exists audit_products_change on public.products;
drop trigger if exists audit_memos_change on public.memos;
drop trigger if exists appointments_price_snapshot on public.appointments;
drop function if exists public.audit_row_change();
drop function if exists public.snapshot_appointment_price();

-- ---------- 2. Restricción anti-solape original (20261210030000) ----------
alter table public.appointments drop constraint if exists appointments_no_overlap;
alter table public.appointments
    add constraint appointments_no_overlap
    exclude using gist (barber_id with =, tstzrange(date_time, end_time, '[)') with &&)
    where (status in ('PENDIENTE', 'APROBADA') and date_time is not null);

-- ---------- 3. booking_busy_slots original (20261210030000) ----------
create or replace function public.booking_busy_slots()
returns table (barber_id text, date_time timestamptz, duration int, own_code text)
language sql stable security definer set search_path = public as $$
    select a.barber_id, a.date_time, a.duration,
        case when public.is_admin() or a.barber_id = public.my_barber_id() then a.code else null end
    from public.appointments a
    where a.status in ('PENDIENTE', 'APROBADA')
      and a.date_time >= now() - interval '1 day'
      and a.date_time <= now() + interval '366 days';
$$;
comment on function public.booking_busy_slots() is 'Ocupación para el selector de horas de la reserva: barbero, fecha/hora y duración de las citas PENDIENTE/APROBADA, sin datos del cliente. El código solo lo ve el personal dueño de la cita.';
revoke all on function public.booking_busy_slots() from public;
grant execute on function public.booking_busy_slots() to anon, authenticated;

-- ---------- 4. barbers_public original (20261216120300) ----------
create or replace view public.barbers_public as
select
    id, name, alias, specialty, bio, avatar_url, active,
    years_experience, vip_clients, schedule, socials,
    certifications, before_after, gallery, updated_at
from public.barbers;
comment on view public.barbers_public is 'Barberos para la página pública: sin correo, sin teléfono personal y sin la marca de admin. La tabla base solo la lee el personal.';
grant select on public.barbers_public to anon, authenticated;

-- ---------- 5. Políticas originales ----------
-- appointments: vuelve el borrado directo del admin.
drop policy if exists appointments_super_admin_delete on public.appointments;
drop policy if exists appointments_admin_delete on public.appointments;
create policy appointments_admin_delete on public.appointments
    for delete using (public.is_admin());

-- clients: vuelve el borrado directo del admin.
drop policy if exists clients_super_admin_delete on public.clients;
drop policy if exists clients_admin_delete on public.clients;
create policy clients_admin_delete on public.clients
    for delete using (public.is_admin());

-- barbers: vuelve barbers_admin_write (for all, solo admin).
drop policy if exists barbers_admin_insert on public.barbers;
drop policy if exists barbers_admin_update on public.barbers;
drop policy if exists barbers_admin_delete on public.barbers;
drop policy if exists barbers_admin_write on public.barbers;
create policy barbers_admin_write on public.barbers
    for all using (public.is_admin()) with check (public.is_admin());

-- services: vuelve services_staff_write (for all, personal) y la lectura pública.
drop policy if exists services_staff_insert on public.services;
drop policy if exists services_staff_update on public.services;
drop policy if exists services_super_admin_delete on public.services;
drop policy if exists services_staff_write on public.services;
create policy services_staff_write on public.services
    for all using (public.is_staff()) with check (public.is_staff());
-- ⚠️ Ver la nota del encabezado antes de ejecutar esta línea:
drop policy if exists services_read on public.services;
create policy services_read on public.services
    for select using (true);

-- products: vuelve products_owner_write (for all, admin o dueño) y la lectura pública.
drop policy if exists products_owner_insert on public.products;
drop policy if exists products_owner_update on public.products;
drop policy if exists products_super_admin_delete on public.products;
drop policy if exists products_owner_write on public.products;
create policy products_owner_write on public.products
    for all using (public.is_admin() or barber_id = public.my_barber_id())
    with check (public.is_admin() or barber_id = public.my_barber_id());
-- ⚠️ Ver la nota del encabezado antes de ejecutar esta línea:
drop policy if exists products_read on public.products;
create policy products_read on public.products
    for select using (true);

-- memos: vuelve memos_staff (for all, personal).
drop policy if exists memos_staff_read on public.memos;
drop policy if exists memos_staff_insert on public.memos;
drop policy if exists memos_staff_update on public.memos;
drop policy if exists memos_super_admin_delete on public.memos;
drop policy if exists memos_staff on public.memos;
create policy memos_staff on public.memos
    for all using (public.is_staff()) with check (public.is_staff());

-- ---------- 6. RPC _v2 fuera ----------
drop function if exists public.soft_delete_record_v2(text, text, text);
drop function if exists public.restore_record_v2(text, text);
drop function if exists public.purge_record_v2(text, text, text);
drop function if exists public.list_trash_v2();
drop function if exists public.trash_pk_column(text);
drop function if exists public.trash_table_allowed_v2(text);

-- ---------- 7. Columnas fuera ----------
alter table public.appointments
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_role,
    drop column if exists deleted_reason,
    drop column if exists price_total,
    drop column if exists service_prices;
alter table public.clients
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_reason;
alter table public.barbers
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_reason;
alter table public.services
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_reason;
alter table public.products
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_reason;
alter table public.memos
    drop column if exists deleted_at,
    drop column if exists deleted_by,
    drop column if exists deleted_reason;

commit;
