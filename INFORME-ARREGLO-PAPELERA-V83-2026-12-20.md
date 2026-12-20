# INFORME — Papelera sin error crudo · v83 (2026-12-20)

**Reporte de Ángel (20 dic 2026, 16:17 AST, desde su iPhone):** en la Papelera la vista mostraba un error crudo con traza: «rpc@https://angelcolondev.github.io/pre_final_goatstylesalon/soporte-core.js:141:46 @https://angelcolondev.github.io/pre_final_goatstylesalon/soporte-secciones.js:1806:36».

**Alcance cumplido:** solo presentación y manejo de errores del Centro de Soporte. Ni lógica, ni textos funcionales, ni el SQL pendiente cambian. Producción (goatstylesalon.com) **no se tocó**: sigue en **v75**. Todo esto está solo en la vista previa.

---

## 1. Causa confirmada (en el código, línea por línea)

1. La Papelera universal lee `list_trash_v2` (soporte-secciones.js), una RPC de la migración `20261220110000` que **todavía no se ha aplicado**. PostgREST responde **PGRST202** («Could not find the function public.list_trash_v2 … in the schema cache»).
2. El wrapper `rpc()` de soporte-core.js lanzaba ese error, y el catch de la Papelera lo pasaba a `errBox` → `api.errorHtml(err, msg)`.
3. **`errorHtml` (soporte-core.js) pintaba `err.stack` completo** dentro de un `<details><pre>` en la vista. En Safari la traza se ve exactamente como la reportó Ángel: `rpc@…/soporte-core.js:141:46` (la línea del `throw` dentro de `rpc`) y `@…/soporte-secciones.js:1806:36` (la llamada a `list_trash_v2` en el render de la Papelera).
4. Encima, el mensaje principal de ese catch era técnico («Si la migración de la Fase 1 (papelera v2) aún no se aplicó en Supabase, este error es esperado») — contrario a la regla de Ángel: lo que no tiene fuente hoy se muestra «No conectado», jamás un error crudo ni una traza en pantalla.

## 2. El tratamiento aplicado

### Núcleo (soporte-core.js) — la distinción «aún no existe» vs. fallo real
- Nuevo clasificador `errorPendiente(err)` (expuesto como `api.esPendiente`, con `api.msgPendiente` / `api.msgFallo`): es pendiente si el código es **PGRST202** (función), **PGRST204** (columna) o **PGRST205** (tabla), o si el mensaje trae «could not find the function», «does not exist», «schema cache» o esos códigos.
- Los wrappers `rpc`, `select`, `insert` y `update` ahora conservan en el error lanzado el `code`, `status`, `details` y `hint` que devuelve el servidor, para que la clasificación sea por código y no por adivinanza.
- **`errorHtml` ya no pinta trazas, nunca**: fuera el `err.stack` y fuera el `<details>` con el mensaje técnico. Si el error es pendiente, la caja es el estado amable del sistema — «No conectado — esta parte se activa cuando apliquemos el SQL pendiente.» — con su estilo propio (`.cs-nc-box`, punteada y en gris, como los demás «No conectado»). Si es un fallo real, solo va el aviso corto y humano que pasa la vista («No se pudo cargar…»), sin el mensaje del servidor.

### Papelera (soporte-secciones.js) — degradación por fuente, vista siempre usable
- La lista intenta `list_trash_v2`; si responde «aún no existe», **cae a `list_trash()` v1** — la de siempre, en vivo desde el 16 dic — y pinta con normalidad los **memos** y el **registro de sincronización**, con un panel «Papelera completa» marcado **«No conectado»** que explica que citas, clientes, barberos, servicios y productos se suman a la misma Papelera cuando se aplique el SQL pendiente.
- Restaurar y purgar de esas filas siguen funcionando por las RPC v1 (`restore_record` / `purge_record`), como hasta ahora. La insignia (badge) de la sección cuenta también desde la v1 cuando la v2 no existe.
- Si la v1 tampoco existiera, la lista muestra el mismo estado amable «No conectado» y **la pestaña Historial sigue funcionando** (ya no se cae la sección entera).
- Si el fallo es de otro tipo (red, permisos), la vista muestra «No se pudo cargar la papelera.» — corto y humano, sin mensaje del servidor ni traza.
- Los catches de **Restaurar**, **Restaurar en cascada** y **Eliminar para siempre**: ante una RPC `_v2` ausente avisan con un toast «No conectado — esta parte se activa cuando apliquemos el SQL pendiente.» en vez de error + detalle técnico pegado bajo el botón.

### Historial único y demás vías _v2 (soporte-fases.js)
- Las fuentes del Historial ya degradaban por fuente («No conectado» en el panel lateral); se mantiene.
- El **«Deshacer»** del Historial: su catch pegaba en el toast el mensaje crudo del servidor («Could not find the function…») más una explicación técnica. Ahora: pendiente → toast «No conectado…»; fallo real → «No se pudo deshacer. Intenta de nuevo.»
- El mismo trato en **Restaurar** de Barberos, **Recuperar** de Inventario y las **fusiones** de Clientes y Productos (que envían a la papelera por `soft_delete_record_v2`): aviso amable si la vía aún no existe, sin mensajes crudos.
- `detalles()` de secciones y fases: ante un error pendiente devuelve el texto amable «No conectado…» en lugar del detalle técnico (sigue mostrando solo el mensaje — nunca la traza — para lo demás).
- **Recolector de errores (F7):** verificado — el recolector en sí no pinta nada en las vistas (solo guarda en `error_logs` y degrada en silencio), y la lista de «Errores recientes» del Estado del sistema pinta solo el mensaje recortado, sin pila. El único sitio que pintaba trazas en una vista era `errorHtml`, ya corregido; el stack guardado en el registro de Errores queda donde estaba: tras su «Ver detalles técnicos», como diagnóstico deliberado de esa sección, no como estado de error de una vista.

## 3. Pruebas

- Nueva suite `tests/papelera-v83.test.cjs` (8 pruebas, todas pasan), en jsdom con Supabase falso que simula la RPC ausente (PGRST202 con el mensaje real de PostgREST):
  - Guardias de código: clasificador con los tres códigos, `errorHtml` sin `.stack` ni `<details>`, caída a la v1 presente, `detalles()` amable en ambos archivos, md5 congelados y SW v83.
  - DOM: sin la v2, la Papelera pinta la v1 (memo + registro) con su panel «No conectado», **sin** caja de error y sin rastro de PGRST202/traza en el texto de la vista.
  - DOM: restaurar un memo por la RPC v1 sigue funcionando (toast «Registro restaurado»).
  - DOM: el Historial abre sin la v2 y su «Deshacer» sobre un borrado responde con el toast «No conectado…» completo, sin el mensaje técnico.
  - DOM: sin ninguna fuente de papelera, el estado es amable y el Historial sigue vivo.
  - DOM: un fallo real (error 500 con mensaje crudo simulado) se muestra como «No se pudo cargar la papelera.» sin filtrar el mensaje del servidor.
  - Unidad vía la api real: `esPendiente` distingue PGRST202/mensaje de schema cache de un «Failed to fetch», y `errorHtml` no filtra una traza inyectada a propósito.
- **Suite completa: 212 pruebas, 203 pasan, 9 fallan — exactamente los 9 fallos de línea base aceptados** (reservas en línea/perfil/ui, ajenos al Centro). **Cero regresiones.** Las suites de versión se actualizaron a v83 (`fases-2-10`, `staff-refresh-button`, `historial-v82`).

## 4. Congelamiento de notificaciones — intacto

- `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅ (idéntico)
- `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅ (idéntico)
- El SW solo cambia su nombre de caché a `goat-style-v83` y el comentario de ronda; la parte push no se tocó.

## 5. Versiones y archivos

- SW: `goat-style-v83`; cache-busts del Centro en `centro-soporte.html` (css `20261220h`, core `20261220e`, secciones `20261220g`, fases `20261220e`).
- Archivos tocados: `soporte-core.js`, `soporte-secciones.js`, `soporte-fases.js`, `centro-soporte.css`, `centro-soporte.html`, `sw.js`, `tests/papelera-v83.test.cjs` (nueva), `tests/historial-v82.test.cjs`, `tests/fases-2-10.test.cjs`, `tests/staff-refresh-button.test.cjs` y este informe.
- **Producción sigue en v75.** La confirmación visual final es, como siempre, el iPhone de Ángel sobre la previa: al abrir la Papelera debe ver sus memos y el registro de sincronización, con el panel «No conectado» de la Papelera completa — y ninguna traza.

## 6. ⚠️ Qué NO tocar al revisar la vista previa

Sin cambios: la previa comparte el Supabase de producción. Recorrer la Papelera y el Historial es seguro; restaurar un memo de la lista v1 escribe de verdad (es la función de siempre). Los botones de la parte «No conectado» no hacen nada contra el servidor hasta que se aplique el SQL de la Fase 1.
