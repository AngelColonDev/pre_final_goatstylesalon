# Formularios de la página: a dónde llega cada uno y qué falta en Formspark

Auditoría del 10 de diciembre de 2026 (ronda v52), por orden del dueño:
**todos los formularios deben llegar a Gaby y a support@goatstylesalon.com,
excepto los de Darialex y Wilo, que quedan solo para ellos.**

## Inventario real (verificado en el código)

| Formulario | Vía | ¿A quién llega hoy? | ¿Debe cambiar? |
|---|---|---|---|
| Aviso de reserva de **Gabriel** (`booking-widget.js`, Formspark `f0i9yTbl2`) | Correo Formspark | Solo a Gabriel | **Sí: añadir support@** (paso de panel, abajo) |
| Aviso de reserva de **Darialex** (Formspark `RcbBqUtzU`) | Correo Formspark | Solo a Darialex | **No. Intacto, por orden del dueño.** |
| Aviso de reserva de **Wilo** (Formspark `SPFHqNvbZ`) | Correo Formspark | Solo a Wilo | **No. Intacto, por orden del dueño.** |
| Solicitud «Conviértete en barbero» (`barber-application.html`, Formspark `EPVavih9c`) | Correo Formspark | A la cuenta dueña del formulario | **Sí: destinatarios = Gabriel (administración) + support@** (paso de panel, abajo) |
| Reseña de cliente (`index.html`) | Supabase (tabla `reviews`) | La ve el personal en su panel; la modera el administrador (Gabriel) | No es correo: ya la recibe Gabriel en el panel. Sin cambios. |
| Sugerencias (`support.html`) | Se guarda en el dispositivo (no sale correo) | No llega a ningún correo | Sin cambios en esta ronda: la propia página avisa de que se guarda y se puede copiar/enviar al equipo técnico. |
| Accesos del personal y de Super Admin | Supabase Auth | No son formularios de clientes | Sin cambios. |

Además de cualquier formulario, **toda reserva queda guardada en Supabase** y
Gabriel, como administrador, ve en su panel las citas de los tres barberos;
el aviso dentro de la app le llega a cada barbero solo de sus citas.

## Lo que NO se puede hacer desde el código (y no se inventó)

Formspark **no** permite añadir destinatarios desde el código ni con campos
ocultos: sus campos de control (`_email.subject`, `_email.from`,
`_email.replyto`) solo cambian el asunto/remitente/respuesta del correo, no
quién lo recibe. Los destinatarios se configuran **solo en el panel de
Formspark**, por formulario. Por eso el código no se tocó para esto (salvo la
nota junto a `FORMSPARK_URLS` en `booking-widget.js`) y el plan de Turnstile
sobre esos mismos formularios queda intacto.

## Pasos exactos en el panel de Formspark (una sola vez, ~2 minutos por formulario)

Hacerlo en los formularios `f0i9yTbl2` (reservas de Gabriel) y `EPVavih9c`
(solicitud de barbero). **No tocar** `RcbBqUtzU` ni `SPFHqNvbZ`.

1. Entra a https://dashboard.formspark.io con la cuenta dueña de los formularios.
2. Abre el formulario (por su nombre o su ID).
3. Ve a **Settings** → sección **Emails** → **Notifications**.
4. En **Recipients**, añade a **support@goatstylesalon.com** como **guest**
   (invitado). Si Gabriel no apareciera como destinatario en el de reservas,
   actívalo también ahí (miembro del workspace).
5. Formspark envía un **correo de confirmación** a support@goatstylesalon.com:
   hay que **aceptarlo** (clic en el enlace del correo). Hasta que se acepta,
   el destinatario queda «pending» y **no** recibe nada.
6. Prueba: haz una reserva de prueba con Gabriel y una solicitud de barbero
   de prueba, y comprueba que ambos correos llegan a Gabriel y a support@.

Referencia oficial: Formspark Documentation → «Email notification settings»
(Recipients: team members + guests; el invitado no recibe nada hasta aceptar).

## Estado

- [ ] Panel de Formspark: añadir support@ en `f0i9yTbl2` y aceptar la confirmación.
- [ ] Panel de Formspark: destinatarios Gabriel + support@ en `EPVavih9c` y aceptar la confirmación.
- [x] Código: sin cambios de ruteo (no es posible); nota dejada en `booking-widget.js`.
- [x] Darialex y Wilo: sin tocar.
