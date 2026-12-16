-- =============================================================================
-- ROLLBACK de 20261216150000_resenas_por_barbero_y_avisos_sin_guardia.sql
-- - my_notifications y mark_my_notifications_read vuelven a pasar por el
--   guardián de códigos (envolturas de 20261216120200, tal cual).
-- - La política reviews_admin_moderate vuelve a ser solo del administrador.
-- - guard_review() vuelve a su cuerpo de 20261118000000 (solo el admin
--   modera). Vuelven con ello los tres problemas que la migración arregló.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) my_notifications(text[]) → envoltura CON guardián (20261216120200).
-- ---------------------------------------------------------------------------
create or replace function public.my_notifications(p_codes text[])
returns table (id text, audience text, barber_id text, client_id text, type text, title text, body text, appointment_code text, read_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
    perform public.code_guard_check(p_codes);
    return query select * from public.my_notifications_core(p_codes);
    perform public.code_guard_log_missing(p_codes);
    return;
end;
$$;
comment on function public.my_notifications(text[]) is 'Avisos del cliente por sus códigos de cita, con el límite de intentos (envoltura de my_notifications_core, migración 20261216120200).';
revoke all on function public.my_notifications(text[]) from public;
grant execute on function public.my_notifications(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) mark_my_notifications_read(text[], text[]) → envoltura CON guardián.
-- ---------------------------------------------------------------------------
create or replace function public.mark_my_notifications_read(p_ids text[], p_codes text[])
returns table (id text)
language plpgsql security definer set search_path = public as $$
begin
    perform public.code_guard_check(p_codes);
    return query select * from public.mark_my_notifications_read_core(p_ids, p_codes);
    perform public.code_guard_log_missing(p_codes);
    return;
end;
$$;
comment on function public.mark_my_notifications_read(text[], text[]) is 'Marca avisos de cliente como leídos por sus códigos de cita, con el límite de intentos (envoltura, migración 20261216120200).';
revoke all on function public.mark_my_notifications_read(text[], text[]) from public;
grant execute on function public.mark_my_notifications_read(text[], text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Política de moderación: solo el administrador (schema.sql original).
-- ---------------------------------------------------------------------------
drop policy if exists reviews_admin_moderate on public.reviews;
create policy reviews_admin_moderate on public.reviews for update
    using (public.is_admin())
    with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4) guard_review(): cuerpo original de 20261118000000.
-- ---------------------------------------------------------------------------
create or replace function public.guard_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    if tg_op = 'UPDATE' then
        if not public.is_admin() then
            raise exception 'Solo el administrador puede moderar reseñas.';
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
