# INFORME — Arreglo visual de filas del Centro de Soporte · v81 (2026-12-20)

**Reporte de Ángel (20 dic 2026, 15:28 AST, con dos capturas de su iPhone sobre la vista previa):** «hay textos pegados, textos que salen» — en la lista de Clientes (sección Personas) y en «Fusionar duplicados» las filas se veían rotas en el móvil.

**Alcance cumplido:** solo estructura y CSS de presentación. Ni lógica, ni textos funcionales, ni datos. Producción (goatstylesalon.com) **no se tocó**: sigue en **v75**. Todo esto está solo en la vista previa.

---

## 1. La causa (confirmada en el código)

**«Fusionar duplicados» (la rotura grave, captura 2).** La etiqueta `.cs-check` es un `display:flex` cuyo contrato de diseño —el que ya cumplía la casilla de Notificaciones— es `input` + un `<span>` en columna (`<strong>` en su línea y `<small>` con los datos debajo). Los pintores de la v79, en cambio, soltaban tras el radio el nombre en `<strong>`, los separadores «·» y el correo como **nodos de texto sueltos**. En un flex, cada corrida de texto es un **ítem flex anónimo** independiente, y la etiqueta no envuelve líneas:

- el ítem del nombre se estrangulaba hasta su palabra más larga → «Ángel / A. / Colón / Negrón» en columna estrecha;
- el ítem del correo es una sola palabra larga sin puntos de corte y sin `overflow-wrap` → se salía por la derecha y quedaba cortado;
- los separadores «· — ·» quedaban flotando como ítems propios entre columnas.

**Fila de cliente (captura 1).** La fila `filaUI` era casi sana (el bloque principal ya tenía `min-width:0` y el meta `overflow-wrap:anywhere`), pero la **píldora de estado de avisos iba pegada al final de la línea de contacto**, tras un «·» colgando, en vez de ir en su propia línea; y faltaban las garantías comunes (`min-width:0` en acciones y en los hijos del título) para que ningún token largo empuje la fila fuera de una pantalla de ~390px.

## 2. El arreglo

**Pintores (`soporte-fases.js`) — misma información, otra estructura:**
- **Fusionar duplicados de clientes:** cada opción es ahora `input + <span><strong>Nombre</strong><small>teléfono · correo · N cita(s) — conservar esta</small></span>` — nombre en su línea, datos debajo, «— conservar esta» como texto secundario en su sitio.
- **Fusionar duplicados de productos (Inventario):** la misma estructura (`<strong>Conservar:</strong>` + `<small>stock · precio · barbero</small>`), con todas las palabras originales.
- **Fila de cliente:** la píldora de avisos sale del meta y va en su propia línea (bloque `body` de la fila); la fila usa la clase nueva `cs-fila-persona`. La fila de barbero (misma sección Personas) usa la misma clase.
- **Dos etiquetas de una línea** (avisar en la emergencia de citas y en la transferencia de barbero) envuelven su texto en el `<span>` del contrato, como ya hacía la de Notificaciones.

**CSS (`centro-soporte.css`):**
- `.cs-check span`: `flex:1 1 auto; min-width:0` — la columna de texto puede encogerse.
- `.cs-check small` y `.cs-check strong`: `overflow-wrap:anywhere` — un correo jamás desborda la tarjeta.
- `.cs-check input`: `flex:none` — el radio no se encoge. `.cs-check`: `min-width:0; max-width:100%`.
- `.cs-fuse-group`: `min-width:0` y separación entre opciones consecutivas.
- `.cs-fila-persona`: la píldora (en `.cs-item-body`) con su margen propio y, a ≤700px, los botones en su fila completa debajo (`.cs-item-actions{flex:1 1 100%}`).
- Endurecimiento común de filas: `.cs-item{min-width:0}`, `.cs-item-actions{min-width:0;max-width:100%}`, `.cs-item-title>*{min-width:0}` y corte de palabras en `strong`/`span` del título, `.cs-rowline{overflow-wrap:anywhere}`, `.cs-cliente-op` con `min-width:0`, `flex-wrap` y su `small` con corte.

## 3. Auditoría del mismo patrón en las demás filas del Centro

| Fila / pieza | Estado |
|---|---|
| Fusionar duplicados — Clientes | ❌ Rota (texto suelto en el flex) → **corregida** |
| Fusionar duplicados — Inventario | ❌ Mismo defecto → **corregida** |
| Etiquetas `.cs-check` de emergencia/transferencia | ⚠️ Texto suelto de una sola línea (envolvía, pero fuera del contrato) → **envuelto en su span** |
| Etiqueta `.cs-check` de Notificaciones (programar envío) | ✅ Ya cumplía el contrato (input + span + small); sin cambios |
| Fila de cliente (Personas) | ⚠️ Píldora pegada al contacto → **reestructurada** (clase `cs-fila-persona`) |
| Fila de barbero (Personas) | ✅ Sana (el meta ya envolvía); gana la clase y las garantías comunes |
| Filas de citas (`filaCita`, huérfanas, buscador global) | ✅ Sanas: meta con corte de palabras, acciones que envuelven debajo; se benefician del endurecimiento común |
| Historial y Deshacer | ✅ Sana; el correo del actor va en el título, ahora con corte garantizado en los hijos del título |
| Papelera (filas de registros) | ✅ Sanas: título/motivo con corte de palabras |
| Avisos (fallidos, programados, dispositivos, últimos) | ✅ Sanas: metas con corte; sin correos en las filas |
| Inventario (productos, stock negativo) | ✅ Sanas; metas con corte de palabras |
| Estado del sistema (pruebas y errores) y Funciones (interruptores) | ✅ Sanas: títulos cortos, dato a la derecha en su caja |
| Seguridad / sesiones / usuarios (secciones) | ✅ Sanas: mismo componente `filaUI` y las mismas reglas comunes |
| `.cs-cliente-op` (selector de cliente en citas manuales) | ⚠️ El dato (teléfono/correo) no podía partirse → **endurecida** (`min-width:0`, corte en el `small`) |
| `.cs-rowline` (líneas de citas dentro del buscador) | ⚠️ Sin corte de palabras → **endurecida** |

## 4. Pruebas

- Nueva suite `tests/filas-overflow-v81.test.cjs` (8 pruebas): las reglas CSS clave existen (min-width/corte en la columna de `.cs-check`, fila de persona, acciones); ningún pintor vuelve al patrón de texto suelto (guardias sobre el código fuente); el DOM en jsdom —con datos como los de la captura: tres clientes con el mismo correo largo y nombre largo— pinta las opciones de fusionar **sin nodos de texto sueltos**, con nombre entero en su línea y el correo dentro del `<small>`, y la fila de cliente con la píldora en su línea y sin separador colgando; y el fusionar de Inventario con la misma estructura.
- **Suite completa: 194 pruebas, 185 pasan, 9 fallan — exactamente los 9 fallos de línea base aceptados** (reservas en línea/perfil/ui, ajenos al Centro). **Cero regresiones.**
- Las suites de versión se actualizaron a v81 (`fases-2-10`, `staff-refresh-button`).

## 5. Congelamiento de notificaciones — intacto

- `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅ (idéntico)
- `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅ (idéntico)
- El SW solo cambia su nombre de caché a `goat-style-v81` y el comentario de ronda; la parte push no se tocó.

## 6. Versiones y archivos

- SW: `goat-style-v81`; cache-busts del Centro en `centro-soporte.html` (css `20261220f`, fases `20261220c`).
- Archivos tocados: `soporte-fases.js`, `centro-soporte.css`, `centro-soporte.html`, `sw.js`, `tests/fases-2-10.test.cjs`, `tests/staff-refresh-button.test.cjs`, `tests/filas-overflow-v81.test.cjs` (nueva) y este informe.
- **Producción sigue en v75.** La confirmación visual final es, como siempre, el iPhone de Ángel sobre la previa (la lectura de texto de la URL puede devolver la copia en caché de GitHub Pages unos minutos).

## 7. ⚠️ Qué NO tocar al revisar la vista previa

Sin cambios respecto a la v80: la previa comparte el Supabase de producción. Mirar y recorrer es seguro; confirmar acciones (emergencias, interruptores, restaurar/purgar, deshacer, fusionar, transferencias, envíos) escribe de verdad en los datos reales del salón.
