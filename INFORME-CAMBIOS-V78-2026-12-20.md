# INFORME DE CAMBIOS — v78 (solo vista previa)

**Fecha:** domingo 20 de diciembre de 2026 · **Base:** v77 (commit `9a9e7ec1`) · **Alcance:** SOLO la vista previa de GitHub Pages. **Producción (goatstylesalon.com) sigue en la v75 y no se tocó.** La v78 se acumula sobre la v77 y espera la misma ventana: aplicar la migración de la Fase 1 (`20261220110000`) — y de paso la nota nueva del cambio 4 (`20261220120000`) — y subir entonces todo junto.

**Notificaciones: SIN TOCAR.** md5 verificados al final, idénticos a los congelados: `notifications.js` = `ec6b93fd701b68dbf7e91a66cddab14f`, `send-push/index.ts` = `4bf25e52bada07912ec3a88e127d0c99`.

**Pruebas:** suite completa 173 pruebas — **164 pasan, 9 fallan, y las 9 son las mismas de antes de empezar** (8 conocidas de la v75/v77 + `tests/ui.test.cjs`, que necesita el Chromium de Playwright que el sandbox no puede descargar). Línea base antes de la ronda: 159 pruebas, 150 pasaban, 9 fallaban. La ronda añade 14 pruebas nuevas (archivo `tests/v78-changes.test.cjs`) y actualiza 2 suites; todas pasan, incluida la del flujo completo de reserva con bebida: **total $35.50** (Classic Cut $35 + Agua $0.50), un solo total, precio guardado en la cita `$35.50`.

---

## Cambio 1 — Barberos HACIA ABAJO en el flujo de reserva

**Qué se hizo** (`booking-widget.js`, solo CSS + limpieza del paso de barbero):

- `.bw-barbers` pasa a **una sola columna** (`grid-template-columns: 1fr`): cada barbero en su fila vertical con su foto, nombre/alias, estrellas y próximo espacio — lo mismo que mostraba antes, pero uno debajo del otro, en móvil y en escritorio.
- Fuera el bloque `@media (max-width: 968px)` que convertía la lista en **fila horizontal deslizable** con snap (tarjetas al 80%).
- Fuera el temporizador `autoRotateWidgetBarbers` que avanzaba esa fila sola cada 3.8 s en el celular: ya no existe carrusel que girar en este paso.
- **No se tocó** la vitrina «Nuestros Maestros» de la portada (su carrusel de la v76 sigue igual), ni `barbers.html`, ni el calendario Booksy del panel, ni la fila de fechas del propio widget (`.bw-dates` sigue deslizable, como estaba).

**Verificación:** prueba de estructura nueva (columna única, sin `overflow-x` en `.bw-barbers`, sin el temporizador, fechas intactas) + el flujo DOM completo sigue eligiendo barbero con los mismos botones `[data-barber]`. Honestidad de siempre: esto es jsdom, no un iPhone — la confirmación visual final es la de Ángel en la previa.

## Cambio 2 — Tres botones de emergencia en el Centro de Soporte

**Lo que ya existía (no se duplicó nada):** el Centro ya tenía la sección **Mantenimiento** sobre la tabla `public.maintenance` (áreas `global/reservas/pagos/avisos/panel/clientes`) con la RPC `set_maintenance(...)` — que ya valida súper admin y **ya escribe en `audit_log`** — y el puente `super-admin.js` → `settings.maintenance` → `site-guard.js` que pinta la pantalla completa. Dato clave: **la tabla `maintenance` NO tiene CHECK sobre la columna `area`**, así que las tres áreas nuevas entran sin SQL nuevo.

**Qué se hizo:**

- `soporte-secciones.js` (sección Mantenimiento): bloque nuevo **«Botones de emergencia»** (clases `cs-`) con los tres estados, cada uno con su descripción, el texto exacto que ve el visitante, chip Activo/Inactivo y su botón:
  - **Mantenimiento** → área `emergencia_mantenimiento`, pantalla «Esta página está en mantenimiento».
  - **Falta de pago de mantenimiento** → área `emergencia_falta_pago`, pantalla con el texto exacto: «Debido a que no se ha pagado el mantenimiento esta página no se puede utilizar. Tan pronto el administrador pague el mantenimiento estará disponible nuevamente.»
  - **No disponible** → área `emergencia_no_disponible`, pantalla «Esta página no está disponible por el momento.»
  - Activar pide **confirmación con resumen** (`api.confirm`, botón peligroso): qué pantalla verá todo el mundo, que los otros dos modos se apagan (**activación excluyente**), que el admin sigue entrando al Centro y que queda en el historial. Desactivar y el botón **«Volver a normal»** también confirman. Todo pasa por `set_maintenance` → queda en `audit_log` como `maintenance.set`. Las áreas de emergencia ya no salen como tarjetas genéricas en la rejilla de áreas, y el héroe de la sección anuncia el bloqueo activo.
- `super-admin.js`: alias nuevos en `normalizeArea` para las tres áreas (sin ellos, el puente las descartaba) y `applyMaintenance` calcula el modo activo (prioridad si hubiera más de una: falta de pago > no disponible > mantenimiento) y lo pone en `settings.maintenance.emergency` con `enabled: true`; al desactivarse, el modo vuelve a `null` y el sitio a la normalidad.
- `site-guard.js`: si `cfg.emergency` trae un modo, la pantalla completa usa **su título y su mensaje exactos** (con su icono; sin ETA), con el mismo diseño oscuro/dorado, el logo de GOAT y sin enlaces al interior. El mantenimiento normal de ops no cambió en nada.
- `shared-data.js`: el campo `emergency: null` queda en los valores por defecto (documentado).

**¿El bloqueo es real? SÍ, vía Supabase, sin SQL nuevo.** El estado vive en la tabla `maintenance` (la lee todo el sitio al cargar vía `super-admin.js`/`site-guard.js`, con Realtime y re-chequeo al enfocar). No es localStorage ni cosa del cliente que activa: cualquier visitante, en cualquier dispositivo, ve la pantalla. **Cómo entra el súper admin con el bloqueo activo:** igual que con el mantenimiento existente — el **Centro de Soporte no carga `site-guard.js`** (verificado por prueba), así que nunca queda bloqueado; además las páginas de personal quedan exentas cuando `allowStaff` está activo y la sesión de súper admin nunca recibe el bloqueo en su propio navegador. Desde el Centro se desactiva con «Volver a normal».

**Verificación:** pruebas DOM de las tres pantallas con sus textos exactos + modo normal sin rastro; prueba del puente (normalización de áreas y aplicación/limpieza del modo); prueba de estructura del Centro. ⚠️ **No se activó ningún modo contra la base de datos real durante las pruebas** (la previa habla con el mismo Supabase de producción): los botones se probaron con el api simulado en jsdom/vm, nunca contra la tabla viva.

## Cambio 3 — «Soy Ángel» RESTAURADO (orden de Ángel, que revirtió su decisión de la mañana)

Se revirtió la eliminación que la v76 hizo en `booking-widget.js`, restaurando **exactamente** el contenido de la v75 (diff contra `goat-final-v75.zip` verificado hunk por hunk): el botón de reserva rápida **«Soy {nombre}»** con su texto, la caja **«¿Eres {nombre}? / Usar mis datos»** con la sugerencia por correo (dispositivo o servidor, con su debounce), las cadenas ES/EN, el CSS `.bw-quick` / `.bw-account`, el estado `accountFound`/`quickApplied`, la lógica de cumpleaños asociada y el reset. Se conservaron los cambios posteriores que no eran del atajo: el filtro de la Papelera de la Fase 1 en servicios (`!s.deletedAt`) y la tilde de «Salón» en un comentario.

**Verificación:** las dos suites que la v76 había reescrito para el flujo sin atajos (`v55-round`, `booking-flow-dom`) se actualizaron a la v78 y pasan; prueba DOM nueva del camino rápido: tocar «Soy Angel» llena servicio de siempre, barbero preferido, nombre y correo, y salta directo a fecha y hora. El flujo completo a mano con bebida sigue dando **$35.50**.

## Cambio 4 — Cuentas del cliente al reservar con otro nombre u otro correo

**Cómo funciona HOY el sistema (lo encontrado):** al confirmar una reserva, el motor recuerda la cuenta en el dispositivo (`localStorage gs_my_account`: nombre, correo, último servicio, barbero preferido, foto, cumpleaños) y el servidor la crea/actualiza por RPC `register_client_account(código)` sobre la tabla `public.client_accounts` — **una sola cuenta por correo** (índice único en `lower(email)`; mismo correo con otro nombre = la misma cuenta renombrada). El perfil (`profile.html`) lee `gs_my_account` directo. La Papelera v2 de la Fase 1 cubre las fichas `clients`, **no** `client_accounts` (que no tenía `deleted_at`).

**Qué se hizo:**

- **El aviso** (`booking-widget.js`): al confirmar, si el nombre o el correo escrito difieren de los de su cuenta (comparación sin mayúsculas/espacios/acentos; la cuenta de referencia es la activa del dispositivo o la encontrada en el servidor por ese correo), **antes de crear la cita** sale un aviso amable (ES/EN) que explica que con datos nuevos se crea otra cuenta, y da las dos opciones:
  - **(a) «Eliminar mi cuenta actual y seguir»** — con la nota de que no desaparece del todo: pasa a la papelera y el equipo puede recuperarla.
  - **(b) «Agregar otra cuenta y conservar la actual»**.
  - Y «Volver y revisar mis datos» para cancelar sin crear nada. Sin elección no se crea la cita. Con los datos de siempre, no sale ningún aviso.
- **Al elegir eliminar:** la cuenta anterior sale de la lista del dispositivo al momento y se pide su borrado suave al servidor con el wrapper nuevo `GabyCloud.deleteMyClientAccount(email)` (`supabase-sync.js`), que llama la RPC `delete_my_client_account` con la prueba de propiedad que haya en el dispositivo. **Esa RPC aún no existe en la base de datos**: el wrapper devuelve «pendiente» sin romper nada (la reserva ya se creó) hasta que se aplique la nota de SQL. **Con el mismo correo no se borra nada**: el servidor tiene una cuenta por correo y la propia reserva actualiza su nombre.
- **Al elegir agregar:** la cuenta anterior se conserva; el motor (`booking-engine.js`) ahora mantiene la **lista de cuentas del dispositivo** (`gs_my_accounts`, una por correo) además de la activa: `myAccounts()`, `setActiveAccount(email)`, `removeAccount(email)` nuevos, y `rememberMyAccount` conserva la anterior al recordar una nueva (también en dispositivos de antes de la v78, donde la lista nace de la cuenta activa).
- **El selector en el perfil** (`profile.html`): si el dispositivo tiene **2+ cuentas**, arriba del perfil aparece **«¿Con cuál cuenta quieres entrar?»** con las cuentas listadas (nombre, correo, último servicio; la activa marcada) — al tocar una, pasa a ser la activa y la página se recarga con ese perfil. Con una sola cuenta no aparece nada.
- **Nota de SQL (NO aplicada):** `supabase/migrations/20261220120000_cuentas_cliente_borrado_suave.sql` — columnas `deleted_at/deleted_by/deleted_reason` en `client_accounts`, la RPC `delete_my_client_account` (prueba = código de una cita de esa cuenta; deja `log_audit`), el trigger de auditoría de la Fase 1 sobre `client_accounts`, y como comentario los ajustes de lectura a aplicar con la definición viva en la mano (`find_client_account_core` ignora eliminadas; `register_client_account` revive la cuenta si la persona vuelve a reservar con ese correo; avisos de cuenta solo para cuentas no eliminadas; y añadir `client_accounts` a la Papelera v2 para verla/restaurarla desde el Centro). **Se aplica en la misma ventana que la Fase 1, después de ella.** Hasta entonces, el borrado del servidor queda pendiente y el del dispositivo es inmediato — dicho sin adornos: si Ángel quiere el borrado completo ya, hay que adelantar esa nota.

*Nota:* el lápiz del perfil (editar nombre/correo) es OTRO camino que ya existía: renombra la misma cuenta en el servidor (RPC de la migración `20261210050000`). El cambio 4 es solo para el flujo de reserva, como se pidió.

**Verificación:** pruebas del motor (lista: conservar/cambiar activa/eliminar/nacer de la activa), pruebas DOM del aviso con las dos rutas (agregar → quedan las 2 cuentas y la cita se crea; eliminar → queda solo la nueva y se registra la llamada a `delete_my_client_account` con el correo anterior) y de que con los mismos datos no hay aviso; pruebas de estructura del selector y de la nota SQL.

## Cambio/bug 5 — «Duración: Traditional Hot Towel Shave»

**Causa raíz (es la (a), con matiz): campo cruzado en la PRESENTACIÓN, no un dato corrupto.** El servicio tiene DOS campos: `minutes` (el tiempo de verdad) y `duration`, que **no es un tiempo: es el subtítulo corto** del servicio — el propio panel lo etiqueta «Subtítulo corto» (`staff/admin-pro.js`, placeholder «Ej. Incluye lavado»). En la semilla, el servicio-3 trae `minutes: 60` y `duration: 'Afeitado tradicional con toalla caliente'`; su traducción EN en las tablas de textos es `'Traditional Hot Towel Shave'`. El lightbox de la **portada** (`index.html`) pintaba ese subtítulo en el hueco etiquetado **«Duración:»** — de ahí la frase que vio Ángel (en inglés; en español se veía «Duración: Afeitado tradicional con toalla caliente»). El widget de reserva ya lo hacía bien (tiempo formateado + subtítulo tras un «·»), y las tarjetas de Servicios muestran el subtítulo sin etiquetarlo como duración.

**Arreglo (solo código):**

- `index.html`: el lightbox calcula la duración desde `activeService.minutes` con el mismo formato del resto del sitio (ES/EN); si no hay minutos válidos, **la fila «Duración:» se oculta** en vez de enseñar el subtítulo.
- `services.html`: su lightbox (el hueco se llama `lightbox-duration`) hace lo mismo desde `service.minutes`.
- El subtítulo no se borró ni se renombró en ningún sitio: sigue siendo subtítulo donde es subtítulo.

**Lo que NO se arregla con código (dato, ya conocido):** en Supabase los 11 servicios siguen guardando `minutes = 40` (default de la semilla), así que la duración que se verá es «40 minutos» en todos hasta que **Gabriel corrija las duraciones reales en su panel** (Panel → Servicios) o Ángel apruebe el SQL de duraciones preparado en la ronda v74. Nadie tocó la base de datos viva en esta ronda.

**Verificación:** prueba de estructura (ningún lightbox llena la duración desde el subtítulo; ambos usan `minutes`; la semilla conserva subtítulo y minutos en su sitio; el widget conserva su patrón tiempo + subtítulo).

---

## Archivos tocados

- **Código:** `booking-widget.js` (cambios 1, 3 y 4), `booking-engine.js` (4), `supabase-sync.js` (4), `profile.html` (4), `super-admin.js` (2), `site-guard.js` (2), `shared-data.js` (2, default `emergency`), `soporte-secciones.js` (2), `index.html` (5), `services.html` (5), `site-chrome.js` (solo cache-bust del super-admin), `sw.js` (versión `goat-style-v78` + este resumen).
- **Cache-bust `?v=20261220c`** en las páginas que cargan los archivos cambiados (raíz, `staff/*`, `ops/`).
- **SQL (nota, NO aplicada):** `supabase/migrations/20261220120000_cuentas_cliente_borrado_suave.sql`.
- **Pruebas:** nuevo `tests/v78-changes.test.cjs` (14 pruebas); actualizadas `tests/v55-round.test.cjs` y `tests/booking-flow-dom.test.cjs` (restauración del cambio 3).
- **Este informe.**

## Pendientes que esta ronda NO resuelve (sin cambios)

1. La ventana del SQL: Fase 1 (`20261220110000`) + la nota del cambio 4 (`20261220120000`) + subir v78 a producción — sigue esperando la sesión de Ángel en Supabase.
2. En la previa, los botones de papelera de la Fase 1 siguen fallando contra la BD hasta aplicar su migración (esperado), y el borrado suave de cuentas del servidor queda «pendiente» hasta aplicar la nota del cambio 4 (el del dispositivo es inmediato).
3. Las duraciones reales de los servicios (dato): Gabriel en su panel o el SQL de la v74 con aprobación de Ángel.
4. La verificación visual final de los cinco cambios es en el iPhone de Ángel sobre esta previa.
