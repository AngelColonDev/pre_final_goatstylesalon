-- =============================================================================
-- ROLLBACK de 20261216140000_registro_push_vinculo_barbero.sql
--
-- Deja register_push_token EXACTAMENTE como la definió la migración
-- 20261202010000 (la versión con reclamo validado contra la sesión).
-- OJO: esa versión vuelve a DESVINCULAR el teléfono en el UPDATE cuando
-- llega una activación explícita como cliente (p_client_intent) o un
-- reclamo que no valida — justo el comportamiento que la migración
-- 20261216140000 eliminó porque dejaba a los barberos sin recibir avisos.
-- Usar solo si hay que revertir por emergencia.
-- =============================================================================

begin;

drop function if exists public.register_push_token(text, text[], text);
drop function if exists public.register_push_token(text, text[], text, text, boolean);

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
    v_claim := nullif(btrim(coalesce(p_barber_claim, '')), '');
    v_barber := case
        when v_claim is not null and public.is_staff() and public.my_barber_id() = v_claim
        then v_claim
        else null
    end;
    v_new := coalesce(array(
        select distinct code from unnest(coalesce(p_codes, '{}')) as code
        where code is not null and code <> ''
    ), '{}');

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
                when v_claim is not null then v_barber
                when p_client_intent then null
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

commit;
