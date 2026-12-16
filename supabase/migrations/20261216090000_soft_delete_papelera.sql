-- =============================================================================
-- GOAT Style Salon — Centro de Soporte: borrado suave y Papelera (Fase 1)
-- Migración: 20261216090000_soft_delete_papelera.sql
--
-- Regla principal del panel (Ángel, 2026-12-13): NADA se borra de verdad a la
-- primera. Quien borra algo desde un panel lo manda a la Papelera con motivo
-- obligatorio (mínimo 10 caracteres) y queda registrado quién fue, con qué rol,
-- cuándo y por qué. Solo el super administrador puede eliminar para siempre, y
-- solo escribiendo ELIMINAR. El super admin recibe un aviso del personal
-- (notifications, audiencia 'staff') cuando un barbero manda algo a la papelera.
--
-- Inventario de borrados duros actuales del Centro de Soporte (api.remove):
--   · support_memos   — botón «Eliminar» de la sección Memos (borrado de
--                       usuario, con confirmación simple). CUBIERTA.
--   · sync_queue_log  — la sección Diagnóstico inserta una fila de prueba y la
--                       borra enseguida (autolimpieza de la propia prueba, no
--                       es un borrado de usuario). Se le añaden las columnas y
--                       entra en la lista blanca para que el mecanismo quede
--                       uniforme, pero su autolimpieza NO se toca en esta fase.
-- Ninguna otra sección del Centro de Soporte borra registros hoy.
--
-- ADITIVA: solo añade columnas, índices y funciones. No borra ni altera datos
-- ni políticas existentes. Las RPCs son SECURITY DEFINER y reutilizan el
-- mecanismo de roles ya vigente: public.is_staff() (staff_roles) y
-- public.is_super_admin() (profiles role='super_admin' y estado='activo'),
-- con auditoría en public.log_audit() — el mismo patrón de la migración
-- 20261124230000_super_admin.sql.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Columnas de borrado suave en las tablas cubiertas
-- -----------------------------------------------------------------------------
alter table public.support_memos
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

alter table public.sync_queue_log
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_role text,
    add column if not exists deleted_reason text;

create index if not exists support_memos_deleted_idx
    on public.support_memos (deleted_at) where deleted_at is not null;
create index if not exists sync_queue_log_deleted_idx
    on public.sync_queue_log (deleted_at) where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- 2. Utilidades internas: lista blanca, actor y rol
-- -----------------------------------------------------------------------------

-- Lista blanca de tablas cubiertas por la Papelera. Las RPCs validan SIEMPRE
-- contra esta lista antes de interpolar el nombre de la tabla en SQL dinámico:
-- un nombre fuera de la lista se rechaza, nunca se ejecuta.
create or replace function public.trash_table_allowed(p_table text)
returns boolean
language sql immutable as $$
    select p_table in ('support_memos', 'sync_queue_log');
$$;

-- Correo de quien llama (mismo criterio que log_audit: auth.users).
create or replace function public.trash_actor_email()
returns text
language sql stable security definer set search_path = public, auth as $$
    select coalesce(
        (select email from auth.users where id = auth.uid()),
        '');
$$;

-- Rol legible de quien llama: primero el rol de profiles (super_admin,
-- admin, barbero, cliente) y, si no hay perfil, el de staff_roles
-- (is_admin → 'admin'; si no, 'barbero'). '' si no es personal.
create or replace function public.trash_actor_role()
returns text
language sql stable security definer set search_path = public as $$
    select coalesce(
        (select role from public.profiles
          where id = auth.uid() and estado = 'activo'),
        (select case when is_admin then 'admin' else 'barbero' end
           from public.staff_roles where user_id = auth.uid()),
        '');
$$;

-- Guardia común: solo personal (staff_roles) o super administrador.
create or replace function public.trash_require_staff()
returns void
language plpgsql stable security definer set search_path = public as $$
begin
    if not (public.is_staff() or public.is_super_admin()) then
        raise exception 'Solo el personal puede usar la papelera.';
    end if;
end;
$$;

revoke all on function public.trash_table_allowed(text) from public;
revoke all on function public.trash_actor_email() from public;
revoke all on function public.trash_actor_role() from public;
revoke all on function public.trash_require_staff() from public;

-- -----------------------------------------------------------------------------
-- 3. soft_delete_record — mandar un registro a la Papelera
--    Exige motivo de 10+ caracteres. Registra deleted_at/by/role/reason,
--    escribe en audit_log y, si quien borra NO es el super admin, deja un
--    aviso del personal (notifications, audiencia 'staff', sin barbero
--    concreto: lo ve todo el personal con acceso, incluido el super admin
--    en su panel) para que el super admin se entere. El aviso va en su propio
--    bloque BEGIN/EXCEPTION: si el aviso falla, el borrado suave NO se cae.
-- -----------------------------------------------------------------------------
create or replace function public.soft_delete_record(
    p_table text, p_id uuid, p_reason text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_reason text := btrim(coalesce(p_reason, ''));
    v_email text;
    v_role text;
    v_before jsonb;
    v_id uuid;
begin
    perform public.trash_require_staff();
    if not public.trash_table_allowed(p_table) then
        raise exception 'Esa tabla no admite borrado suave (%).', p_table;
    end if;
    if char_length(v_reason) < 10 then
        raise exception 'El motivo es obligatorio y debe tener al menos 10 caracteres.';
    end if;

    v_email := public.trash_actor_email();
    v_role := public.trash_actor_role();

    execute format('select to_jsonb(t) from public.%I t where t.id = $1', p_table)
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
        || 'where id = $4 and deleted_at is null returning id', p_table)
        using v_email, v_role, v_reason, p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo enviar el registro a la papelera.';
    end if;

    perform public.log_audit('trash.soft_delete', p_table, p_id::text, v_before,
        jsonb_build_object('deleted_by', v_email, 'deleted_role', v_role,
            'deleted_reason', v_reason));

    -- Aviso al super admin cuando borra un barbero (no el propio super admin).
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
            -- El aviso nunca bloquea el borrado suave.
            null;
        end;
    end if;

    return v_id;
end;
$$;

revoke all on function public.soft_delete_record(text, uuid, text) from public;
grant execute on function public.soft_delete_record(text, uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. list_trash — contenido de la Papelera (personal; el purgado es aparte)
--    Devuelve una fila por registro borrado suavemente en las tablas
--    cubiertas, con una etiqueta legible de qué es, quién lo borró, cuándo
--    y por qué. Las etiquetas se construyen con consultas explícitas por
--    tabla (sin SQL dinámico): al añadir una tabla a la lista blanca hay
--    que añadir aquí su SELECT.
-- -----------------------------------------------------------------------------
create or replace function public.list_trash()
returns table (
    tabla text,
    id uuid,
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
        select 'support_memos'::text,
               m.id,
               coalesce(nullif(btrim(m.titulo), ''), '(sin título)')
                   || case when coalesce(m.destinatario_nombre, '') <> ''
                           then ' — para ' || m.destinatario_nombre else '' end,
               m.deleted_at, m.deleted_by, m.deleted_role, m.deleted_reason,
               m.created_at
        from public.support_memos m
        where m.deleted_at is not null
        union all
        select 'sync_queue_log'::text,
               s.id,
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

revoke all on function public.list_trash() from public;
grant execute on function public.list_trash() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. restore_record — sacar un registro de la Papelera
--    Limpia los campos deleted_*. Chequeo de conflicto: ninguna de las dos
--    tablas cubiertas tiene una llave natural única aparte de su id
--    (uuid sustituto) — support_memos.titulo NO es único y sync_queue_log
--    no declara ninguna — así que no puede nacer un duplicado al restaurar
--    y el chequeo se limita a verificar que el registro existe y SÍ está en
--    la papelera. Si en el futuro entra en la lista blanca una tabla con
--    llave natural única, añadir aquí su chequeo ANTES del update: contar
--    filas vivas (deleted_at is null) con la misma llave y rechazar si hay
--    alguna, para que el super admin resuelva el choque a mano.
-- -----------------------------------------------------------------------------
create or replace function public.restore_record(p_table text, p_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_before jsonb;
    v_id uuid;
begin
    perform public.trash_require_staff();
    if not public.trash_table_allowed(p_table) then
        raise exception 'Esa tabla no admite papelera (%).', p_table;
    end if;

    execute format('select to_jsonb(t) from public.%I t where t.id = $1', p_table)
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
        || 'where id = $1 and deleted_at is not null returning id', p_table)
        using p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo restaurar el registro.';
    end if;

    perform public.log_audit('trash.restore', p_table, p_id::text, v_before, null);
    return v_id;
end;
$$;

revoke all on function public.restore_record(text, uuid) from public;
grant execute on function public.restore_record(text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. purge_record — eliminar para siempre (SOLO super administrador)
--    Exige la palabra exacta ELIMINAR y que el registro ya esté en la
--    papelera (nadie purga algo vivo saltándose la papelera). Nota: purgar
--    un memo arrastra sus lecturas (memo_reads es ON DELETE CASCADE), que es
--    lo esperado al eliminar para siempre.
-- -----------------------------------------------------------------------------
create or replace function public.purge_record(
    p_table text, p_id uuid, p_confirm text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_before jsonb;
    v_id uuid;
begin
    if not public.is_super_admin() then
        raise exception 'Solo el super administrador puede eliminar para siempre.';
    end if;
    if coalesce(p_confirm, '') <> 'ELIMINAR' then
        raise exception 'Para eliminar para siempre hay que escribir ELIMINAR.';
    end if;
    if not public.trash_table_allowed(p_table) then
        raise exception 'Esa tabla no admite papelera (%).', p_table;
    end if;

    execute format('select to_jsonb(t) from public.%I t where t.id = $1', p_table)
        using p_id into v_before;
    if v_before is null then
        raise exception 'Ese registro no existe.';
    end if;
    if (v_before ->> 'deleted_at') is null then
        raise exception 'Primero hay que enviar el registro a la papelera.';
    end if;

    execute format(
        'delete from public.%I where id = $1 and deleted_at is not null returning id',
        p_table)
        using p_id
        into v_id;
    if v_id is null then
        raise exception 'No se pudo eliminar el registro.';
    end if;

    perform public.log_audit('trash.purge', p_table, p_id::text, v_before, null);
    return v_id;
end;
$$;

revoke all on function public.purge_record(text, uuid, text) from public;
grant execute on function public.purge_record(text, uuid, text) to authenticated;

commit;
