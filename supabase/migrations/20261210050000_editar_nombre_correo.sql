begin;

-- =============================================================================
-- Editar nombre y correo desde «Mi perfil» (2026-12-10, ronda v55).
--
-- El dueño pidió un lápiz en el perfil para corregir el nombre y el correo
-- de la cuenta automática. update_client_account_profile se amplía con dos
-- parámetros opcionales:
--   p_new_name  — nombre nuevo (si llega vacío o NULL, no se toca el nombre).
--   p_new_email — correo nuevo (si llega vacío o NULL, no se toca el correo).
--
-- Reglas:
--   - La cuenta se localiza por el correo ACTUAL (p_email), que es la prueba
--     de propiedad de todo el sistema de cuentas (igual que find_client_account
--     y my_appointments: quien conoce el correo exacto es el dueño).
--   - Si el correo nuevo ya tiene OTRA cuenta, se lanza un error claro:
--     «Ese correo ya tiene una cuenta…» (la app lo muestra tal cual).
--   - Al cambiar nombre/correo se actualiza también la ficha enlazada
--     (clients) si la cuenta tiene client_id; si no lo tiene y con el correo
--     nuevo hay exactamente una ficha con ese correo, se enlaza en el acto.
--   - Se conserva intacto el comportamiento anterior: foto y cumpleaños
--     opcionales, auto-reparación (crea la cuenta si no existe y llega un
--     nombre válido por p_name o p_new_name) y reflejo en la ficha.
--
-- La firma vieja (text, text, date, text) se ELIMINA y se sustituye por la
-- nueva (text, text, date, text, text, text): las llamadas anteriores, que
-- pasan sus parámetros por nombre, siguen casando porque p_new_name y
-- p_new_email tienen default NULL. Sin ambigüedad de sobrecargas.
--
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

drop function if exists public.update_client_account_profile(text, text, date, text);

create or replace function public.update_client_account_profile(
    p_email text, p_photo_url text default null, p_birth_date date default null,
    p_name text default null, p_new_name text default null, p_new_email text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_email text := lower(trim(coalesce(p_email, '')));
    v_name text := trim(coalesce(p_name, ''));
    v_new_name text := trim(coalesce(p_new_name, ''));
    v_new_email text := lower(trim(coalesce(p_new_email, '')));
    v_account public.client_accounts;
    v_count int;
    v_client_id text;
begin
    if length(v_email) < 5 or position('@' in v_email) < 2 then
        raise exception 'Escribe un correo válido.';
    end if;
    if p_photo_url is not null and (length(p_photo_url) > 1000 or p_photo_url not like 'http%') then
        raise exception 'La foto de perfil no es válida.';
    end if;
    if v_new_email <> '' and (length(v_new_email) < 5 or position('@' in v_new_email) < 2) then
        raise exception 'Escribe un correo válido.';
    end if;
    if v_new_name <> '' and length(v_new_name) < 2 then
        raise exception 'Escribe tu nombre completo.';
    end if;

    -- Dos guardados simultáneos del mismo correo no crean dos cuentas.
    perform pg_advisory_xact_lock(hashtext(v_email));
    if v_new_email <> '' and v_new_email <> v_email then
        perform pg_advisory_xact_lock(hashtext(v_new_email));
    end if;

    update public.client_accounts
    set photo_url = case when p_photo_url is not null then p_photo_url else photo_url end,
        birth_date = coalesce(p_birth_date, birth_date),
        updated_at = now()
    where lower(email) = v_email
    returning * into v_account;

    if not found then
        -- Auto-reparación (2026-12-10): la cuenta nunca nació en el servidor
        -- porque el registro al reservar es silencioso y pudo fallar. Si el
        -- propio cliente manda su nombre desde su perfil, la cuenta se crea
        -- aquí mismo con los datos de esta llamada.
        if length(coalesce(nullif(v_new_name, ''), v_name)) < 2 then
            raise exception 'No encontramos una cuenta con ese correo.';
        end if;

        -- Enlace a la ficha: solo si hay exactamente una con ese correo.
        select count(*), min(id) into v_count, v_client_id
        from public.clients
        where email <> '' and lower(email) = v_email;
        if v_count <> 1 then
            v_client_id := null;
        end if;

        insert into public.client_accounts (id, email, name, last_service, preferred_barber, client_id, photo_url, birth_date)
        values ('ca-' || gen_random_uuid()::text, v_email, coalesce(nullif(v_new_name, ''), v_name), '', null, v_client_id,
                coalesce(p_photo_url, ''), p_birth_date)
        returning * into v_account;
    end if;

    -- Cambio de correo: nadie más puede tener ya una cuenta con ese correo.
    if v_new_email <> '' and v_new_email <> lower(v_account.email) then
        if exists (select 1 from public.client_accounts
                   where lower(email) = v_new_email and id <> v_account.id) then
            raise exception 'Ese correo ya tiene una cuenta. Usa otro correo o escríbenos a support@goatstylesalon.com.';
        end if;
        update public.client_accounts
        set email = v_new_email, updated_at = now()
        where id = v_account.id
        returning * into v_account;
    end if;

    -- Cambio de nombre.
    if v_new_name <> '' and v_new_name <> v_account.name then
        update public.client_accounts
        set name = v_new_name, updated_at = now()
        where id = v_account.id
        returning * into v_account;
    end if;

    -- Sin ficha enlazada: si con el correo (ya actualizado) hay exactamente
    -- una ficha, se enlaza ahora para que nombre/correo queden reflejados.
    if v_account.client_id is null then
        select count(*), min(id) into v_count, v_client_id
        from public.clients
        where email <> '' and lower(email) = lower(v_account.email);
        if v_count = 1 then
            update public.client_accounts
            set client_id = v_client_id, updated_at = now()
            where id = v_account.id
            returning * into v_account;
        end if;
    end if;

    -- Reflejo en la ficha enlazada: nombre, correo, foto y cumpleaños.
    if v_account.client_id is not null then
        update public.clients
        set name = v_account.name,
            email = v_account.email,
            photo_url = case when p_photo_url is not null then p_photo_url else photo_url end,
            birth_date = coalesce(p_birth_date, birth_date)
        where id = v_account.client_id;
    end if;

    return to_jsonb(v_account);
end;
$$;
comment on function public.update_client_account_profile(text, text, date, text, text, text) is 'Guarda el perfil de la cuenta automática: foto y cumpleaños opcionales, y desde v55 también el nombre (p_new_name) y el correo (p_new_email) que el cliente corrige con el lápiz de «Mi perfil». La cuenta se localiza por el correo actual (p_email); si el correo nuevo ya tiene otra cuenta, error claro. Refleja nombre/correo en la ficha enlazada. Si la cuenta no existe y llega un nombre válido, la crea en el acto (auto-reparación 2026-12-10). SECURITY DEFINER; solo afecta a la cuenta de ese correo exacto.';
revoke all on function public.update_client_account_profile(text, text, date, text, text, text) from public;
grant execute on function public.update_client_account_profile(text, text, date, text, text, text) to anon, authenticated;

commit;
