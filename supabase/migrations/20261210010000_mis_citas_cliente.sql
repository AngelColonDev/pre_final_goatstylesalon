begin;

-- =============================================================================
-- Historial completo de citas del cliente (2026-12-10, orden del dueño).
--
-- my_appointments(p_email): devuelve TODAS las citas de la cuenta de ese
-- correo (activas, canceladas y completadas), la más reciente primero, para
-- la vista «Ver todas mis citas» del perfil (Configuración → Mi perfil).
--
-- La prueba de propiedad es la misma de my_account_notifications: la cuenta
-- existe por correo exacto y una cita es «suya» si está enlazada a su ficha
-- (client_id) o si el correo de la cita coincide con el de la cuenta. Sin
-- cuenta con ese correo, devuelve cero filas (no es un buscador de clientes).
--
-- Sin esta migración aplicada, la app degrada con elegancia: el wrapper
-- GabyCloud.myAppointments devuelve null y el perfil muestra el historial
-- que el dispositivo conoce (memoria local gs_my_appointments +
-- gs_my_appointments_history).
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

create or replace function public.my_appointments(p_email text)
returns table (code text, service text, status text, date_time timestamptz, barber_name text, drink text)
language sql stable security definer set search_path = public as $$
    select ap.code, ap.service, ap.status, ap.date_time,
           coalesce(nullif(ap.barber_name, ''), b.name, '') as barber_name,
           coalesce(ap.drink, '') as drink
    from public.appointments ap
    join public.client_accounts a
      on lower(a.email) = lower(trim(coalesce(p_email, '')))
    left join public.barbers b on b.id = ap.barber_id
    where (a.client_id is not null and ap.client_id = a.client_id)
       or lower(coalesce(ap.client_email, '')) = lower(a.email)
    order by ap.date_time desc nulls last, ap.created_at desc
    limit 200;
$$;
comment on function public.my_appointments(text) is 'Historial completo del cliente de ese correo: todas sus citas (activas, canceladas y completadas) con servicio, estado, fecha/hora, barbero y bebida. SECURITY DEFINER; solo las citas de su ficha o de su correo.';
revoke all on function public.my_appointments(text) from public;
grant execute on function public.my_appointments(text) to anon, authenticated;

commit;
