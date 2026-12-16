-- =============================================================================
-- ROLLBACK de 20261216120100_avisos_insert_guard.sql
-- Quita el guardián de inserción y deja la política de avisos como estaba
-- (audiencia cliente + código, sin topes de tamaño).
-- (Vuelve también el hueco de seguridad A-2.)
-- =============================================================================

begin;

drop trigger if exists notifications_insert_guard on public.notifications;
drop function if exists public.guard_notification_insert();

drop policy if exists notifications_client_insert on public.notifications;
create policy notifications_client_insert on public.notifications
    for insert
    with check (audience = 'client' and appointment_code is not null);

commit;
