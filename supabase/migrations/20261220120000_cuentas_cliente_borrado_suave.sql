-- =====================================================================
-- ⚠️ NO APLICADA — v78 (2026-12-20), cambio 4 de Ángel: borrado suave
-- de la cuenta del cliente cuando, al reservar, escoge «eliminar mi
-- cuenta actual» porque va a reservar con otro nombre u otro correo.
--
-- APLICAR EN LA MISMA VENTANA QUE LA FASE 1
-- (20261220110000_fase1_centro_soporte.sql), DESPUÉS de ella: usa su
-- función de auditoría audit_row_change() y su Papelera v2.
-- NO aplicar por separado ni antes: el cliente (booking-widget.js /
-- supabase-sync.js deleteMyClientAccount) degrada con elegancia
-- mientras esta migración no exista — devuelve «pendiente» y la cuenta
-- del servidor se conserva intacta.
--
-- Qué hace:
--   1) client_accounts gana deleted_at / deleted_by / deleted_reason
--      (hoy NO tiene borrado suave: solo existen las fichas `clients`
--      en la Papelera v2 de la Fase 1, no las cuentas).
--   2) RPC delete_my_client_account(p_email, p_code): la llama el
--      propio cliente desde la reserva, con prueba de propiedad (el
--      código de una cita de esa cuenta, el mismo modelo de confianza
--      que appointment_status / cancel_my_appointment). Marca
--      deleted_at; NO borra la fila. Queda en audit_log.
--   3) Trigger de auditoría de la Fase 1 sobre client_accounts.
--   4) Al final, como COMENTARIO, los ajustes de lectura que hay que
--      aplicar con la definición viva en la mano (find_client_account_
--      core, register_client_account, my_account_notifications): no se
--      reescriben aquí a ciegas porque la versión viva de
--      find_client_account_core salió de la migración 20261216120400 y
--      devuelve foto/cumpleaños; un reemplazo desde memoria podría
--      perder campos.
-- =====================================================================

begin;

-- 1) Columnas de borrado suave en la cuenta del cliente.
alter table public.client_accounts
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists deleted_reason text;

create index if not exists client_accounts_deleted_idx
    on public.client_accounts (deleted_at)
    where deleted_at is not null;

comment on column public.client_accounts.deleted_at is
    'Borrado suave pedido por el propio cliente al reservar con otros datos (v78). La cuenta queda visible y restaurable en la Papelera del Centro de Soporte.';

-- 2) RPC de borrado suave pedido por el cliente (con prueba).
create or replace function public.delete_my_client_account(p_email text, p_code text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_email text := lower(trim(coalesce(p_email, '')));
    v_account public.client_accounts;
begin
    if v_email = '' or v_email not like '%@%' then
        return jsonb_build_object('ok', false, 'error', 'invalid_email');
    end if;

    select * into v_account
    from public.client_accounts
    where lower(email) = v_email and deleted_at is null
    limit 1;
    if not found then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;

    -- Prueba de propiedad: el código de una cita de ESA cuenta (guardado
    -- en el dispositivo del cliente), como en cancel_my_appointment.
    if p_code is null or not exists (
        select 1 from public.appointments
        where code = upper(trim(p_code))
          and lower(coalesce(client_email, '')) = v_email
    ) then
        return jsonb_build_object('ok', false, 'error', 'proof_required');
    end if;

    update public.client_accounts
    set deleted_at = now(),
        deleted_by = 'cliente',
        deleted_reason = 'El cliente eligió eliminar su cuenta al reservar con otros datos.',
        updated_at = now()
    where id = v_account.id;

    perform public.log_audit('client_account.delete', 'client_accounts', v_account.id, null,
        jsonb_build_object('email', v_email, 'via', 'reserva'));

    return jsonb_build_object('ok', true, 'id', v_account.id);
end;
$$;
revoke all on function public.delete_my_client_account(text, text) from public;
grant execute on function public.delete_my_client_account(text, text) to anon, authenticated;
comment on function public.delete_my_client_account(text, text) is
    'Borrado suave de la propia cuenta (v78): exige el código de una cita de esa cuenta como prueba; marca deleted_at y lo deja en audit_log.';

-- 3) Auditoría automática de la Fase 1 sobre client_accounts
--    (audit_row_change() la crea 20261220110000: por eso el orden).
drop trigger if exists client_accounts_audit on public.client_accounts;
create trigger client_accounts_audit
    after insert or update or delete on public.client_accounts
    for each row execute function public.audit_row_change();

commit;

-- =====================================================================
-- 4) AJUSTES DE LECTURA A APLICAR EN LA SESIÓN CON LA DEFINICIÓN VIVA
--    (no incluidos como SQL ejecutable por lo explicado en la cabecera):
--
--    a) find_client_account_core(text) [definición viva: migración
--       20261216120400, que renombró la original de 20261209000000]:
--       añadir `and deleted_at is null` a su SELECT sobre
--       client_accounts. Con eso, la envoltura find_client_account
--       (text, text) deja de encontrar cuentas eliminadas.
--
--    b) register_client_account(text): en su UPSERT por lower(email),
--       el DO UPDATE debe REVIVIR la cuenta si estaba eliminada:
--       deleted_at = null, deleted_by = null, deleted_reason = null
--       (una reserva nueva con ese correo = la persona volvió; la
--       cuenta «eliminada» era de cara al cliente, no un veto).
--
--    c) my_account_notifications(text, text) y
--       mark_my_account_notifications_read(text, text): resolver la
--       cuenta solo si deleted_at is null (una cuenta eliminada no
--       recibe avisos nuevos ni se marca leída).
--
--    d) PAPELERA v2 (Fase 1): añadir 'client_accounts' a la lista de
--       tablas de list_trash_v2 / restore_record_v2 / purge_record_v2
--       con título = name || ' · ' || email, para que el súper admin la
--       vea y la restaure desde Centro de Soporte → Papelera. Las tres
--       funciones viven en 20261220110000_fase1_centro_soporte.sql; el
--       cambio es añadir la rama de la tabla, sin tocar las demás.
-- =====================================================================
