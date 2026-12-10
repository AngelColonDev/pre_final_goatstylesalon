begin;

-- =============================================================================
-- El cliente cancela SU propia cita desde «Mi cita» (2026-12-10, orden del
-- dueño tras probar la vista previa).
--
-- 1) cancel_my_appointment(p_code, p_reason): RPC SECURITY DEFINER. La prueba
--    de propiedad es el CÓDIGO de la cita, el mismo patrón que
--    register_client_account: quien tiene el código GS-###### de una reserva
--    en línea puede cancelarla. Solo cancela citas en línea (source='online')
--    en estado cancelable (PENDIENTE o APROBADA); marca la cita CANCELADA con
--    las mismas columnas que usa el motor (canceled_by='cliente',
--    canceled_by_client, canceled_at, cancel_reason, late_cancellation según
--    la política vigente en shop_settings.booking, historial) y crea el aviso
--    dirigido SOLO al barbero de esa cita (audience 'staff', su barber_id,
--    tipo 'cancelada'), para que lo vea en su panel con la auto-actualización
--    de 10 segundos. Al pasar a CANCELADA, la cita sale de la restricción de
--    solape (appointments_no_overlap solo cubre PENDIENTE/APROBADA): el
--    horario queda libre al instante.
--
-- 2) find_client_account ahora devuelve también photo_url y birth_date, para
--    que la tarjeta «Mi cuenta» de Configuración pueda mostrar la foto de
--    perfil y el cumpleaños cuando el cliente los añadió. Misma firma y misma
--    regla (coincidencia exacta por correo); sin coincidencia, found=false.
--
-- Sin esta migración aplicada, la app degrada con elegancia: el botón
-- «Cancelar mi cita» no puede completar la cancelación en el servidor y la
-- vista muestra el mensaje de siempre (comunicarse con la barbería), y la
-- tarjeta de Configuración muestra la cuenta recordada en el dispositivo sin
-- foto ni cumpleaños del servidor.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Cancelar mi cita (solo con el código, solo en línea, solo si sigue activa)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_my_appointment(p_code text, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_row public.appointments;
    v_reason text := left(trim(coalesce(p_reason, '')), 300);
    v_policy_hours numeric := 0;
    v_late boolean := false;
    v_when text;
begin
    select * into v_row
    from public.appointments a
    where a.code = upper(trim(coalesce(p_code, '')))
    for update;

    if not found then
        raise exception 'No encontramos esa cita.';
    end if;

    if v_row.source is distinct from 'online' then
        raise exception 'Esa cita no es una reserva en línea.';
    end if;

    if v_row.status = 'CANCELADA' then
        raise exception 'Esta cita ya está cancelada.';
    end if;

    if v_row.status not in ('PENDIENTE', 'APROBADA') then
        raise exception 'Esta cita ya no se puede cancelar desde aquí.';
    end if;

    -- Cancelación tardía con la misma regla del motor: faltan menos horas
    -- para la cita que las de cancelación gratuita de la política vigente.
    select coalesce((booking->>'cancelPolicyHours')::numeric, 0) into v_policy_hours
    from public.shop_settings where id = 1;
    if v_row.date_time is not null and coalesce(v_policy_hours, 0) > 0 then
        v_late := (extract(epoch from (v_row.date_time - now())) / 3600) < v_policy_hours;
    end if;

    update public.appointments
    set status = 'CANCELADA',
        canceled_by = 'cliente',
        canceled_by_client = true,
        canceled_at = now(),
        cancel_reason = v_reason,
        late_cancellation = v_late,
        cancellation_alert_seen_by = '{}',
        history = coalesce(history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
            'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'action', 'Cancelada',
            'by', 'Cliente',
            'detail', case when v_reason <> '' then 'Motivo: ' || v_reason else '' end
        ))
    where code = v_row.code
    returning * into v_row;

    -- Aviso SOLO al barbero de la cita (nadie más): su panel se actualiza solo
    -- cada 10 segundos y el aviso queda en la tabla para su push.
    if v_row.barber_id is not null then
        v_when := to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'DD/MM/YYYY')
            || ' a las ' || to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'HH24:MI');
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values ('ntf-' || gen_random_uuid()::text, 'staff', v_row.barber_id, v_row.client_id, 'cancelada',
            'Cita cancelada',
            v_row.client_name || ' canceló su cita: ' || v_row.service || ' · ' || v_when
                || case when v_reason <> '' then ' Motivo: ' || v_reason else '' end,
            v_row.code);
    end if;

    return to_jsonb(v_row);
end;
$$;
comment on function public.cancel_my_appointment(text, text) is 'El cliente cancela su propia cita en línea con el código de la cita (PENDIENTE o APROBADA → CANCELADA, con motivo opcional y tardía según la política) y avisa solo al barbero de esa cita. SECURITY DEFINER: el visitante no puede actualizar appointments por RLS.';
revoke all on function public.cancel_my_appointment(text, text) from public;
grant execute on function public.cancel_my_appointment(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) find_client_account: ahora también foto de perfil y cumpleaños, para la
--    tarjeta «Mi cuenta» de Configuración. Misma firma, misma regla de
--    coincidencia exacta por correo.
-- ---------------------------------------------------------------------------
create or replace function public.find_client_account(p_email text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
    v_account public.client_accounts;
begin
    select * into v_account
    from public.client_accounts
    where lower(email) = lower(trim(coalesce(p_email, '')))
    limit 1;
    if not found then
        return jsonb_build_object('found', false);
    end if;
    return jsonb_build_object(
        'found', true,
        'name', v_account.name,
        'email', v_account.email,
        'last_service', v_account.last_service,
        'preferred_barber', v_account.preferred_barber,
        'photo_url', v_account.photo_url,
        'birth_date', v_account.birth_date
    );
end;
$$;
comment on function public.find_client_account(text) is 'Sugerencia para quien vuelve a reservar y tarjeta «Mi cuenta» de Configuración: por correo exacto devuelve nombre, correo, último servicio, barbero preferido, foto de perfil y cumpleaños de su cuenta automática. Sin coincidencia, found=false.';
revoke all on function public.find_client_account(text) from public;
grant execute on function public.find_client_account(text) to anon, authenticated;

commit;
