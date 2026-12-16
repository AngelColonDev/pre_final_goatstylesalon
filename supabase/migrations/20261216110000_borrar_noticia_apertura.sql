-- =============================================================================
-- Borra la noticia de ejemplo «Apertura de la nueva barbería»
-- (id 'news-apertura-2026', fila de ejemplo de los datos iniciales).
--
-- Solo elimina ESA fila de public.news; no toca ninguna otra noticia ni
-- ninguna otra tabla. Se aplica a mano desde el SQL Editor de Supabase cuando
-- el dueño lo autorice. Mientras tanto, la app ya filtra ese id en el cliente
-- (shared-data.js y supabase-sync.js) para que la noticia no reaparezca desde
-- estados guardados en el dispositivo ni desde copias en caché.
-- =============================================================================

DELETE FROM public.news WHERE id = 'news-apertura-2026';
