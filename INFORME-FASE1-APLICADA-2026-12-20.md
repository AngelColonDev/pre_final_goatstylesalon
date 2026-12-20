# Informe — Fase 1 del Centro de Soporte: código listo (v77), SQL bloqueado por sesión

**Fecha:** 20 de diciembre de 2026 · **Decisión de Ángel (10:21 AST):** «Lo que no existe pues lo pasas, lo otro continúa» — categorías y promociones fuera; todo lo demás procede.
**Resultado en una línea:** el código de la Fase 1 está **terminado, probado y en la vista previa (v77)**; la migración SQL **NO se pudo aplicar** porque exige la sesión de Ángel en el panel de Supabase (entra con GitHub y no hay ningún canal guardado que no la requiera). **Producción sigue en v75, intacta**, a propósito: el código de papelera no puede entrar a producción antes que el SQL (misma ventana).

---

## 1. El SQL — final, verificado, NO aplicado (bloqueado por sesión)

- Archivo: `supabase/migrations/20261220110000_fase1_centro_soporte.sql` — **sin cambios**. Confirmado por grep: NO contiene categorías, ni promociones, ni la tabla `discounts`.
- **Verificación nueva en esta ronda (más fuerte que la de la auditoría):** la migración se aplicó de verdad sobre un Postgres 17 local con un esquema réplica de las tablas y políticas actuales, y se ejercitaron sus piezas: **13 de 13 comprobaciones en verde** —
  - el trigger de precio foto llena `price_total` (43 del servicio + 2 de la bebida = 45.00) y `service_prices` con el precio del momento;
  - la doble reserva del mismo slot se rechaza; al mandar la cita a la papelera el slot se libera y `booking_busy_slots` deja de contarla;
  - motivo de menos de 10 caracteres → rechazado; tabla fuera de las 8 → rechazada;
  - `list_trash_v2` lista la cita; purgar sin escribir ELIMINAR → rechazado; con ELIMINAR → borra de verdad; restaurar devuelve el registro;
  - el trigger de auditoría escribe en `audit_log` al editar.
- **Rollback creado y probado:** `supabase/migrations/20261220110000_fase1_centro_soporte_rollback.sql` — se aplicó tras la migración en la misma base local, restauró políticas/columnas/restricción originales (verificado por catálogo) y la migración se pudo **reaplicar** encima sin error. Nota honesta del propio archivo: la definición anterior exacta de `services_read`/`products_read` no quedó copiada en el repo; el rollback las restaura como lectura pública `using (true)` (el patrón con el que la web lee servicios/productos sin sesión) y pide contrastarlas con la foto de `pg_policies` que se toma antes de aplicar (paso 1 del orden de aplicación del documento de Fase 1).
- **Por qué no se aplicó:** no existe canal sin la sesión de Ángel — no hay CLI de Supabase ni token guardado, ni cadena de conexión a la base, ni `.env` en el repo; el login guardado `sistema@` quedó desactualizado el 16-dic y Ángel entra a Supabase con GitHub. No se forzó ningún acceso ni se pidieron credenciales.

### ⚠️ Dos diferencias entre el documento de Fase 1 y el SQL final (detectadas al verificar)

1. **El parche a `appointment_status` NO viene en el SQL final.** El documento (§3.3) lo incluía; el archivo preparado no recrea esa función. Efecto: una cita en la papelera seguiría apareciendo en la consulta pública de estado por código (solo estado/servicio/barbero/fecha; los datos personales siguen protegidos por el PIN). El respaldo local del motor ya la esconde. **Recomendación:** micro-migración aparte, preparada con la definición viva en la mano (se saca en la misma sesión en que se aplique la Fase 1: `select pg_get_functiondef('public.appointment_status(text,text)'::regprocedure);`).
2. **El §5 del SQL final difiere del boceto del documento (§2):** en vez de políticas «nadie borra», deja el DELETE solo para el **super administrador** (más estricto en la práctica para el personal) y parte las políticas «for all» en insert/update/delete por tabla. No incluye las políticas guardián que prohibían tocar `deleted_at` por UPDATE directo: la integridad de la papelera descansa en las RPC y en que ningún camino de la app escribe esas columnas. Se reporta tal cual; el SQL se dejó final como estaba preparado.

## 2. El código — qué cambió (versión v77 = v76 + arreglo app-info + esto)

| Archivo | Cambio |
|---|---|
| `supabase-sync.js` | Las 6 tablas del negocio quedan con `softDelete: true`. `push()` JAMÁS emite DELETE en ellas: cada baja va a `soft_delete_record_v2` con el motivo registrado antes desde el panel; **sin motivo registrado, el cambio se deshace solo** y sale un error visible («para eliminar hay que indicar el motivo desde el botón de eliminar del panel»). `pull()` ya no entrega filas en la papelera al estado público (con sesión del personal sí bajan, para que el panel las gestione). `fromRow` mapea `deletedAt/deletedBy/deletedRole/deletedReason` y, en citas, `priceTotal/servicePrices` (solo lectura: la foto la escribe el trigger del servidor; `toRow` nunca las devuelve para no pisarla). Nuevos públicos: `GabyCloud.trashReason()` y `GabyCloud.softDeleteRecord()`. |
| `staff/admin-pro.js` | Helper `alive()` aplicado a citas, clientes, barberos, servicios y productos en listas, calendario Booksy, dashboard, reportes, formularios y filtros. La cita se manda a la papelera con popup de motivo (`softDeleteRecord`) — fuera el `confirm()` + RPC de borrado real; botones renombrados «Enviar a la papelera». Servicios y productos: el eliminar pide motivo, registra `trashReason` y confirma «enviado a la papelera». Inventario local y proveedores quedan con borrado normal (no son tablas de la papelera). |
| `staff/shared-admin.js` | Popup de motivo reutilizable `window.GabyTrashReason` (mismas reglas del Centro: motivos de la lista + texto, mínimo 10 caracteres, dorado sobre oscuro, clases `gt-trash-*`). Los eliminar heredados de servicios y barberos lo usan; la lista de perfiles de barbero esconde los que están en la papelera; botones «Papelera». |
| `soporte-core.js` | `api.remove` queda **prohibido** para las 8 tablas de la papelera (error claro que manda a usar la Papelera) — cubre también la cola offline. `api.softDelete` enruta: tablas del negocio → `soft_delete_record_v2`; `support_memos`/`sync_queue_log` → la v1 de siempre. Nuevo `api.softDeleteV2`. |
| `soporte-secciones.js` | Papelera: lee `list_trash_v2` (contador y lista) con las **8 tablas** y sus etiquetas; restaurar/purgar se enrutan por tabla (v2 para el negocio, v1 para memos del Centro y registro de sincronización, cuyos ids son uuid y cuya vía v1 lleva probada desde el 16-dic). El autodiagnóstico ya no borra su fila de prueba de verdad: la manda a la papelera con su motivo. |
| `booking-engine.js` | `priceNumber` lee primero la foto (`priceTotal`) y solo cae al cálculo con precios actuales en citas sin foto. `stats()` y `clientAppointments()` excluyen lo que está en la papelera. `barbersForServices` no ofrece barberos en la papelera; el respaldo local de `lookupByCode` tampoco encuentra esas citas. |
| `booking-widget.js` | El selector de servicios no ofrece servicios en la papelera. |
| `sw.js` + 33 páginas | Caché `goat-style-v77` con la nota de la ronda; parámetros `?v=` de los archivos cambiados a `20261220b` en las 33 páginas que los cargan. |
| `tests/soft-delete.test.cjs` | **Nuevo, 5/5:** con motivo → RPC v2 y cero DELETE; sin motivo → el commit se deshace y no sale nada; `softDeleteRecord` exige 10+ caracteres; ingresos leen la foto aunque cambie el catálogo (y lo de la papelera no suma); el expediente del cliente no cuenta citas en la papelera. |
| `tests/staff-refresh-button.test.cjs` | La aserción de versión del SW pasa de v76 a v77 (es la prueba que fija la versión en cada ronda). |

Clientes y memos de clientes no tienen botón de eliminar en ningún panel (verificado): no había botón que reconectar; la protección para esas dos colecciones vive en la sincronización (sin motivo, la baja se deshace sola).

## 3. Pruebas (honestas, contra la línea base de v76)

- **Suite completa por archivo: 150 pasan / 8 fallan.** La línea base antes de esta ronda era 145/8: los **mismos 8 fallos preexistentes de v75** (booking-engine 5 — validación de correo en createAppointment; client-profile 1 — argumentos de la RPC my_appointments; profile-save-fix 2 — reintento con p_name). Las 5 pruebas nuevas de papelera pasan y `staff-refresh-button` vuelve a 6/6 tras actualizar su fijación de versión.
- `ui.test.cjs` no puede correr en este entorno (falta el módulo Playwright), igual que en la línea base.
- **SQL:** ciclo completo en Postgres local — migración → 13/13 comprobaciones → rollback verificado → reaplicación sin error (detalle en §1).
- Sin navegador real en el entorno: la confirmación visual final de la previa es el iPhone de Ángel, como siempre.

## 4. Dónde está cada cosa

- **Vista previa:** https://angelcolondev.github.io/pre_final_goatstylesalon/ — commit `de2f2f07`, verificado sirviendo `goat-style-v77`. ⚠️ En la previa, los botones de papelera y la sección Papelera **fallarán contra la base de datos** (las RPC `_v2` aún no existen en vivo) — es lo esperado hasta aplicar la migración.
- **Producción (goatstylesalon.com): SIN TOCAR — sigue en v75** (verificado hoy: su `sw.js` dice `goat-style-v75`). No se preparó zip de producción: subir este código sin el SQL rompería los eliminar actuales, que es exactamente lo que la regla de la misma ventana prohíbe.
- **Notificaciones:** `notifications.js` md5 `ec6b93fd701b68dbf7e91a66cddab14f` y `send-push/index.ts` md5 `4bf25e52bada07912ec3a88e127d0c99` — **idénticos** a los valores congelados del 16-dic. Nada del sistema de avisos se tocó.

## 5. Lo que falta — el paso de Ángel (una sola sesión, en este orden)

1. **Respaldo y foto previa** (SQL Editor de Supabase, proyecto GOAT): crear las tablas `backup_20261220_*` y guardar la salida de `pg_policies` de las 6 tablas (el detalle está en el §6 del documento `FASE1-CENTRO-SOPORTE-2026-12-20.md`).
2. **Pegar y ejecutar** el contenido completo de `supabase/migrations/20261220110000_fase1_centro_soporte.sql`.
3. **Avisar «SQL aplicado»** — en esa misma ventana se sube la v77 a producción (zip + DirectAdmin por el canal de siempre) y se verifica en vivo: catálogo (columnas/RPC/triggers), Papelera listando, y `sw.js` en v77.
4. En la misma sesión conviene sacar la definición viva de `appointment_status` para preparar su micro-parche (punto ⚠️ 1 de §1).

**Con esto, la Fase 1 queda cerrada. Las Fases 2–10 no se tocaron: esperan el «listo» de Ángel, una por una.**
