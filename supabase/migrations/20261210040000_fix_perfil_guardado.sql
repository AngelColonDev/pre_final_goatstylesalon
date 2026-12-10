begin;

-- =============================================================================
-- El guardado del perfil dejaba de funcionar si la cuenta no existía en el
-- servidor (2026-12-10, bug EN VIVO reportado por el dueño).
--
-- Síntoma: en «Mi perfil», al poner el cumpleaños y tocar Guardar, la app
-- respondía siempre «No se pudo guardar en este momento. Inténtalo de nuevo.»
--
-- Causa raíz (verificada en vivo contra el proyecto, 2026-12-10):
-- la cuenta del dueño NO existía en client_accounts (find_client_account
-- devolvía {found:false} para su correo) aunque en su teléfono sí estaba la
-- cuenta recordada (gs_my_account). La creación de la cuenta al reservar
-- (register_client_account) es un paso silencioso y sin reintentos: si esa
-- llamada falla o no llega a correr (p. ej. la versión de la app cacheada en
-- el teléfono al momento de reservar), la cuenta nunca nace en el servidor.
-- Y update_client_account_profile, al no encontrar la fila, lanzaba
-- «No encontramos una cuenta con ese correo.» → la app lo traducía al mensaje
-- genérico de error. La RPC en sí y el cast de la fecha están probados
-- correctos (la misma llamada con fecha real ejecuta y responde en vivo; la
-- lógica se verificó además en un Postgres real con los tres caminos).
--
-- Corrección: update_client_account_profile se vuelve AUTO-REPARABLE.
-- Nueva firma con un parámetro opcional p_name (el nombre que el propio
-- cliente ve en su perfil, recordado en su dispositivo desde su reserva):
--   - Si la cuenta EXISTE: se comporta exactamente igual que antes.
--   - Si NO existe y llega un nombre válido: CREA la cuenta en el acto con
--     ese nombre y correo, le aplica la foto/cumpleaños de la misma llamada,
--     enlaza la ficha del cliente si hay exactamente una con ese correo
--     (misma regla que register_client_account) y refleja los datos en ella.
--   - Si NO existe y no llega nombre válido: sigue lanzando el mismo error
--     de siempre (nadie puede crear cuentas a nombre de otro sin nombre).
-- La firma vieja (text, text, date) se ELIMINA y se sustituye por la nueva
-- (text, text, date, text): las versiones anteriores de la app, que llaman
-- con los tres parámetros de siempre por nombre, siguen casando con la
-- nueva porque p_name tiene default NULL. Sin ambigüedad de sobrecargas.
--
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

drop function if exists public.update_client_account_profile(text, text, date);

create or replace function public.update_client_account_profile(
    p_email text, p_photo_url text default null, p_birth_date date default null,
    p_name text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_email text := lower(trim(coalesce(p_email, '')));
    v_name text := trim(coalesce(p_name, ''));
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

    -- Dos guardados simultáneos del mismo correo no crean dos cuentas.
    perform pg_advisory_xact_lock(hashtext(v_email));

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
        if length(v_name) < 2 then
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
        values ('ca-' || gen_random_uuid()::text, v_email, v_name, '', null, v_client_id,
                coalesce(p_photo_url, ''), p_birth_date)
        returning * into v_account;
    end if;

    if v_account.client_id is not null then
        update public.clients
        set photo_url = case when p_photo_url is not null then p_photo_url else photo_url end,
            birth_date = coalesce(p_birth_date, birth_date)
        where id = v_account.client_id;
    end if;

    return to_jsonb(v_account);
end;
$$;
comment on function public.update_client_account_profile(text, text, date, text) is 'Guarda los datos OPCIONALES del perfil de la cuenta (foto y cumpleaños) y los refleja en la ficha enlazada. Si la cuenta no existe y llega el nombre del cliente (p_name), la crea en el acto (auto-reparación 2026-12-10: el registro al reservar es silencioso y pudo fallar). SECURITY DEFINER; solo afecta a la cuenta de ese correo exacto.';
revoke all on function public.update_client_account_profile(text, text, date, text) from public;
grant execute on function public.update_client_account_profile(text, text, date, text) to anon, authenticated;

commit;
