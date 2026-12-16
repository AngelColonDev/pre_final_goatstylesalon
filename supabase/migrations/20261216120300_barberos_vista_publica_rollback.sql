-- =============================================================================
-- ROLLBACK de 20261216120300_barberos_vista_publica.sql
-- Vuelve la lectura pública de la tabla barbers y borra la vista.
-- (Vuelve también el hueco de seguridad A-7: correo y teléfono del personal
-- otra vez legibles por cualquiera.)
-- OJO: si se revierte, hay que revertir también el cambio de
-- supabase-sync.js que lee barbers_public, o la página pública dejará de
-- traer los datos de contacto que espera.
-- =============================================================================

begin;

drop policy if exists barbers_staff_read on public.barbers;

drop policy if exists barbers_read on public.barbers;
create policy barbers_read on public.barbers
    for select using (true);

drop view if exists public.barbers_public;

commit;
