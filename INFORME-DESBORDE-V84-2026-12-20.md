# INFORME — Desborde horizontal en formularios del Centro de Soporte · v84 (2026-12-20)

**Reporte de Ángel (20 dic 2026, 16:50 AST, captura de su iPhone):** en «Centro de Citas → Editar cita», el campo «Fecha y hora» (datetime-local, «Dec 17, 2026 at 4:00 PM») es **más ancho que su tarjeta** y se sale por la derecha; la vista entera queda corrida (franja negra a la izquierda, barra superior cortada a la derecha). Ángel pidió además: «Ayúdate de Claude para arreglar todo eso» — esta ronda aplica también la lista de verificación de esa consulta (sección 4).

**Alcance cumplido:** solo presentación/CSS y garantías estructurales. Ni lógica, ni textos funcionales, ni datos. Producción (goatstylesalon.com) **no se tocó**: sigue en **v75**. Todo está solo en la vista previa.

---

## 1. La causa inmediata (confirmada)

El `input[type="datetime-local"]` **de iOS Safari impone su ancho intrínseco mínimo** — el que necesita su valor ya formateado («Dec 17, 2026 at 4:00 PM») más el indicador — y **no se deja encoger ni con `width:100%` y `min-width:0`**, que el campo ya tenía (`.cs-input` y la regla de grupo de `.cs-section-body` estaban correctas desde la v80). Sin una guardia global, ese único control empuja el ancho del documento entero: por eso no solo se salía el campo, sino que **toda la página quedaba corrida** y la barra superior se cortaba. La v81 había blindado las *filas*; los *controles nativos de fecha/hora* quedaban fuera de ese blindaje.

## 2. Causas encontradas por vista (auditoría sistemática de todo el Centro)

| Vista / pieza | Estado encontrado | Arreglo |
|---|---|---|
| **Centro de Citas → Editar cita** («Fecha y hora», la captura) | ❌ El datetime-local nativo desbordaba la `.cs-edit-box` y corría la página | Bloque de fecha/hora de Claude (§4.2) + guardia global |
| **Mantenimiento → «Termina»** (datetime-local sin clase, en `campo()`) | ⚠️ Mismo control nativo, mismo riesgo | Cubierto por el mismo bloque (vive en `.cs-section-body`) |
| **Personas → Editar cliente** («Cumpleaños», `date`) | ⚠️ Mismo riesgo con el campo vacío o lleno | Mismo bloque; probado en DOM vacío (§5) |
| **Memos / Buscar memos** («Fecha del hecho», «Fecha exacta», «Desde», «Hasta») | ⚠️ Inputs `date` sin clase | Mismo bloque (`.cs-section-body`) |
| **Notificaciones → programar** («Fecha y hora», datetime-local) | ⚠️ Mismo riesgo | Mismo bloque |
| **Filtros con fechas de la v82** (Intentos fallidos «Fecha», Errores «Desde») | ⚠️ `date` dentro de `.cs-toolbar-date` | Mismo bloque + su etiqueta ya limita el ancho |
| **Seguridad → tablas** (`.cs-table{min-width:540px}` a ≤767px) | ✅ Contenidas: todas las tablas viven en paneles `flush` con `overflow-x:auto` — el scroll es interno del panel, nunca de la página | Sin cambios |
| **Rejillas** (`.cs-form`, `.cs-form-4`, `.cs-stats`, `.cs-kv`, `.cs-split`, `.cs-cols`, `.cs-metrics`, `.cs-perm-grid`, `.cs-mant-grid`, `.cs-grid`, `.cs-filters`) | ⚠️ Pistas con `1fr` pelado (mínimo automático = contenido) y mínimos fijos en px (170/200/250/300px) que en un viewport de ~320–390px pueden imponer ancho | Pistas a `minmax(0,1fr)` y mínimos a `minmax(min(Npx,100%),1fr)`; `min-width:0` en los hijos de todas las rejillas |
| **Selects** (Barbero, Estado, filtros) | ⚠️ Su ancho intrínseco sale de la opción más larga | `display:block` + `nowrap` + `text-overflow:ellipsis` en `.cs-select` y en los selects de `.cs-section-body` (el ancho ya era 100%/min-width:0) |
| **Textos largos** (correos, códigos GS-, URLs) | ✅ Las filas ya partían con `overflow-wrap:anywhere` (v81); quedaban 3 bloques `pre` con `word-break:break-word`, que **no** reduce el min-content en flex/grid | Cambiados a `overflow-wrap:anywhere` (`.cs-section-body pre`, salidas de Historial/versión, `.cs-pre`); `.cs-test-dato` y `.cs-hero-text` ganan el mismo corte |
| **Modales y diálogos** (`.cs-modal`, `.cs-dialog`, `.cs-dialog-lg`, tarjeta de login) | ✅ Ya eran `width:100%` + `max-width` en px (470/440/760/400px): nunca superan el viewport. Sin `100vw` en toda la hoja | Sin cambios |
| **Barra superior** (buscador, conexión, reloj) | ✅ A ≤767px las migas se ocultan, el texto de conexión se abrevia y el buscador es flexible con `min-width:0`; solo le faltaba la fuente a 16px | Fuente del buscador a 16px |
| **Todos los campos del Centro** | ⚠️ Fuente a .97rem/.95rem (~15,5px): iOS hace **zoom automático** al enfocar y la vista «parece corrida» aunque no haya desborde | Todas las clases comunes de campos a **16px**: grupo de `.cs-section-body`, `input:not([type])`, `input[type="file"]`, `.cs-input/.cs-select`, `.cs-field input` (login y modales, que además gana `min-width:0`) |

## 3. La guardia global (y por qué es segura)

```css
html,body{overflow-x:clip}
.cs-app{overflow-x:clip}
.cs-main{min-width:0}
.cs-section-body{min-width:0}
```

- **`clip`, no `hidden`:** `overflow-x:clip` recorta en el borde **sin crear un contenedor de scroll**, así que **no rompe el `position:sticky`** de la barra superior (`.cs-topbar`, sticky dentro de `.cs-shell`) ni el panel lateral (`.cs-sidebar` es `position:fixed` y `.cs-app` no tiene `transform`/`filter` que lo capture). Con `hidden` en un ancestro, el sticky sí se rompería — por eso la prueba vigila que `.cs-app` nunca lleve `overflow-x:hidden`.
- La ventana de sección móvil (`.cs-section`, `position:fixed` con su propio `overflow:auto` a ≤767px) conserva su scroll interno intacto.
- En navegadores sin soporte de `clip` la declaración se ignora y todo sigue como antes: la contención real la dan las reglas de campos y rejillas, no la guardia (ver la advertencia de Claude en §4.12).

## 4. Consulta a Claude — puntos aplicados / ya cubiertos / no aplicables

| # | Punto de Claude | Estado |
|---|---|---|
| 1 | Cadena `min-width:auto`: `min-width:0` en hijos flex/grid y `minmax(0,1fr)` en vez de `1fr` pelado | ✅ **Aplicado**: hijos de `.cs-form/.cs-form-4/.cs-filters` ya lo tenían (inicio de esta ronda); se extendió a `.cs-stats, .cs-kv, .cs-split, .cs-metrics, .cs-perm-grid, .cs-mant-grid, .cs-cols` y **todas** las pistas de varias columnas pasaron a `minmax(0,1fr)` (también en las variantes de media query) |
| 2 | Bloque iOS para date/time/datetime-local (appearance:none, display:block, width/max-width/min-width, min-height:2.75rem, line-height, 16px, text-align:left; `::-webkit-date-and-time-value` sin margen; `::-webkit-datetime-edit{padding:0}`; padre con min-width:0; probar vacío y lleno) | ✅ **Aplicado tal cual** sobre `.cs-section-body` y `.cs-field` (sustituye mi primera versión limitada a ≤1100px: la de Claude cubre también el campo vacío que se aplasta, con su `min-height`). La fuente va como `16px`, equivalente exacto a su `max(16px,1rem)` porque la raíz del Centro no redefine `rem` (vale 16px). El padre `.cs-f` ya llevaba `min-width:0`. Vacío y lleno probados en DOM (§5) |
| 3 | Zoom iOS: todo input/select/textarea a `max(16px,1rem)`; no tocar el meta viewport | ✅ **Aplicado** en su forma equivalente `16px` en todas las clases comunes (ver §2); el meta viewport **no se tocó** |
| 4 | `box-sizing:border-box` global verificado | ✅ **Ya cubierto**: `*{box-sizing:border-box}` es la primera regla de la hoja y `centro-soporte.html` solo carga esta hoja (más las fuentes de Google) |
| 5 | Trampa `fieldset{min-width:0;min-inline-size:0}` | ➖ **No aplicable**: el Centro no usa ningún `<fieldset>` (0 apariciones en `centro-soporte.html`, `soporte-core.js`, `soporte-secciones.js` y `soporte-fases.js`) |
| 6 | Texto sin espacios: `overflow-wrap:anywhere` (no `break-word` ni `break-all`); columnas de texto `flex:1 1 auto + min-width:0`; acciones contenidas | ✅ **Aplicado**: los 3 `word-break:break-word` restantes (bloques `pre`) pasaron a `overflow-wrap:anywhere`; la columna de texto de las filas ya era `.cs-item-main{flex:1 1 240px;min-width:0}` y las acciones `.cs-item-actions` ya llevaban `min-width:0/max-width:100%` con fila propia a ≤700px (v81). No queda ningún `word-break` en la hoja |
| 7 | Selects con opciones largas: bloque, 100%, min-width:0 y ellipsis | ✅ **Aplicado**: el ancho ya estaba; se añadió `display:block;white-space:nowrap;text-overflow:ellipsis` a `.cs-select` y a los selects de `.cs-section-body`. Probado en DOM con una opción de 55 caracteres (§5) |
| 8 | Grids con mínimo fijo (`minmax(320px,1fr)` se sale en iPhone): usar `minmax(min(100%,…),1fr)` | ✅ **Aplicado** a los equivalentes del Centro: `.cs-grid` 250px, `.cs-filters` 210px, `.cs-metrics` 170px, `.cs-perm-grid` 200px, `.cs-mant-grid` 300px — todos con la guarda `min(Npx,100%)` |
| 9 | Anchos fijos px / `100vw` en modales y tarjetas → `width:min(100% - 2rem, Xrem)` / max-width | ✅ **Ya cubierto en forma equivalente**: no existe ningún `100vw` en la hoja; modales, diálogos y la tarjeta de login ya usan `width:100%` con `max-width` (470/440/760/400px), que es el mismo tope sin superar el viewport |
| 10 | Guardia global `overflow-x:clip` en html y body; nunca hidden/auto en ancestros de sticky; nada de `*{min-width:0}` global | ✅ **Aplicado tal cual** (§3): clip en `html`, `body` y `.cs-app`; el `min-width:0` va solo en clases de layout, jamás en el selector universal (la prueba lo vigila) |
| 11 | Medios: `img,svg,video,canvas,iframe{max-width:100%;height:auto}` | ✅ **Aplicado**: `img` ya lo tenía; se añaden `video,canvas,iframe{max-width:100%;height:auto}` y `svg{max-width:100%}` (sin `height:auto` en svg: varios iconos del Centro fijan solo el ancho por CSS y su alto declarado manda) |
| 12 | Advertencia: el clip **esconde el síntoma, no la causa**; WebKit de escritorio no dibuja los controles nativos de iOS | ✅ **Asumida**: la ronda no se apoya en el clip — cada culpable real quedó corregido en su clase (§2) y el clip es solo la red de seguridad. La comprobación final de fecha/zoom es el iPhone real de Ángel (§6) |
| 13 | Datos del peor caso: nombre larguísimo, correo larguísimo, select con opción de 60 caracteres, fechas vacía y llena | ✅ **Aplicado en las pruebas**: el DOM monta el editor con barbero de nombre de 55 caracteres en el select, la cita de «Ángel A. Colón Negrón / angelcolonnegron@gmail.com» con la fecha **llena**, y el «Cumpleaños» **vacío** en Personas (§5) |

## 5. Pruebas

- Nueva suite `tests/desborde-v84.test.cjs` (8 pruebas, todas pasan):
  - CSS: guardia `clip` presente y sin `overflow-x:hidden` en `.cs-app`; bloque de fecha/hora completo (appearance, bloque, min-height, valor sin margen, `::-webkit-datetime-edit{padding:0}`); lista de Claude (sin `word-break`, sin `1fr` pelado en varias columnas, sin mínimos px sin guarda, selects con ellipsis, medios contenidos, `box-sizing` global); todos los campos comunes a 16px; rejillas de formulario sin mínimos que empujen.
  - DOM (jsdom, Supabase falso, sin tocar la base viva): el editor de citas pinta «Fecha y hora» **dentro de su cadena de contención** (`label.cs-f → .cs-filters → .cs-edit-box → .cs-item-extra → .cs-item`), con estilos computados `min-width:0 / width:100% / font-size:16px`, sin anchos fijos en línea en ningún ancestro, y el select de barbero con la opción de 55 caracteres contenido igual; el «Cumpleaños» **vacío** de Personas con las mismas garantías.
- **Suite completa: 220 pruebas, 211 pasan, 9 fallan — exactamente los 9 fallos de línea base aceptados** (reservas en línea/perfil/ui, ajenos al Centro). **Cero regresiones.** Las suites de versión se actualizaron a v84 (`fases-2-10`, `historial-v82`, `papelera-v83`, `staff-refresh-button`).

## 6. Honestidad de la verificación (advertencia de Claude, punto 12)

jsdom **no hace layout real**: no puede medir si un píxel se sale en un iPhone, y el WebKit de escritorio tampoco dibuja los controles nativos de fecha de iOS. Lo que las pruebas verifican es la **estructura** (la cadena de contenedores del campo) y las **declaraciones** que en Safari producen la contención (appearance, anchos, mínimos, fuentes computadas). La confirmación visual final — campo «Fecha y hora» lleno y vacío, sin zoom al tocar ningún campo — es, como siempre, **el iPhone de Ángel sobre la vista previa**.

## 7. Congelamiento de notificaciones — intacto

- `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅ (idéntico)
- `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅ (idéntico)
- El SW solo cambia su nombre de caché a `goat-style-v84` y el comentario de ronda; la parte push no se tocó.

## 8. Versiones y archivos

- SW: `goat-style-v84`; cache-bust del CSS del Centro en `centro-soporte.html`: `20261220i`.
- Archivos tocados: `centro-soporte.css`, `centro-soporte.html`, `sw.js`, `tests/desborde-v84.test.cjs` (nueva), `tests/fases-2-10.test.cjs`, `tests/historial-v82.test.cjs`, `tests/papelera-v83.test.cjs`, `tests/staff-refresh-button.test.cjs` (solo la versión del SW) y este informe.
- **Producción sigue en v75.**

## 9. ⚠️ Qué NO tocar al revisar la vista previa

Sin cambios: la previa comparte el Supabase de producción. Mirar y recorrer es seguro; confirmar acciones (emergencias, interruptores, restaurar/purgar, deshacer, fusionar, transferencias, envíos) escribe de verdad en los datos reales del salón.
