-- =============================================================================
-- Seguridad (2026-12-16) — notifications: un visitante ya NO puede crear
-- avisos con el texto que quiera.
--
-- Problema (auditoría BLOQUE B, A-2): la política notifications_client_insert
-- dejaba a cualquiera con la anon key (pública) insertar un aviso de cliente
-- con título y cuerpo arbitrarios para cualquier código de cita. Ese aviso
-- sale en la campana del cliente y, disparando send-push, llegaba como push
-- real con texto del atacante («tu cita cambió, llama a este número…»).
--
-- Por qué no basta con borrar la política: la app pública SÍ crea avisos de
-- cliente desde el navegador del visitante, por el sync, y esos tienen que
-- seguir entrando:
--   * el aviso de su propia reserva («Cita recibida» / «Cita confirmada»),
--   * el recordatorio de 3 horas que crea el barrido local,
--   * los avisos de estado que crea el motor en el navegador del cliente.
-- Lo que cambia es que ahora un guardián (trigger BEFORE INSERT, el mismo
-- patrón que guard_notification_update) comprueba CADA inserción que no sea
-- del personal ni del servidor:
--   1. audiencia obligatoriamente 'client';
--   2. la cita del código debe EXISTIR;
--   3. el tipo debe ser uno de los que la app pública crea (nunca 'manual'
--      ni 'masiva': esos son del compositor del panel, con sesión);
--   4. client_id se fuerza al de la propia cita (o NULL si la cita no tiene
--      ficha): nadie puede dirigir el aviso a la ficha de otra persona;
--   5. barber_id y read_at nacen en NULL y created_at es el del servidor;
--   6. freno de volumen: máximo 20 avisos por cita en 10 minutos.
-- La política además pone topes de tamaño al título y al cuerpo.
-- Las creaciones del servidor (RPCs SECURITY DEFINER como
-- cancel_my_appointment, request_transfer, send_mass_notification, el
-- barrido de send-push) no pasan por el guardián: dentro de ellas
-- current_user es el dueño de la función o la service_role, no 'anon'.
-- Depende de la columna push_sent_at (migración 20261213000100, en vivo
-- desde la v59): el guardián la fuerza a NULL para que un visitante no
-- pueda «pre-marcar» un aviso como ya empujado y silenciarlo.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

begin;

create or replace function public.guard_notification_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
    v_client_id text;
begin
    -- El personal (sesión real) inserta como siempre.
    if public.is_staff() or public.is_super_admin() then
        return new;
    end if;
    -- El servidor (RPCs SECURITY DEFINER y la service_role de send-push)
    -- tampoco pasa por el guardián: sus avisos ya nacen validados dentro de
    -- cada función.
    if current_user not in ('anon', 'authenticated') then
        return new;
    end if;
    if new.audience is distinct from 'client' then
        raise exception 'Los avisos del personal solo los crea el personal o el servidor.';
    end if;
    if new.appointment_code is null then
        raise exception 'Un aviso de cliente necesita el código de su cita.';
    end if;
    if new.type not in (
        'nueva', 'aprobada', 'cancelada', 'reprogramada', 'rechazada',
        'pendiente', 'completada', 'resena', 'fidelidad', 'transferencia',
        'recordatorio-3h', 'recordatorio-24h', 'recordatorio-1h'
    ) then
        raise exception 'Ese tipo de aviso no lo puede crear la app pública.';
    end if;
    select a.client_id into v_client_id
    from public.appointments a
    where a.code = new.appointment_code;
    if not found then
        raise exception 'No encontramos una cita con ese código.';
    end if;
    -- El aviso hereda la ficha de SU cita y nace limpio: sin barbero, sin
    -- leer, sin «ya empujado» y con la hora del servidor.
    new.client_id := v_client_id;
    new.barber_id := null;
    new.read_at := null;
    new.push_sent_at := null;
    new.created_at := now();
    if (select count(*) from public.notifications n
        where n.appointment_code = new.appointment_code
          and n.created_at > now() - interval '10 minutes') >= 20 then
        raise exception 'Demasiados avisos seguidos para esta cita. Espera unos minutos.';
    end if;
    return new;
end;
$$;
comment on function public.guard_notification_insert() is 'Guardián de inserción de avisos: sin sesión del personal, un aviso directo solo puede ser de cliente, de un tipo de la app pública, para una cita que existe, y hereda la ficha de esa cita. Las RPCs SECURITY DEFINER y la service_role no pasan por él.';

drop trigger if exists notifications_insert_guard on public.notifications;
create trigger notifications_insert_guard
    before insert on public.notifications
    for each row execute function public.guard_notification_insert();

-- La política conserva la puerta básica y añade topes de tamaño; el detalle
-- fino lo hace el guardián de arriba.
drop policy if exists notifications_client_insert on public.notifications;
create policy notifications_client_insert on public.notifications
    for insert
    with check (
        audience = 'client'
        and appointment_code is not null
        and char_length(title) <= 140
        and char_length(body) <= 800
    );

commit;
