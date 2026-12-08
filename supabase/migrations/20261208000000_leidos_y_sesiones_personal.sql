begin;

-- =============================================================================
-- Lanzamiento 19 de diciembre de 2026: leídos por barbero y sesiones del
-- personal en la base de datos.
--
-- 1) notification_reads: el estado «leído» de los avisos del personal pasa a
--    guardarse POR BARBERO en el servidor. Hasta ahora el panel lo guardaba en
--    un campo local (readBy) que la sincronización nunca subía (la tabla
--    notifications no tiene esa columna y supabase-sync.js no lo mapea), así
--    que cada descarga (pull) reemplazaba la lista con la del servidor y lo
--    marcado volvía como no leído. La columna read_at de notifications es UNA
--    sola por aviso: no sirve para lectura por destinatario (si un barbero lo
--    marca, quedaría leído para todos). Por eso una tabla por destinatario.
--
-- 2) staff_sessions: cada inicio de sesión del personal queda registrado en
--    la base de datos (qué barbero, desde qué dispositivo/navegador, cuándo
--    entró, última actividad y cuándo salió). La identidad ya no depende de
--    lo que un navegador guarde localmente: la sesión de Supabase Auth se
--    resuelve contra staff_roles (my_barber_id()) y este registro deja la
--    constancia del acceso en el servidor. Las RPC derivan el barbero de
--    auth.uid(): el cliente nunca puede declarar ser otro barbero.
--
-- Se puede ejecutar varias veces sin romper nada.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Leídos por barbero
-- ---------------------------------------------------------------------------
create table if not exists public.notification_reads (
    notification_id text not null references public.notifications(id) on delete cascade,
    barber_id text not null references public.barbers(id) on delete cascade,
    read_at timestamptz not null default now(),
    primary key (notification_id, barber_id)
);
create index if not exists notification_reads_barber_idx on public.notification_reads(barber_id);

alter table public.notification_reads enable row level security;

drop policy if exists notification_reads_select on public.notification_reads;
drop policy if exists notification_reads_insert on public.notification_reads;
drop policy if exists notification_reads_update on public.notification_reads;
drop policy if exists notification_reads_delete on public.notification_reads;

-- Cada barbero solo ve y toca SUS lecturas; el admin, todas.
create policy notification_reads_select on public.notification_reads for select
    using (public.is_admin() or barber_id = public.my_barber_id());
create policy notification_reads_insert on public.notification_reads for insert
    with check (public.is_admin() or barber_id = public.my_barber_id());
create policy notification_reads_update on public.notification_reads for update
    using (public.is_admin() or barber_id = public.my_barber_id())
    with check (public.is_admin() or barber_id = public.my_barber_id());
create policy notification_reads_delete on public.notification_reads for delete
    using (public.is_admin() or barber_id = public.my_barber_id());

-- Marca avisos del personal como leídos PARA EL BARBERO DE LA SESIÓN.
-- Solo acepta avisos que ese barbero puede ver (los suyos o los generales del
-- personal sin barbero); un aviso dirigido a otro barbero no se puede marcar
-- desde esta cuenta. Idempotente: lo ya leído conserva su primera fecha.
create or replace function public.mark_staff_notifications_read(p_ids text[])
returns integer
language plpgsql security definer set search_path = public as $$
declare
    v_barber text := public.my_barber_id();
    v_count integer := 0;
begin
    if v_barber is null then
        return 0;
    end if;
    insert into public.notification_reads (notification_id, barber_id)
    select n.id, v_barber
    from public.notifications n
    where n.audience = 'staff'
      and n.id = any (p_ids)
      and (n.barber_id is null or n.barber_id = v_barber or public.is_admin())
    on conflict (notification_id, barber_id) do nothing;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;
comment on function public.mark_staff_notifications_read(text[]) is 'Marca avisos del personal como leídos solo para el barbero de la sesión (tabla notification_reads). SECURITY DEFINER: la lectura por destinatario no cabe en la columna read_at compartida de notifications.';
revoke all on function public.mark_staff_notifications_read(text[]) from public;
grant execute on function public.mark_staff_notifications_read(text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Sesiones del personal registradas en la base de datos
-- ---------------------------------------------------------------------------
create table if not exists public.staff_sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    barber_id text references public.barbers(id) on delete set null,
    user_agent text not null default '',
    signed_in_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    signed_out_at timestamptz
);
create index if not exists staff_sessions_user_idx on public.staff_sessions(user_id, signed_in_at desc);
create index if not exists staff_sessions_barber_idx on public.staff_sessions(barber_id, signed_in_at desc);

alter table public.staff_sessions enable row level security;

drop policy if exists staff_sessions_select on public.staff_sessions;
-- Sin políticas de escritura: solo escriben las RPC SECURITY DEFINER de abajo.
-- Cada quien ve sus propias sesiones; el admin ve todas (auditoría de accesos).
create policy staff_sessions_select on public.staff_sessions for select
    using (public.is_admin() or user_id = auth.uid());

-- Registra el inicio de sesión del personal. El barbero se deriva de la
-- sesión de Supabase Auth (staff_roles), nunca de un dato que mande el
-- navegador: el cliente solo aporta el user-agent del dispositivo.
create or replace function public.register_staff_session(p_user_agent text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
    v_user uuid := auth.uid();
    v_id uuid;
begin
    if v_user is null or not public.is_staff() then
        return null;
    end if;
    insert into public.staff_sessions (user_id, barber_id, user_agent)
    values (v_user, public.my_barber_id(), left(coalesce(p_user_agent, ''), 400))
    returning id into v_id;
    return v_id;
end;
$$;
comment on function public.register_staff_session(text) is 'Registra en la base de datos el inicio de sesión del personal (barbero derivado de staff_roles por auth.uid(), dispositivo por user-agent). Devuelve el id de la sesión.';
revoke all on function public.register_staff_session(text) from public;
grant execute on function public.register_staff_session(text) to authenticated;

-- Actualiza la última actividad de la sesión propia (la llama la descarga
-- periódica del panel mientras la sesión sigue abierta).
create or replace function public.touch_staff_session(p_session_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
    update public.staff_sessions
    set last_seen_at = now()
    where id = p_session_id and user_id = auth.uid() and signed_out_at is null;
    return found;
end;
$$;
revoke all on function public.touch_staff_session(uuid) from public;
grant execute on function public.touch_staff_session(uuid) to authenticated;

-- Cierra la sesión propia al salir del panel.
create or replace function public.end_staff_session(p_session_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
    update public.staff_sessions
    set signed_out_at = now(), last_seen_at = now()
    where id = p_session_id and user_id = auth.uid() and signed_out_at is null;
    return found;
end;
$$;
revoke all on function public.end_staff_session(uuid) from public;
grant execute on function public.end_staff_session(uuid) to authenticated;

commit;
