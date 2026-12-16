-- =============================================================================
-- ROLLBACK de 20261216120200_limite_intentos_codigo.sql
-- Borra las envolturas y devuelve a cada función «_core» su nombre y sus
-- permisos de siempre; borra los ayudantes y la tabla de intentos.
-- (Vuelve también el hueco de seguridad A-3: sin límite de intentos.)
-- =============================================================================

begin;

drop function if exists public.appointment_status(text);
alter function public.appointment_status_core(text) rename to appointment_status;
revoke all on function public.appointment_status(text) from public;
grant execute on function public.appointment_status(text) to anon, authenticated;

drop function if exists public.my_notifications(text[]);
alter function public.my_notifications_core(text[]) rename to my_notifications;
revoke all on function public.my_notifications(text[]) from public;
grant execute on function public.my_notifications(text[]) to anon, authenticated;

drop function if exists public.mark_my_notifications_read(text[], text[]);
alter function public.mark_my_notifications_read_core(text[], text[]) rename to mark_my_notifications_read;
revoke all on function public.mark_my_notifications_read(text[], text[]) from public;
grant execute on function public.mark_my_notifications_read(text[], text[]) to anon, authenticated;

drop function if exists public.register_client_for_appointment(text);
alter function public.register_client_for_appointment_core(text) rename to register_client_for_appointment;
revoke all on function public.register_client_for_appointment(text) from public;
grant execute on function public.register_client_for_appointment(text) to anon, authenticated;

drop function if exists public.cancel_my_appointment(text, text);
alter function public.cancel_my_appointment_core(text, text) rename to cancel_my_appointment;
revoke all on function public.cancel_my_appointment(text, text) from public;
grant execute on function public.cancel_my_appointment(text, text) to anon, authenticated;

drop function if exists public.set_my_notification_preference(text, boolean, boolean, boolean);
alter function public.set_my_notification_preference_core(text, boolean, boolean, boolean)
    rename to set_my_notification_preference;
revoke all on function public.set_my_notification_preference(text, boolean, boolean, boolean) from public;
grant execute on function public.set_my_notification_preference(text, boolean, boolean, boolean) to anon, authenticated;

drop function if exists public.correct_my_booking_notice(text);
alter function public.correct_my_booking_notice_core(text) rename to correct_my_booking_notice;
revoke all on function public.correct_my_booking_notice(text) from public;
grant execute on function public.correct_my_booking_notice(text) to anon, authenticated;

drop function if exists public.notify_barber_new_booking(text);
alter function public.notify_barber_new_booking_core(text) rename to notify_barber_new_booking;
revoke all on function public.notify_barber_new_booking(text) from public;
grant execute on function public.notify_barber_new_booking(text) to anon, authenticated;

drop function if exists public.code_guard_check(text[]);
drop function if exists public.code_guard_log_missing(text[]);
drop function if exists public.code_attempt_ip();
drop table if exists public.code_attempts;

commit;
