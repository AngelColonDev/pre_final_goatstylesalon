-- Token push: la vinculación con un barbero SOLO ocurre con la activación
-- explícita del panel (migración 2026-12-02).
--
-- Problema: register_push_token (versión de schema.sql) deducía el barbero de
-- la SESIÓN de quien llamaba (is_staff() → my_barber_id()). Como el registro
-- del token se renueva solo al abrir la app y el panel del personal volvía a
-- registrar en silencio al cargar, bastaba INICIAR SESIÓN en el panel de un
-- barbero desde un teléfono para que ese teléfono quedara vinculado a ese
-- barbero y recibiera sus avisos, sin que nadie tocara el botón «Activar
-- notificaciones en este teléfono». Así los avisos de Gaby le llegaron al
-- teléfono del dueño, que solo había entrado a probar el panel.
--
-- Regla nueva: el barbero NUNCA se deduce de la sesión. La vinculación exige
-- un reclamo explícito (p_barber_claim) que solo envía el botón de activación
-- del panel, y la RPC lo valida contra la sesión (debe ser el barbero de la
-- propia sesión; un reclamo ajeno o sin sesión del personal no vincula).
-- p_client_intent marca la activación explícita como cliente (ajustes de la
-- app): desvincula el teléfono de cualquier barbero. Las renovaciones
-- automáticas no envían ni reclamo ni intención de cliente: renuevan códigos
-- y agente sin tocar la vinculación que exista.
--
-- La firma vieja de 3 argumentos se elimina: las llamadas con los 3 argumentos
-- de siempre resuelven contra la nueva función usando los valores por
-- defecto (sin reclamo = sin vinculación), así que un JS aún en caché sigue
-- registrando como cliente y nunca vincula por accidente.

drop function if exists public.register_push_token(text, text[], text);

create or replace function public.register_push_token(p_endpoint text, p_codes text[], p_user_agent text, p_barber_claim text default null, p_client_intent boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare
    v_id text;
    v_codes text[];
    v_new text[];
    v_claim text;
    v_barber text;
begin
    if p_endpoint is null or p_endpoint = '' then
        return null;
    end if;
    -- Reclamo de barbero validado: solo vale si coincide con el barbero de la
    -- sesión de quien llama. Si no coincide (o no hay sesión del personal),
    -- el reclamo se ignora y no se vincula a nadie.
    v_claim := nullif(btrim(coalesce(p_barber_claim, '')), '');
    v_barber := case
        when v_claim is not null and public.is_staff() and public.my_barber_id() = v_claim
        then v_claim
        else null
    end;
    -- Códigos nuevos limpios (sin nulos ni vacíos).
    v_new := coalesce(array(
        select distinct code from unnest(coalesce(p_codes, '{}')) as code
        where code is not null and code <> ''
    ), '{}');

    -- Deduplicar por endpoint: quedarse con la fila más vieja.
    delete from public.push_tokens
    where endpoint = p_endpoint
      and id not in (
          select id from public.push_tokens
          where endpoint = p_endpoint
          order by created_at asc, id asc
          limit 1
      );

    select id, appointment_codes into v_id, v_codes
    from public.push_tokens where endpoint = p_endpoint limit 1;

    if v_id is null then
        v_id := 'tok-' || gen_random_uuid()::text;
        insert into public.push_tokens (id, endpoint, keys_p256dh, keys_auth, appointment_codes, barber_id, user_agent)
        values (v_id, p_endpoint, '', '', v_new, v_barber, coalesce(p_user_agent, ''));
    else
        v_codes := coalesce(array(
            select distinct code
            from unnest(coalesce(v_codes, '{}') || v_new) as code
            where code is not null and code <> ''
        ), '{}');
        update public.push_tokens
        set appointment_codes = v_codes,
            user_agent = case when p_user_agent is not null and p_user_agent <> '' then p_user_agent else user_agent end,
            barber_id = case
                -- Reclamo explícito (botón del panel): la vinculación sigue
                -- al reclamo validado (null si el reclamo no validó).
                when v_claim is not null then v_barber
                -- Activación explícita como cliente: se desvincula.
                when p_client_intent then null
                -- Renovación automática: no toca la vinculación existente.
                else barber_id
            end
        where id = v_id;
    end if;
    return v_id;
end;
$$;
comment on function public.register_push_token(text, text[], text, text, boolean) is 'Registra o renueva el token push de un dispositivo por su endpoint FCM. SECURITY DEFINER porque el visitante no puede mantener sus códigos al día con el sync normal (pull() vacía pushTokens para anon). Une los códigos nuevos con los que ya tenía y borra filas duplicadas del mismo endpoint. La vinculación con un barbero SOLO ocurre con p_barber_claim explícito (botón de activación del panel) validado contra la sesión; p_client_intent desvincula; las renovaciones automáticas no tocan la vinculación.';
revoke all on function public.register_push_token(text, text[], text, text, boolean) from public;
grant execute on function public.register_push_token(text, text[], text, text, boolean) to anon, authenticated;
