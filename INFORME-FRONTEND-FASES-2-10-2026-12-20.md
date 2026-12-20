# Informe — Fases 2 a 10 del Centro de Soporte (SOLO FRONTEND) · v79 · 2026-12-20

**Orden de Ángel (20 dic 2026, 14:37 AST):** «Todo lo que sea visual Frontend puedes ponerlo desde ahora, lo que requiera de mi, base de datos, etc pues lo hacemos después».

**Alcance cumplido:** todo el frontend/visual de las Fases 2–10 está construido y publicado en la **vista previa** (https://angelcolondev.github.io/pre_final_goatstylesalon/). **Producción (goatstylesalon.com) sigue en v75 y no se tocó.** Lo que necesita SQL nuevo **no se aplicó**: quedó preparado en UN documento consolidado de pendientes y la interfaz correspondiente degrada con honestidad («No conectado» o el error visible), como manda la especificación.

**Archivos nuevos:** `soporte-fases.js` (las 9 secciones nuevas), `error-collector.js` (recolector de errores del cliente).
**Archivos tocados:** `centro-soporte.html` (carga los dos scripts nuevos + cache-bust), `centro-soporte.css` (piezas `cs-` nuevas), `soporte-core.js` (una línea: el recolector etiqueta errores con el correo de la sesión), `soporte-secciones.js` (Fase 8 dentro de Seguridad + cascada en la Papelera), `sw.js` (versión v79; la parte push NO se tocó), `tests/fases-2-10.test.cjs` (nuevo), `tests/staff-refresh-button.test.cjs` (espera v79).

**Congelamiento de notificaciones — verificado al final:** `notifications.js` md5 `ec6b93fd701b68dbf7e91a66cddab14f` y `supabase/functions/send-push/index.ts` md5 `4bf25e52bada07912ec3a88e127d0c99`, idénticos a los de la v78. La sección Notificaciones existente no se tocó; la Fase 6 es otra sección («Avisos (consulta)») que solo lee y llama a las vías existentes.

**Pruebas:** suite completa **175/184** (las 11 nuevas de esta ronda pasan; quedan los **9 fallos de la línea base de la v78**, sin regresiones: 8 conocidos + `tests/ui.test.cjs`, que no puede correr sin el Chromium de Playwright). Las pruebas del Centro arrancan el panel en jsdom con un Supabase **falso**: nada se probó contra la base de datos viva, porque la previa comparte el Supabase de producción.

> ⚠️ **Ojo al probar desde la previa:** el Centro de la previa trabaja contra el Supabase REAL (igual que en la v75–v78). Las secciones nuevas que escriben (editar una cita, desactivar un barbero, ajustar stock…) escriben de verdad. Y los botones de emergencia de la v78 siguen teniendo el mismo aviso: activarlos en la previa bloquea el sitio real.

---

## Por fase: qué quedó funcional, qué quedó «No conectado» y qué SQL falta

### Fase 2 · Papelera universal + Historial con «Deshacer»
- **Funcional (con el SQL de la Fase 1 aplicado):** la Papelera ya leía `list_trash_v2` desde la v77; ahora el botón de un barbero trae **«Restaurar con sus registros»**: cuenta sus citas y productos que sigan en la papelera, pide confirmación con el resumen y los restaura en cascada (RPC `restore_record_v2` de cada uno). Servicios y memos de CRM no guardan vínculo directo con el barbero en el servidor — la confirmación lo dice y se restauran desde su propio grupo.
- **Nuevo — sección «Historial y Deshacer»:** lista los últimos 200 movimientos de `audit_log` (quién, qué, cuándo, foto antes/después) con buscador y filtro por acción. Botón **Deshacer** donde la vía existe: borrado → restaurar; restauración → volver a la papelera (con motivo); edición con foto anterior → revertir los valores; creación → mover a la papelera (con motivo). Todo con confirmación y quedando a su vez en el historial.
- **En espera honesta:** si la migración de la Fase 1 no está aplicada, las RPC de papelera no existen y el error se ve tal cual (con el aviso de que es esperado hasta aplicar el SQL).
- **SQL que falta:** el de la Fase 1 (`20261220110000`, ya preparado) + índices opcionales de la nota F2-1 del documento consolidado.

### Fase 3 · Centro de Citas (sección nueva «Centro de Citas»)
Todo funciona con las tablas actuales:
- **Buscador global de clientes** (nombre, teléfono, correo o código GS) con sus citas.
- **Revisión automática calculada en vivo:** posibles **duplicados** (mismo barbero+cliente+día), **choques de horario** (rangos que se cruzan con el mismo barbero) y **huérfanas/incompletas** (barbero inexistente, sin nombre, sin fecha o sin ficha).
- Por cita: **Diagnóstico** «por qué este barbero no ve esta cita» (lista de problemas reales o el veredicto de que los datos están bien), **Editar** (fecha/hora, barbero, estado, precio y servicio — con foto antes/después en el historial), **Reactivar** una cancelada, **Liberar horario** (cancelar ocupando el registro, recuperable) y **Reenviar confirmación** llamando a `send_mass_notification` + `send-push` por la vía existente (solo si la cita tiene ficha de cliente; si no, lo dice).
- **Emergencia de un barbero:** mover a otro o cancelar TODAS sus citas futuras, con conteo y confirmación con resumen, aviso opcional a los clientes por la vía existente y cada cambio en el historial.
- **Horarios de barberos:** se muestra el horario escrito en cada ficha.
- **«No conectado»:** los **días bloqueados** — hoy viven solo en el dispositivo de cada barbero (no hay tabla en el servidor). Nota F3-1 del documento consolidado crea `barber_blocked_days`; conectar el panel del barbero a esa tabla es un cambio de código posterior.

### Fase 4 · Clientes y Barberos (secciones nuevas)
**Clientes (gestión)** — funcional:
- Editar teléfono/correo/nombre/cumpleaños de la ficha (con historial).
- **Fusionar duplicados** (mismo teléfono o correo): asistente que conserva una ficha, mueve citas + memos de soporte + memos de CRM, y manda las repetidas a la papelera con motivo.
- **Estado de notificaciones por cliente** (derivado de sus citas y de los avisos registrados con su código) y **botón de aviso de prueba** por la vía existente.
- **Bloquear/desbloquear: «No conectado».** La tabla `clients` no tiene columna de bloqueo. El botón lo explica y ofrece lo que sí funciona hoy: dejar la nota oficial en el expediente (memo de soporte fijado, con motivo obligatorio). Nota F4-1 crea las columnas; el rechazo automático en el motor de reservas es código posterior a ese SQL.

**Barberos (gestión)** — funcional:
- **Desactivar sin borrar** / reactivar (campo `active`, con historial).
- **Transferir citas futuras** con asistente (destino, conteo, aviso opcional a clientes).
- **Desbloquear cuenta** con la RPC `unlock_account` que ya existe (bloqueo por intentos).
- **Restaurar desde la papelera** (lista por `deleted_at`): si la Fase 1 no está aplicada, el panel lo dice con el error técnico visible.

### Fase 5 · Inventario (sección nueva)
Funcional con las tablas actuales (`products`, `discounts`, `audit_log`):
- **Ajustes de stock y cuadre con motivo obligatorio** (modal propio; antes/después/motivo quedan en `audit_log` vía `log_audit`).
- **Alerta de stock negativo** con botón de cuadre directo; métricas de agotados.
- **Corregir venta duplicada** (vendidos −1, stock +1, con motivo).
- **Editar precio, imagen y visibilidad**; **restaurar precio anterior** desde los precios que aparecen en el historial del producto; **historial de movimientos por producto** (desde `audit_log`).
- **Fusionar productos duplicados** sumando el stock a la ficha conservada.
- **Descuentos del CRM:** listar, desactivar/reactivar sin borrar (campo `activo` dentro de su `data`).
- **Recuperar productos de la papelera** (misma espera honesta de la Fase 1 que en Barberos).
- **SQL que falta:** ninguno obligatorio; nota F5-1 deja opcional una tabla dedicada de historial de precios (hoy basta `audit_log`).

### Fase 6 · Avisos (consulta) — SOLO LECTURA
- **Funcional:** conteos y listas desde `notifications_log` (enviadas/programadas/fallidas), últimos avisos creados desde `notifications`, **dispositivos por usuario** contando `push_tokens` por barbero (solo conteos; ningún token se muestra; si la política de la tabla no deja leerla, el panel cae a «No conectado» y remite a la sección existente).
- **Cancelar un aviso programado:** marca `estado='cancelado'` en el registro del Centro (la sección Notificaciones existente es la que envía al llegar la hora; un cancelado ya no se envía).
- **Reenviar una fallida:** SOLO por la vía existente — avisos al personal y a «toda la app» se reenvían con `send_mass_notification`/inserción + `send-push` por id. Los avisos a clientes **no** se reenvían automáticamente: el registro no guarda a qué clientes iban y no se inventan destinatarios; la sección lo explica y remite a Notificaciones.
- **Enviar/programar avisos nuevos:** botón que abre la sección Notificaciones existente (no se duplica el formulario a propósito).
- **«No conectado» con advertencia:** **errores de Firebase** — ninguna tabla guarda los errores de entrega FCM; registrarlos exigiría modificar `send-push`, que está **congelada**. Nota F6-1 deja el diseño escrito y marcado NO APLICAR sin orden expresa. Nota F6-2 deja comentada la política de lectura de `push_tokens` por si se quiere el conteo garantizado.

### Fase 7 · Estado del sistema (sección nueva) + recolector de errores
- **Pruebas REALES desde el cliente, cada vez que se abre la sección:** sitio web (petición real con tiempo), REST de Supabase (tiempo de respuesta medido), sesión viva, lectura real de datos, sistema de reservas (`booking_busy_slots`), Storage (listar el contenedor de soporte) y Realtime (suscripción temporal). Cada fila muestra ✓ con los ms o ✗ con el error; el resumen dice «X de 7 pruebas pasaron» — **nunca se declara «Operacional» con fallos**.
- **Recolector de errores (`error-collector.js`):** incluido en el Centro; captura `window.onerror` y promesas rechazadas y guarda en la tabla `error_logs` (la misma que lee la sección Errores). Es defensivo: si la tabla/política rechaza, se apaga solo en silencio (tope 5 envíos por página, sin datos personales). La sección Estado muestra su estado y los errores de hoy.
- **Pendiente (nota F7-1):** para que el recolector también guarde desde las páginas públicas (sin sesión) haría falta una política de inserción anónima acotada en `error_logs` — decisión de seguridad para la ventana con Ángel; y añadir la línea del script a las páginas públicas al subir la próxima versión de producción.

### Fase 8 · Seguridad (ampliada, misma sección de siempre)
Sobre lo que ya existía (bloqueos, intentos, sesiones recientes, cerrar sesión, auditoría):
- **Actividad sospechosa:** reglas aplicadas en vivo a `login_attempts` + `account_locks` (3+ y 5+ intentos por correo, 3+ IP distintas, cuentas bloqueadas) con nivel aviso/error.
- **Sesiones del personal (servidor):** la tabla `staff_sessions` que ya existía, con dispositivo y hora; el botón «Cerrar sesión» usa la RPC existente y la propia interfaz recuerda que marca la cuenta para re-entrar (no es un cierre instantáneo).
- **Roles y permisos:** lista de perfiles con rol/barbero/estado + **historial de cambios de permisos** filtrado de la auditoría.
- **2FA para admins: preparación visual «No conectado».** Supabase Auth lo soporta, pero activarlo cambia el login de todos los admins y exige enrolar cada teléfono: se hace en sesión con Ángel (nota F8-2). Nada promete que funcione hoy.

### Fase 9 · Funciones del sitio (sección nueva «Funciones»)
Interruptores enganchados al **sistema de mantenimiento que ya existe** (`maintenance` + `set_maintenance`, el mismo de los botones de emergencia de la v78, que quedan como están):
- **Reales (7):** Reservas (`reservas`), Venta de productos (`tienda`), Pagos (`pagos`), Notificaciones/avisos (`avisos`), Reseñas (`resenas`), Panel de barberos (las 5 áreas del panel) y Acceso público (`global`, con confirmación reforzada). Apagar = activar el mantenimiento del área con el **mensaje editable por sección** guardado; el estado se lee de la tabla real.
- **«No conectado» (3):** **Registro de clientes, Inicio de sesión y Galería** — no existe área ni bloque que los consuma hoy; el interruptor se pinta deshabilitado y jamás finge funcionar. Nota F9-1 con los dos caminos (ampliar áreas en código, sin SQL; o tabla `feature_flags` dedicada).

### Fase 10 · Sesión de Soporte (sección nueva)
- **Funcional:** elegir barbero con cuenta → confirmación → capa a pantalla completa con **banner dorado** («SESIÓN DE SOPORTE · Viendo el panel de… · Solo lectura» + cuenta atrás), sus citas de hoy y próximas, sus avisos y su resumen, **sin ningún botón de acción** (la capa lo cubre todo y lo dice). **Cierre automático a los 15:00**, por botón o con Escape; inicio y cierre quedan en el historial (`soporte.sesion_inicio` / `soporte.sesion_fin`). Si hay que cambiar algo, el botón «Terminar y abrir el Centro de Citas» lleva a la sección normal, donde cada cambio pide confirmación. Nunca se muestran contraseñas ni datos de acceso. **Sin SQL** (nota F10-1).

---

## Documento SQL consolidado de pendientes
`supabase/migrations/20261220130000_fases_2_a_10_pendientes.sql` — **NO APLICADO**, en el mismo estilo que la nota `20261220120000`. Orden en la ventana con Ángel: primero la Fase 1 (`20261220110000`), después la nota de cuentas (`20261220120000`) y después este documento nota por nota (F2-1 índices, F3-1 días bloqueados, F4-1 bloqueo de clientes, F5-1 opcional, F6-1 ⚠️ Firebase — toca el sistema congelado, no aplicar sin orden expresa, F6-2 política de tokens comentada, F7-1 política de errores anónimos comentada, F8-1/F8-2 sesiones y 2FA, F9-1 flags, F10-1 sin SQL).

## Cómo verificar en la previa
1. Abrir la previa → Centro de Soporte → entrar como súper admin.
2. La rejilla muestra **22 secciones** (13 de siempre + 9 nuevas): Historial y Deshacer, Centro de Citas, Clientes (gestión), Barberos (gestión), Inventario, Avisos (consulta), Estado del sistema, Funciones del sitio, Sesión de Soporte.
3. En «Funciones del sitio» se ven 7 interruptores reales y 3 con «No conectado». En «Avisos (consulta)», el panel de Firebase dice «No conectado». En «Estado del sistema» las 7 pruebas corren y muestran tiempos.
4. Recordatorio: la previa comparte el Supabase de producción — probar las lecturas todo lo que se quiera; las escrituras (y los botones de emergencia) son reales.
