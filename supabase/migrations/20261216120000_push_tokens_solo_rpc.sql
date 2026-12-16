-- =============================================================================
-- Seguridad (2026-12-16) — push_tokens: el registro de tokens SOLO por la RPC.
--
-- Problema (auditoría BLOQUE B, C-2 y A-1): las políticas
--   push_tokens_anon_insert  (insert with check (true))
--   push_tokens_anon_update  (update using (true) with check (true))
-- no llevaban cláusula TO, así que valían para TODO el mundo con la anon key
-- (que es pública, va en el código de la página): cualquiera podía INSERTAR
-- filas de tokens a nombre de otro o REESCRIBIR el token de otra persona
-- (cambiar su endpoint, su barber_id o sus códigos de cita) y secuestrar o
-- cortarle los avisos push.
--
-- Arreglo: se borran las dos políticas públicas. El registro y la renovación
-- de tokens quedan SOLO por la RPC register_push_token (SECURITY DEFINER,
-- migración 20261124180000 y su versión vigente), que es la vía que la app
-- ya usa siempre (notifications.js → GabyCloud.registerPushToken). El
-- cliente ya NO escribe la tabla directo: la vía local de respaldo que
-- quedaba en notifications.js se eliminó del código en esta misma ronda.
-- El personal conserva por política propia el acceso directo que de hecho
-- ya tenía (las políticas públicas también cubrían a los autenticados):
-- los paneles leen y limpian tokens como hasta ahora.
--
-- La Edge Function send-push no se afecta: trabaja con la service_role,
-- que no pasa por RLS.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

begin;

drop policy if exists push_tokens_anon_insert on public.push_tokens;
drop policy if exists push_tokens_anon_update on public.push_tokens;

drop policy if exists push_tokens_staff_insert on public.push_tokens;
create policy push_tokens_staff_insert on public.push_tokens
    for insert with check (public.is_staff());

drop policy if exists push_tokens_staff_update on public.push_tokens;
create policy push_tokens_staff_update on public.push_tokens
    for update using (public.is_staff()) with check (public.is_staff());

commit;
