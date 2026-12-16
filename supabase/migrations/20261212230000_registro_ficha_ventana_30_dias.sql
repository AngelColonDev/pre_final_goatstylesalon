-- =============================================================================
-- v58 — La ventana de registro de la ficha pasa de 15 minutos a 30 días.
--
-- Bug confirmado el 2026-12-12 (cita de prueba GS-767571): la reserva en
-- línea se guardaba bien y los avisos salían bien dirigidos, pero la cita
-- quedaba con client_id NULL y NO se creaba la ficha — al aceptar la cita,
-- el cliente no aparecía en la sección Clientes del barbero. Causa: la
-- página llama register_client_for_appointment() a la vez que la cita
-- todavía viaja al servidor (carrera que la RPC casi siempre perdía), y
-- aunque el panel intentara sanar el enlace después, la ventana de 15
-- minutos de la RPC ya había vencido para cualquier aprobación normal.
--
-- La función es la MISMA de la migración 20261210060000 (ficha con el
-- correo de la cita + cumpleaños/foto de la cuenta automática); solo cambia
-- el plazo: 30 días. El riesgo no crece: la función solo recibe el código
-- exacto de la cita, lee nombre y barbero de la propia cita, y es
-- idempotente (si ya hay ficha, la devuelve sin tocar nada).
-- El cliente también se protege en el navegador (v58): reintentos al
-- registrar la ficha y auto-sanación desde el panel al decidir/abrir
-- Clientes.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

create or replace function public.register_client_for_appointment(p_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_row public.appointments;
    v_name text;
    v_email text;
    v_count int;
    v_id text;
    v_out jsonb;
    v_account public.client_accounts;
    v_acct_count int;
begin
    select * into v_row
    from public.appointments a
    where a.code = upper(trim(p_code))
    for update;

    if not found then
        raise exception 'No encontramos esa cita.';
    end if;

    if v_row.source is distinct from 'online' then
        raise exception 'Esa cita no es una reserva en línea.';
    end if;

    -- Ya tiene ficha: devolverla sin hacer nada (idempotente).
    if v_row.client_id is not null then
        select to_jsonb(c) into v_out from public.clients c where c.id = v_row.client_id;
        return v_out;
    end if;

    if v_row.created_at is null or v_row.created_at <= now() - interval '30 days' then
        raise exception 'Esa cita ya no admite registro de cliente.';
    end if;

    -- El nombre ya viene limpio del trigger guard_online_appointment.
    v_name := v_row.client_name;
    if v_name is null or length(trim(v_name)) < 2 then
        raise exception 'Escribe tu nombre completo.';
    end if;
    v_email := lower(trim(coalesce(v_row.client_email, '')));

    -- Que dos reservas simultáneas con el mismo nombre nuevo no creen dos fichas.
    perform pg_advisory_xact_lock(hashtext(lower(v_name)));

    -- Igual que el trigger: una coincidencia la enlaza, cero la crea, dos o
    -- más no crean otra y la cita queda con client_id NULL.
    select count(*), min(id) into v_count, v_id
    from public.clients
    where lower(name) = lower(v_name);

    if v_count = 1 then
        null; -- v_id ya es la ficha existente.
    elsif v_count = 0 then
        v_id := 'cl-' || gen_random_uuid()::text;
        -- La ficha nace CON el correo de la cita, para que la cuenta
        -- automática pueda enlazarse por correo.
        insert into public.clients (id, name, email, phone, birth_date, haircut, beard, preferred_barber, photo_url, consent, marketing_consent, registered_at, status, address, alt_phones, last_modified_at)
        values (v_id, v_name, v_email, '', null, '', '', v_row.barber_id, '', null, null, now(), 'Activo', '', '[]'::jsonb, null);
    else
        return null;
    end if;

    -- Copiar a la ficha el cumpleaños (y la foto, si le falta) de la cuenta
    -- automática de ese correo, solo si hay exactamente una cuenta.
    if v_email <> '' then
        select count(*) into v_acct_count
        from public.client_accounts
        where lower(email) = v_email;
        if v_acct_count = 1 then
            select * into v_account
            from public.client_accounts
            where lower(email) = v_email;
            update public.clients
            set birth_date = coalesce(birth_date, v_account.birth_date),
                photo_url = case when coalesce(photo_url, '') = '' then coalesce(v_account.photo_url, '') else photo_url end,
                email = case when coalesce(email, '') = '' then v_email else email end
            where id = v_id;
            -- Y la cuenta queda enlazada a esta ficha si aún no lo estaba.
            update public.client_accounts
            set client_id = v_id, updated_at = now()
            where id = v_account.id and client_id is null;
        end if;
    end if;

    update public.appointments set client_id = v_id where code = v_row.code;
    update public.notifications set client_id = v_id where appointment_code = v_row.code and client_id is null;

    select to_jsonb(c) into v_out from public.clients c where c.id = v_id;
    return v_out;
end;
$$;
comment on function public.register_client_for_appointment(text) is 'Registra la ficha del cliente de una reserva en línea y la une a la cita y a sus avisos. Desde v55 la ficha nace con el correo de la cita y recibe el cumpleaños/foto de la cuenta automática de ese correo (si hay exactamente una). Desde v58 la ventana de registro es de 30 días (antes 15 minutos) para que el panel pueda sanar enlaces que fallaron al reservar. SECURITY DEFINER porque el visitante anónimo no puede insertar en clients por sync (clients_staff_insert exige is_staff()). Solo recibe el código: el nombre y el barbero se leen de la cita.';
revoke all on function public.register_client_for_appointment(text) from public;
grant execute on function public.register_client_for_appointment(text) to anon, authenticated;
