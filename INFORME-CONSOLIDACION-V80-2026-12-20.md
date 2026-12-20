# INFORME — Consolidación y pulido del Centro de Soporte · v80 (2026-12-20)

**Orden de Ángel (20 dic 2026, 15:09 AST, tras revisar la v79):** «Hay cosas que pueden ir en una función. Por ejemplo avisos puede ir en notificaciones. Historial y deshacer puede ir en papelera. etc. hay cosas que se ven pegadas, textos mal ubicados en el panel. Arregla todo eso. Porque hay muchas secciones que pueden estar en 1 y arreglar el css».

**Alcance cumplido:** reorganización + acabado visual. **Ninguna funcionalidad de la v79 se perdió** y no se cambió lógica: los pintores son los mismos; solo cambió dónde viven. Producción (goatstylesalon.com) **no se tocó**: sigue en **v75**. Todo esto está solo en la vista previa.

---

## 1. Mapa final de secciones (de 22 a 16)

El Centro queda con **16 secciones** (13 originales + Citas + Personas + Inventario). Las 9 tarjetas sueltas de las Fases 2–10 desaparecen como secciones y viven dentro de las existentes:

| Antes (v79, tarjeta suelta) | Ahora (v80) |
|---|---|
| Historial y Deshacer (F2) | Pestaña **«Historial y Deshacer»** dentro de **Papelera** (pestañas Papelera \| Historial). La restauración en cascada se queda en la pestaña Papelera. El botón «Ir a la Papelera» del panel lateral del Historial ahora cambia a la pestaña hermana sin salir de la sección. |
| Avisos (consulta) (F6) | Pestaña **«Consulta de avisos»** dentro de **Notificaciones** (pestañas Enviar y programar \| Consulta de avisos). Solo se integró la VISTA de consulta: el sistema de envío no se tocó (ver §4). |
| Funciones del sitio (F9) | Dentro de **Mantenimiento**, debajo de las áreas y junto a los botones de emergencia de la v78: modo por áreas + emergencias + interruptores en una sola casa. |
| Estado del sistema (F7) | Pestaña **«Estado del sistema»** dentro de la sección renombrada **«Sistema y Seguridad»** (pestañas Seguridad \| Estado del sistema). |
| Clientes (gestión) (F4) | Pestaña **«Clientes»** de la nueva sección **Personas**. |
| Barberos (gestión) (F4) | Pestaña **«Barberos»** de **Personas**. |
| Sesión de Soporte (F10) | Ya no es sección: se lanza desde la lista de barberos con el botón **«Ver su panel»** (solo en barberos con cuenta vinculada, como antes), con el mismo flujo de siempre: confirmación con resumen → inicio registrado en el historial → capa de solo lectura con banner dorado que se cierra sola a los 15 minutos. |
| Centro de Citas (F3) | Se queda como sección propia (trabajo diario), ahora con su layout de dos columnas funcionando (ver §2). |
| Inventario (F5) | Se queda como sección propia (trabajo diario). |

**Cómo está hecho (sin tocar lógica):** el núcleo (`soporte-core.js`) ganó un componente de pestañas reutilizable (`api.tabsHTML` / `api.wireTabs`, clases `cs-tabs`/`cs-tab`). `soporte-fases.js` ya no registra las secciones sueltas: convierte sus renders en pintores (`pintarHistorial`, `pintarAvisos`, `pintarEstado`, `pintarFunciones`, `pintarClientes`, `pintarBarberos`) y los expone en `window.GOATSupportFases`; las secciones anfitrionas de `soporte-secciones.js` los enganchan en sus pestañas/interiores con carga perezosa (la vista se pinta la primera vez que se abre la pestaña). Los repintados que antes reabrían la sección vieja (`openSection('clientes-cs')`, etc.) ahora repintan la vista en su sitio, sin perder la pestaña activa.

**Dos desviaciones menores, documentadas:**
1. **Contadores (badges) que desaparecen con su tarjeta:** el Historial tenía un contador de «movimientos de las últimas 24 h» y Avisos uno de «avisos fallidos». Al dejar de ser tarjetas, esos dos contadores ya no se muestran en la rejilla. Papelera conserva su contador (registros en la papelera) y Notificaciones el suyo (avisos programados). No se fusionaron contadores porque cada uno cuenta una cosa distinta y mezclarlos habría cambiado el significado de los existentes.
2. **Dos textos de ubicación actualizados** (eran falsos tras mover las piezas; es lo que Ángel llamó «textos mal ubicados»): la nota de Funciones ya no dice «los botones de emergencia siguen en la sección Mantenimiento» sino «están en esta misma sección, justo arriba»; y la nota de la capa de Sesión de Soporte ahora indica «Citas o Personas → Barberos». Ningún otro texto funcional cambió.

---

## 2. Correcciones visuales (el «se ve pegado»)

La causa principal del aspecto de «apéndice» era real y medible: **los pintores de la v79 usaban clases CSS que no existían en `centro-soporte.css`**, así que piezas enteras se pintaban con el estilo crudo del navegador o sin layout:

| Defecto encontrado | Corrección |
|---|---|
| `.cs-filters` usada 10 veces (barras de filtros de Historial, Citas, Clientes, Barberos, Inventario…) **sin ninguna regla** | Nueva regla: rejilla de campos alineados por la base, con el mismo espaciado del sistema. |
| `.cs-input` / `.cs-select` usados en 23 campos **sin regla propia**: dentro del cuerpo se salvaban por los selectores genéricos, pero en los **modales** (editar cita, fusionar, transferir…) salían con el estilo del navegador | Reglas nuevas idénticas al sistema (fondo inset, borde fuerte, radio 8px, foco dorado con anillo); el select gana su flecha en SVG como el resto. |
| `.cs-cols` (dos columnas principal + lateral de Historial y Centro de Citas) **sin regla**: las columnas se apilaban sin layout | Nueva regla: rejilla 1fr + 340px que colapsa a una columna bajo 1100px, como `.cs-split`. |
| `.cs-actions` (filas de botones de las fases) **sin regla**: botones pegados al texto | Nueva regla: fila flexible con separación del sistema. |
| `.cs-note-info` / `.cs-note-warn` (banners de Funciones y de la capa de Sesión) **sin regla**: caían en la `.cs-note` del login (texto pequeño y tenue) | Banners con marco propio: fondo y borde info/warn del sistema, texto legible. La `.cs-note` del login no se tocó. |
| El bloque de CSS de la v79 traía **colores escritos a mano** (`#26262c`, `#9a9aa2`, `#d4af37` suelto, grises propios) y radios distintos (`.7rem`, `.6rem`) | Todo el bloque usa ahora las **variables del sistema** (`--cs-gold`, `--cs-inset`, `--cs-faint`, `--cs-radius`, `--cs-radius-sm`…); fuera los valores de respaldo duplicados (`var(--x, #…)`). |
| `.cs-subh` (subtítulos de las fases) en dorado y con métrica propia, distinto de los `h4` del resto del Centro | Igualado a los encabezados del sistema: color de texto, 1.03rem, misma métrica que `.cs-section-body h4`. |
| El banner de la Sesión de Soporte usaba un **gradiente** dorado, único en todo el Centro | Dorado sólido `var(--cs-gold)`, como el resto de acentos. |
| «No conectado» de las fases con gris propio (`#9a9aa2`) | Mismo gris del sistema en todo el Centro: chip `t-nc` y texto `.cs-nc-text` en `var(--cs-faint)` sobre `var(--cs-inset)`. |
| `.cs-cliente-op:hover` con `#d4af37` escrito a mano | `var(--cs-gold)`. |
| Sin componente de pestañas: cada integración habría inventado el suyo | `.cs-tabs` / `.cs-tab` nuevos en el cuerpo principal del CSS (no en un bloque aparte): pastillas del sistema, activa en dorado suave, y en móvil fila deslizable sin partirse. |

**Revisión de textos mal ubicados, sección por sección:** Papelera (la nota de la papelera queda dentro de su pestaña, no flotando sobre las pestañas), Notificaciones (el formulario de envío y su historial quedan agrupados en su pestaña), Mantenimiento (héroe → emergencias → áreas → interruptores, en ese orden y con un solo flujo visual), Sistema y Seguridad (métricas y paneles intactos dentro de su pestaña), Personas (cada gestión en su pestaña, con su propio scroll de contenido). En móvil las secciones consolidadas usan el mismo marco fijo del Centro y las pestañas no se rompen (fila horizontal deslizable). No se detectaron etiquetas cortadas tras la unificación: los campos de filtros y modales comparten ahora el mismo ancho y la misma altura mínima (40px) que el resto del panel.

**CSS huérfano:** tras el refactor se verificó clase por clase que todo el bloque de las fases sigue en uso (las que parecían huérfanas —`.cs-ss-*`, `.cs-fuse-group`, `.cs-flag-msg`, `.cs-test-dato`, `.cs-rowline`, `.cs-quote`, `.cs-pre`— las siguen usando los pintores en su nueva casa). No quedó CSS duplicado entre el bloque viejo y el nuevo: el bloque de la v79 se reescribió en sitio, no se añadió otro encima.

---

## 3. Pruebas

- Suite actualizada a la estructura v80 (`tests/fases-2-10.test.cjs` reescrito en sus partes de estructura y de jsdom; `tests/staff-refresh-button.test.cjs` a v80).
- **Resultado total: 186 pruebas, 177 pasan, 9 fallan — exactamente los 9 fallos de línea base aceptados** (los mismos de la v79: reservas en línea/perfil/ui, ajenos al Centro de Soporte). **Cero regresiones nuevas.**
- Las pruebas de jsdom (Supabase falso, sin tocar la base viva) verifican la consolidación de verdad: la rejilla muestra **16 tarjetas** y ninguna de las sueltas; Papelera abre su pestaña Historial con «Deshacer»; Notificaciones abre su pestaña Consulta con Firebase «No conectado» y el conteo de dispositivos; Mantenimiento pinta emergencias + interruptores con sus «No conectado»; Personas pinta Clientes, cambia a Barberos y Gabriel trae «Ver su panel»; Sistema y Seguridad abre su pestaña Estado con las pruebas de conexión.

## 4. Congelamiento de notificaciones — intacto

La integración de la Fase 6 es **solo la vista de consulta dentro de la sección**, autorizada por Ángel en esta orden. El sistema sigue congelado:

- `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅ (idéntico)
- `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅ (idéntico)
- Sin cambios en `push_tokens`/`register_push_token`, tablas/RLS de notificaciones ni la parte push del SW (el SW solo cambia su nombre de caché a `goat-style-v80` y el comentario de ronda). El comportamiento de envío existente no cambia: el formulario, las programadas y el historial de la pestaña «Enviar y programar» son el código de siempre, sin una línea tocada.

## 5. Versiones y archivos

- SW: `goat-style-v80`; cache-busts del Centro actualizados en `centro-soporte.html` (css `20261220e`, core `20261220d`, secciones `20261220e`, fases `20261220b`).
- Archivos tocados: `soporte-core.js`, `soporte-secciones.js`, `soporte-fases.js`, `centro-soporte.css`, `centro-soporte.html`, `sw.js`, `tests/fases-2-10.test.cjs`, `tests/staff-refresh-button.test.cjs`.
- **Producción sigue en v75.** La subida a producción sigue esperando la misma ventana de siempre (SQL de la Fase 1 + notas, con Ángel presente).

## 6. ⚠️ Qué NO tocar al revisar la vista previa

La previa comparte el **Supabase de producción**: abrir secciones y mirar es seguro, pero estos botones **escriben de verdad** en los datos reales del salón, también desde la previa:

- **Mantenimiento → Botones de emergencia** y los interruptores de áreas/funciones: bloquean el sitio público real.
- **Papelera**: Restaurar, Restaurar con sus registros y Eliminar para siempre actúan sobre registros reales. **Historial → Deshacer** revierte acciones reales.
- **Personas → Barberos**: Desactivar, Transferir citas futuras, Desbloquear cuenta y «Ver su panel» (esta última solo mira, pero su inicio queda registrado en el historial real).
- **Personas → Clientes**: editar y fusionar fichas escribe de verdad.
- **Centro de Citas**: editar, reactivar, liberar horario, mover/cancelar en emergencia y reenviar confirmaciones son reales (el reenvío manda avisos de verdad).
- **Inventario**: ajustes de stock, corregir ventas y precios escriben de verdad.
- **Notificaciones → Enviar y programar**: envía push reales (sin cambios en esta ronda, pero el aviso aplica igual que siempre). La pestaña **Consulta de avisos** es de solo lectura salvo dos botones que ya existían en la v79: cancelar un aviso programado (marca el registro) y reenviar un aviso fallido (manda push real por la vía existente).
- **Sistema y Seguridad**: Desbloquear y Cerrar sesión actúan sobre cuentas reales.

Para la revisión visual basta con entrar, recorrer las 16 secciones y abrir las pestañas nuevas sin confirmar ninguna acción.
