-- =============================================================================
-- ROLLBACK de 20261216120400_cuentas_prueba_propiedad.sql
-- Borra las envolturas y devuelve a cada función «_core» su nombre y sus
-- permisos de siempre; borra el ayudante de la prueba.
-- (Vuelve también el hueco de seguridad A-4: el correo solo vuelve a ser
-- «identidad», con la foto y la fecha de nacimiento expuestas.)
-- =============================================================================

begin;

drop function if exists public.find_client_account(text, text);
alter function public.find_client_account_core(text) rename to find_client_account;
revoke all on function public.find_client_account(text) from public;
grant execute on function public.find_client_account(text) to anon, authenticated;

drop function if exists public.my_account_notifications(text, text);
alter function public.my_account_notifications_core(text) rename to my_account_notifications;
revoke all on function public.my_account_notifications(text) from public;
grant execute on function public.my_account_notifications(text) to anon, authenticated;

drop function if exists public.mark_my_account_notifications_read(text[], text, text);
alter function public.mark_my_account_notifications_read_core(text[], text)
    rename to mark_my_account_notifications_read;
revoke all on function public.mark_my_account_notifications_read(text[], text) from public;
grant execute on function public.mark_my_account_notifications_read(text[], text) to anon, authenticated;

drop function if exists public.my_appointments(text, text);
alter function public.my_appointments_core(text) rename to my_appointments;
revoke all on function public.my_appointments(text) from public;
grant execute on function public.my_appointments(text) to anon, authenticated;

drop function if exists public.update_client_account_profile(text, text, date, text, text, text, text);
alter function public.update_client_account_profile_core(text, text, date, text, text, text)
    rename to update_client_account_profile;
revoke all on function public.update_client_account_profile(text, text, date, text, text, text) from public;
grant execute on function public.update_client_account_profile(text, text, date, text, text, text) to anon, authenticated;

drop function if exists public.account_proof_ok(text, text);

commit;
