# Documentos legales de GOAT Style Salon — registro de cierre

Este documento interno deja constancia de que los documentos legales de la plataforma quedaron completos y vigentes el **19 de diciembre de 2026** (fecha oficial de publicación; actualizado desde el 1 de diciembre de 2026). Su función es registrar los valores finales utilizados, no solicitar tareas.

## Documentos vigentes

| Documento | Archivo |
|---|---|
| Términos y Condiciones | `terminos.html` |
| Política de Privacidad | `privacidad.html` |
| Política de Cookies y preferencias de cookies | `cookies.html` |
| Política de Reservaciones | `policies.html` |
| Documentos legales del Centro de Soporte (Términos, Privacidad, Cookies, Reservas y Pagos) | `legal.html` (contenido desde la tabla `legal_documents`) |
| Configuración legal compartida | `legal.js` |

## Vigencia y versiones

- Fecha de entrada en vigor: 19 de diciembre de 2026.
- Última actualización: 19 de diciembre de 2026.
- Versión de Términos: 2026-12-19.
- Versión de Privacidad: 2026-12-19.
- Versión de la Política de Reservas: 2026-12-19.
- Versión de Cookies: 2026-12-19.
- Estado de la configuración (`draft` en `legal.js`): `false` — documentos vigentes.

## Valores finales utilizados

**Identidad y contacto**

- Nombre legal: Gabriel Andres Ortiz.
- Nombre comercial: Goat Style Salon.
- Propietario: Gabriel Andres Ortiz.
- Dirección: Barranquitas, Puerto Rico (solo consta el municipio; no se publicó calle ni código postal porque no constan verificados).
- Correo general y de reclamaciones y privacidad: gaby@goatstylesalon.com. Correo de soporte usado en los documentos del Centro de Soporte: support@goatstylesalon.com.
- Teléfono y WhatsApp: 787-218-1068.

**Reglas de reserva**

- Cancelación gratuita: con 2 horas o más de anticipación.
- Cargo por cancelación tardía: ninguno. No se cobra cargo por cancelar; solo se pide avisar con al menos 2 horas de anticipación. Decisión tomada porque la Política de Reservas aprobada no contempla ese cargo y los pagos son solo presenciales, sin depósito ni tarjeta guardada con la que cobrarlo.
- Periodo de tolerancia por tardanza: 10 minutos.
- Consecuencia de ausencia (respaldo en `legal.js`): «Las ausencias repetidas sin aviso pueden limitar tu posibilidad de reservar en línea en el futuro.» El panel de configuración (`settings.booking`) puede actualizar este texto mediante `bookingValue()`.
- Regla de reprogramación (respaldo en `legal.js`): «Puedes cancelar o cambiar tu cita desde la aplicación o llamando al 787-218-1068, idealmente con al menos 2 horas de anticipación, sujeto a disponibilidad.»
- Estado de las citas en línea: quedan en estado PENDIENTE hasta que el barbero las aprueba.
- Pagos: solo presenciales, en la barbería, al momento de recibir el servicio. La plataforma no cobra pagos, depósitos ni anticipos en línea.

**Proveedores**

- Alojamiento del sitio web: GitHub Pages. Decisión tomada porque es el servicio que sirve el sitio en producción; InterServer se mantiene para el dominio y el correo, no para el alojamiento del sitio.
- Base de datos y cuentas: Supabase.
- Correo de cuentas: Supabase con SMTP propio del dominio goatstylesalon.com.
- Notificaciones push: Firebase / Google.
- Formularios: Formspark.
- SMS: no se utiliza. Los avisos llegan por notificación push, correo electrónico y WhatsApp.
- Analítica: no se utiliza analítica de terceros.
- Otros proveedores: ninguno adicional a los mencionados.
- Dominio y correo: InterServer.

**Retención de datos**

Redacciones finales coherentes con la Política de Privacidad aprobada (los datos se conservan mientras sean necesarios para el servicio y los registros comerciales; lo eliminado se borra o anonimiza; los registros técnicos se conservan por un periodo limitado por seguridad). No se fijaron cifras de años en la configuración porque el documento aprobado no las establece; se usaron redacciones por finalidad:

- Historial de citas: mientras sean necesarios para prestar el servicio y mantener los registros comerciales; después se eliminan o se anonimizan.
- Registros de pagos y facturación: mientras sean necesarios para los registros comerciales y para cumplir las obligaciones contables y fiscales aplicables en Puerto Rico; después se eliminan o se anonimizan.
- Registros de seguridad: por un periodo limitado, solo el necesario para la seguridad y el funcionamiento de la plataforma; después se eliminan.
- Datos tras una solicitud de eliminación: el nombre, el contacto y la ficha se borran; el historial de citas se conserva sin nombre ni contacto por el tiempo necesario para los registros comerciales.
- Comunicaciones y solicitudes de soporte: mientras sean necesarias para atender la solicitud y mantener el registro del servicio; después se eliminan.
- Solicitudes de empleo: mientras dure el proceso de evaluación; después se eliminan, salvo que la persona pida que se conserven para futuras vacantes.

## Cambio del 9 de diciembre de 2026 — cuenta automática del cliente

Por orden del dueño, al confirmar una cita en línea se crea la **cuenta automática** del cliente (nombre, correo electrónico y servicio escogido; sin contraseña ni inicio de sesión), para que los avisos dirigidos lleguen solo a ese cliente y para sugerirle sus datos en su próxima visita. La foto de perfil y el cumpleaños son opcionales. Para que las políticas sigan consistentes con el funcionamiento real, se actualizaron los textos que decían que los clientes no tenían cuenta:

- `privacidad.html`: sección 2 (datos al reservar y datos opcionales de la cuenta; la cuenta queda enlazada a la ficha) y sección 10 (al borrar los datos también se borra la cuenta automática y su foto de perfil).
- `terminos.html`: sección 4 (cuenta automática al confirmar, sin registro ni contraseña).
- `policies.html`: sección 1 (la cuenta se crea automáticamente al confirmar).
- `avisos.html`: aviso del formulario de reservar, política de eliminación (la cuenta se crea al reservar y se borra al pedir la eliminación) y lista de «Qué se elimina» (incluye la cuenta automática y su foto de perfil).
- `legal.js`: el resumen antes de confirmar (`bookingSummaryHtml`) incluye la fila «Tu cuenta» con la misma explicación.

Las versiones y la fecha de vigencia no cambian: este cambio entra con el lanzamiento del 19 de diciembre de 2026. El respaldo técnico es la migración `supabase/migrations/20261209000000_cuentas_clientes.sql` (tabla `client_accounts` y RPCs), pendiente de aplicar en Supabase junto con las demás.

## Cambio del 10 de diciembre de 2026 — el cliente cancela su cita y ve su cuenta

Por orden del dueño, el cliente ya puede **cancelar su propia cita desde «Mi cita»** (botón «Cancelar mi cita», con confirmación y motivo opcional) y **ver su cuenta en Configuración** (tarjeta «Mi cuenta», con foto de perfil y cumpleaños editables). Cambiar la fecha o la hora sigue siendo comunicándose con la barbería. Para que las políticas sigan consistentes con el funcionamiento real, se actualizaron:

- `policies.html`: sección 1 (la cuenta se consulta en Configuración) y sección 2 «Cómo cancelar» (cancelación desde «Mi cita»; el cambio de fecha/hora sigue por la barbería; el plazo cuenta desde la cancelación en la página o la comunicación).
- `terminos.html`: sección 4 (cuenta visible en Configuración; cancelar desde «Mi cita»; cambiar fecha/hora por la barbería).
- `privacidad.html`: sección 2 (la cuenta se puede consultar en Configuración).
- `avisos.html`: aviso del formulario de reservar (cuenta visible en Configuración; cancelación desde «Mi cita»; cambios por la barbería).
- `legal.js`: la fila «Tu cuenta» del resumen antes de confirmar menciona Configuración, y la regla de cambios (`rescheduleRule`) dice que cancelar es desde «Mi cita» o por teléfono y que cambiar fecha/hora es con la barbería.
- `booking.html` y `booking-widget.js`: la nota de la vista «Mi cita», los consejos de la página de reserva y los textos del paso de revisión/confirmación dicen lo mismo.

Las versiones y la fecha de vigencia no cambian: este cambio entra con el lanzamiento del 19 de diciembre de 2026. El respaldo técnico es la migración `supabase/migrations/20261210000000_cancelar_cita_cliente.sql` (RPC `cancel_my_appointment` y `find_client_account` con foto y cumpleaños), pendiente de aplicar en Supabase.

## Verificación realizada al cierre

- `node --check` sobre `legal.js`: correcto.
- Revisión de las cuatro páginas legales (Cookies, Reservaciones, Privacidad y Términos): sin avisos de documento no vigente, sin marcadores de revisión y sin marcadores de posición.
- Cruce de claves `data-legal` usadas en las páginas contra las claves de `config` en `legal.js`: sin huecos; todas tienen valor final.
- `app-info.html`: sin lenguaje de documento no vigente; su fecha corresponde a la actualización de la aplicación, no a la vigencia legal, por lo que se mantuvo.
- `legal.html`: sin lenguaje de documento no vigente; su contenido proviene de la tabla `legal_documents`, ya sembrada con los cinco documentos completos.

## Cambio del 10 de diciembre de 2026 (segunda ronda) — perfil, recordatorio único de 3 h, historial y borrado por support@

Por orden del dueño, en esta ronda: (1) la cuenta del cliente vive en **Configuración → Mi perfil** (la tarjeta «Mi cuenta» de Configuración se retiró y el perfil es una pantalla propia, `profile.html`, con «Ver todas mis citas»); (2) el recordatorio de cita es **uno solo, 3 horas antes** (se eliminaron los de 24 h y 1 h; si el cliente desactiva los recordatorios, no se envía); (3) las citas **canceladas o completadas salen de la lista principal de «Mi cita»** y quedan en el historial del perfil; cada cita activa puede «Eliminarse de esta sesión» sin cancelarla; (4) al cancelar, **también se notifica al cliente**; (5) el borrado de cuenta se pide escribiendo a **support@goatstylesalon.com**; (6) las páginas legales respetan el idioma elegido (ES/EN) con el diccionario `legal-i18n.js`. Para que las políticas sigan consistentes con el funcionamiento real, se actualizaron:

- `policies.html`: sección 1 (cuenta en Configuración → Mi perfil; borrado de cuenta por support@goatstylesalon.com; recordatorio único de 3 horas antes) y sección 2 (al cancelar, el cliente también recibe el aviso; canceladas/completadas quedan en el historial del perfil).
- `terminos.html`: sección 4 (cuenta en Configuración → Mi perfil) y sección 18 (el recordatorio automático es uno solo, 3 horas antes, desactivable).
- `privacidad.html`: sección 2 (cuenta en Configuración → Mi perfil), sección 3 (finalidad «un recordatorio 3 horas antes») y sección 10 (borrado de cuenta escribiendo a support@goatstylesalon.com).
- `avisos.html`: aviso del formulario de reservar (cuenta en Configuración → Mi perfil) y sección 6 (borrado de cuenta por support@goatstylesalon.com).
- `profile.html`: nota de borrado de cuenta con enlace a support@goatstylesalon.com.
- `legal.js`: `config` y `configEn` incluyen `supportEmail` (support@goatstylesalon.com); la fila «Tu cuenta» del resumen antes de confirmar menciona Configuración → Mi perfil y que al cancelar el cliente también recibe el aviso; los textos del banner de cookies, el modal de cookies, la leyenda de campos y los mensajes de validación son bilingües.

Las versiones y la fecha de vigencia no cambian: este cambio entra con el lanzamiento del 19 de diciembre de 2026. El respaldo técnico son las migraciones `supabase/migrations/20261210010000_mis_citas_cliente.sql` (RPC `my_appointments` para el historial completo del cliente) y `supabase/migrations/20261210020000_aviso_cliente_cancelacion.sql` (`cancel_my_appointment` crea también el aviso al cliente), pendientes de aplicar en Supabase.

## Cambio del 10 de diciembre de 2026 (tercera ronda, v52) — hora bloqueada al reservar y formularios a Gaby + Support

Por orden del dueño: (1) **anti-doble-reserva garantizado** — al reservar, la hora queda bloqueada para ese barbero (contando la duración del servicio) y se libera al cancelar; (2) **todos los formularios llegan a Gaby y a support@goatstylesalon.com**, excepto los de Darialex y Wilo. Para que las políticas sigan consistentes con el funcionamiento real, se actualizaron:

- `policies.html`: sección 1, punto nuevo (tu hora queda bloqueada para ti mientras la cita esté pendiente o aprobada; otro barbero sí puede atender a esa hora; al cancelar, la hora se libera al instante).
- `terminos.html`: sección 5 (al reservar, el espacio queda bloqueado para otros clientes y se libera si cancelas).
- `avisos.html`: aviso del formulario de reservar (el aviso de la reserva llega por correo al barbero; los formularios generales llegan a la administración y a support@goatstylesalon.com).
- `legal-i18n.js`: claves EN nuevas/actualizadas `polS1E`, `termS5C` y `avS2C`.

Las versiones y la fecha de vigencia no cambian: este cambio entra con el lanzamiento del 19 de diciembre de 2026. El respaldo técnico de la hora bloqueada es la migración `supabase/migrations/20261210030000_anti_doble_reserva.sql` (restricción `appointments_no_overlap`, columna `end_time` con su trigger y RPC `booking_busy_slots` dentro de la cadena de migraciones), pendiente de aplicar en Supabase. El ruteo de formularios a support@ depende de un paso en el panel de Formspark (Formspark no permite añadir destinatarios desde el código): pasos exactos y estado en `docs/formularios-destinatarios.md`.

## Adenda v55 (2026-12-10) — menores y alcohol

Sin cambiar la vigencia (19 de diciembre de 2026):

- **Avisos → Aviso sobre menores de edad** (`avisos.html`, claves `avS5E`/`avS5F` en ES y EN): los menores no pueden pedir bebidas alcohólicas (bloqueadas al reservar en línea para cuentas de menores y nunca se les venden en persona); el adulto que pide alcohol presenta su identificación al llegar y la cita queda marcada para verificar el ID; con un cliente menor, cualquier bebida se sirve solo al adulto acompañante con su ID.
- **Política de Reservaciones** (`policies.html`, fila «Bebidas» `polSumDrinkLabel`/`polSumDrink`): la misma regla resumida. La introducción ya no dice que la política «aparece resumida en el formulario»: el bloque «Resumen antes de confirmar» se eliminó del flujo de reserva por orden del dueño (es responsabilidad del cliente leer los términos y políticas; la aceptación se mantiene).
- **Protocolo de menores** (`protocolo-menores.html`, nuevo): reglas internas del personal al atender menores (acompañamiento, nada de alcohol, bebida solo al adulto con ID, lenguaje apropiado, trato profesional, nunca a solas, fotos solo con autorización, ID ante la duda, coordinación con el adulto, aviso al administrador y reporte según la ley). Enlazado desde el icono ⓘ junto al sello «Menor de edad» en el perfil del cliente y en el panel del personal, y desde el Aviso sobre menores.
