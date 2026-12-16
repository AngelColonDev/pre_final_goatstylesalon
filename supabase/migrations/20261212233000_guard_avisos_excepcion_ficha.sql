-- =============================================================================
-- v58 — El guard de avisos vuelve a permitir el enlace de la ficha.
--
-- Causa raíz del bug «el cliente aceptado no aparece en Clientes»
-- (confirmada el 2026-12-12 con la cita GS-767571): la auditoría del
-- 2026-11-30 (20261130000000, «Guard estricto otra vez») redefinió
-- guard_notification_update() SOLO con la regla de read_at, y se llevó la
-- excepción estricta que la migración 20261124200000 había creado para
-- register_client_for_appointment(). Desde entonces, TODA llamada anónima
-- a esa RPC moría al actualizar los avisos («Solo puedes marcar tus avisos
-- como leídos») y la transacción entera se revertía: ni ficha, ni enlace.
-- Por eso ninguna reserva en línea creaba su ficha en el servidor.
--
-- Esta versión conserva la regla estricta actual (sin sesión del personal
-- solo se puede tocar read_at) y restaura la excepción con una condición
-- incluso más fuerte que la original: el aviso solo puede ganar el
-- client_id que su PROPIA cita ya tiene, y ningún otro campo puede cambiar
-- (comparación jsonb excluyendo read_at y client_id). Desviar un aviso a
-- otra ficha sigue imposible.
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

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
    if (to_jsonb(new) - 'read_at') is distinct from (to_jsonb(old) - 'read_at') then
        raise exception 'Solo puedes marcar tus avisos como leídos.';
    end if;
    return new;
end;
$$;
