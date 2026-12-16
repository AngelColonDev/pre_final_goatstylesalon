-- =============================================================================
-- Seguridad (2026-12-16) — La cuenta del cliente: el correo solo ya no es
-- una identidad.
--
-- Problema (auditoría BLOQUE B, A-4): varias funciones públicas aceptan un
-- correo y con SOLO eso devuelven o cambian la cuenta de esa persona:
--   * find_client_account devolvía fecha de nacimiento y URL de la foto a
--     quien escribiera cualquier correo (fuga de datos personales);
--   * my_appointments / my_account_notifications abrían el historial y los
--     avisos de la cuenta con solo el correo;
--   * update_client_account_profile permitía CAMBIAR foto, fecha de
--     nacimiento, nombre y hasta el correo de la cuenta con solo el correo.
--
-- Arreglo (mismo patrón de renombrar + envolver que el límite de intentos):
--   1. account_proof_ok(correo, código): la PRUEBA de propiedad es el código
--      de una cita de esa cuenta (la cita cuyo client_email es ese correo o
--      cuya ficha es la de la cuenta). El personal pasa siempre.
--   2. Cada función se renombra a «..._core» (cuerpo intacto) y la nueva
--      versión pública añade UN parámetro opcional al final:
--      p_code text default null. La app vieja, que no lo manda, sigue
--      entrando — pero con la versión limitada de abajo. La app nueva lo
--      manda siempre con el primer código guardado en el dispositivo.
--   3. Sin prueba (y sin sesión del personal):
--        - find_client_account: responde, pero SIN photo_url ni birth_date;
--        - my_appointments y my_account_notifications: devuelven vacío
--          (la app entonces usa el historial y los avisos por código que
--          guarda el propio dispositivo, como siempre hizo de respaldo);
--        - mark_my_account_notifications_read: no marca nada;
--        - update_client_account_profile: se RECHAZA con un mensaje claro.
--      Con prueba (o personal): todo funciona exactamente igual que antes.
--
-- ⚠️ Igual que en el límite de intentos: si una migración futura vuelve a
-- definir alguna de estas funciones con CREATE OR REPLACE, reemplazará la
-- envoltura y la prueba dejará de pedirse. Habrá que re-aplicarla.
-- Todo va en una transacción: si alguna función no existe, no se aplica
-- NADA y se corrige el orden de aplicación.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0) La prueba de propiedad.
-- ---------------------------------------------------------------------------
create or replace function public.account_proof_ok(p_email text, p_code text)
returns boolean
language sql stable security definer set search_path = public as $$
    select public.is_staff() or public.is_super_admin() or exists (
        select 1
        from public.appointments ap
        where coalesce(p_code, '') <> ''
          and ap.code = upper(trim(p_code))
          and (
              lower(coalesce(ap.client_email, '')) = lower(trim(coalesce(p_email, '')))
              or ap.client_id = (
                  select a.client_id
                  from public.client_accounts a
                  where lower(a.email) = lower(trim(coalesce(p_email, '')))
                  limit 1
              )
          )
    );
$$;
comment on function public.account_proof_ok(text, text) is 'Prueba de propiedad de una cuenta de cliente: el código presentado es de una cita de esa cuenta. Solo la usan las envolturas SECURITY DEFINER; no se concede a la API para que no sirva de oráculo correo↔código.';
-- Sin grant a anon/authenticated a propósito (ver el comentario de arriba).
revoke all on function public.account_proof_ok(text, text) from public;

-- ---------------------------------------------------------------------------
-- 1) find_client_account(text) → sin foto ni cumpleaños para anónimos.
-- ---------------------------------------------------------------------------
alter function public.find_client_account(text) rename to find_client_account_core;
revoke all on function public.find_client_account_core(text) from public, anon, authenticated;

create or replace function public.find_client_account(p_email text, p_code text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_out jsonb;
begin
    v_out := public.find_client_account_core(p_email);
    if v_out is null or not coalesce((v_out ->> 'found')::boolean, false) then
        return v_out;
    end if;
    if public.account_proof_ok(p_email, p_code) then
        return v_out;
    end if;
    -- Sin prueba: la cuenta se reconoce, pero no salen la foto ni la fecha
    -- de nacimiento (datos personales).
    return v_out - 'photo_url' - 'birth_date';
end;
$$;
comment on function public.find_client_account(text, text) is 'Busca la cuenta de un cliente por su correo; sin la prueba de propiedad (código de una cita suya) no devuelve foto ni fecha de nacimiento (envoltura, migración 20261216120400).';
revoke all on function public.find_client_account(text, text) from public;
grant execute on function public.find_client_account(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) my_account_notifications(text) → vacío sin prueba.
-- ---------------------------------------------------------------------------
alter function public.my_account_notifications(text) rename to my_account_notifications_core;
revoke all on function public.my_account_notifications_core(text) from public, anon, authenticated;

create or replace function public.my_account_notifications(p_email text, p_code text default null)
returns table (id text, audience text, barber_id text, client_id text, type text, title text, body text, appointment_code text, read_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
    if not public.account_proof_ok(p_email, p_code) then
        return;
    end if;
    return query select * from public.my_account_notifications_core(p_email);
    return;
end;
$$;
comment on function public.my_account_notifications(text, text) is 'Avisos de la CUENTA del cliente; sin prueba de propiedad devuelve vacío (envoltura, migración 20261216120400).';
revoke all on function public.my_account_notifications(text, text) from public;
grant execute on function public.my_account_notifications(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) mark_my_account_notifications_read(text[], text) → nada sin prueba.
-- ---------------------------------------------------------------------------
alter function public.mark_my_account_notifications_read(text[], text)
    rename to mark_my_account_notifications_read_core;
revoke all on function public.mark_my_account_notifications_read_core(text[], text) from public, anon, authenticated;

create or replace function public.mark_my_account_notifications_read(
    p_ids text[], p_email text, p_code text default null
)
returns table (id text)
language plpgsql security definer set search_path = public as $$
begin
    if not public.account_proof_ok(p_email, p_code) then
        return;
    end if;
    return query select * from public.mark_my_account_notifications_read_core(p_ids, p_email);
    return;
end;
$$;
comment on function public.mark_my_account_notifications_read(text[], text, text) is 'Marca leídos los avisos de la cuenta; sin prueba de propiedad no marca nada (envoltura, migración 20261216120400).';
revoke all on function public.mark_my_account_notifications_read(text[], text, text) from public;
grant execute on function public.mark_my_account_notifications_read(text[], text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) my_appointments(text) → vacío sin prueba.
-- ---------------------------------------------------------------------------
alter function public.my_appointments(text) rename to my_appointments_core;
revoke all on function public.my_appointments_core(text) from public, anon, authenticated;

create or replace function public.my_appointments(p_email text, p_code text default null)
returns table (code text, service text, status text, date_time timestamptz, barber_name text, drink text)
language plpgsql security definer set search_path = public as $$
begin
    if not public.account_proof_ok(p_email, p_code) then
        return;
    end if;
    return query select * from public.my_appointments_core(p_email);
    return;
end;
$$;
comment on function public.my_appointments(text, text) is 'Historial de citas de la cuenta del cliente; sin prueba de propiedad devuelve vacío (envoltura, migración 20261216120400).';
revoke all on function public.my_appointments(text, text) from public;
grant execute on function public.my_appointments(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) update_client_account_profile(6 args) → rechazado sin prueba.
-- ---------------------------------------------------------------------------
alter function public.update_client_account_profile(text, text, date, text, text, text)
    rename to update_client_account_profile_core;
revoke all on function public.update_client_account_profile_core(text, text, date, text, text, text)
    from public, anon, authenticated;

create or replace function public.update_client_account_profile(
    p_email text,
    p_photo_url text default null,
    p_birth_date date default null,
    p_name text default null,
    p_new_name text default null,
    p_new_email text default null,
    p_code text default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    if not public.account_proof_ok(p_email, p_code) then
        raise exception 'Para guardar tu perfil necesitamos confirmar que eres tú: abre tu perfil desde el mismo teléfono donde reservaste, donde queda guardado el código de tu cita.';
    end if;
    return public.update_client_account_profile_core(
        p_email, p_photo_url, p_birth_date, p_name, p_new_name, p_new_email);
end;
$$;
comment on function public.update_client_account_profile(text, text, date, text, text, text, text) is 'Guarda la foto, la fecha de nacimiento, el nombre o el correo de la cuenta del cliente; exige la prueba de propiedad (envoltura, migración 20261216120400).';
revoke all on function public.update_client_account_profile(text, text, date, text, text, text, text) from public;
grant execute on function public.update_client_account_profile(text, text, date, text, text, text, text) to anon, authenticated;

commit;
