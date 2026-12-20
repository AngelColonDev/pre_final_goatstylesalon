# INFORME — Historial único con etiquetas de colores + defectos visuales · v82 (2026-12-20)

**Orden de Ángel (20 dic 2026, 15:49 AST, con 3 capturas de su iPhone sobre la vista previa):** (1) tres defectos visuales que quedaban — el encabezado de «Diagnóstico» roto, una caja bordeada vacía en «Seguridad → Intentos fallidos» y la verificación del formulario de edición de Productos; (2) un HISTORIAL ÚNICO donde aparezca todo movimiento (cambios, borrados, inicios de sesión, ocultaciones, bloqueos de cuenta…) con etiquetas de diferentes colores según lo hecho.

**Alcance cumplido:** solo el Centro de Soporte (presentación + lectura de fuentes que ya existen). Ni lógica de reservas/precios/bebidas, ni paneles de barberos, ni notificaciones. Producción (goatstylesalon.com) **no se tocó**: sigue en **v75**. Todo esto está solo en la vista previa.

---

## 1. Encargo 1 — defectos visuales corregidos

### (a) Encabezado de «Diagnóstico» roto → patrón común corregido

**Qué se veía:** «Copiar reporte» montado encima del título «Diagnóstico» y el botón dorado «Revisar todo» tapando la descripción.

**Causa:** el encabezado de panel (`.cs-panel-head`) era un flex **sin envolver**: icono + títulos + acciones en una sola fila. En un ancho de ~390px las acciones no cabían junto al título, la columna de títulos se estrangulaba (flex:1 sin base) y los botones se montaban sobre el texto.

**Corrección (en el componente común, no caso por caso):**
- `.cs-panel-head` ahora envuelve (`flex-wrap:wrap`); `.cs-panel-titles` tiene base flexible (`flex:1 1 150px`) y corte de palabras; `.cs-panel-actions` gana `min-width:0; max-width:100%`.
- A ≤700px, regla explícita: las acciones del encabezado bajan **siempre** a su propia fila completa (`flex:1 1 100%`), debajo de título y descripción, y el encabezado alinea arriba. Orden garantizado en cualquier ancho: título / descripción / acciones.

**Barrido del patrón (a) en todo el Centro:** el encabezado lo genera UN solo componente (`panel()` en `soporte-secciones.js` y su gemelo en `soporte-fases.js`, misma estructura icono → títulos → acciones). Los paneles con acciones en el encabezado son: Diagnóstico (2 botones), Velocidad, Sincronización, Memos (contador), Búsqueda manual (3 botones fantasma), Emergencia (chips) y los `panelNC` («No conectado»). Todos quedan cubiertos por la misma regla; ninguno necesita arreglo individual. Una prueba DOM verifica que en Diagnóstico los tres bloques son hermanos en ese orden y que ningún botón vive dentro del bloque del título.

### (b) Caja bordeada vacía en «Intentos fallidos» → era la fecha sin etiqueta

**Qué era:** el `<input type="date" id="cs-att-fecha">` de la barra de filtros de Intentos fallidos. Sin etiqueta y sin valor, iOS lo pinta como una caja bordeada vacía (el valor de una fecha vacía no muestra texto), y el `width:100%` de la regla genérica de controles lo estiraba sin control dentro de la barra flex.

**Corrección:** la fecha va ahora dentro de `<label class="cs-toolbar-date">` con su rótulo visible **«Fecha»**, ancho controlado (`flex:0 1 190px`) y reglas para que el valor/indicador de fecha se pinte en el color del texto del tema oscuro.

**Barrido del patrón (b):** se revisaron TODAS las fechas y selects de filtro del Centro:
- Fechas de barra sin etiqueta: solo había **dos** — la de Intentos (`cs-att-fecha`) y su gemela de Errores (`cs-err-desde`), que recibe la misma corrección con rótulo **«Desde»**. Todas las demás fechas del Centro ya nacen dentro de `campo()` con su etiqueta (memos, cumpleaños, rangos de búsqueda).
- Selects de filtro de los módulos nuevos (Historial, Citas, Personas, Inventario…): todos pintan sus opciones con texto y comparten la clase `.cs-select` del sistema (fondo inset, flecha propia, opciones con color de texto del tema). Ninguno reproduce el «control vacío»; el único control sin texto visible era la fecha.

### (c) Productos — formulario de edición dentro de su tarjeta ✅ verificado

El formulario que abre «Más» en un producto (Precio, URL de la imagen, Visible en la tienda…) vive en `.cs-edit-box` dentro de `.cs-item-extra` (el área a ancho completo de su fila), con `box-sizing:border-box` global y rejilla de campos que colapsa a una columna. Se verificó su estructura y se le añadió el blindaje explícito: `.cs-edit-box{max-width:100%;min-width:0}` y `.cs-edit-slot{max-width:100%;min-width:0}`, para que ningún campo pueda empujarla fuera de la tarjeta en móvil. Una prueba DOM abre el formulario real y comprueba que la caja, el campo Precio, el de la imagen y el botón Guardar quedan dentro de la fila del producto. (La misma caja sirve a las ediciones de Citas y Clientes: la garantía es común.)

---

## 2. Encargo 2 — el Historial único con etiquetas de colores

La pestaña «Historial y Deshacer» de Papelera es ahora **una sola línea de tiempo** que agrega **todas las fuentes reales que ya existen**, ordenada de lo más reciente a lo más viejo (hora de Puerto Rico, como pinta el Centro), cada evento con **quién, qué hizo, sobre qué, cuándo y su etiqueta de color**. Tope de lectura: 300 de auditoría + 100 sesiones + 100 intentos + 100 bloqueos + 150 avisos; se muestran los 400 más recientes.

### Fuentes agregadas (todas reales y verificables hoy)

| Fuente | Qué aporta |
|---|---|
| `audit_log` | Acciones del Centro con antes/después: crear/editar/borrar/restaurar de la Fase 1, acciones con nombre propio de los módulos (citas, clientes, barberos, inventario, seguridad…), inicios/cierres de sesión del Centro, sesiones de soporte. **Por aquí pasan también `maintenance.set`** (áreas de mantenimiento y los tres botones de emergencia) y los interruptores de Funciones. |
| `staff_sessions` | Inicios de sesión del personal; la persona se resuelve por su perfil (nombre/correo). |
| `login_attempts` | Intentos fallidos por correo (fila agregada: el evento es su **último** intento, con total, IP y dispositivo). |
| `account_locks` | Bloqueos de cuenta (cuándo, intentos, estado). |
| `notifications_log` | Registro de entrega de avisos: enviado, fallido, programado, cancelado (con destinatario, audiencia y error si lo hubo). |

**Deduplicación honesta:** la acción `notification.send` de la auditoría **no** se pinta desde `audit_log`, porque su registro de entrega es la fila de `notifications_log` — sería el mismo aviso dos veces. Las acciones administrativas sobre avisos (`avisos.*`, aviso de prueba a un cliente) sí aparecen como eventos propios.

**Si una fuente no responde**, la línea sigue con las demás y el panel lateral la marca «No conectado»; si falla la auditoría (la fuente principal), se muestra el error. Nada se inventa: sin fila en la fuente, no hay evento.

### Leyenda de colores (vive en la propia vista, panel «Leyenda de colores»)

| Etiqueta | Color | Cuándo |
|---|---|---|
| Creado | Verde (`ok`) | Algo nuevo aparece en el sistema |
| Editado | Azul (`info`) | Alguien cambió datos de un registro |
| Borrado | Rojo (`error`) | Un registro se movió a la Papelera |
| Borrado definitivo | Rojo intenso (`block`) | Un registro se eliminó para siempre desde la Papelera |
| Restaurado / Deshacer | Turquesa (`teal`) | Un registro volvió de la Papelera / se revirtió un movimiento |
| Ocultado | Violeta (`violet`) | Algo se desactivó u ocultó (producto, barbero, descuento…) — se detecta también cuando una edición deja el registro inactivo |
| Sesión | Gris/dorado suave (`soft`) | Inicio o cierre de sesión del personal |
| Intento fallido | Naranja (`orange`) | Un intento de acceso no pasó |
| Bloqueo | Rojo intenso (`block`) | Una cuenta quedó bloqueada por intentos |
| Desbloqueo | Turquesa (`teal`) | Una cuenta volvió a poder entrar |
| Mantenimiento / Emergencia / Interruptor | Dorado fuerte (`gold`) | Áreas de mantenimiento, botones de emergencia y funciones encendidas/apagadas |
| Sesión de soporte | Rosa (`pink`) | Sesión de soporte sobre el panel de un barbero |
| Aviso | Celeste (`sky`) — la etiqueta fina varía: enviado = celeste, fallido = rojo, programado = ámbar, cancelado = gris | Avisos del registro de envíos |
| Seguridad | Violeta (`violet`) | P. ej. restablecimiento de contraseña |

Los tonos nuevos (turquesa, violeta, naranja, bloqueo, rosa, celeste, suave) son variables del sistema (`--cs-teal`, `--cs-violet`, …) en la misma familia oscura/dorada; el icono guía de cada fila comparte el color de su etiqueta, y las píldoras llevan el blindaje anti-desborde de la v81 (`.cs-hist-row .cs-chip` puede partirse antes que empujar la fila).

### Filtros

Sobre los controles existentes del Historial (buscador + select, en `.cs-filters` con `campo()`): **Buscar** (persona, registro, aviso, acción), **Etiqueta** (solo los tipos presentes en la línea) y **Persona** (todas las personas que aparecen, incluidas las cuentas de intentos/bloqueos y el registro de avisos).

### «Deshacer» — intacto

Sigue existiendo para exactamente los mismos eventos de auditoría que ya lo soportaban (borrar/restaurar/editar con foto/crear en las 8 tablas de la Papelera), con su confirmación y su registro. Los eventos de las demás fuentes son de solo lectura, como corresponde a un registro.

### Qué se completa con el SQL de la Fase 1

La vista lo dice en su panel «Fuentes de este historial»: los cambios que los barberos hagan **desde sus propios paneles** se sumarán solos a esta misma línea cuando se aplique el SQL de la Fase 1, porque sus disparadores escriben en `audit_log` con los verbos crear/editar/borrar/restaurar — y `clasificarAudit` ya los clasifica con su color sin tocar una línea. Hoy el historial muestra lo que ya se registra de verdad: el Centro, los accesos y el registro de avisos.

---

## 3. Pruebas

- Nueva suite `tests/historial-v82.test.cjs` (10 pruebas): reglas CSS del apilado de encabezados y de la fecha etiquetada; guardias de código (ninguna fecha de barra sin etiqueta; `panel()` con títulos antes que acciones en ambos archivos); clasificación pura con su mapeo de color (incluye emergencia por `maintenance.set`, ocultado por edición que desactiva, y la deduplicación de `notification.send`); conversión de las demás fuentes y orden de la línea; y DOM en jsdom (Supabase falso): el Historial pinta **9 eventos de las 5 fuentes** con su chip y color correctos, la leyenda y el panel de fuentes están en la vista, los filtros por etiqueta y por persona reducen la línea (9 → 1 → 9 → 2), el borrado conserva su «Deshacer», el encabezado de Diagnóstico separa títulos y acciones, la fecha de Intentos lleva su etiqueta «Fecha», y el formulario de Productos queda dentro de su tarjeta.
- **Suite completa: 204 pruebas, 195 pasan, 9 fallan — exactamente los 9 fallos de línea base aceptados** (reservas en línea/perfil/ui, ajenos al Centro). **Cero regresiones.**
- Las suites de versión se actualizaron a v82 (`fases-2-10`, `staff-refresh-button`).

## 4. Congelamiento de notificaciones — intacto

- `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅ (idéntico)
- `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅ (idéntico)
- El Historial solo **lee** `notifications_log` (como ya hacía la consulta de Avisos de la v79/v80); no se tocó `push_tokens`/`register_push_token`, tablas/RLS de notificaciones ni la parte push del SW (el SW solo cambia su nombre de caché a `goat-style-v82` y el comentario de ronda).

## 5. Versiones y archivos

- SW: `goat-style-v82`; cache-busts del Centro en `centro-soporte.html` (css `20261220g`, secciones `20261220f`, fases `20261220d`).
- Archivos tocados: `centro-soporte.css`, `centro-soporte.html`, `soporte-secciones.js`, `soporte-fases.js`, `sw.js`, `tests/historial-v82.test.cjs` (nueva), `tests/fases-2-10.test.cjs`, `tests/staff-refresh-button.test.cjs` y este informe.
- **Producción sigue en v75.** La confirmación visual final es, como siempre, el iPhone de Ángel sobre la previa.

## 6. ⚠️ Qué NO tocar al revisar la vista previa

Sin cambios respecto a la v80/v81: la previa comparte el Supabase de producción. El Historial nuevo es **solo lectura** salvo el botón «Deshacer» de los eventos de auditoría, que revierte acciones reales. Recorrer las secciones y abrir el Historial es seguro; confirmar acciones (emergencias, interruptores, restaurar/purgar, deshacer, fusionar, transferencias, envíos) escribe de verdad en los datos reales del salón.
