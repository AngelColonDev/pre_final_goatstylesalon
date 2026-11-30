begin;

-- =============================================================================
-- Auditoría pre-lanzamiento (2026-11-30)
-- 1) transfer_client(): la transferencia de la FICHA de un cliente no avisaba
--    al barbero que lo recibe. El motor local sí crea el aviso, pero el panel,
--    con la nube activa, llama solo a esta RPC y el aviso nunca se creaba.
--    Ahora la RPC crea el aviso del personal dirigido SOLO al barbero receptor
--    (mismo patrón que request_transfer) y devuelve jsonb
--    { modified_at, notification } para que el panel lo refleje en local y
--    dispare el push al teléfono del receptor.
-- 2) correct_my_booking_notice(p_code): la corrección de redacción del aviso
--    del cliente ("Cita recibida" -> "Cita confirmada" cuando el servidor
--    aprueba la cita solo) la hacía el navegador del cliente con un UPDATE
--    directo sobre notifications. Pasa a esta RPC SECURITY DEFINER, que solo
--    corrige ESE aviso, solo si la cita está APROBADA y solo si el aviso
--    todavía trae la redacción de "recibida".
-- 3) guard_notification_update(): vuelve a la regla estricta original —
--    sin sesión del personal, de un aviso solo se puede cambiar read_at.
--    La corrección de redacción ya no necesita el UPDATE directo (punto 2) y
--    marcar como leído va por mark_my_notifications_read(). Se cierra así que
--    cualquiera con la clave pública pudiera reescribir el título, el cuerpo
--    o el tipo de los avisos de cliente conociendo su id.
-- Se puede ejecutar una vez; las funciones se reemplazan.
-- =============================================================================

-- Etiqueta de barbero ("Gabriel (Gaby)" / "Wilo"), igual que en
-- transfer_requests: se redefine por si esta migración corre primero.
create or replace function public.transfer_barber_label(p_barber_id text) returns text
language sql stable security definer set search_path = public as $$
    select case when b.alias <> '' and b.alias is distinct from b.name
        then b.name || ' (' || b.alias || ')' else b.name end
    from public.barbers b where b.id = p_barber_id;
$$;

-- ---------------------------------------------------------------------------
-- 1) transfer_client con aviso al receptor. Cambia el tipo de retorno
--    (timestamptz -> jsonb), por eso hay que borrar la función anterior.
-- ---------------------------------------------------------------------------
drop function if exists public.transfer_client(text, text, text);

create function public.transfer_client(
    p_client_id text, p_to_barber_id text, p_expected_barber_id text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_caller text := public.my_barber_id();
    v_admin boolean := public.is_admin();
    v_from text;
    v_name text;
    v_modified timestamptz;
    v_notice_id text;
    v_notice public.notifications;
    v_from_label text;
begin
    if not v_admin and v_caller is null then
        raise exception 'Solo el personal puede transferir clientes.';
    end if;

    select c.preferred_barber, c.name into v_from, v_name
    from public.clients c
    where c.id = p_client_id
      and (v_admin or c.preferred_barber = v_caller
           or (c.preferred_barber is null and exists (
               select 1 from public.appointments a
               where a.client_id = c.id and a.barber_id = v_caller
           )))
    for update;

    if not found or v_from is distinct from p_expected_barber_id then
        raise exception 'La asignación del cliente cambió o no tienes acceso. Abre su ficha de nuevo.';
    end if;
    if p_to_barber_id is not distinct from v_from or not exists (
        select 1 from public.barbers b where b.id = p_to_barber_id and b.active
    ) then
        raise exception 'Escoge otro barbero disponible.';
    end if;

    update public.clients set preferred_barber = p_to_barber_id, last_modified_at = now()
    where id = p_client_id returning last_modified_at into v_modified;

    -- Aviso al barbero que recibe (solo a él): misma redacción que usa el
    -- motor local para esta transferencia. Sin código de cita: es la ficha.
    v_from_label := case when v_from is null then 'sin barbero'
        else coalesce(public.transfer_barber_label(v_from), v_from) end;
    v_notice_id := 'ntf-' || gen_random_uuid()::text;
    insert into public.notifications (id, audience, barber_id, client_id, type, title, body, appointment_code)
    values (v_notice_id, 'staff', p_to_barber_id, p_client_id, 'transferencia-cliente',
        'Te transfirieron un cliente',
        v_name || ' ahora es tu cliente (antes: ' || v_from_label || ').',
        null)
    returning * into v_notice;

    return jsonb_build_object(
        'modified_at', v_modified,
        'notification', to_jsonb(v_notice)
    );
end;
$$;

revoke execute on function public.transfer_client(text, text, text) from public, anon;
grant execute on function public.transfer_client(text, text, text) to authenticated;

comment on function public.transfer_client(text, text, text) is 'Transfiere la ficha de un cliente a otro barbero y crea el aviso del personal dirigido solo al barbero receptor. Devuelve jsonb { modified_at, notification } para reflejarlo en local y enviar el push. SECURITY DEFINER porque solo el personal escribe en clients y en notifications del personal.';

-- ---------------------------------------------------------------------------
-- 2) Corrección del aviso de la cita recién aprobada, por RPC.
--    Replica exacta de lo que hacía booking-widget.js en local: título
--    "Cita confirmada"/"Appointment confirmed", tipo 'aprobada' y el cuerpo
--    sin el sufijo "Te avisaremos cuando el barbero la confirme.".
--    Devuelve true si corrigió el aviso.
-- ---------------------------------------------------------------------------
create or replace function public.correct_my_booking_notice(p_code text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_status text;
    v_notice public.notifications;
    v_lang text;
    v_suffix text;
    v_body text;
begin
    if p_code is null or trim(p_code) = '' then
        return false;
    end if;

    select a.status into v_status
    from public.appointments a
    where a.code = upper(trim(p_code));

    if v_status is distinct from 'APROBADA' then
        return false;
    end if;

    select * into v_notice
    from public.notifications n
    where n.audience = 'client'
      and n.appointment_code = upper(trim(p_code))
      and n.title in ('Cita recibida', 'Appointment received')
    order by n.created_at desc
    limit 1;

    if not found then
        return false;
    end if;

    v_lang := case when v_notice.title = 'Cita recibida' then 'es' else 'en' end;
    v_suffix := case when v_lang = 'es'
        then ' Te avisaremos cuando el barbero la confirme.'
        else ' We will let you know when the barber confirms it.' end;
    v_body := v_notice.body;
    if v_body is not null and right(v_body, length(v_suffix)) = v_suffix then
        v_body := left(v_body, length(v_body) - length(v_suffix));
    end if;

    update public.notifications
    set title = case when v_lang = 'es' then 'Cita confirmada' else 'Appointment confirmed' end,
        type = 'aprobada',
        body = v_body
    where id = v_notice.id;

    return true;
end;
$$;

revoke all on function public.correct_my_booking_notice(text) from public;
grant execute on function public.correct_my_booking_notice(text) to anon, authenticated;

comment on function public.correct_my_booking_notice(text) is 'Corrige el aviso del cliente de "Cita recibida" a "Cita confirmada" solo si la cita está APROBADA y el aviso aún trae la redacción de recibida. SECURITY DEFINER: sustituye el UPDATE directo del navegador sobre notifications.';

-- ---------------------------------------------------------------------------
-- 3) Guard estricto otra vez: sin sesión del personal, solo read_at.
-- ---------------------------------------------------------------------------
create or replace function public.guard_notification_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    if public.is_staff() then
        return new;
    end if;
    if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
        raise exception 'Solo puedes marcar tus avisos como leídos.';
    end if;
    return new;
end;
$$;
drop trigger if exists notifications_update_guard on public.notifications;
create trigger notifications_update_guard before update on public.notifications for each row execute function public.guard_notification_update();

commit;
