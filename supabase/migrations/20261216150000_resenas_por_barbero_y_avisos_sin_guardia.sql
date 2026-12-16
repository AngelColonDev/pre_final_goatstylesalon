-- =============================================================================
-- Arreglos del panel de barbero (2026-12-16, ronda v68) — TRES cambios:
--
-- 1) LOS AVISOS DEL CLIENTE YA NO PASAN POR EL GUARDIÁN DE CÓDIGOS.
--    La migración 20261216120200 envolvió my_notifications y
--    mark_my_notifications_read con code_guard_check/log_missing: cada
--    consulta con un código que ya no corresponde a una cita real (citas de
--    prueba borradas que el teléfono aún guarda) apunta un «fallo», y al
--    llegar a 10 fallos por código o 40 por IP en 15 minutos la RPC entera
--    responde 400 DEMASIADOS_INTENTOS — en ráfagas, porque la app consulta
--    los avisos al abrir y en cada refresco. El cliente legítimo se quedaba
--    sin sus avisos por códigos viejos de su propio teléfono.
--    Arreglo: las dos envolturas se redefinen como paso directo a su
--    función «_core» (el cuerpo original queda intacto). El guardián SIGUE
--    activo en appointment_status y register_client_for_appointment (y en
--    el resto de envolturas de 20261216120200), que es donde el sondeo de
--    códigos hace daño de verdad.
--
-- 2) CADA BARBERO MODERA SUS PROPIAS RESEÑAS (política de UPDATE).
--    reviews_admin_moderate solo dejaba actualizar al administrador
--    (is_admin()), así que Darialex no podía aceptar las reseñas que le
--    enviaron a ÉL. La política pasa a permitir también al barbero dueño
--    de la reseña (barber_id = my_barber_id()). La lectura ya lo permitía
--    (reviews_public_read) y no se toca.
--
-- 3) EL GUARDIÁN DE RESEÑAS (trigger guard_review) DEJA MODERAR AL DUEÑO.
--    Aunque la política dejara pasar la fila, el trigger levantaba
--    «Solo el administrador puede moderar reseñas» para todo no-admin.
--    Ahora la moderación (UPDATE) se permite al administrador O al barbero
--    de la reseña (is_staff() y old.barber_id = my_barber_id()). TODAS las
--    demás reglas quedan idénticas: la moderación no puede cambiar la
--    opinión del cliente (solo status y hidden_*), OCULTA exige motivo,
--    hidden_by/hidden_at se sellan en el servidor y published_at solo se
--    pone al aprobar con permiso de publicación.
--
-- Todo en una transacción. Rollback:
-- 20261216150000_resenas_por_barbero_y_avisos_sin_guardia_rollback.sql
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) my_notifications(text[]) → paso directo a su «_core» (sin guardián).
-- ---------------------------------------------------------------------------
create or replace function public.my_notifications(p_codes text[])
returns table (id text, audience text, barber_id text, client_id text, type text, title text, body text, appointment_code text, read_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
    return query select * from public.my_notifications_core(p_codes);
end;
$$;
comment on function public.my_notifications(text[]) is 'Avisos del cliente por sus códigos de cita. SIN el límite de intentos desde 20261216150000: los códigos viejos guardados en el teléfono (citas borradas) disparaban DEMASIADOS_INTENTOS y la app se quedaba sin avisos; el guardián sigue en appointment_status y register_client_for_appointment.';
revoke all on function public.my_notifications(text[]) from public;
grant execute on function public.my_notifications(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) mark_my_notifications_read(text[], text[]) → paso directo (sin guardián).
-- ---------------------------------------------------------------------------
create or replace function public.mark_my_notifications_read(p_ids text[], p_codes text[])
returns table (id text)
language plpgsql security definer set search_path = public as $$
begin
    return query select * from public.mark_my_notifications_read_core(p_ids, p_codes);
end;
$$;
comment on function public.mark_my_notifications_read(text[], text[]) is 'Marca avisos de cliente como leídos por sus códigos de cita. SIN el límite de intentos desde 20261216150000 (misma razón que my_notifications).';
revoke all on function public.mark_my_notifications_read(text[], text[]) from public;
grant execute on function public.mark_my_notifications_read(text[], text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Política de moderación de reseñas: admin O el barbero dueño.
-- ---------------------------------------------------------------------------
drop policy if exists reviews_admin_moderate on public.reviews;
create policy reviews_admin_moderate on public.reviews for update
    using (public.is_admin() or barber_id = public.my_barber_id())
    with check (public.is_admin() or barber_id = public.my_barber_id());

-- ---------------------------------------------------------------------------
-- 4) guard_review(): el UPDATE lo puede hacer el admin o el barbero dueño.
--    Cuerpo idéntico al de 20261118000000 salvo la primera condición.
-- ---------------------------------------------------------------------------
create or replace function public.guard_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'UPDATE' then
        if not public.is_admin()
            and not (public.is_staff() and old.barber_id = public.my_barber_id()) then
            raise exception 'Solo el administrador o el barbero de la reseña puede moderarla.';
        end if;
        if (to_jsonb(new) - array['status', 'hidden_reason', 'hidden_by', 'hidden_at'])
            is distinct from (to_jsonb(old) - array['status', 'hidden_reason', 'hidden_by', 'hidden_at']) then
            raise exception 'La moderación no puede cambiar la opinión del cliente.';
        end if;
        if new.status = 'OCULTA' then
            if length(trim(new.hidden_reason)) = 0 then
                raise exception 'Indica qué norma viola la reseña.';
            end if;
            new.hidden_by := auth.uid()::text;
            new.hidden_at := now();
        end if;
        new.published_at := old.published_at;
        if old.status <> 'APROBADA' and new.status = 'APROBADA' and new.published_at is null
            and (new.publish_consent is true or (new.publish_consent is null and new.appointment_code is null)) then
            new.published_at := now();
        end if;
        return new;
    end if;
    new.published_at := null;
    if public.is_staff() then
        if new.status = 'APROBADA' and (new.publish_consent is true or (new.publish_consent is null and new.appointment_code is null)) then
            new.published_at := now();
        end if;
        return new;
    end if;
    new.client_name := left(regexp_replace(trim(coalesce(new.client_name, '')), '\s+', ' ', 'g'), 80);
    if length(new.client_name) < 2 then
        raise exception 'Escribe tu nombre completo.';
    end if;
    if length(trim(coalesce(new.service, ''))) = 0 then
        raise exception 'Escoge el servicio que te hiciste.';
    end if;
    if not exists (select 1 from public.barbers where id = new.barber_id) then
        raise exception 'Escoge tu barbero.';
    end if;
    if length(trim(new.text)) > 600 then
        raise exception 'El comentario debe tener como máximo 600 caracteres.';
    end if;
    new.client_id := null;
    new.client_photo := coalesce(new.client_photo, '');
    if new.client_photo <> '' and (length(new.client_photo) > 24000
        or new.client_photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then
        raise exception 'La foto de la reseña no es válida.';
    end if;
    new.appointment_code := null;
    new.service_date := null;
    new.publish_consent := true;
    new.status := 'PENDIENTE';
    new.created_at := now();
    new.hidden_reason := '';
    new.hidden_by := '';
    new.hidden_at := null;
    return new;
end;
$$;

commit;
