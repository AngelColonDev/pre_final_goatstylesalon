-- =============================================================================
-- ROLLBACK de 20261216120500_fotos_cliente_bucket.sql
-- Quita los topes del bucket y deja las políticas de storage como estaban:
-- lectura pública por API y subida anónima sin restricciones de carpeta,
-- tipo ni tamaño.
-- (Vuelve también el hueco de seguridad A-5.)
-- =============================================================================

begin;

update storage.buckets
set file_size_limit = null,
    allowed_mime_types = null
where id = 'client-photos';

drop policy if exists client_photos_staff_read on storage.objects;

drop policy if exists client_photos_public_read on storage.objects;
create policy client_photos_public_read on storage.objects
    for select
    using (bucket_id = 'client-photos');

drop policy if exists client_photos_upload on storage.objects;
create policy client_photos_upload on storage.objects
    for insert to anon, authenticated
    with check (bucket_id = 'client-photos');

commit;
