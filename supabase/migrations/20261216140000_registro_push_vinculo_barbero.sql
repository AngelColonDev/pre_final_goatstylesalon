-- =============================================================================
-- Registro push: que el vínculo del token con su barbero se fije y NO se
-- pierda (2026-12-16). Migración SIN aplicar: se ejecuta a mano, con el
-- dueño presente, como todas las de esta serie.
--
-- QUÉ ESTABA ROTO (verificado en vivo el 2026-12-16):
--   · public.push_tokens tenía 10 filas y barber_id era NULL en TODAS.
--     Cada fila estaba atada solo por appointment_codes (códigos de cita).
--   · La función send-push resuelve los avisos del personal por
--     push_tokens.barber_id, así que cada envío a un barbero (y cada masivo
--     que el panel desglosaba en filas del personal) encontraba CERO
--     dispositivos y respondía {sent:0, 'Sin dispositivos registrados'},
--     aunque el barbero hubiera tocado «Activar notificaciones en este
--     teléfono» en su panel y el panel le mostrara «Activadas ✓».
--
-- POR QUÉ PASABA:
--   1. La vinculación depende de que el servidor tenga la versión de
--      register_push_token CON reclamo (p_barber_claim, migración
--      20261202010000). Si esa versión no está en la base, la llamada del
--      cliente con el reclamo FALLA, y el cliente reintentaba en silencio
--      con la firma vieja de 3 argumentos: el teléfono se registraba como
--      cliente, la activación decía «Activadas ✓» y el vínculo nunca
--      nacía. (El cliente ya se corrigió: con reclamo ya no hay reintento
--      silencioso; la activación falla a la vista.)
--   2. En la versión 20261202010000, el UPDATE pisaba el vínculo con NULL
--      en dos caminos silenciosos: una activación explícita «como cliente»
--      (p_client_intent) en el mismo teléfono, y un reclamo que no validara
--      contra la sesión. Un teléfono de barbero que también se usaba como
--      cliente perdía el vínculo sin que nadie lo notara.
--
-- QUÉ CAMBIA ESTA MIGRACIÓN:
--   · Deja register_push_token en su versión con reclamo validado contra
--     la sesión (idéntica a 20261202010000), así la base tenga hoy la
--     versión vieja de 3 argumentos o la de 20261202010000: la firma de 3
--     argumentos se elimina y las llamadas con 3 argumentos resuelven
--     contra la nueva por los valores por defecto.
--   · El UPDATE ahora hace barber_id = coalesce(v_barber, barber_id):
--     un reclamo validado fija (o corrige) el vínculo; NINGÚN otro camino
--     — renovación automática, activación como cliente, reclamo inválido —
--     borra un vínculo existente. p_client_intent se sigue aceptando por
--     compatibilidad de firma, pero ya no desvincula: desvincular un
--     teléfono queda como acción manual (borrar la fila de push_tokens
--     desde el panel, con sesión del personal).
--   · appointment_codes se sigue uniendo como antes: registrar el vínculo
--     nunca borra los códigos de cita que el teléfono ya tenía (un barbero
--     que primero se registró como cliente conserva sus códigos).
--
-- PASO MANUAL QUE QUEDA DESPUÉS DE APLICARLA: cada barbero debe tocar
-- «Activar notificaciones en este teléfono» UNA vez más en su propio panel
-- (con su sesión iniciada) para que su token ya registrado gane el
-- barber_id. Las filas viejas no se pueden vincular solas: el servidor no
-- sabe de quién es cada endpoint sin el reclamo validado de su sesión.
-- =============================================================================

begin;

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
    -- el reclamo se ignora y no se vincula a nadie — pero TAMPOCO se borra
    -- el vínculo que la fila ya tenga (ver el UPDATE más abajo).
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
            -- El vínculo solo nace o se corrige con un reclamo validado
            -- (v_barber). En cualquier otro caso se CONSERVA el que haya:
            -- ningún registro automático, activación de cliente o reclamo
            -- inválido puede dejar a un barbero sin recibir sus avisos por
            -- borrarle el barber_id en silencio.
            barber_id = coalesce(v_barber, barber_id)
        where id = v_id;
    end if;
    return v_id;
end;
$$;
comment on function public.register_push_token(text, text[], text, text, boolean) is 'Registra o renueva el token push de un dispositivo por su endpoint FCM. SECURITY DEFINER porque el visitante no puede mantener sus códigos al día con el sync normal (pull() vacía pushTokens para anon). Une los códigos nuevos con los que ya tenía y borra filas duplicadas del mismo endpoint. La vinculación con un barbero SOLO ocurre con p_barber_claim explícito (botón de activación del panel) validado contra la sesión, y una vez fijada no la borra ningún otro registro: el UPDATE hace coalesce(v_barber, barber_id). p_client_intent se acepta por compatibilidad y ya no desvincula (migración 20261216140000).';
revoke all on function public.register_push_token(text, text[], text, text, boolean) from public;
grant execute on function public.register_push_token(text, text[], text, text, boolean) to anon, authenticated;

commit;
