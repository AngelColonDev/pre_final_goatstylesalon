begin;

-- =============================================================================
-- Historial de notificaciones: la audiencia «app» entra en el CHECK (2026-12-16)
-- Migración: 20261216130000_notifications_log_audiencia_app.sql
--
-- Problema: en la base EN VIVO el CHECK de notifications_log.audiencia solo
-- acepta ('todos','barberos','clientes','persona'), pero el Centro de
-- Soporte también registra envíos a la audiencia 'app' (toda la app): cada
-- registro con esa audiencia rebota con un 400 de PostgREST. La migración
-- 20261213000000 ya traía este mismo arreglo, pero nunca se aplicó en vivo;
-- esta la repone y de paso reafirma el default '' y el NOT NULL de
-- destinatario (la otra causa histórica de registros perdidos: el panel
-- guardaba NULL en los envíos masivos).
--
-- Es idempotente: se puede ejecutar varias veces sin romper nada.
-- =============================================================================

alter table public.notifications_log
    drop constraint if exists notifications_log_audiencia_check;

alter table public.notifications_log
    add constraint notifications_log_audiencia_check
    check (audiencia in ('todos', 'barberos', 'clientes', 'persona', 'app'));

alter table public.notifications_log
    alter column destinatario set default '';

alter table public.notifications_log
    alter column destinatario set not null;

commit;
