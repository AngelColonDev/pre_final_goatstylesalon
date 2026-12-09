begin;

-- =============================================================================
-- Cuentas automáticas de clientes (2026-12-09, orden del dueño).
--
-- Al confirmar una reserva en línea se crea la CUENTA del cliente de forma
-- automática, sin contraseña y sin que el cliente haga login ni ningún paso
-- extra: solo escribe su nombre, su correo y escoge el servicio, como ya pide
-- el formulario. La cuenta vive en esta tabla, vinculada por CORREO (la ficha
-- de clients se enlaza en client_id), y guarda el último servicio escogido.
--
-- Para qué sirve (palabras del dueño):
-- 1. Que cuando un barbero envíe una notificación a un cliente específico le
--    llegue SOLO a ese cliente y a nadie más: los avisos dirigidos se leen por
--    la cuenta (my_account_notifications) filtrando por su ficha y por los
--    códigos de SUS citas, nunca en abierto.
-- 2. Mejor control de los datos: cada reserva en línea deja la cuenta creada o
--    actualizada con nombre, correo y servicio.
-- 3. Al volver a reservar, la app puede SUGERIRLE su nombre y correo
--    (find_client_account, coincidencia exacta por correo): la persona toca la
--    sugerencia y solo escoge barbero y confirma. Nada se pre-llena a la
--    fuerza.
-- 4. Foto de perfil y cumpleaños OPCIONALES (photo_url, birth_date): se
--    guardan con update_client_account_profile; la foto sube al bucket
--    público «client-photos» de Storage. Nunca son requeridos.
--
-- Todo el acceso del visitante es por RPC SECURITY DEFINER (la tabla no tiene
-- políticas para anon): el visitante anónimo no puede leer la tabla ni
-- insertar en clients por RLS, igual que register_client_for_appointment().
-- El personal SÍ puede leer las cuentas por sync (política is_staff()).
--
-- Sin esta migración aplicada, la app sigue funcionando como antes: las
-- llamadas nuevas de supabase-sync.js devuelven null/[] y se ignoran (la ficha
-- por nombre de register_client_for_appointment sigue existiendo).
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Tabla de cuentas de clientes
-- ---------------------------------------------------------------------------
create table if not exists public.client_accounts (
    id text primary key,
    email text not null,
    name text not null,
    last_service text not null default '',
    preferred_barber text references public.barbers(id) on delete set null,
    client_id text references public.clients(id) on delete set null,
    photo_url text not null default '',
    birth_date date,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
-- Una sola cuenta por correo (sin importar mayúsculas).
create unique index if not exists client_accounts_email_lower_uidx
    on public.client_accounts (lower(email));
create index if not exists client_accounts_client_idx
    on public.client_accounts (client_id);

alter table public.client_accounts enable row level security;

drop policy if exists client_accounts_staff_select on public.client_accounts;
-- El personal (con sesión) puede leer las cuentas; el visitante, solo por RPC.
create policy client_accounts_staff_select on public.client_accounts for select
    using (public.is_staff());

-- ---------------------------------------------------------------------------
-- 2) Crear/actualizar la cuenta al confirmar una reserva en línea.
--    Solo recibe el código de la cita: nombre, correo, servicio y barbero se
--    leen de la propia cita (nadie puede crear cuentas a nombre de otro
--    adivinando datos; hace falta un código GS-###### recién creado).
--    La ficha (clients) se resuelve así:
--      a) la que la cita ya tenga enlazada;
--      b) por correo exacto, si hay exactamente una ficha con ese correo;
--      c) por nombre, con la misma regla del trigger de reservas (una
--         coincidencia la enlaza, cero la crea — ya con el correo —, dos o
--         más no crean otra y la cita queda sin enlazar).
--    Si la ficha existe pero no tiene correo, se le pone el de la cita.
-- ---------------------------------------------------------------------------
create or replace function public.register_client_account(p_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    v_row public.appointments;
    v_email text;
    v_count int;
    v_client_id text;
    v_account public.client_accounts;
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

    if v_row.created_at is null or v_row.created_at <= now() - interval '15 minutes' then
        raise exception 'Esa cita ya no admite registro de cuenta.';
    end if;

    v_email := lower(trim(coalesce(v_row.client_email, '')));
    if length(v_email) < 5 or position('@' in v_email) < 2 then
        raise exception 'Esa cita no tiene un correo válido para crear la cuenta.';
    end if;
    if v_row.client_name is null or length(trim(v_row.client_name)) < 2 then
        raise exception 'Escribe tu nombre completo.';
    end if;

    -- Dos reservas simultáneas con el mismo correo no crean dos cuentas.
    perform pg_advisory_xact_lock(hashtext(v_email));

    -- a) La cita ya tiene ficha.
    v_client_id := v_row.client_id;

    -- b) Por correo exacto.
    if v_client_id is null then
        select count(*), min(id) into v_count, v_client_id
        from public.clients
        where email <> '' and lower(email) = v_email;
        if v_count <> 1 then
            v_client_id := null;
        end if;
    end if;

    -- c) Por nombre (misma regla que register_client_for_appointment).
    if v_client_id is null then
        select count(*), min(id) into v_count, v_client_id
        from public.clients
        where lower(name) = lower(v_row.client_name);
        if v_count = 0 then
            v_client_id := 'cl-' || gen_random_uuid()::text;
            insert into public.clients (id, name, email, phone, birth_date, haircut, beard, preferred_barber, photo_url, consent, marketing_consent, registered_at, status, address, alt_phones, last_modified_at)
            values (v_client_id, v_row.client_name, v_email, '', null, '', '', v_row.barber_id, '', null, null, now(), 'Activo', '', '[]'::jsonb, null);
        elsif v_count > 1 then
            v_client_id := null;
        end if;
    end if;

    -- La ficha queda con el correo de la cita si no tenía uno.
    if v_client_id is not null then
        update public.clients set email = v_email
        where id = v_client_id and (email is null or email = '');
        if v_row.client_id is null then
            update public.appointments set client_id = v_client_id where code = v_row.code;
            -- El guard de notifications permite este enlace porque la cita ya
            -- tiene la misma ficha (la excepción estricta de 20261124).
            update public.notifications set client_id = v_client_id
            where appointment_code = v_row.code and client_id is null;
        end if;
    end if;

    -- La cuenta: se crea o se actualiza con los datos de ESTA reserva.
    update public.client_accounts
    set name = v_row.client_name,
        last_service = coalesce(nullif(v_row.service, ''), last_service),
        preferred_barber = coalesce(v_row.barber_id, preferred_barber),
        client_id = coalesce(v_client_id, client_id),
        updated_at = now()
    where lower(email) = v_email
    returning * into v_account;

    if not found then
        insert into public.client_accounts (id, email, name, last_service, preferred_barber, client_id)
        values ('ca-' || gen_random_uuid()::text, v_email, v_row.client_name,
                coalesce(v_row.service, ''), v_row.barber_id, v_client_id)
        returning * into v_account;
    end if;

    return to_jsonb(v_account);
end;
$$;
comment on function public.register_client_account(text) is 'Crea o actualiza la cuenta automática del cliente de una reserva en línea (nombre, correo y servicio de la cita) y la enlaza a su ficha. SECURITY DEFINER: el visitante anónimo no puede escribir en client_accounts ni en clients por RLS. Solo recibe el código de la cita.';
revoke all on function public.register_client_account(text) from public;
grant execute on function public.register_client_account(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Sugerencia al volver: buscar la cuenta por correo EXACTO.
--    Devuelve solo lo necesario para sugerir (nombre, correo, último servicio
--    y barbero preferido). Sin coincidencia exacta no devuelve nada: no es un
--    buscador de clientes.
-- ---------------------------------------------------------------------------
create or replace function public.find_client_account(p_email text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
    v_account public.client_accounts;
begin
    select * into v_account
    from public.client_accounts
    where lower(email) = lower(trim(coalesce(p_email, '')))
    limit 1;
    if not found then
        return jsonb_build_object('found', false);
    end if;
    return jsonb_build_object(
        'found', true,
        'name', v_account.name,
        'email', v_account.email,
        'last_service', v_account.last_service,
        'preferred_barber', v_account.preferred_barber
    );
end;
$$;
comment on function public.find_client_account(text) is 'Sugerencia para quien vuelve a reservar: por correo exacto devuelve nombre, correo, último servicio y barbero preferido de su cuenta automática. Sin coincidencia, found=false.';
revoke all on function public.find_client_account(text) from public;
grant execute on function public.find_client_account(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) Datos opcionales del perfil: foto y cumpleaños.
--    Solo toca la cuenta de ESE correo; un parámetro en NULL no cambia nada.
--    También se refleja en la ficha enlazada, para que el barbero lo vea.
-- ---------------------------------------------------------------------------
create or replace function public.update_client_account_profile(
    p_email text, p_photo_url text default null, p_birth_date date default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_email text := lower(trim(coalesce(p_email, '')));
    v_account public.client_accounts;
begin
    if length(v_email) < 5 or position('@' in v_email) < 2 then
        raise exception 'Escribe un correo válido.';
    end if;
    if p_photo_url is not null and (length(p_photo_url) > 1000 or p_photo_url not like 'http%') then
        raise exception 'La foto de perfil no es válida.';
    end if;

    update public.client_accounts
    set photo_url = case when p_photo_url is not null then p_photo_url else photo_url end,
        birth_date = coalesce(p_birth_date, birth_date),
        updated_at = now()
    where lower(email) = v_email
    returning * into v_account;

    if not found then
        raise exception 'No encontramos una cuenta con ese correo.';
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
comment on function public.update_client_account_profile(text, text, date) is 'Guarda los datos OPCIONALES del perfil de la cuenta (foto y cumpleaños) y los refleja en la ficha enlazada. SECURITY DEFINER; solo afecta a la cuenta de ese correo exacto.';
revoke all on function public.update_client_account_profile(text, text, date) from public;
grant execute on function public.update_client_account_profile(text, text, date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) Avisos dirigidos a la cuenta: SOLO los de ese cliente.
--    Un aviso es de esta cuenta si está enlazado a su ficha (client_id) o si
--    su código de cita pertenece a una cita de su ficha o de su correo. Nunca
--    devuelve avisos del personal ni de otros clientes.
-- ---------------------------------------------------------------------------
create or replace function public.my_account_notifications(p_email text)
returns table (id text, audience text, barber_id text, client_id text, type text, title text, body text, appointment_code text, read_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
    select n.id, n.audience, n.barber_id, n.client_id, n.type, n.title, n.body, n.appointment_code, n.read_at, n.created_at
    from public.notifications n
    join public.client_accounts a
      on lower(a.email) = lower(trim(coalesce(p_email, '')))
    where n.audience = 'client'
      and (
        (a.client_id is not null and n.client_id = a.client_id)
        or n.appointment_code in (
            select ap.code from public.appointments ap
            where (a.client_id is not null and ap.client_id = a.client_id)
               or lower(coalesce(ap.client_email, '')) = lower(a.email)
        )
      )
    order by n.created_at desc
    limit 200;
$$;
comment on function public.my_account_notifications(text) is 'Avisos de cliente dirigidos a la cuenta de ese correo: solo los de su ficha o de los códigos de sus citas. Nunca avisos del personal ni de otros clientes.';
revoke all on function public.my_account_notifications(text) from public;
grant execute on function public.my_account_notifications(text) to anon, authenticated;

-- Marcar como leídos los avisos de la cuenta (la prueba de propiedad es el
-- correo de la cuenta, igual que my_account_notifications los lee).
create or replace function public.mark_my_account_notifications_read(p_ids text[], p_email text)
returns table (id text)
language sql security definer set search_path = public as $$
    update public.notifications n
    set read_at = coalesce(n.read_at, now())
    from public.client_accounts a
    where lower(a.email) = lower(trim(coalesce(p_email, '')))
      and n.audience = 'client'
      and n.id = any (p_ids)
      and n.read_at is null
      and (
        (a.client_id is not null and n.client_id = a.client_id)
        or n.appointment_code in (
            select ap.code from public.appointments ap
            where (a.client_id is not null and ap.client_id = a.client_id)
               or lower(coalesce(ap.client_email, '')) = lower(a.email)
        )
      )
    returning n.id;
$$;
comment on function public.mark_my_account_notifications_read(text[], text) is 'Marca como leídos solo los avisos que pertenecen a la cuenta de ese correo (los mismos que devuelve my_account_notifications).';
revoke all on function public.mark_my_account_notifications_read(text[], text) from public;
grant execute on function public.mark_my_account_notifications_read(text[], text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) Storage: bucket público «client-photos» para las fotos de perfil.
--    Todo envuelto en DO con guardas, como el Centro de Soporte: si el
--    esquema storage no existe, se salta sin fallar. La lectura es pública
--    (la foto se muestra por URL); la subida se permite a anon/autenticados
--    SOLO en este bucket; el personal puede gestionarlo todo.
-- ---------------------------------------------------------------------------
do $$
begin
    if to_regnamespace('storage') is null
       or not exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
        raise notice 'Sin esquema storage: se salta el bucket de fotos de clientes.';
        return;
    end if;
    insert into storage.buckets (id, name, public) values
        ('client-photos', 'client-photos', true)
    on conflict (id) do nothing;
exception when others then
    raise notice 'No se pudo crear el bucket client-photos (%).', sqlerrm;
end $$;

do $$
begin
    if to_regnamespace('storage') is null
       or not exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
        raise notice 'Sin storage.objects: se saltan las políticas de Storage de fotos de clientes.';
        return;
    end if;
    execute 'drop policy if exists client_photos_public_read on storage.objects';
    execute 'create policy client_photos_public_read on storage.objects '
         || 'for select to public '
         || 'using (bucket_id = ''client-photos'')';
    execute 'drop policy if exists client_photos_upload on storage.objects';
    execute 'create policy client_photos_upload on storage.objects '
         || 'for insert to anon, authenticated '
         || 'with check (bucket_id = ''client-photos'')';
    execute 'drop policy if exists client_photos_staff_all on storage.objects';
    execute 'create policy client_photos_staff_all on storage.objects '
         || 'for all to authenticated '
         || 'using (bucket_id = ''client-photos'' and public.is_staff()) '
         || 'with check (bucket_id = ''client-photos'' and public.is_staff())';
exception when others then
    raise notice 'No se pudieron crear las políticas de Storage de fotos de clientes (%).', sqlerrm;
end $$;

commit;
