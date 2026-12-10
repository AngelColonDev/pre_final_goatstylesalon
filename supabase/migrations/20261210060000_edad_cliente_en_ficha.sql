begin;

-- =============================================================================
-- La edad del cliente llega al panel del personal (2026-12-10, ronda v55).
--
-- Problema: el panel decide si un cliente es MENOR DE EDAD desde la ficha
-- (clients.birth_date), pero la ficha de una reserva en línea nacía con
-- email '' y birth_date NULL: register_client_for_appointment (migración
-- 20261124200000) crea la ficha solo con el nombre y el barbero, sin copiar
-- el correo de la cita ni el cumpleaños de la cuenta automática
-- (client_accounts), que es donde el cliente sí lo guarda. Resultado: el
-- barbero no podía saber la edad de casi ningún cliente en línea.
--
-- Corrección, sin cambiar la firma ni las garantías de la RPC:
--   1. La ficha NUEVA nace con el correo de la cita (appointments.client_email).
--   2. Al enlazar la ficha (nueva o existente), si su birth_date está vacío
--      y la cuenta automática de ese correo tiene cumpleaños, se copia a la
--      ficha (también la foto si la ficha no tiene ninguna). La cuenta se
--      busca por el correo de la cita; si hay más de una cuenta con ese
--      correo no se copia nada (no se adivina).
--   3. Relleno único e idempotente para las fichas que ya existen: copia el
--      cumpleaños de la cuenta enlazada (client_id) o de la única cuenta con
--      el mismo correo, solo donde la ficha aún no tiene fecha.
--
-- Se conserva TODO lo demás de la versión anterior: solo citas en línea,
-- ventana de 15 minutos, candado por nombre, enlace de avisos y la
-- redefinición de guard_notification_update NO se repite (sigue vigente la
-- de 20261124200000; esta migración no la toca).
--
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

    if v_row.created_at is null or v_row.created_at <= now() - interval '15 minutes' then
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
        -- v55: la ficha nace CON el correo de la cita (antes nacía con ''),
        -- para que la cuenta automática pueda enlazarse por correo.
        insert into public.clients (id, name, email, phone, birth_date, haircut, beard, preferred_barber, photo_url, consent, marketing_consent, registered_at, status, address, alt_phones, last_modified_at)
        values (v_id, v_name, v_email, '', null, '', '', v_row.barber_id, '', null, null, now(), 'Activo', '', '[]'::jsonb, null);
    else
        return null;
    end if;

    -- v55: copiar a la ficha el cumpleaños (y la foto, si le falta) de la
    -- cuenta automática de ese correo, solo si hay exactamente una cuenta.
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
comment on function public.register_client_for_appointment(text) is 'Registra la ficha del cliente de una reserva en línea y la une a la cita y a sus avisos. Desde v55 la ficha nace con el correo de la cita y recibe el cumpleaños/foto de la cuenta automática de ese correo (si hay exactamente una), para que el panel sepa la edad del cliente. SECURITY DEFINER porque el visitante anónimo no puede insertar en clients por sync (clients_staff_insert exige is_staff()). Solo recibe el código: el nombre y el barbero se leen de la cita.';
revoke all on function public.register_client_for_appointment(text) from public;
grant execute on function public.register_client_for_appointment(text) to anon, authenticated;

-- Relleno único para fichas existentes sin cumpleaños: se copia el de su
-- cuenta automática (la enlazada por client_id manda; si no, la única
-- cuenta con el mismo correo). Solo rellena donde birth_date está vacío.
update public.clients c
set birth_date = (
    select a.birth_date
    from public.client_accounts a
    where a.birth_date is not null
      and (a.client_id = c.id
           or (coalesce(c.email, '') <> '' and lower(a.email) = lower(c.email)))
    order by (a.client_id = c.id) desc
    limit 1
)
where c.birth_date is null
  and exists (
    select 1
    from public.client_accounts a
    where a.birth_date is not null
      and (a.client_id = c.id
           or (coalesce(c.email, '') <> '' and lower(a.email) = lower(c.email)))
  );

commit;
