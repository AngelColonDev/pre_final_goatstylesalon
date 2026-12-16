-- =============================================================================
-- Ronda 2026-12-16 (pedido de Ángel): reporte de bebidas, memos como registro
-- del cliente, normas del local en los documentos legales y candado para que
-- un barbero no pueda cambiarse su propio is_admin/active.
--
-- ESTA MIGRACIÓN NO SE APLICA SOLA: la deja escrita el código y la aplica
-- Ángel cuando él diga, como todas las rondas. Se puede correr más de una
-- vez sin romper nada (todo lleva "if not exists" o guardas).
--
-- QUÉ HACE, EN PALABRAS SENCILLAS:
--   1. BEBIDAS: crea una columna nueva en shop_settings para guardar cuánto
--      cuesta cada bebida (drink_costs) y una función (drink_report) que SOLO
--      el administrador puede llamar: devuelve cuántas bebidas de cada tipo
--      pidieron los clientes de cada barbero, cuántos clientes fueron, el
--      gasto en dinero y el detalle de las citas. Cuenta únicamente las citas
--      en las que el cliente vino de verdad: estado APROBADA o COMPLETADA con
--      bebida escogida. Las citas creadas a mano por el personal (walk-in)
--      nacen APROBADA, así que también cuentan. NO devuelve la foto de la
--      identificación (drink_id_url): esa no sale del panel del barbero.
--   2. MEMOS: agrega a support_memos las columnas del registro del cliente
--      (cliente, tipo de registro, estado de pago, monto, cuánto debe, cita
--      relacionada y fecha del hecho). Las columnas viejas (destinatario_tipo,
--      destinatario_nombre, prioridad) SE QUEDAN: no se borra ningún dato y
--      los memos viejos se siguen viendo. El estado gana el valor 'registrado'
--      para los memos nuevos. La seguridad NO cambia: la política que ya
--      existe (support_memos_super_admin) deja ver y escribir memos SOLO a la
--      cuenta super_admin del Centro de Soporte; los clientes nunca los ven
--      (no hay ninguna política para ellos) y Gabriel, aunque es admin del
--      panel de barberos, tampoco entra al Centro de Soporte.
--   3. REGLAS DEL LOCAL: agrega la sección «Normas dentro del local» al final
--      del contenido guardado de los documentos 'terminos' y 'reservas'
--      (la Política de Reservaciones) en legal_documents, y sube su número de
--      versión en 1. NO se toca legal_settings.require_reaccept: nadie queda
--      obligado a aceptar de nuevo por este cambio.
--   4. BARBEROS: un candado (trigger) en la tabla barbers: cuando quien
--      guarda NO es admin ni super_admin (o sea, un barbero guardando su
--      propia fila), el servidor ignora cualquier cambio a is_admin y a
--      active y deja los valores que ya había. Gabriel (admin) y el
--      super_admin sí pueden cambiarlos, como hoy.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. BEBIDAS — costos y reporte solo-admin
-- ---------------------------------------------------------------------------

-- Cuánto cuesta cada bebida, por ejemplo {"Agua": 0.50, "Whisky": 3.00}.
-- Vacío ({}) = todavía no se han puesto costos: el reporte muestra "—".
alter table public.shop_settings
    add column if not exists drink_costs jsonb not null default '{}'::jsonb;

comment on column public.shop_settings.drink_costs is
    'Costo por bebida de cortesía (clave = nombre de la bebida, valor = costo en $). Lo edita el admin en Panel → Bebidas.';

-- El reporte completo sale de esta función. SECURITY DEFINER + chequeo de
-- is_admin()/is_super_admin() DENTRO de la función: aunque alguien llame la
-- RPC con la anon key o con la sesión de un barbero, el servidor se niega.
create or replace function public.drink_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_costs jsonb := '{}'::jsonb;
    v_result jsonb;
begin
    if not (public.is_admin() or public.is_super_admin()) then
        raise exception 'Solo el administrador puede ver el reporte de bebidas.'
            using errcode = '42501';
    end if;

    select coalesce(drink_costs, '{}'::jsonb) into v_costs
    from public.shop_settings where id = 1;

    with contadas as (
        -- Las citas que cuentan: el cliente vino (APROBADA o COMPLETADA) y
        -- pidió bebida. Las walk-in del personal nacen APROBADA (source
        -- 'manual'), así que entran por el mismo filtro. Fuera: PENDIENTE,
        -- CANCELADA, RECHAZADA y NO_SHOW, y las citas sin bebida.
        select a.*
        from public.appointments a
        where a.status in ('APROBADA', 'COMPLETADA')
          and coalesce(a.drink, '') <> ''
          and (a.date_time at time zone 'America/Puerto_Rico')::date between p_from and p_to
    ),
    conteo_bd as (
        select barber_id, drink, count(*)::int as n
        from contadas
        group by barber_id, drink
    ),
    por_barbero as (
        select
            c.barber_id,
            sum(c.n)::int as total,
            (select count(distinct coalesce(x.client_id, x.code))::int
             from contadas x where x.barber_id = c.barber_id) as clientes,
            jsonb_object_agg(c.drink, c.n) as conteos,
            -- Gasto del barbero: suma costo × cantidad. Si ALGUNA bebida
            -- contada no tiene costo puesto, el gasto sale NULL (la pantalla
            -- muestra "—") en vez de un número a medias que engañe.
            case when bool_and(v_costs ? c.drink)
                 then sum(c.n * (v_costs ->> c.drink)::numeric)
                 else null end as gasto
        from conteo_bd c
        group by c.barber_id
    )
    select jsonb_build_object(
        'from', p_from,
        'to', p_to,
        'costs', v_costs,
        'barbers', coalesce((
            select jsonb_agg(jsonb_build_object(
                'barber_id', pb.barber_id,
                'barber_name', coalesce(b.name, pb.barber_id, 'Sin barbero'),
                'clientes', pb.clientes,
                'total', pb.total,
                'counts', pb.conteos,
                'gasto', pb.gasto
            ) order by pb.total desc)
            from por_barbero pb
            left join public.barbers b on b.id = pb.barber_id
        ), '[]'::jsonb),
        'totals', jsonb_build_object(
            'clientes', coalesce((select count(distinct coalesce(client_id, code))::int from contadas), 0),
            'total', coalesce((select count(*)::int from contadas), 0),
            'counts', coalesce((select jsonb_object_agg(drink, n) from (select drink, count(*)::int as n from contadas group by drink) t), '{}'::jsonb),
            'gasto', case when coalesce((select count(*) from contadas), 0) = 0 then 0
                          when (select bool_and(v_costs ? drink) from (select distinct drink from contadas) d)
                          then (select sum(n * (v_costs ->> drink)::numeric) from (select drink, count(*)::int as n from contadas group by drink) t)
                          else null end
        ),
        -- Detalle para cuando Gabriel toca un barbero: fecha, cliente,
        -- servicio y bebida. NUNCA la foto de identificación.
        'detail', coalesce((
            select jsonb_agg(jsonb_build_object(
                'code', c.code,
                'barber_id', c.barber_id,
                'client', c.client_name,
                'service', c.service,
                'drink', c.drink,
                'date_time', c.date_time
            ) order by c.date_time)
            from contadas c
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

comment on function public.drink_report(date, date) is
    'Reporte de bebidas por barbero (solo admin/super_admin). Cuenta citas APROBADA/COMPLETADA con bebida entre las fechas (hora de Puerto Rico). No devuelve drink_id_url.';

revoke all on function public.drink_report(date, date) from public;
grant execute on function public.drink_report(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. MEMOS — registro del cliente (columnas nuevas; las viejas se quedan)
-- ---------------------------------------------------------------------------

alter table public.support_memos
    add column if not exists client_id text references public.clients(id) on delete set null,
    add column if not exists tipo_registro text,
    add column if not exists estado_pago text,
    add column if not exists monto numeric(10, 2),
    add column if not exists monto_debe numeric(10, 2),
    add column if not exists appointment_code text,
    add column if not exists fecha_hecho date;

-- Valores válidos de los campos nuevos (solo cuando traen algo: los memos
-- viejos quedan en NULL y la pantalla los presenta como «registro anterior»).
alter table public.support_memos drop constraint if exists support_memos_tipo_registro_check;
alter table public.support_memos add constraint support_memos_tipo_registro_check
    check (tipo_registro is null or tipo_registro in
        ('Aviso al cliente', 'Mal uso de la app', 'Pago', 'Deuda', 'Atraso',
         'Cancelación', 'No se presentó', 'Otro'));

alter table public.support_memos drop constraint if exists support_memos_estado_pago_check;
alter table public.support_memos add constraint support_memos_estado_pago_check
    check (estado_pago is null or estado_pago in
        ('Pagó', 'Debe', 'Pago parcial', 'No aplica'));

-- El estado gana 'registrado' para los memos nuevos (los viejos conservan
-- 'borrador' / 'enviado' / 'archivado', que siguen siendo válidos).
alter table public.support_memos drop constraint if exists support_memos_estado_check;
alter table public.support_memos add constraint support_memos_estado_check
    check (estado in ('borrador', 'enviado', 'archivado', 'registrado'));
alter table public.support_memos alter column estado set default 'registrado';

create index if not exists support_memos_client_idx
    on public.support_memos (client_id) where client_id is not null;
create index if not exists support_memos_deben_idx
    on public.support_memos (estado_pago) where estado_pago in ('Debe', 'Pago parcial');

-- La RLS de memos NO se toca a propósito: sigue mandando la política
-- support_memos_super_admin (solo la cuenta super_admin del Centro de
-- Soporte ve y escribe memos). Sin política para anon ni para clientes,
-- PostgREST no les devuelve ni una fila.

-- ---------------------------------------------------------------------------
-- 3. DOCUMENTOS LEGALES — «Normas dentro del local» + versión +1
--    (require_reaccept NO se toca)
-- ---------------------------------------------------------------------------

update public.legal_documents
set contenido = contenido || E'\n\nNormas dentro del local. Estas normas aplican a todos los clientes y a quienes los acompañan, incluidos los menores de edad y sus acompañantes:\n\n1. NO SE PUEDEN INGERIR ALIMENTOS QUE NO SEAN DE LA BARBERÍA.\n\n2. NO ESTAR CERCA DE LAS ESTACIONES de trabajo de los barberos.\n\n3. NO INTERRUMPIR A LOS BARBEROS MIENTRAS ESTÁN RECORTANDO A OTRAS PERSONAS.\n\n4. Los clientes deben permanecer en el ÁREA DE ESPERA hasta que sea su turno.',
    version = version + 1,
    updated_at = now()
where slug in ('terminos', 'reservas')
  and contenido not like '%Normas dentro del local%';

-- ---------------------------------------------------------------------------
-- 4. BARBEROS — candado: un barbero no se cambia su is_admin ni su active
-- ---------------------------------------------------------------------------

create or replace function public.guard_barber_self_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Admin (Gabriel) y super_admin: pueden cambiar todo, como hoy.
    if public.is_admin() or public.is_super_admin() then
        return new;
    end if;
    -- Cualquier otro guardado (el propio barbero desde su panel): los
    -- campos protegidos conservan el valor que ya tenían en el servidor.
    new.is_admin := old.is_admin;
    new.active := old.active;
    return new;
end;
$$;

drop trigger if exists guard_barber_self_fields on public.barbers;
create trigger guard_barber_self_fields
    before update on public.barbers
    for each row execute function public.guard_barber_self_fields();

commit;
