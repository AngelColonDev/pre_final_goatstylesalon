-- =============================================================================
-- Seguridad (2026-12-16) — Barberos: el público lee una VISTA sin datos del
-- personal.
--
-- Problema (auditoría BLOQUE B, A-7): la política barbers_read
-- (using (true)) deja leer la tabla completa a cualquiera con la anon key:
-- nombre, correo personal, teléfono personal y qué barbero es admin.
--
-- Arreglo:
--   1. Vista barbers_public con SOLO las columnas que la página pública
--      muestra (nombre, apodo, especialidades, bio, foto, activo, años de
--      experiencia, horario, redes, certificaciones, galería...). Fuera:
--      email, phone e is_admin. Como toda vista de Postgres, se lee con los
--      derechos de su dueño: el público no necesita tocar la tabla.
--   2. La tabla base pierde la lectura pública: solo el personal
--      (is_staff: barberos con rol, super admin y cuentas de staff activas)
--      la lee directo. Se conservan intactas las políticas de escritura y
--      de «cada barbero edita lo suyo» (barbers_admin_write,
--      barbers_self_update, barbers_super_admin).
--   3. El código público cambia en esta misma ronda: la bajada (pull) de
--      supabase-sync.js lee barbers_public cuando NO hay sesión del
--      personal, y la tabla completa cuando la hay (paneles).
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

begin;

create or replace view public.barbers_public as
select
    id,
    name,
    alias,
    specialty,
    bio,
    avatar_url,
    active,
    years_experience,
    vip_clients,
    schedule,
    socials,
    certifications,
    before_after,
    gallery,
    updated_at
from public.barbers;
comment on view public.barbers_public is 'Barberos para la página pública: sin correo, sin teléfono personal y sin la marca de admin. La tabla base solo la lee el personal.';
grant select on public.barbers_public to anon, authenticated;

drop policy if exists barbers_read on public.barbers;

drop policy if exists barbers_staff_read on public.barbers;
create policy barbers_staff_read on public.barbers
    for select using (public.is_staff());

commit;
