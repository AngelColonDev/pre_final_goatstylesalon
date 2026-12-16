begin;

-- =============================================================================
-- Arreglo del historial de notificaciones del Centro de Soporte (2026-12-13)
-- Problema: notifications_log estaba SIEMPRE vacía (0 filas) aunque los
-- envíos sí salían. Dos causas:
--   1) La columna audiencia solo aceptaba ('todos','barberos','clientes',
--      'persona'), pero el panel también envía a la audiencia 'app' (toda la
--      app): ese registro chocaba con el CHECK y se descartaba en silencio.
--   2) La columna destinatario es NOT NULL y el panel guardaba NULL en los
--      envíos masivos (sin destinatario individual): ese registro también
--      chocaba y se descartaba. Esto se arregla en el código del panel
--      (soporte-secciones.js guarda '' en vez de NULL); aquí solo se amplía
--      el CHECK de audiencia para aceptar 'app' y que el historial refleje
--      la audiencia real de cada envío.
-- Se puede ejecutar varias veces sin romper nada.
-- =============================================================================

alter table public.notifications_log
    drop constraint if exists notifications_log_audiencia_check;

alter table public.notifications_log
    add constraint notifications_log_audiencia_check
    check (audiencia in ('todos', 'barberos', 'clientes', 'persona', 'app'));

commit;
