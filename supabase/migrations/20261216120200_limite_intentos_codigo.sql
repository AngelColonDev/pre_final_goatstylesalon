-- =============================================================================
-- Seguridad (2026-12-16) — Límite de intentos para el código de cita GS-######.
--
-- Problema (auditoría BLOQUE B, A-3): el código de 6 dígitos es la única
-- llave del cliente y NINGUNA función lo protege: un atacante puede probar
-- códigos sin parar hasta dar con citas reales, ver su estado, leer sus
-- avisos y hasta CANCELAR la cita de otra persona.
--
-- Arreglo (sin tocar el cuerpo de ninguna función existente):
--   1. Tabla code_attempts: apunte de cada intento FALLIDO (código que no
--      corresponde a ninguna cita) con la IP de origen. Sin políticas: por
--      la API no la lee ni la escribe nadie; solo las funciones de aquí.
--   2. code_guard_check(): antes de consultar, si ese código ya acumula 10
--      fallos en 15 minutos — o la misma IP acumula 40 fallos en 15 minutos
--      entre todos los códigos — levanta el error DEMASIADOS_INTENTOS y la
--      consulta no se hace. El personal (is_staff / is_super_admin) nunca
--      se bloquea.
--   3. code_guard_log_missing(): después de consultar, apunta un fallo por
--      cada código consultado que NO sea de una cita real. Los códigos
--      buenos nunca cuentan: el cliente de verdad, que abre la app con sus
--      códigos guardados, jamás se acerca al límite.
--   4. Cada función por código se RENOMBRA a «..._core» (su cuerpo queda
--      intacto, sea la versión que sea la que esté viva) y se crea una
--      envoltura con el nombre y la firma de siempre que llama a
--      check → core → log. A las «_core» se les quita el EXECUTE público:
--      por la API solo se puede entrar por la envoltura.
--
-- Funciones envueltas: appointment_status, my_notifications,
-- mark_my_notifications_read, register_client_for_appointment,
-- cancel_my_appointment, set_my_notification_preference,
-- correct_my_booking_notice y notify_barber_new_booking.
--
-- ⚠️ Si una migración FUTURA vuelve a definir alguna de estas funciones con
-- CREATE OR REPLACE, reemplazará la envoltura y el límite dejará de aplicar
-- a esa función (quedará su «_core» huérfana como pista). Habrá que
-- re-aplicar esta envoltura. Queda anotado también en la explicación.
--
-- Para desbloquear a mano en una emergencia:
--   delete from public.code_attempts;
-- Todo va en una transacción: si alguna función no existe (migración vieja
-- sin aplicar), no se aplica NADA y se corrige el orden de aplicación.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) Tabla de intentos fallidos.
-- ---------------------------------------------------------------------------
create table if not exists public.code_attempts (
    id bigint generated always as identity primary key,
    code text not null,
    ip text not null default '',
    attempted_at timestamptz not null default now()
);
create index if not exists code_attempts_code_idx
    on public.code_attempts (code, attempted_at desc);
create index if not exists code_attempts_ip_idx
    on public.code_attempts (ip, attempted_at desc);
alter table public.code_attempts enable row level security;
comment on table public.code_attempts is 'Intentos fallidos con códigos de cita inexistentes (sondeo). Sin políticas: solo la tocan las funciones SECURITY DEFINER del límite de intentos.';

-- ---------------------------------------------------------------------------
-- 2) Ayudantes del guardián.
-- ---------------------------------------------------------------------------
create or replace function public.code_attempt_ip() returns text
language plpgsql stable security definer set search_path = public as $$
declare
    v_headers jsonb;
    v_ip text := '';
begin
    -- La IP llega en las cabeceras que PostgREST deja en request.headers.
    -- Fuera de la API (SQL directo) no hay cabecera: se devuelve ''.
    begin
        v_headers := current_setting('request.headers', true)::jsonb;
        v_ip := split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1);
    exception when others then
        v_ip := '';
    end;
    return trim(v_ip);
end;
$$;

create or replace function public.code_guard_check(p_codes text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
    v_code text;
    v_ip text := public.code_attempt_ip();
    v_fails int;
begin
    if public.is_staff() or public.is_super_admin() then
        return;
    end if;
    if p_codes is null or coalesce(array_length(p_codes, 1), 0) = 0 then
        return;
    end if;
    if array_length(p_codes, 1) > 100 then
        raise exception 'Demasiados códigos en una sola consulta.';
    end if;
    if v_ip <> '' then
        select count(*) into v_fails
        from public.code_attempts
        where ip = v_ip
          and attempted_at > now() - interval '15 minutes';
        if v_fails >= 40 then
            raise exception 'DEMASIADOS_INTENTOS: demasiadas consultas con códigos incorrectos. Espera 15 minutos e inténtalo de nuevo.';
        end if;
    end if;
    foreach v_code in array p_codes loop
        if v_code is null or trim(v_code) = '' then
            continue;
        end if;
        select count(*) into v_fails
        from public.code_attempts
        where code = upper(trim(v_code))
          and attempted_at > now() - interval '15 minutes';
        if v_fails >= 10 then
            raise exception 'DEMASIADOS_INTENTOS: demasiadas consultas con códigos incorrectos. Espera 15 minutos e inténtalo de nuevo.';
        end if;
    end loop;
end;
$$;
comment on function public.code_guard_check(text[]) is 'Freno del sondeo de códigos de cita: 10 fallos por código o 40 por IP en 15 minutos levantan DEMASIADOS_INTENTOS. El personal nunca se bloquea.';

create or replace function public.code_guard_log_missing(p_codes text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
    v_code text;
    v_ip text := public.code_attempt_ip();
begin
    if public.is_staff() or public.is_super_admin() then
        return;
    end if;
    if p_codes is null then
        return;
    end if;
    foreach v_code in array p_codes loop
        if v_code is null or trim(v_code) = '' then
            continue;
        end if;
        if not exists (select 1 from public.appointments a where a.code = upper(trim(v_code))) then
            insert into public.code_attempts (code, ip)
            values (upper(trim(v_code)), v_ip);
        end if;
    end loop;
    -- Limpieza ocasional: los intentos de más de un día ya no cuentan.
    if random() < 0.05 then
        delete from public.code_attempts
        where attempted_at < now() - interval '1 day';
    end if;
exception when others then
    -- Apuntar el intento nunca debe romper la operación del cliente.
    return;
end;
$$;
comment on function public.code_guard_log_missing(text[]) is 'Apunta un intento fallido por cada código consultado que no es de una cita real. Nunca levanta error.';

-- Los ayudantes no se llaman por la API: solo desde las envolturas
-- (SECURITY DEFINER, corren como el dueño).
revoke all on function public.code_attempt_ip() from public;
revoke all on function public.code_guard_check(text[]) from public;
revoke all on function public.code_guard_log_missing(text[]) from public;

-- ---------------------------------------------------------------------------
-- 3) appointment_status(text) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.appointment_status(text) rename to appointment_status_core;
revoke all on function public.appointment_status_core(text) from public, anon, authenticated;

create or replace function public.appointment_status(p_code text)
returns table (code text, status text, service text, date_time timestamptz, barber_name text)
language plpgsql security definer set search_path = public as $$
begin
    perform public.code_guard_check(array[upper(trim(coalesce(p_code, '')))]);
    return query select * from public.appointment_status_core(p_code);
    perform public.code_guard_log_missing(array[upper(trim(coalesce(p_code, '')))]);
    return;
end;
$$;
comment on function public.appointment_status(text) is 'Estado de una cita por su código, con el límite de intentos (envoltura de appointment_status_core, migración 20261216120200).';
revoke all on function public.appointment_status(text) from public;
grant execute on function public.appointment_status(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) my_notifications(text[]) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.my_notifications(text[]) rename to my_notifications_core;
revoke all on function public.my_notifications_core(text[]) from public, anon, authenticated;

create or replace function public.my_notifications(p_codes text[])
returns table (id text, audience text, barber_id text, client_id text, type text, title text, body text, appointment_code text, read_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
    perform public.code_guard_check(p_codes);
    return query select * from public.my_notifications_core(p_codes);
    perform public.code_guard_log_missing(p_codes);
    return;
end;
$$;
comment on function public.my_notifications(text[]) is 'Avisos del cliente por sus códigos de cita, con el límite de intentos (envoltura de my_notifications_core, migración 20261216120200).';
revoke all on function public.my_notifications(text[]) from public;
grant execute on function public.my_notifications(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) mark_my_notifications_read(text[], text[]) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.mark_my_notifications_read(text[], text[]) rename to mark_my_notifications_read_core;
revoke all on function public.mark_my_notifications_read_core(text[], text[]) from public, anon, authenticated;

create or replace function public.mark_my_notifications_read(p_ids text[], p_codes text[])
returns table (id text)
language plpgsql security definer set search_path = public as $$
begin
    perform public.code_guard_check(p_codes);
    return query select * from public.mark_my_notifications_read_core(p_ids, p_codes);
    perform public.code_guard_log_missing(p_codes);
    return;
end;
$$;
comment on function public.mark_my_notifications_read(text[], text[]) is 'Marca avisos de cliente como leídos por sus códigos de cita, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.mark_my_notifications_read(text[], text[]) from public;
grant execute on function public.mark_my_notifications_read(text[], text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) register_client_for_appointment(text) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.register_client_for_appointment(text) rename to register_client_for_appointment_core;
revoke all on function public.register_client_for_appointment_core(text) from public, anon, authenticated;

create or replace function public.register_client_for_appointment(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_code text := upper(trim(coalesce(p_code, '')));
    v_out jsonb;
begin
    perform public.code_guard_check(array[v_code]);
    begin
        v_out := public.register_client_for_appointment_core(p_code);
    exception when others then
        perform public.code_guard_log_missing(array[v_code]);
        raise;
    end;
    perform public.code_guard_log_missing(array[v_code]);
    return v_out;
end;
$$;
comment on function public.register_client_for_appointment(text) is 'Registra la ficha del cliente de una reserva en línea, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.register_client_for_appointment(text) from public;
grant execute on function public.register_client_for_appointment(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7) cancel_my_appointment(text, text) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.cancel_my_appointment(text, text) rename to cancel_my_appointment_core;
revoke all on function public.cancel_my_appointment_core(text, text) from public, anon, authenticated;

create or replace function public.cancel_my_appointment(p_code text, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_code text := upper(trim(coalesce(p_code, '')));
    v_out jsonb;
begin
    perform public.code_guard_check(array[v_code]);
    begin
        v_out := public.cancel_my_appointment_core(p_code, p_reason);
    exception when others then
        perform public.code_guard_log_missing(array[v_code]);
        raise;
    end;
    perform public.code_guard_log_missing(array[v_code]);
    return v_out;
end;
$$;
comment on function public.cancel_my_appointment(text, text) is 'El cliente cancela su propia cita en línea con el código, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.cancel_my_appointment(text, text) from public;
grant execute on function public.cancel_my_appointment(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8) set_my_notification_preference(text, boolean, boolean, boolean).
-- ---------------------------------------------------------------------------
alter function public.set_my_notification_preference(text, boolean, boolean, boolean)
    rename to set_my_notification_preference_core;
revoke all on function public.set_my_notification_preference_core(text, boolean, boolean, boolean)
    from public, anon, authenticated;

create or replace function public.set_my_notification_preference(
    p_code text, p_booking_alerts boolean, p_reminders boolean, p_messages boolean
)
returns public.notification_preferences
language plpgsql security definer set search_path = public as $$
declare
    v_code text := upper(trim(coalesce(p_code, '')));
    v_row public.notification_preferences;
begin
    perform public.code_guard_check(array[v_code]);
    begin
        v_row := public.set_my_notification_preference_core(
            p_code, p_booking_alerts, p_reminders, p_messages);
    exception when others then
        perform public.code_guard_log_missing(array[v_code]);
        raise;
    end;
    perform public.code_guard_log_missing(array[v_code]);
    return v_row;
end;
$$;
comment on function public.set_my_notification_preference(text, boolean, boolean, boolean) is 'Guarda la preferencia de avisos del cliente para una cita, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.set_my_notification_preference(text, boolean, boolean, boolean) from public;
grant execute on function public.set_my_notification_preference(text, boolean, boolean, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9) correct_my_booking_notice(text) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.correct_my_booking_notice(text) rename to correct_my_booking_notice_core;
revoke all on function public.correct_my_booking_notice_core(text) from public, anon, authenticated;

create or replace function public.correct_my_booking_notice(p_code text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
    v_code text := upper(trim(coalesce(p_code, '')));
    v_out boolean;
begin
    perform public.code_guard_check(array[v_code]);
    begin
        v_out := public.correct_my_booking_notice_core(p_code);
    exception when others then
        perform public.code_guard_log_missing(array[v_code]);
        raise;
    end;
    perform public.code_guard_log_missing(array[v_code]);
    return v_out;
end;
$$;
comment on function public.correct_my_booking_notice(text) is 'Corrige el aviso de «Cita recibida» a «Cita confirmada», con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.correct_my_booking_notice(text) from public;
grant execute on function public.correct_my_booking_notice(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10) notify_barber_new_booking(text) → envoltura.
-- ---------------------------------------------------------------------------
alter function public.notify_barber_new_booking(text) rename to notify_barber_new_booking_core;
revoke all on function public.notify_barber_new_booking_core(text) from public, anon, authenticated;

create or replace function public.notify_barber_new_booking(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_code text := upper(trim(coalesce(p_code, '')));
    v_out jsonb;
begin
    perform public.code_guard_check(array[v_code]);
    begin
        v_out := public.notify_barber_new_booking_core(p_code);
    exception when others then
        perform public.code_guard_log_missing(array[v_code]);
        raise;
    end;
    perform public.code_guard_log_missing(array[v_code]);
    return v_out;
end;
$$;
comment on function public.notify_barber_new_booking(text) is 'Crea el aviso del personal de una reserva en línea, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.notify_barber_new_booking(text) from public;
grant execute on function public.notify_barber_new_booking(text) to anon, authenticated;

commit;
