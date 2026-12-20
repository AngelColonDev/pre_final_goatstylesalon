# INFORME v85 — Ritmo vertical entre paneles del Centro de Soporte

**Fecha:** 20 de diciembre de 2026 · **Alcance:** solo vista previa
(`pre_final_goatstylesalon`, GitHub Pages). **Producción sigue en v75, intacta.**

## El reporte de Ángel

Captura de su iPhone, «Sistema y Seguridad → Seguridad»: el panel
«Cuentas bloqueadas» y el panel «Intentos fallidos» se tocaban borde
con borde, sin espacio entre ellos — se veían como una sola pieza
pegada. La rejilla de estadísticas de arriba SÍ respiraba bien.

## Causa confirmada (en el código)

El ritmo vertical del Centro solo existía en `.cs-section-body`
(`display:flex; flex-direction:column; gap:1.1rem`), que separa
**únicamente a sus hijos directos**. Pero:

- `.cs-panel` no tiene ningún margen, y `.cs-metrics` tampoco.
- Las pestañas `[data-cs-pane]` (donde vive Seguridad desde la v80)
  son cajas de bloque comunes: sus hijos — métricas, paneles,
  `.cs-split` — se apilaban sin separación alguna.
- Lo mismo en los montajes de las fases: `#cs-hist-side` pintaba
  tres paneles concatenados (Leyenda, Deshacer, Fuentes), y
  `#cs-cl-main`, `#cs-ba-main`, `#cs-ci-main`, `#cs-av-main`,
  `#cs-es-main`, `#cs-fn-main`, `#cs-inv-main` apilaban métricas y
  paneles pegados de la misma manera.

No era un margen que colapsa: era que **fuera del hijo directo de
`.cs-section-body` no existía ritmo en absoluto**.

## El arreglo (solo `centro-soporte.css`)

Una sola regla agrupada nueva, «Ritmo vertical entre piezas», que
convierte en columna flex con `gap:1.1rem` — el mismo aire de
`.cs-section-body` — a **todos** los contenedores de apilado del
Centro:

- Pestañas: `[data-cs-pane]` (Seguridad, Estado, Papelera,
  Historial, Notificaciones → Enviar/Consulta, Personas →
  Clientes/Barberos).
- Anfitriones: `[data-cs-estado]`, `[data-cs-avisos]`,
  `[data-cs-historial]`, `[data-cs-personas-clientes]`,
  `[data-cs-personas-barberos]`.
- Montajes de fases: `#cs-hist-main`, `#cs-hist-side`,
  `#cs-ci-busca`, `#cs-ci-prob`, `#cs-ci-main`, `#cs-ci-side`,
  `#cs-cl-main`, `#cs-ba-main`, `#cs-ba-trash`, `#cs-av-main`,
  `#cs-es-main`, `#cs-fn-main`, `#cs-inv-main`, `#cs-inv-extra`.

Acompañan tres ajustes del mismo bloque:

- Los banners `.cs-note-info` / `.cs-note-warn` que ya traían
  `margin-bottom:1rem` lo ponen a 0 cuando son hijos directos de
  un contenedor con ritmo (Avisos, Funciones/Mantenimiento,
  pestañas): un solo aire, nunca doble.
- `#cs-trash-modal:empty{display:none}`: el montaje del modal de
  la Papelera no ocupa fila ni deja el hueco del gap mientras
  está vacío.
- `.cs-panel-body > .cs-error-box:not(:last-child)` gana
  `margin-bottom:1rem`: un aviso «No conectado» dentro de un
  panel, seguido de más contenido, respira con el mismo aire.

## Auditoría de las 16 secciones

- **Con el defecto (pegadas) y corregidas por la regla común:**
  Sistema y Seguridad (pestañas Seguridad y Estado), Papelera e
  Historial (pestaña + columnas `#cs-hist-main`/`#cs-hist-side`),
  Personas → Clientes y Barberos (`#cs-cl-main`, `#cs-ba-main`,
  `#cs-ba-trash` y sus anfitriones), Centro de Citas
  (`#cs-ci-main`/`#cs-ci-side`; `#cs-ci-busca`/`#cs-ci-prob`
  quedan cubiertos), Inventario (`#cs-inv-main`/`#cs-inv-extra`),
  Notificaciones → Consulta de avisos (`#cs-av-main` y su
  anfitrión), Mantenimiento → Funciones (`#cs-fn-main`).
- **Ya respiraban y no se tocaron:** las vistas que pintan directo
  en `.cs-section-body` (su gap ya separaba: Resumen usa además
  sus márgenes propios, Memos, Diagnóstico, Velocidad,
  Sincronización, Mantenimiento, Usuarios, Legal, Versión), las
  rejillas con gap propio (`.cs-stats`, `.cs-metrics`,
  `.cs-split`, `.cs-cols`, `.cs-mant-grid`) y la Sesión de
  Soporte, cuyo cuerpo ya trae márgenes en cada pieza (banner
  1rem, tarjetas .5rem, subtítulos).
- **Dentro de los paneles:** el estado vacío en cuerpo `flush` ya
  tenía `margin:1.1rem` (v80); el «No conectado» seguido de
  contenido gana su respiro con la regla de arriba. El interior
  de ningún panel cambió.

## Lo que NO se tocó

- Ni lógica, ni textos, ni datos: solo CSS de presentación y los
  busts de versión (SW `goat-style-v85`, CSS `?v=20261220j`).
- Rondas v80–v84 intactas: la guardia `overflow-x:clip` y los
  campos a 16px de la v84 siguen verificados por prueba.
- **Notificaciones byte-idénticas:**
  - `notifications.js` — md5 `ec6b93fd701b68dbf7e91a66cddab14f` ✅
  - `supabase/functions/send-push/index.ts` — md5 `4bf25e52bada07912ec3a88e127d0c99` ✅
- Paneles de barberos y el resto del sitio: sin cambios.

## Pruebas

- Nueva suite `tests/espaciado-v85.test.cjs` (7 pruebas): la regla
  agrupada existe con los 20 contenedores y el gap de la sección;
  sin doble aire en banners; en DOM con la hoja real, la pestaña
  de Seguridad y la columna del Historial computan como columna
  flex con gap de 1.1rem (17.6px), y una pestaña oculta sigue
  oculta (`[hidden]` con `!important` manda sobre el
  `display:flex`); blindaje v84 presente; md5 de notificaciones.
- Las aserciones de versión del SW de las rondas anteriores se
  actualizaron a v85, como en cada ronda.
- **Suite completa: 227 pruebas, 218 pasan, 9 fallan = exactamente
  la línea base aceptada. Cero regresiones.**
- Honestidad de siempre: jsdom no hace layout real; verifica
  declaraciones y estilos computados. La confirmación visual
  final es el iPhone de Ángel sobre la vista previa.
