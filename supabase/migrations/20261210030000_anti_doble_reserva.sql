begin;

-- =============================================================================
-- Anti-doble-reserva GARANTIZADO en la cadena de migraciones (2026-12-10,
-- orden del dueño: «es súper importante»).
--
-- Auditoría de la ronda v52: la restricción appointments_no_overlap, la
-- columna end_time, su trigger y la RPC booking_busy_slots existían SOLO en
-- supabase/schema.sql (el esquema que se pega una vez al crear el proyecto),
-- pero en NINGUNA migración. Si el proyecto se reconstruyera solo con las
-- migraciones, dos clientes podrían reservar a la vez con el mismo barbero.
-- Esta migración deja todo eso dentro de la cadena, de forma idempotente:
-- se puede ejecutar sobre una base que ya lo tenga (no cambia nada) o sobre
-- una que no lo tenga (lo crea).
--
-- Qué garantiza, junto al motor de la app:
-- 1) appointments_no_overlap: EXCLUDE por barbero y rango [date_time, end_time)
--    solo para citas PENDIENTE/APROBADA. Dos reservas simultáneas del mismo
--    barbero que se crucen —aunque lleguen de dos teléfonos a la vez— no
--    pueden coexistir: la segunda la rechaza PostgreSQL (error 23P01) y la
--    app la traduce a «Esa hora ya fue ocupada. Escoge otra hora, por favor.».
--    Otro barbero a la misma hora NO se ve afectado (la igualdad es por
--    barber_id). La DURACIÓN cuenta: end_time = date_time + duration, así un
--    servicio de 2 horas a las 8 bloquea de 8 a 10.
-- 2) end_time lo mantiene el trigger appointments_end_time en cada INSERT o
--    UPDATE (también cuando el barbero crea la cita desde su panel o cuando
--    una cita se transfiere a otro barbero: la restricción actúa igual).
-- 3) Al cancelarse (o rechazarse/completarse) una cita, su fila sale del
--    WHERE parcial de la restricción: la hora vuelve a estar libre al instante.
-- 4) booking_busy_slots(): la ocupación pública (barbero, fecha/hora y
--    duración, sin identidad ni datos del cliente) con la que el selector de
--    horas de la reserva deja de OFRECER las horas ocupadas o que solapan.
--
-- Si existieran citas activas viejas ya solapadas entre sí, la creación de la
-- restricción fallaría: en ese caso esta migración NO se detiene ni borra
-- nada — deja un NOTICE avisándolo y aplica todo lo demás; hay que resolver
-- el solape a mano y volver a ejecutarla.
-- =============================================================================

create extension if not exists btree_gist;

-- Duración de la cita en minutos (la usa end_time para el rango bloqueado).
alter table public.appointments add column if not exists duration int not null default 40 check (duration > 0 and duration <= 1440);

-- Fin de la cita = inicio + duración. Se rellena para las filas existentes.
alter table public.appointments add column if not exists end_time timestamptz;
update public.appointments set end_time = date_time + make_interval(mins => duration)
where end_time is null and date_time is not null;

create or replace function public.set_appointment_end() returns trigger
language plpgsql set search_path = public as $$
begin
    new.end_time := new.date_time + make_interval(mins => new.duration);
    return new;
end;
$$;
drop trigger if exists appointments_end_time on public.appointments;
create trigger appointments_end_time before insert or update on public.appointments
for each row execute function public.set_appointment_end();

-- La restricción opera también entre dos reservas simultáneas de distintos
-- teléfonos. Si hay citas antiguas solapadas, se avisa y no se elimina ninguna.
do $$ begin
    if not exists (select 1 from pg_constraint where conname = 'appointments_no_overlap' and conrelid = 'public.appointments'::regclass) then
        begin
            alter table public.appointments add constraint appointments_no_overlap
            exclude using gist (barber_id with =, tstzrange(date_time, end_time, '[)') with &&)
            where (status in ('PENDIENTE', 'APROBADA') and date_time is not null);
        exception when others then
            raise notice 'appointments_no_overlap NO se pudo crear (%). Hay citas activas solapadas: resuélvelas y vuelve a ejecutar esta migración.', sqlerrm;
        end;
    end if;
end $$;

-- Ocupación pública limitada: nunca devuelve identidad ni código de las citas
-- de otros (solo el personal ve el código de las suyas).
create or replace function public.booking_busy_slots()
returns table (barber_id text, date_time timestamptz, duration int, own_code text)
language sql stable security definer set search_path = public as $$
    select a.barber_id, a.date_time, a.duration,
        case when public.is_admin() or a.barber_id = public.my_barber_id() then a.code else null end
    from public.appointments a
    where a.status in ('PENDIENTE', 'APROBADA')
      and a.date_time >= now() - interval '1 day'
      and a.date_time <= now() + interval '366 days';
$$;
comment on function public.booking_busy_slots() is 'Ocupación para el selector de horas de la reserva: barbero, fecha/hora y duración de las citas PENDIENTE/APROBADA, sin datos del cliente. El código solo lo ve el personal dueño de la cita.';
revoke all on function public.booking_busy_slots() from public;
grant execute on function public.booking_busy_slots() to anon, authenticated;

commit;
