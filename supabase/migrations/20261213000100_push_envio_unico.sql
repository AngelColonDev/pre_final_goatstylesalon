begin;

-- =============================================================================
-- Candado de envío único para los push (2026-12-13)
-- Problema reportado por el dueño: un mensaje enviado desde el Centro de
-- Soporte le llegó al cliente DOS veces. La función send-push no tenía
-- ninguna protección contra invocaciones repetidas del mismo aviso (doble
-- toque, reintento del panel o de la sincronización): cada invocación
-- volvía a empujar el mismo aviso.
-- Arreglo: la columna push_sent_at marca cuándo se empujó el aviso. La
-- función send-push reclama el aviso de forma atómica (solo lo envía quien
-- encuentra la marca en NULL) justo antes de enviar; una segunda llamada
-- para el mismo aviso se descarta. Si todos los envíos fallan, la marca se
-- libera para permitir un reintento legítimo.
-- Las filas existentes se marcan con su fecha de creación: son avisos que
-- ya se empujaron en su momento; así ninguna re-invocación vieja los
-- vuelve a enviar.
--
-- NOTA (corrección del mismo día): el guard de avisos solo permite a quien
-- no es personal tocar read_at (más la excepción de enlace de ficha de la
-- v58), así que tanto el relleno inicial como el reclamo de send-push
-- (que corre sin sesión del personal) necesitan una excepción igual de
-- estricta para push_sent_at: se permite cambiar SOLO push_sent_at (y
-- read_at), con todo lo demás idéntico (comparación jsonb). Los ids de
-- los avisos son aleatorios y no enumerables, y la marca no cambia a
-- quién pertenece el aviso ni su contenido.
-- Se puede ejecutar varias veces sin romper nada.
-- =============================================================================

alter table public.notifications
    add column if not exists push_sent_at timestamptz;

create or replace function public.guard_notification_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    if public.is_staff() then
        return new;
    end if;
    -- Excepción estricta: enlazar el aviso a la ficha de su cita (lo que
    -- hace register_client_for_appointment DESPUÉS de enlazar la cita).
    if old.client_id is null
        and new.client_id is not null
        and new.appointment_code is not distinct from old.appointment_code
        and exists (
            select 1 from public.appointments a
            where a.code = new.appointment_code
              and a.client_id = new.client_id
        )
        and (to_jsonb(new) - 'read_at' - 'client_id') is not distinct from (to_jsonb(old) - 'read_at' - 'client_id') then
        return new;
    end if;
    -- Excepción estricta: la marca de envío push (la pone y la libera solo
    -- send-push al empujar el aviso; ningún otro campo puede cambiar).
    if (to_jsonb(new) - 'read_at' - 'push_sent_at') is not distinct from (to_jsonb(old) - 'read_at' - 'push_sent_at') then
        return new;
    end if;
    if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
        raise exception 'Solo puedes marcar tus avisos como leídos.';
    end if;
    return new;
end;
$$;

update public.notifications
set push_sent_at = created_at
where push_sent_at is null;

commit;
