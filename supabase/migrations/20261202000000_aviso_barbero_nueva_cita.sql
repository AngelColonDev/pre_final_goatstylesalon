begin;

-- =============================================================================
-- Aviso al barbero cuando entra una reserva en línea (2026-12-02)
-- Problema: al reservar en línea, el aviso del personal («Nueva cita») solo se
--   creaba en el navegador del cliente. El sync anónimo no lo puede insertar
--   (la política notifications_staff_insert exige is_staff() y el filtro del
--   cliente web solo sube avisos de audiencia 'client'), y no existía ningún
--   trigger ni RPC que lo creara en el servidor. Resultado: el aviso nunca
--   llegaba a la tabla, el panel del barbero en otro teléfono no lo veía y
--   send-push nunca se invocaba para ese barbero.
-- Arreglo: RPC SECURITY DEFINER que crea el aviso en el servidor, dirigido
--   SOLO al barbero de la cita (barber_id de la cita, nadie más), igual que
--   transfer_client crea el aviso del receptor. Es idempotente (si ya hay un
--   aviso 'nueva' del personal para ese código, devuelve ese y no duplica) y
--   respeta la preferencia del barbero (si apagó sus avisos de reservas en
--   notification_preferences, no se crea). Devuelve el aviso como jsonb para
--   que el cliente web lo refleje en local y le envíe el push a ESE barbero
--   con send-push, como en las transferencias.
-- Se puede ejecutar varias veces sin romper nada.
-- =============================================================================

create or replace function public.notify_barber_new_booking(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_row public.appointments;
    v_notice public.notifications;
    v_alerts boolean;
begin
    select * into v_row from public.appointments where code = upper(trim(coalesce(p_code, '')));
    if not found then
        return null;
    end if;
    if v_row.barber_id is null or v_row.status not in ('PENDIENTE', 'APROBADA') then
        return null;
    end if;
    -- Preferencia del barbero (la misma regla del motor: barberPref busca su
    -- fila sin código de cita; si booking_alerts es false, no quiere avisos).
    select booking_alerts into v_alerts
    from public.notification_preferences
    where barber_id = v_row.barber_id and appointment_code is null
    order by created_at asc
    limit 1;
    if v_alerts is not null and v_alerts = false then
        return null;
    end if;
    -- Idempotente: un solo aviso de nueva cita por reserva.
    select * into v_notice
    from public.notifications
    where appointment_code = v_row.code and audience = 'staff' and type = 'nueva'
    order by created_at asc
    limit 1;
    if found then
        return to_jsonb(v_notice);
    end if;
    insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
    values ('ntf-' || gen_random_uuid()::text, 'staff', v_row.barber_id, v_row.client_id, 'nueva',
        'Nueva cita',
        v_row.client_name || ': ' || v_row.service || ' · '
            || to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'DD/MM/YYYY')
            || ' a las '
            || to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'HH24:MI') || '.',
        v_row.code)
    returning * into v_notice;
    return to_jsonb(v_notice);
end;
$$;
comment on function public.notify_barber_new_booking(text) is 'Crea (una sola vez) el aviso del personal de una reserva en línea, dirigido solo al barbero de la cita, y lo devuelve para reflejarlo en local y enviarle el push. SECURITY DEFINER porque el visitante no puede insertar avisos del personal (notifications_staff_insert exige is_staff()).';
revoke all on function public.notify_barber_new_booking(text) from public;
grant execute on function public.notify_barber_new_booking(text) to anon, authenticated;

commit;

-- -----------------------------------------------------------------------------
-- 4. respond_transfer: aceptar la transferencia ES aceptar la cita.
--    Definición vigente copiada de supabase/schema.sql con UN cambio: en la
--    rama de aceptación, una cita PENDIENTE pasa a APROBADA en la misma
--    actualización que la mueve de barbero (con su entrada de historial).
--    Antes la cita quedaba PENDIENTE con el barbero nuevo y había que
--    aprobarla una segunda vez; los cambios posteriores (hora, servicio,
--    notas) ya conservaban el estado en el motor y en el panel, así que con
--    esto la cita transferida y aceptada conserva su APROBADA siempre.
--    Las solicitudes nuevas siguen naciendo 'pendiente' y las reservas
--    nuevas siguen naciendo PENDIENTE (autoConfirm en false): no cambia.
-- -----------------------------------------------------------------------------

create or replace function public.respond_transfer(
    p_request_id text, p_accept boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_caller text := public.my_barber_id();
    v_admin boolean := public.is_admin();
    v_req public.transfer_requests;
    v_row public.appointments;
    v_from_label text;
    v_to_label text;
    v_notice_ids text[] := '{}';
    v_id text;
    v_date text;
begin
    if not v_admin and v_caller is null then
        raise exception 'Solo el personal puede responder una transferencia.';
    end if;
    select * into v_req
    from public.transfer_requests r
    where r.id = p_request_id
      and (v_admin or r.to_barber_id = v_caller)
    for update;
    if not found then
        raise exception 'No encontramos esa solicitud o no es para ti.';
    end if;
    if v_req.status <> 'pendiente' then
        raise exception 'Esa solicitud ya fue respondida.';
    end if;
    select * into v_row
    from public.appointments a
    where a.code = v_req.appointment_code
    for update;
    if not found then
        raise exception 'No encontramos esa cita.';
    end if;
    v_from_label := coalesce(public.transfer_barber_label(v_req.from_barber_id), v_req.from_barber_id);
    v_to_label := coalesce(public.transfer_barber_label(v_req.to_barber_id), v_req.to_barber_id);
    v_date := to_char(v_row.date_time, 'DD/MM/YYYY HH24:MI');
    if v_row.status not in ('PENDIENTE', 'APROBADA') then
        update public.transfer_requests set status = 'rechazada', decided_at = now(), decided_by = 'Sistema'
        where id = v_req.id returning * into v_req;
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'staff', v_req.from_barber_id, null, 'transferencia-rechazada',
            'Transferencia cancelada',
            'La transferencia de tu cita ' || v_row.code || ' (' || v_row.client_name || ', ' || v_row.service || ' ' || v_date
                || ') no se hizo porque la cita ya no está activa. Sigue en tu lista como estaba.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'client', null, v_row.client_id, 'transferencia',
            'Tu cita sigue con el mismo barbero',
            'La transferencia de tu cita ' || v_row.service || ' · ' || v_date || ' no se hizo. Sigue con ' || v_from_label || ' a la misma fecha y hora.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
        return jsonb_build_object(
            'request', to_jsonb(v_req),
            'appointment', to_jsonb(v_row),
            'notifications', (select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb)
                              from public.notifications n where n.id = any (v_notice_ids))
        );
    end if;
    if p_accept then
        if exists (
            select 1 from public.appointments a2
            where a2.barber_id = v_req.to_barber_id
              and a2.code <> v_row.code
              and a2.status in ('PENDIENTE', 'APROBADA')
              and a2.date_time is not null and v_row.date_time is not null
              and tstzrange(a2.date_time, coalesce(a2.end_time, a2.date_time + make_interval(mins => coalesce(a2.duration, 40))), '[)')
                  && tstzrange(v_row.date_time, coalesce(v_row.end_time, v_row.date_time + make_interval(mins => coalesce(v_row.duration, 40))), '[)')
        ) then
            raise exception 'Ese barbero ya tiene una cita a esa hora.';
        end if;
        update public.appointments set
            barber_id = v_req.to_barber_id,
            barber_name = v_to_label,
            -- Aceptar la transferencia ES aceptar la cita: si estaba
            -- PENDIENTE queda APROBADA (y ningún cambio posterior la
            -- devuelve a pendiente; no hay que aprobarla dos veces).
            status = case when v_row.status = 'PENDIENTE' then 'APROBADA' else v_row.status end,
            history = coalesce(history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                'at', now(), 'action', 'Transferida', 'by', coalesce(v_caller, 'Personal'),
                'detail', 'Antes: ' || v_from_label || ' · Ahora: ' || v_to_label || ' (solicitud aceptada)'
            )) || (case when v_row.status = 'PENDIENTE' then jsonb_build_array(jsonb_build_object(
                'at', now(), 'action', 'Aprobada', 'by', coalesce(v_caller, 'Personal'),
                'detail', 'Se aprobó al aceptar la transferencia.'
            )) else '[]'::jsonb end)
        where code = v_row.code
        returning * into v_row;
        update public.transfer_requests set status = 'aceptada', decided_at = now(), decided_by = coalesce(v_caller, '')
        where id = v_req.id returning * into v_req;
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'staff', v_req.from_barber_id, null, 'transferencia-aceptada',
            'Transferencia aceptada',
            v_to_label || ' aceptó tu cita ' || v_row.code || ' (' || v_row.client_name || ', ' || v_row.service || ' ' || v_date || '). Ya está en su lista.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'client', null, v_row.client_id, 'transferencia',
            'Tu cita cambió de barbero',
            'Tu cita ' || v_row.service || ' · ' || v_date || ' ahora es con ' || v_to_label || '. La fecha y la hora no cambian.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
    else
        update public.transfer_requests set status = 'rechazada', decided_at = now(), decided_by = coalesce(v_caller, '')
        where id = v_req.id returning * into v_req;
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'staff', v_req.from_barber_id, null, 'transferencia-rechazada',
            'Transferencia rechazada',
            v_to_label || ' rechazó recibir tu cita ' || v_row.code || ' (' || v_row.client_name || ', ' || v_row.service || ' ' || v_date || '). Sigue contigo a la misma hora.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
        v_id := 'ntf-' || gen_random_uuid()::text;
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values (v_id, 'client', null, v_row.client_id, 'transferencia',
            'Tu cita sigue con el mismo barbero',
            'La transferencia de tu cita ' || v_row.service || ' · ' || v_date || ' no se hizo. Sigue con ' || v_from_label || ' a la misma fecha y hora.',
            v_row.code);
        v_notice_ids := array_append(v_notice_ids, v_id);
    end if;
    return jsonb_build_object(
        'request', to_jsonb(v_req),
        'appointment', to_jsonb(v_row),
        'notifications', (select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb)
                          from public.notifications n where n.id = any (v_notice_ids))
    );
end;
$$;
comment on function public.respond_transfer(text, boolean) is 'Acepta o rechaza una solicitud de transferencia (v2). Solo al aceptar cambia la cita de barbero. SECURITY DEFINER porque solo el personal escribe en transfer_requests y porque crea los avisos al barbero original y al cliente. Si la cita ya no está activa, cierra la solicitud como rechazada por el sistema.';
revoke all on function public.respond_transfer(text, boolean) from public;
grant execute on function public.respond_transfer(text, boolean) to authenticated;
