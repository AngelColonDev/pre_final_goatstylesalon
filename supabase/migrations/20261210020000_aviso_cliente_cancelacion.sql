begin;

-- =============================================================================
-- Al cancelar, el cliente TAMBIÉN recibe su aviso (2026-12-10, orden del
-- dueño). Esta migración REEMPLAZA cancel_my_appointment (la de
-- 20261210000000_cancelar_cita_cliente.sql) conservando TODO su
-- comportamiento y añadiendo UNA cosa: además del aviso al barbero, se crea
-- el aviso dirigido SOLO al cliente dueño de la cita (audience 'client', su
-- client_id y el código de la cita), para que lo vea en su campana por la vía
-- de siempre (my_account_notifications / my_notifications). Si el cliente
-- desactivó los avisos de cancelaciones, el envío push lo respeta igual que
-- los demás avisos (la fila queda creada; el filtro de preferencias actúa al
-- mostrar/enviar, como con el resto de avisos del sistema).
--
-- Sin esta migración aplicada, cancelar sigue funcionando como hasta ahora
-- (solo se avisa al barbero): la app no cambia su comportamiento.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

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

    v_when := to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'DD/MM/YYYY')
        || ' a las ' || to_char(v_row.date_time at time zone 'America/Puerto_Rico', 'HH24:MI');

    -- Aviso SOLO al barbero de la cita (nadie más): su panel se actualiza solo
    -- cada 10 segundos y el aviso queda en la tabla para su push.
    if v_row.barber_id is not null then
        insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
        values ('ntf-' || gen_random_uuid()::text, 'staff', v_row.barber_id, v_row.client_id, 'cancelada',
            'Cita cancelada',
            v_row.client_name || ' canceló su cita: ' || v_row.service || ' · ' || v_when
                || case when v_reason <> '' then ' Motivo: ' || v_reason else '' end,
            v_row.code);
    end if;

    -- NUEVO: aviso SOLO al cliente dueño de la cita, confirmándole su propia
    -- cancelación. Llega por my_account_notifications (su ficha o el código
    -- de esta cita) y por my_notifications (el código está en su dispositivo).
    insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
    values ('ntf-' || gen_random_uuid()::text, 'client', null, v_row.client_id, 'cancelada',
        'Cita cancelada',
        'Cancelaste tu cita: ' || v_row.service || ' · ' || v_when
            || case when v_reason <> '' then ' Motivo: ' || v_reason else '' end,
        v_row.code);

    return to_jsonb(v_row);
end;
$$;
comment on function public.cancel_my_appointment(text, text) is 'El cliente cancela su propia cita en línea con el código de la cita (PENDIENTE o APROBADA → CANCELADA, con motivo opcional y tardía según la política) y avisa solo al barbero de esa cita y al propio cliente. SECURITY DEFINER: el visitante no puede actualizar appointments por RLS.';
revoke all on function public.cancel_my_appointment(text, text) from public;
grant execute on function public.cancel_my_appointment(text, text) to anon, authenticated;

commit;
