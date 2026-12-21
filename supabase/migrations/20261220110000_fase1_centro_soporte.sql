-- =============================================================================
-- GOAT Style Salón — Centro de Soporte, Fase 1 (ampliar la base)
-- Migración: 20261220110000_fase1_centro_soporte.sql
--
-- ⚠️ NO APLICADA — preparada el 2026-12-20 a petición de Ángel.
--    NO ejecutar hasta que Ángel la revise y diga «listo».
--    Documento de auditoría y explicación en lenguaje simple:
--    FASE1-CENTRO-SOPORTE-2026-12-20.md (raíz del repo).
--
-- Qué hace (SOLO lo que falta; lo que ya existe NO se duplica):
--   1. Borrado suave (deleted_at / deleted_by / deleted_role / deleted_reason)
--      en appointments, clients, barbers, services, products y memos (CRM).
--      support_memos y sync_queue_log YA lo tienen (migración 20261216090000).
--   2. Papelera v2: las tablas del negocio usan ids de TEXTO (appointments se
--      identifica por su código GS), así que las RPC originales (p_id uuid)
--      no sirven para ellas. Se crean soft_delete_record_v2 /
--      restore_record_v2 / purge_record_v2 / list_trash_v2 con id texto y
--      nombres distintos (PostgREST no distingue bien dos funciones que solo
--      cambian uuid↔text). list_trash_v2 cubre las 8 tablas: la Papelera del
--      Centro pasará a leer de aquí; las v1 quedan intactas como respaldo.
--      A diferencia de la v1, las v2 NO llaman log_audit() directamente: en
--      estas tablas manda el trigger de auditoría (punto 4), que registra
--      «borrar» al mandar a la papelera y «restaurar» al sacar, sin duplicar.
--   3. Esconder lo borrado: la vista pública barbers_public filtra
--      deleted_at; las lecturas públicas de services/products solo ven filas
--      vivas (el personal sigue viendo todo para poder trabajar la Papelera);
--      booking_busy_slots ignora citas en la papelera y la restricción
--      anti-doble-reserva appointments_no_overlap se recrea igual + la
--      condición deleted_at is null (una cita en la papelera NO bloquea su
--      hora ni cuenta como choque).
--   4. Historial automático: audit_log YA existe (migración 20261124230000)
--      con log_audit(). Lo que no existía es el llenado AUTOMÁTICO: se crea
--      el trigger audit_row_change() sobre appointments, clients, barbers,
--      services, products y memos, que escribe en audit_log cada crear /
--      editar / borrar (suave o real) / restaurar, con datos de antes y
--      después y quién lo hizo (si hay sesión). Las fotos en base64
--      (reference_photo, drink_id_url) se quitan de la copia del historial
--      para que audit_log no se llene de imágenes.
--      support_memos y sync_queue_log NO llevan trigger: sus RPC v1 ya
--      escriben su auditoría, como hasta hoy.
--   5. Borrado real SOLO super-admin (RLS): hoy un admin puede borrar de
--      verdad clientes y citas, cualquier miembro del personal puede borrar
--      servicios, el dueño puede borrar sus productos y el personal puede
--      borrar memos del CRM. Se parten las políticas «for all» en
--      insert/update (como están) + delete (solo is_super_admin()).
--      OJO: al aplicar esto, los botones de eliminar de los paneles que hoy
--      borran de verdad empezarán a fallar HASTA que se despliegue el cambio
--      de código que los pasa a borrado suave. Aplicar SQL y código en la
--      misma ventana (plan en el documento FASE1).
--   6. Precio foto (snapshot) en la cita: appointments.price ya guarda la
--      etiqueta del total al reservar, pero los reportes (priceNumber en
--      booking-engine.js) recalculan con los precios ACTUALES del catálogo.
--      Se añaden price_total (numeric) y service_prices (jsonb: nombre y
--      precio de cada servicio al momento de reservar) y un trigger BEFORE
--      INSERT que los llena en el momento de la reserva. El trigger va
--      envuelto en EXCEPTION: si la foto falla, la reserva entra igual.
--      En UPDATE no se toca la foto (un cambio de precio deliberado del
--      personal cambia la etiqueta y queda en el historial por el trigger
--      de auditoría). NO se rellena historial viejo: service_prices de citas
--      anteriores queda null (no se inventa historial).
--
-- No se toca: notificaciones (ni tablas, ni send-push, ni tokens), ni la
-- lógica de reservas, ni datos existentes.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Columnas de borrado suave en las tablas del negocio
-- -----------------------------------------------------------------------------
alter table public.appointments
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.clients
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.barbers
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.services
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.products
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.memos
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

create index if not exists appointments_deleted_idx
    on public.appointments (deleted_at) where deleted_at is not null;
create index if not exists clients_deleted_idx
    on public.clients (deleted_at) where deleted_at is not null;
create index if not exists barbers_deleted_idx
    on public.barbers (deleted_at) where deleted_at is not null;
create index if not exists services_deleted_idx
    on public.services (deleted_at) where deleted_at is not null;
create index if not exists products_deleted_idx
    on public.products (deleted_at) where deleted_at is not null;
create index if not exists memos_deleted_idx
    on public.memos (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 2. Papelera v2 (ids de texto; appointments se identifica por su código)
-- -----------------------------------------------------------------------------
create or replace function public.trash_table_allowed_v2(p_table text)
returns boolean
language sql immutable as $$
    select p_table in ('appointments', 'clients', 'barbers', 'services',
                       'products', 'memos', 'support_memos', 'sync_queue_log');
$$;

revoke all on function public.trash_table_allowed_v2(text) from public;

-- Llave primaria según la tabla: appointments usa su código; el resto, id.
create or replace function public.trash_pk_column(p_table text)
returns text
language sql immutable as $$
    select case when p_table = 'appointments' then 'code' else 'id' end;
$$;

revoke all on function public.trash_pk_column(text) from public;

-- Mandar a la papelera (v2). Mismo criterio que la v1: personal solamente,
-- motivo obligatorio de 10+ caracteres, y aviso interno al personal cuando
-- quien borra NO es el super admin (inserta en la tabla notifications con
-- audiencia 'staff', igual que la v1 — no se toca ningún código de push).
-- La auditoría la escribe el trigger audit_row_change (sección 4).
create or replace function public.soft_delete_record_v2(
    p_table text, p_id text, p_reason text
)
returns text
language plpgsql security definer set search_path = public as $$
declare
    v_reason text := btrim(coalesce(p_reason, ''));
    v_email text;
    v_role text;
    v_pk text := public.trash_pk_column(p_table);
    v_before jsonb;
    v_id text;
begin
    perform public.trash_require_staff();
    if not public.trash_table_allowed_v2(p_table) then
        raise exception 'Esa tabla no admite borrado suave (%).', p_table;
    end if;
    if char_length(v_reason) < 10 then
        raise exception 'El motivo es obligatorio y debe tener al menos 10 caracteres.';
    end if;

    v_email := public.trash_actor_email();
    v_role := public.trash_actor_role();

    execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p_table, v_pk)
        using p_id into v_before;
    if v_before is null then
        raise exception 'Ese registro no existe.';
    end if;
    if (v_before ->> 'deleted_at') is not null then
        raise exception 'Ese registro ya está en la papelera.';
    end if;

    execute format(
        'update public.%I set deleted_at = now(), deleted_by = $1, '
        || 'deleted_role = $2, deleted_reason = $3 '
        || 'where %I = $4 and deleted_at is null returning %I', p_table, v_pk, v_pk)
        using v_email, v_role, v_reason, p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo enviar el registro a la papelera.';
    end if;

    if not public.is_super_admin() then
        begin
            insert into public.notifications (id, audience, barber_id, type, title, body)
            values (
                'nt-' || gen_random_uuid()::text,
                'staff',
                null,
                'papelera',
                'Registro enviado a la papelera',
                coalesce(nullif(v_email, ''), 'Un miembro del personal')
                    || ' (' || coalesce(nullif(v_role, ''), 'personal') || ')'
                    || ' envió un registro de ' || p_table
                    || ' a la papelera. Motivo: ' || v_reason
            );
        exception when others then
            null;
        end;
    end if;

    return v_id;
end;
$$;

revoke all on function public.soft_delete_record_v2(text, text, text) from public;
grant execute on function public.soft_delete_record_v2(text, text, text) to authenticated;

-- Restaurar (v2). Chequeo de conflicto: appointments tiene la restricción
-- appointments_no_overlap; si al restaurar la cita choca con una viva, el
-- propio UPDATE lo rechaza con error 23P01 y el super admin resuelve a mano.
create or replace function public.restore_record_v2(p_table text, p_id text)
returns text
language plpgsql security definer set search_path = public as $$
declare
    v_pk text := public.trash_pk_column(p_table);
    v_before jsonb;
    v_id text;
begin
    perform public.trash_require_staff();
    if not public.trash_table_allowed_v2(p_table) then
        raise exception 'Esa tabla no admite papelera (%).', p_table;
    end if;

    execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p_table, v_pk)
        using p_id into v_before;
    if v_before is null then
        raise exception 'Ese registro no existe.';
    end if;
    if (v_before ->> 'deleted_at') is null then
        raise exception 'Ese registro no está en la papelera.';
    end if;

    execute format(
        'update public.%I set deleted_at = null, deleted_by = null, '
        || 'deleted_role = null, deleted_reason = null '
        || 'where %I = $1 and deleted_at is not null returning %I', p_table, v_pk, v_pk)
        using p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo restaurar el registro.';
    end if;

    return v_id;
end;
$$;

revoke all on function public.restore_record_v2(text, text) from public;
grant execute on function public.restore_record_v2(text, text) to authenticated;

-- Eliminar para siempre (v2): SOLO super admin, palabra ELIMINAR, y el
-- registro tiene que estar antes en la papelera. Igual que la v1.
create or replace function public.purge_record_v2(
    p_table text, p_id text, p_confirm text
)
returns text
language plpgsql security definer set search_path = public as $$
declare
    v_pk text := public.trash_pk_column(p_table);
    v_before jsonb;
    v_id text;
begin
    if not public.is_super_admin() then
        raise exception 'Solo el super administrador puede eliminar para siempre.';
    end if;
    if coalesce(p_confirm, '') <> 'ELIMINAR' then
        raise exception 'Para eliminar para siempre hay que escribir ELIMINAR.';
    end if;
    if not public.trash_table_allowed_v2(p_table) then
        raise exception 'Esa tabla no admite papelera (%).', p_table;
    end if;

    execute format('select to_jsonb(t) from public.%I t where t.%I = $1', p_table, v_pk)
        using p_id into v_before;
    if v_before is null then
        raise exception 'Ese registro no existe.';
    end if;
    if (v_before ->> 'deleted_at') is null then
        raise exception 'Primero hay que enviar el registro a la papelera.';
    end if;

    execute format(
        'delete from public.%I where %I = $1 and deleted_at is not null returning %I',
        p_table, v_pk, v_pk)
        using p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo eliminar el registro.';
    end if;

    return v_id;
end;
$$;

revoke all on function public.purge_record_v2(text, text, text) from public;
grant execute on function public.purge_record_v2(text, text, text) to authenticated;

-- Contenido de la Papelera (v2): las 8 tablas, id como texto.
create or replace function public.list_trash_v2()
returns table (
    tabla text,
    id text,
    titulo text,
    deleted_at timestamptz,
    deleted_by text,
    deleted_role text,
    deleted_reason text,
    created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
    perform public.trash_require_staff();
    return query
        select 'appointments'::text,
               a.code,
               coalesce(nullif(btrim(a.client_name), ''), '(sin nombre)')
                   || ' — ' || coalesce(a.service, '')
                   || case when a.date_time is not null
                           then ' — ' || to_char(a.date_time at time zone 'America/Puerto_Rico',
                                                  'DD/MM/YYYY hh12:MI AM')
                           else '' end,
               a.deleted_at, a.deleted_by, a.deleted_role, a.deleted_reason,
               a.created_at
        from public.appointments a
        where a.deleted_at is not null
        union all
        select 'clients'::text,
               c.id,
               coalesce(nullif(btrim(c.name), ''), '(sin nombre)')
                   || case when coalesce(c.phone, '') <> '' then ' — ' || c.phone else '' end,
               c.deleted_at, c.deleted_by, c.deleted_role, c.deleted_reason,
               c.registered_at
        from public.clients c
        where c.deleted_at is not null
        union all
        select 'barbers'::text,
               b.id,
               coalesce(nullif(btrim(b.name), ''), '(sin nombre)'),
               b.deleted_at, b.deleted_by, b.deleted_role, b.deleted_reason,
               b.updated_at
        from public.barbers b
        where b.deleted_at is not null
        union all
        select 'services'::text,
               s.id,
               coalesce(nullif(btrim(s.name), ''), '(sin nombre)'),
               s.deleted_at, s.deleted_by, s.deleted_role, s.deleted_reason,
               null::timestamptz
        from public.services s
        where s.deleted_at is not null
        union all
        select 'products'::text,
               p.id,
               coalesce(nullif(btrim(p.name), ''), '(sin nombre)'),
               p.deleted_at, p.deleted_by, p.deleted_role, p.deleted_reason,
               null::timestamptz
        from public.products p
        where p.deleted_at is not null
        union all
        select 'memos'::text,
               m.id,
               left(coalesce(nullif(btrim(m.data ->> 'text'), ''),
                             nullif(btrim(m.data ->> 'tipo'), ''),
                             'Memo de cliente'), 80),
               m.deleted_at, m.deleted_by, m.deleted_role, m.deleted_reason,
               m.created_at
        from public.memos m
        where m.deleted_at is not null
        union all
        select 'support_memos'::text,
               m.id::text,
               coalesce(nullif(btrim(m.titulo), ''), '(sin título)')
                   || case when coalesce(m.destinatario_nombre, '') <> ''
                           then ' — para ' || m.destinatario_nombre else '' end,
               m.deleted_at, m.deleted_by, m.deleted_role, m.deleted_reason,
               m.created_at
        from public.support_memos m
        where m.deleted_at is not null
        union all
        select 'sync_queue_log'::text,
               s.id::text,
               coalesce(nullif(btrim(s.tipo), ''), 'Registro')
                   || ' · ' || coalesce(s.tabla, '')
                   || ' · ' || coalesce(s.resultado, ''),
               s.deleted_at, s.deleted_by, s.deleted_role, s.deleted_reason,
               s.created_at
        from public.sync_queue_log s
        where s.deleted_at is not null
        order by deleted_at desc;
end;
$$;

revoke all on function public.list_trash_v2() from public;
grant execute on function public.list_trash_v2() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Esconder lo borrado de la vista pública y de las reservas
-- -----------------------------------------------------------------------------
create or replace view public.barbers_public as
select
    id,
    name,
    alias,
    specialty,
    bio,
    avatar_url,
    active,
    years_experience,
    vip_clients,
    schedule,
    socials,
    certifications,
    before_after,
    gallery,
    updated_at
from public.barbers
where deleted_at is null;
comment on view public.barbers_public is 'Barberos para la página pública: sin correo, sin teléfono personal, sin la marca de admin y sin barberos en la papelera.';
grant select on public.barbers_public to anon, authenticated;

drop policy if exists services_read on public.services;
create policy services_read on public.services
    for select using (deleted_at is null or public.is_staff());

drop policy if exists products_read on public.products;
create policy products_read on public.products
    for select using (deleted_at is null or public.is_staff());

-- La ocupación pública ignora citas en la papelera (misma definición de la
-- migración 20261210030000 + la condición deleted_at is null).
create or replace function public.booking_busy_slots()
returns table (barber_id text, date_time timestamptz, duration int, own_code text)
language sql stable security definer set search_path = public as $$
    select a.barber_id, a.date_time, a.duration,
        case when public.is_admin() or a.barber_id = public.my_barber_id() then a.code else null end
    from public.appointments a
    where a.status in ('PENDIENTE', 'APROBADA')
      and a.deleted_at is null
      and a.date_time >= now() - interval '1 day'
      and a.date_time <= now() + interval '366 days';
$$;

-- La restricción anti-doble-reserva se recrea IDÉNTICA + deleted_at is null:
-- una cita en la papelera deja de bloquear su hora.
alter table public.appointments drop constraint if exists appointments_no_overlap;
alter table public.appointments add constraint appointments_no_overlap
    exclude using gist (barber_id with =, tstzrange(date_time, end_time, '[)') with &&)
    where (status in ('PENDIENTE', 'APROBADA') and date_time is not null and deleted_at is null);

-- -----------------------------------------------------------------------------
-- 4. Historial automático en audit_log (tabla y log_audit() YA existen)
-- -----------------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
    v_action text;
    v_before jsonb;
    v_after jsonb;
    v_target text;
begin
    -- El id se saca del jsonb (appointments no tiene columna id: su llave
    -- es el código; acceder a new.id en un record sin ese campo daría error).
    if tg_op = 'INSERT' then
        v_action := 'crear';
        v_before := null;
        v_after := to_jsonb(new);
        v_target := coalesce(v_after ->> 'id', v_after ->> 'code');
    elsif tg_op = 'DELETE' then
        v_action := 'borrar';
        v_before := to_jsonb(old);
        v_after := null;
        v_target := coalesce(v_before ->> 'id', v_before ->> 'code');
    else -- UPDATE
        v_before := to_jsonb(old);
        v_after := to_jsonb(new);
        v_target := coalesce(v_after ->> 'id', v_after ->> 'code');
        if old.deleted_at is null and new.deleted_at is not null then
            v_action := 'borrar';
        elsif old.deleted_at is not null and new.deleted_at is null then
            v_action := 'restaurar';
        else
            v_action := 'editar';
        end if;
    end if;

    -- Fuera las fotos en base64: el historial guarda datos, no imágenes.
    if v_before is not null then
        v_before := v_before - 'reference_photo' - 'drink_id_url';
    end if;
    if v_after is not null then
        v_after := v_after - 'reference_photo' - 'drink_id_url';
    end if;

    begin
        perform public.log_audit(v_action, tg_table_name, v_target, v_before, v_after);
    exception when others then
        -- El historial nunca tumba la operación (reservas incluidas).
        raise warning 'audit_row_change: no se pudo registrar % en %: %',
            v_action, tg_table_name, sqlerrm;
    end;

    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

revoke all on function public.audit_row_change() from public;

drop trigger if exists audit_appointments_change on public.appointments;
create trigger audit_appointments_change
    after insert or update or delete on public.appointments
    for each row execute function public.audit_row_change();

drop trigger if exists audit_clients_change on public.clients;
create trigger audit_clients_change
    after insert or update or delete on public.clients
    for each row execute function public.audit_row_change();

drop trigger if exists audit_barbers_change on public.barbers;
create trigger audit_barbers_change
    after insert or update or delete on public.barbers
    for each row execute function public.audit_row_change();

drop trigger if exists audit_services_change on public.services;
create trigger audit_services_change
    after insert or update or delete on public.services
    for each row execute function public.audit_row_change();

drop trigger if exists audit_products_change on public.products;
create trigger audit_products_change
    after insert or update or delete on public.products
    for each row execute function public.audit_row_change();

drop trigger if exists audit_memos_change on public.memos;
create trigger audit_memos_change
    after insert or update or delete on public.memos
    for each row execute function public.audit_row_change();

-- -----------------------------------------------------------------------------
-- 5. Borrado real SOLO super-admin (partir las políticas «for all»)
-- -----------------------------------------------------------------------------
drop policy if exists appointments_admin_delete on public.appointments;
create policy appointments_super_admin_delete on public.appointments
    for delete using (public.is_super_admin());

drop policy if exists clients_admin_delete on public.clients;
create policy clients_super_admin_delete on public.clients
    for delete using (public.is_super_admin());

drop policy if exists barbers_admin_write on public.barbers;
create policy barbers_admin_insert on public.barbers
    for insert with check (public.is_admin());
create policy barbers_admin_update on public.barbers
    for update using (public.is_admin()) with check (public.is_admin());
create policy barbers_admin_delete on public.barbers
    for delete using (public.is_super_admin());

drop policy if exists services_staff_write on public.services;
create policy services_staff_insert on public.services
    for insert with check (public.is_staff());
create policy services_staff_update on public.services
    for update using (public.is_staff()) with check (public.is_staff());
create policy services_super_admin_delete on public.services
    for delete using (public.is_super_admin());

drop policy if exists products_owner_write on public.products;
create policy products_owner_insert on public.products
    for insert with check (public.is_admin() or barber_id = public.my_barber_id());
create policy products_owner_update on public.products
    for update using (public.is_admin() or barber_id = public.my_barber_id())
    with check (public.is_admin() or barber_id = public.my_barber_id());
create policy products_super_admin_delete on public.products
    for delete using (public.is_super_admin());

drop policy if exists memos_staff on public.memos;
create policy memos_staff_read on public.memos
    for select using (public.is_staff());
create policy memos_staff_insert on public.memos
    for insert with check (public.is_staff());
create policy memos_staff_update on public.memos
    for update using (public.is_staff()) with check (public.is_staff());
create policy memos_super_admin_delete on public.memos
    for delete using (public.is_super_admin());

-- -----------------------------------------------------------------------------
-- 6. Precio foto (snapshot) dentro de cada cita
-- -----------------------------------------------------------------------------
alter table public.appointments
    add column if not exists price_total numeric,
    add column if not exists service_prices jsonb;

comment on column public.appointments.price_total is
    'Total cobrado al reservar (servicios + bebida), foto del momento de la reserva. Lo llena el trigger appointments_price_snapshot. Los reportes deben leer esto y no los precios actuales del catálogo.';
comment on column public.appointments.service_prices is
    'Foto de los servicios al reservar: [{name, price}] con el precio del catálogo en ese momento. Null en citas anteriores a esta migración (no se inventa historial).';

create or replace function public.snapshot_appointment_price()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
    v_items jsonb := '[]'::jsonb;
    v_name text;
    v_price text;
    v_num numeric;
    v_total numeric := 0;
    v_ok boolean := true;
    v_drink_raw text;
begin
    if new.price_total is not null or new.service_prices is not null then
        return new;
    end if;

    begin
        foreach v_name in array coalesce(new.services, '{}'::text[])
        loop
            select s.price into v_price
            from public.services s
            where s.name = v_name
            limit 1;

            v_items := v_items || jsonb_build_array(
                jsonb_build_object('name', v_name, 'price', v_price));

            v_num := nullif(regexp_replace(coalesce(v_price, ''), '[^0-9.]', '', 'g'), '')::numeric;
            if v_num is null then
                v_ok := false;
            else
                v_total := v_total + v_num;
            end if;
        end loop;

        if coalesce(new.drink, '') <> '' then
            select ss.drink_costs ->> new.drink into v_drink_raw
            from public.shop_settings ss
            where ss.id = 1;
            v_num := nullif(regexp_replace(coalesce(v_drink_raw, ''), '[^0-9.]', '', 'g'), '')::numeric;
            if v_num is not null then
                v_total := v_total + v_num;
            end if;
        end if;

        new.service_prices := v_items;
        if v_ok then
            new.price_total := v_total;
        end if;
    exception when others then
        -- La foto del precio NUNCA bloquea una reserva.
        raise warning 'snapshot_appointment_price: %', sqlerrm;
    end;

    return new;
end;
$$;

revoke all on function public.snapshot_appointment_price() from public;

drop trigger if exists appointments_price_snapshot on public.appointments;
create trigger appointments_price_snapshot
    before insert on public.appointments
    for each row execute function public.snapshot_appointment_price();

-- OPCIONAL (comentado a propósito): rellenar price_total de citas viejas
-- sumando los números de su propia etiqueta price, que SÍ quedó guardada al
-- reservar. service_prices de citas viejas se deja null: no se inventa.
-- update public.appointments a
-- set price_total = (
--     select sum((m)[1]::numeric)
--     from regexp_matches(coalesce(a.price, ''), '(\d+(?:\.\d+)?)', 'g') as m
-- )
-- where a.price_total is null and coalesce(a.price, '') <> '';

commit;
