// ===========================================================================
// Edge Function: send-push
// Envía notificaciones push (Firebase Cloud Messaging) a los dispositivos
// registrados en public.push_tokens.
//
// Modos (POST con JSON):
//   { "mode": "send", "notificationId": "ntf-..." }
//       Envía un aviso que ya existe en public.notifications a los dispositivos
//       que le corresponden: si es de cliente, a los tokens con su código de
//       cita; si es del personal, a los tokens de ese barbero (o a todos los del
//       personal si no tiene barbero asignado); si es de audiencia 'app'
//       (aviso general a toda la app), a TODOS los tokens registrados en
//       public.push_tokens, aunque el dispositivo nunca haya sacado una cita.
//   { "mode": "reminders" }
//       Barrido de recordatorios (para pg_cron cada 15 minutos): crea UN solo
//       aviso, el de 3 horas antes, para las citas APROBADA/PENDIENTE que lo
//       necesiten y lo envía por push. Usa las mismas reglas que
//       notifications.js, para no duplicar avisos: marca reminder_sent_at y
//       comprueba que el aviso no exista ya. El estado se vuelve a comprobar
//       justo antes de crear cada aviso: una cita cancelada o rechazada después
//       de la selección nunca recibe recordatorio.
//
// Despliegue (desde la raíz del repo, con Supabase CLI y el proyecto creado):
//   supabase functions deploy send-push
//   ¡SIN --no-verify-jwt! (arreglo de seguridad 2026-12-16): la puerta de
//   Supabase debe validar la firma de cada JWT (la anon key y las sesiones
//   del personal son JWT válidos; un token inventado se rechaza antes de
//   llegar aquí). Dentro de la función se comprueba ADEMÁS quién llama y
//   qué puede hacer (ver «Autenticación» más abajo).
//   supabase secrets set FCM_SERVICE_ACCOUNT_JSON='<contenido de la clave JSON
//     de la cuenta de servicio de Firebase>'
//   supabase secrets set SUPABASE_URL='https://<proyecto>.supabase.co'
//   supabase secrets set SUPABASE_SERVICE_ROLE_KEY='<service_role key>'
// La clave de servicio de Firebase y la service_role NUNCA van en el código
// de la página ni en este archivo: solo como secretos del proyecto.
// Para el barrido, programa pg_cron (Dashboard → Database → Cron Jobs) con:
//   select net.http_post(
//     url := 'https://<proyecto>.supabase.co/functions/v1/send-push',
//     headers := '{"Content-Type": "application/json", "Authorization": "Bearer <service_role key>"}'::jsonb,
//     body := '{"mode": "reminders"}'::jsonb);
// cada 15 minutos.
//
// Autenticación (2026-12-16) — quién puede llamar y para qué:
//   - 'system': Authorization con la service_role key (pg_cron). Puede todo:
//     el barrido de recordatorios y el envío de cualquier aviso.
//   - 'staff': sesión real de Supabase Auth de un usuario con fila en
//     staff_roles o con profiles.role = 'super_admin' (panel de barberos y
//     Centro de Soporte, que llaman con su sesión). Puede enviar cualquier
//     aviso que ya exista.
//   - 'anon': la anon key pública (la app del cliente, sin sesión). SOLO
//     puede disparar el push de un aviso QUE LLEVE CÓDIGO DE CITA si
//     presenta ese mismo código (body.appointmentCode): es la prueba de
//     propiedad que usa toda la app del cliente. Así la app puede empujar
//     el aviso de su propia reserva y el aviso «Nueva cita» de su barbero
//     (ambos cuelgan de su código), pero ningún aviso sin código (los
//     generales de 'app', los memos y masivos del panel) ni avisos de
//     códigos ajenos.
//   - Sin token válido, o un usuario autenticado sin rol: 401/403.
// El texto del push NUNCA viene en la petición: sale siempre de la fila de
// public.notifications (título, cuerpo y destinatarios). La petición solo
// trae { mode, notificationId } (+ appointmentCode para el llamante anónimo),
// así que nadie puede mandar texto libre a ningún teléfono con esta función.
// ===========================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import admin from 'npm:firebase-admin@12.7.0';

// CORS: el dominio de la barbería, el preview oficial del proyecto en
// GitHub Pages (mismo dueño y misma app; Ángel prueba desde ahí) y localhost
// para desarrollo. Antes era '*' (cualquier sitio podía invocar la función
// desde un navegador). La seguridad real la pone el JWT, no el CORS.
const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/(www\.)?goatstylesalon\.com$/,
  /^https:\/\/angelcolondev\.github\.io$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

function corsFor(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
  if (!allowed) return { 'Vary': 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

function json(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

type Caller = 'system' | 'staff' | 'anon' | 'user' | null;

// Lee los claims de un JWT sin verificar la firma (la firma la valida la
// puerta de Supabase al desplegar SIN --no-verify-jwt; aquí los claims solo
// distinguen la anon key pública de un token cualquiera).
function jwtClaims(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Determina quién llama a partir del encabezado Authorization.
// Devuelve null si no hay credencial reconocible.
async function resolveCaller(
  supabase: ReturnType<typeof createClient>,
  req: Request,
): Promise<Caller> {
  const header = req.headers.get('Authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  // El propio sistema (pg_cron): la service_role key como Bearer.
  if (token === (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '')) return 'system';
  // Sesión real de un usuario: se valida contra Auth con la clave de servicio.
  try {
    const { data } = await supabase.auth.getUser(token);
    if (data && data.user) {
      const userId = data.user.id;
      const { data: staffRow } = await supabase
        .from('staff_roles')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (staffRow) return 'staff';
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, estado')
        .eq('id', userId)
        .maybeSingle();
      if (profile && profile.role === 'super_admin' && profile.estado === 'activo') return 'staff';
      return 'user';
    }
  } catch {
    // No es un token de usuario: se prueba si es la anon key pública.
  }
  const claims = jwtClaims(token);
  const projectRef = (() => {
    try {
      return new URL(Deno.env.get('SUPABASE_URL') || '').hostname.split('.')[0];
    } catch {
      return '';
    }
  })();
  if (claims && claims.role === 'anon' && projectRef && claims.ref === projectRef) return 'anon';
  return null;
}

function serviceAccount() {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') || '';
  if (!raw) throw new Error('Falta el secreto FCM_SERVICE_ACCOUNT_JSON.');
  return JSON.parse(raw);
}

let app: admin.app.App | null = null;
function messaging() {
  if (!app) app = admin.initializeApp({ credential: admin.credential.cert(serviceAccount()) });
  return admin.messaging(app);
}

// Envía a un token y dice si sigue válido (FCM rechaza los viejos con 404/410).
// Auditoría pre-lanzamiento (2026-11-30): también devuelve el código de error
// de FCM cuando el envío falla por otra causa, para que el fallo no quede
// silencioso (antes un error de configuración devolvía sent: 0 igual que si
// no hubiera dispositivos, y nadie se enteraba).
async function sendToToken(token: string, title: string, body: string, data: Record<string, string>) {
  try {
    await messaging().send({ token, notification: { title, body }, data });
    return { ok: true, invalid: false, errorCode: '' };
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    return { ok: false, invalid: code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token', errorCode: code || 'unknown' };
  }
}

async function sendToTokens(
  supabase: ReturnType<typeof createClient>,
  tokens: { id: string; endpoint: string }[],
  title: string,
  body: string,
  data: Record<string, string>,
) {
  let sent = 0;
  let failed = 0;
  let firstError = '';
  const invalidIds: string[] = [];
  for (const token of tokens) {
    const result = await sendToToken(token.endpoint, title, body, data);
    if (result.ok) sent += 1;
    else if (result.invalid) invalidIds.push(token.id);
    else {
      failed += 1;
      if (!firstError) firstError = result.errorCode;
    }
  }
  if (invalidIds.length) {
    await supabase.from('push_tokens').delete().in('id', invalidIds);
  }
  return { sent, invalid: invalidIds.length, failed, firstError };
}

async function tokensForNotification(
  supabase: ReturnType<typeof createClient>,
  note: { audience: string; barber_id: string | null; appointment_code: string | null },
) {
  if (note.audience === 'app') {
    // Aviso general a toda la app: todos los dispositivos registrados,
    // tengan o no códigos de cita y sean o no del personal.
    const { data } = await supabase
      .from('push_tokens')
      .select('id, endpoint');
    return data || [];
  }
  if (note.audience === 'client' && note.appointment_code) {
    const { data } = await supabase
      .from('push_tokens')
      .select('id, endpoint')
      .contains('appointment_codes', [note.appointment_code]);
    return data || [];
  }
  if (note.audience === 'client') {
    // Aviso de cliente SIN código de cita: no hay forma de saber de quién es.
    // Antes caía en la rama del personal y el push le llegaba a los barberos;
    // un aviso de cliente sin código no se envía a nadie.
    return [];
  }
  // Aviso del personal: al barbero asignado, o a todo el personal si no tiene.
  let query = supabase.from('push_tokens').select('id, endpoint').not('barber_id', 'is', null);
  if (note.barber_id) query = query.eq('barber_id', note.barber_id);
  const { data } = await query;
  return data || [];
}

// PR #17 (D): preferencias de avisos. Sin fila, todo activo. El aviso del
// personal solo se apaga para reservas/cancelaciones de ese barbero; el del
// cliente se apaga entero (recordatorios incluidos) cuando booking_alerts es
// falso, y por tipo con reminders/messages.
async function prefFor(
  supabase: ReturnType<typeof createClient>,
  note: { audience: string; barber_id: string | null; appointment_code: string | null },
) {
  if (note.audience === 'staff' && note.barber_id) {
    const { data } = await supabase.from('notification_preferences').select('booking_alerts, reminders, messages').eq('barber_id', note.barber_id).maybeSingle();
    return data || null;
  }
  if (note.audience === 'client' && note.appointment_code) {
    const { data } = await supabase.from('notification_preferences').select('booking_alerts, reminders, messages').eq('appointment_code', note.appointment_code).maybeSingle();
    return data || null;
  }
  return null;
}

function wantsNotice(
  note: { audience: string; type: string | null },
  pref: { booking_alerts: boolean; reminders: boolean; messages: boolean } | null,
) {
  if (!pref) return true;
  if (note.audience === 'staff') {
    if ((note.type === 'nueva' || note.type === 'cancelada') && pref.booking_alerts === false) return false;
    return true;
  }
  if (pref.booking_alerts === false) return false;
  if ((note.type === 'recordatorio-3h' || note.type === 'recordatorio-24h' || note.type === 'recordatorio-1h') && pref.reminders === false) return false;
  if ((note.type === 'manual' || note.type === 'mensaje') && pref.messages === false) return false;
  return true;
}

async function sendOne(supabase: ReturnType<typeof createClient>, body: Record<string, unknown>, cors: Record<string, string>) {
  const id = body.notificationId;
  if (typeof id !== 'string' || !id) return json({ error: 'Falta notificationId.' }, 400, cors);
  const { data: note, error } = await supabase.from('notifications').select('*').eq('id', id).maybeSingle();
  if (error || !note) return json({ error: 'Aviso no encontrado.' }, 404, cors);
  // PR #17 (D): si el destinatario apagó este aviso, no se envía el push
  // (el aviso ya existe en la app, pero no suena el teléfono).
  const pref = await prefFor(supabase, note);
  if (!wantsNotice(note, pref)) return json({ sent: 0, skipped: 'preference' }, 200, cors);
  const tokens = await tokensForNotification(supabase, note);
  if (!tokens.length) return json({ sent: 0, note: 'Sin dispositivos registrados para este aviso.' }, 200, cors);
  // Sin duplicados por endpoint: el mismo dispositivo no recibe dos veces.
  const seenEndpoints = new Set<string>();
  const uniqueTokens = tokens.filter((t) => {
    if (!t.endpoint || seenEndpoints.has(t.endpoint)) return false;
    seenEndpoints.add(t.endpoint);
    return true;
  });
  // Candado de envío único (2026-12-13): cada aviso se empuja UNA sola vez.
  // El reclamo es atómico (solo gana quien encuentra push_sent_at en NULL),
  // así que si el panel, la sincronización o un doble toque invocan dos
  // veces para el mismo aviso, la segunda llamada se descarta aquí y el
  // cliente no recibe el mensaje duplicado. Va justo antes de enviar, para
  // no consumir el envío cuando el aviso se salta por preferencias o cuando
  // todavía no hay dispositivos registrados.
  const { data: claim } = await supabase
    .from('notifications')
    .update({ push_sent_at: new Date().toISOString() })
    .eq('id', id)
    .is('push_sent_at', null)
    .select('id');
  if (!claim || !claim.length) {
    return json({ sent: 0, skipped: 'already-sent' }, 200, cors);
  }
  const result = await sendToTokens(supabase, uniqueTokens, note.title, note.body, {
    id: note.id,
    code: note.appointment_code || '',
    type: note.type || '',
    url: 'notificaciones.html',
    tag: `goat-${note.id}`,
  });
  // Si había dispositivos y todos los envíos fallaron, la respuesta lo dice
  // con el código de error de FCM: ya no se confunde con «sin dispositivos».
  // Además se libera el candado de envío único: nada llegó, así que un
  // reintento legítimo debe poder empujar el aviso.
  if (result.sent === 0 && result.failed > 0) {
    await supabase.from('notifications').update({ push_sent_at: null }).eq('id', id);
    return json({ sent: 0, invalid: result.invalid, failed: result.failed, error: `FCM rechazó el envío (${result.firstError || 'sin código'}).` }, 200, cors);
  }
  return json({ sent: result.sent, invalid: result.invalid, failed: result.failed }, 200, cors);
}

async function sendReminders(supabase: ReturnType<typeof createClient>, cors: Record<string, string>) {
  const now = new Date();
  // UN solo recordatorio al cliente: 3 horas antes de la cita (regla del
  // dueño, 2026-12-10; antes eran dos, de 24 h y de 1 h). Se marca en
  // reminder_sent_at, la misma columna que usa el barrido local.
  const in3h = new Date(now.getTime() + 3 * 3600000).toISOString();
  const { data: appointments, error } = await supabase
    .from('appointments')
    .select('code, client_id, client_name, service, barber_id, barber_name, date_time, reminder_sent_at, reminder_1h_sent_at')
    .in('status', ['PENDIENTE', 'APROBADA'])
    .gte('date_time', now.toISOString())
    .lte('date_time', in3h);
  if (error) return json({ error: error.message }, 500, cors);
  let created = 0;
  let sent = 0;
  let failed = 0;
  for (const appt of appointments || []) {
    // La cita pudo cancelarse o rechazarse después de la selección: se vuelve
    // a comprobar su estado justo antes de crear el recordatorio, para que una
    // cita cancelada o rechazada nunca reciba uno.
    const { data: fresh } = await supabase.from('appointments').select('status').eq('code', appt.code).maybeSingle();
    if (!fresh || !['PENDIENTE', 'APROBADA'].includes(fresh.status)) continue;
    const jobs: { type: string; field: string; title: string }[] = [];
    if (!appt.reminder_sent_at) {
      jobs.push({ type: 'recordatorio-3h', field: 'reminder_sent_at', title: 'Tu cita es en 3 horas' });
    }
    for (const job of jobs) {
      // No duplicar: si el aviso ya existe (lo creó el barrido local), no se crea otro.
      const { data: existing } = await supabase
        .from('notifications')
        .select('id')
        .eq('appointment_code', appt.code)
        .eq('type', job.type)
        .limit(1);
      if (existing && existing.length) continue;
      // PR #17 (D): si el cliente apagó los recordatorios (o todos los avisos
      // de sus citas), no se crea ni se envía el recordatorio.
      const { data: pref } = await supabase
        .from('notification_preferences')
        .select('booking_alerts, reminders, messages')
        .eq('appointment_code', appt.code)
        .maybeSingle();
      if (!wantsNotice({ audience: 'client', type: job.type }, pref || null)) continue;
      const body = `${appt.service} con ${appt.barber_name || ''} · ${new Date(appt.date_time).toLocaleString('es-PR', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
      const { data: note, error: insertError } = await supabase
        .from('notifications')
        .insert({
          id: `ntf-${crypto.randomUUID()}`,
          audience: 'client',
          client_id: appt.client_id,
          type: job.type,
          title: job.title,
          body,
          appointment_code: appt.code,
        })
        .select('id')
        .single();
      if (insertError || !note) continue;
      await supabase.from('appointments').update({ [job.field]: now.toISOString() }).eq('code', appt.code);
      created += 1;
      const tokens = await tokensForNotification(supabase, {
        audience: 'client',
        barber_id: null,
        appointment_code: appt.code,
      });
      const result = await sendToTokens(supabase, tokens, job.title, body, {
        id: note.id,
        code: appt.code,
        type: job.type,
        url: 'notificaciones.html',
        tag: `goat-${note.id}`,
      });
      sent += result.sent;
      failed += result.failed;
    }
  }
  return json({ created, sent, failed }, 200, cors);
}

Deno.serve(async (req) => {
  const cors = corsFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
    );
    // Autenticación primero: sin un llamante reconocido no se hace nada.
    const caller = await resolveCaller(supabase, req);
    if (!caller) return json({ error: 'No autorizado.' }, 401, cors);
    if (caller === 'user') return json({ error: 'Tu cuenta no tiene permiso para enviar push.' }, 403, cors);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'send';
    if (mode !== 'send' && mode !== 'reminders') {
      return json({ error: 'Modo no válido.' }, 400, cors);
    }
    if (mode === 'reminders') {
      // El barrido de recordatorios es SOLO del sistema (pg_cron con la
      // service_role key): ni el personal ni la app pueden dispararlo.
      if (caller !== 'system') return json({ error: 'El barrido de recordatorios es solo del sistema.' }, 403, cors);
      return await sendReminders(supabase, cors);
    }
    if (caller === 'anon') {
      // La app del cliente (sin sesión) solo puede disparar el push de un
      // aviso que lleve código de cita, presentando ese mismo código: la
      // misma prueba de propiedad que usa para leer sus avisos. Sin el
      // código correcto, la respuesta es la misma haya o no haya aviso
      // (no se filtra nada).
      const code = typeof body.appointmentCode === 'string' ? body.appointmentCode.trim().toUpperCase() : '';
      const id = typeof body.notificationId === 'string' ? body.notificationId : '';
      if (!code || !id) return json({ error: 'No autorizado para este aviso.' }, 403, cors);
      const { data: note } = await supabase
        .from('notifications')
        .select('id, audience, appointment_code')
        .eq('id', id)
        .maybeSingle();
      if (!note || !note.appointment_code || note.appointment_code !== code) {
        return json({ error: 'No autorizado para este aviso.' }, 403, cors);
      }
    }
    return await sendOne(supabase, body, cors);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Error inesperado.' }, 500, cors);
  }
});
