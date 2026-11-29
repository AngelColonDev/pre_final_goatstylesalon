-- =============================================================================
-- Avisos a clientes SIEMPRE por su código de cita (2026-11-29)
-- Problema: send_mass_notification() creaba los avisos de cliente solo con
--   client_id, sin appointment_code. Pero el cliente (sin cuenta) solo puede
--   ver sus avisos por sus códigos de cita: la RPC my_notifications() filtra
--   por appointment_code y el push (send-push) busca los teléfonos por
--   push_tokens.appointment_codes. Un aviso sin código no le llegaba al
--   cliente correcto: su app no lo mostraba y el push caía en la rama del
--   personal. El aviso a un cliente específico no era específico.
-- Arreglo: al enviar a un cliente se busca SU código de cita en la base de
--   datos (primero por client_id; si la cita no quedó enlazada, por nombre
--   solo cuando ese nombre es de un único cliente, la misma regla que usa el
--   trigger de reservas en línea) y el aviso se guarda con ese código. Se
--   prefiere la próxima cita activa; si no hay, la más reciente. Un cliente
--   sin ninguna cita no tiene código con qué identificar su teléfono/app:
--   se salta y se cuenta en el resultado (skipped) en vez de fingir el envío.
-- La firma y el resto de la función (audiencia 'staff', auditoría) no cambian.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

create or replace function public.send_mass_notification(
    p_title text, p_body text, p_audience text,
    p_client_ids text[] default '{}'::text[], p_barber_ids text[] default '{}'::text[]
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_n int := 0;
    v_skipped int := 0;
    v_barber text;
    v_client text;
    v_code text;
    v_name text;
begin
    if not public.is_super_admin() then
        raise exception 'Solo el super administrador puede enviar notificaciones masivas.';
    end if;
    if p_audience not in ('client', 'staff') then
        raise exception 'La audiencia debe ser client o staff.';
    end if;
    if p_audience = 'staff' then
        if coalesce(array_length(p_barber_ids, 1), 0) = 0 then
            for v_barber in select id from public.barbers where active loop
                insert into public.notifications (id, audience, barber_id, type, title, body)
                values ('nt-mass-' || gen_random_uuid()::text, 'staff', v_barber, 'masiva', p_title, p_body);
                v_n := v_n + 1;
            end loop;
        else
            foreach v_barber in array p_barber_ids loop
                insert into public.notifications (id, audience, barber_id, type, title, body)
                values ('nt-mass-' || gen_random_uuid()::text, 'staff', v_barber, 'masiva', p_title, p_body);
                v_n := v_n + 1;
            end loop;
        end if;
    else
        if coalesce(array_length(p_client_ids, 1), 0) = 0 then
            raise exception 'Indica al menos un cliente destinatario (client_ids). No hay envío masivo a todos los clientes sin lista.';
        end if;
        foreach v_client in array p_client_ids loop
            v_code := null;
            -- 1) Próxima cita activa enlazada a su ficha.
            select a.code into v_code
            from public.appointments a
            where a.client_id = v_client
              and a.status in ('PENDIENTE', 'APROBADA')
              and a.date_time >= now() - interval '1 day'
            order by a.date_time asc
            limit 1;
            -- 2) Si no hay próxima, la cita más reciente enlazada a su ficha.
            if v_code is null then
                select a.code into v_code
                from public.appointments a
                where a.client_id = v_client
                  and a.status not in ('CANCELADA', 'RECHAZADA')
                order by a.date_time desc
                limit 1;
            end if;
            -- 3) Citas sin enlazar: por nombre, solo si ese nombre es de un
            --    único cliente (la misma regla del trigger de reservas).
            if v_code is null then
                select name into v_name from public.clients where id = v_client;
                if v_name is not null
                   and (select count(*) from public.clients c where lower(c.name) = lower(v_name)) = 1 then
                    select a.code into v_code
                    from public.appointments a
                    where a.client_id is null
                      and lower(a.client_name) = lower(v_name)
                      and a.status not in ('CANCELADA', 'RECHAZADA')
                    order by a.date_time desc
                    limit 1;
                end if;
            end if;
            if v_code is null then
                v_skipped := v_skipped + 1;
            else
                insert into public.notifications (id, audience, client_id, appointment_code, type, title, body)
                values ('nt-mass-' || gen_random_uuid()::text, 'client', v_client, v_code, 'masiva', p_title, p_body);
                v_n := v_n + 1;
            end if;
        end loop;
    end if;
    perform public.log_audit('notification.mass_send', 'notifications', 'mass', null,
        jsonb_build_object('audience', p_audience, 'title', p_title, 'count', v_n, 'skipped', v_skipped));
    return jsonb_build_object('inserted', v_n, 'skipped', v_skipped, 'audience', p_audience);
end;
$$;
revoke all on function public.send_mass_notification(text, text, text, text[], text[]) from public;
grant execute on function public.send_mass_notification(text, text, text, text[], text[]) to authenticated;
