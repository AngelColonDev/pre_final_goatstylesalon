-- =============================================================================
-- Seguridad (2026-12-16) — Bucket client-photos: límites y sin listado
-- anónimo.
--
-- Problema (auditoría BLOQUE B, A-5): el bucket público client-photos
-- aceptaba subidas anónimas de CUALQUIER archivo, de cualquier tamaño y en
-- cualquier ruta, y además dejaba LISTAR su contenido a cualquiera: un
-- almacén gratis para terceros y una forma de enumerar las fotos de los
-- clientes.
--
-- Por qué NO se pasa a «solo usuarios autenticados»: los clientes de GOAT
-- NO tienen cuenta de Supabase Auth (su cuenta es automática, sin
-- contraseña); la subida de su foto de perfil llega como anónima. Exigir
-- autenticación mataría la foto de perfil. El arreglo, en cambio:
--   1. El bucket queda con tope de 2 MB por archivo y SOLO imágenes
--      (JPEG, PNG o WebP): fuera ejecutables, HTML y archivos gigantes.
--   2. La subida anónima solo puede ir a la carpeta perfiles/ y con nombre
--      terminado en .jpg/.jpeg/.png/.webp — que es exactamente lo que la
--      app sube (supabase-sync.js, uploadClientPhoto). Esas dos reglas las
--      comprueba la política de INSERT de storage.objects.
--   3. Se borra la política de lectura pública por API: nadie sin sesión
--      del personal puede LISTAR ni enumerar el bucket. Las fotos se
--      siguen VIENDO igual que siempre por su URL pública directa (un
--      bucket público sirve los archivos por URL sin pasar por la
--      política de SELECT), así que los avatares no cambian.
--   4. El personal conserva su política de acceso total
--      (client_photos_staff_all, que no se toca).
-- Se puede ejecutar varias veces sin romper nada (idempotente).
-- =============================================================================

begin;

update storage.buckets
set file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'client-photos';

drop policy if exists client_photos_public_read on storage.objects;
drop policy if exists client_photos_staff_read on storage.objects;
create policy client_photos_staff_read on storage.objects
    for select
    using (bucket_id = 'client-photos' and public.is_staff());

drop policy if exists client_photos_upload on storage.objects;
create policy client_photos_upload on storage.objects
    for insert to anon, authenticated
    with check (
        bucket_id = 'client-photos'
        and (storage.foldername(name))[1] = 'perfiles'
        and lower(name) ~ '\.(jpg|jpeg|png|webp)$'
    );

commit;
