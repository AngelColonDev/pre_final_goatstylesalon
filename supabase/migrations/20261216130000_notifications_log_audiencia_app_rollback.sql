begin;

-- =============================================================================
-- ROLLBACK de 20261216130000_notifications_log_audiencia_app.sql
--
-- Restaura el CHECK original de notifications_log.audiencia con solo los
-- 4 valores ('todos', 'barberos', 'clientes', 'persona').
--
-- ⚠️ ADVERTENCIA: esta reversa FALLA A PROPÓSITO si en notifications_log ya
-- existen filas con audiencia = 'app': el CHECK restaurado no se puede
-- aplicar sobre datos que lo violan. Antes de ejecutarla hay que borrar o
-- reasignar esas filas; si no, la reversa no procede y la base queda como
-- está (la transacción se revierte sola).
-- =============================================================================

alter table public.notifications_log
    drop constraint if exists notifications_log_audiencia_check;

alter table public.notifications_log
    add constraint notifications_log_audiencia_check
    check (audiencia in ('todos', 'barberos', 'clientes', 'persona'));

commit;
