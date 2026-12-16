-- =============================================================================
-- ROLLBACK de 20261216120000_push_tokens_solo_rpc.sql
-- Deja push_tokens como estaba: vuelve a crear las políticas públicas de
-- INSERT/UPDATE y quita las del personal añadidas por la migración.
-- (Vuelve también el hueco de seguridad C-2/A-1: solo usar si la migración
-- nueva rompe algo y hay que revertir deprisa antes de la inauguración.)
-- =============================================================================

begin;

drop policy if exists push_tokens_staff_insert on public.push_tokens;
drop policy if exists push_tokens_staff_update on public.push_tokens;

drop policy if exists push_tokens_anon_insert on public.push_tokens;
create policy push_tokens_anon_insert on public.push_tokens
    for insert with check (true);

drop policy if exists push_tokens_anon_update on public.push_tokens;
create policy push_tokens_anon_update on public.push_tokens
    for update using (true) with check (true);

commit;
