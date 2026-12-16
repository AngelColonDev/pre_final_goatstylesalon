// Conexion con Supabase.
// Proyecto real creado 2026-11-24: "goat-style-salon" (ref znlaiqdylmqwfjrhbzkw, us-east-1).
//   url:     Supabase → Project Settings → API → Project URL
//   anonKey: Supabase → Project Settings → API → anon / publishable key
// La anon key es pública por diseño (la seguridad la dan las políticas RLS de supabase/schema.sql).
// NUNCA pongas aquí la service_role key.
window.GABY_SUPABASE = {
    url: 'https://znlaiqdylmqwfjrhbzkw.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpubGFpcWR5bG1xd2Zqcmhiemt3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1Mzk2NjUsImV4cCI6MjExMTExNTY2NX0.bGoJA39V8n6C8wjxe1cN5as4wBqtbbY9FnvCG_8cPh8'
};

// Cloudflare Turnstile (anti-spam de los avisos por correo de FormSpark).
// La site key es PÚBLICA: se crea en Cloudflare → Turnstile y se pega aquí
// para activar la verificación en el paso de confirmación de la reserva
// (booking-widget.js la lee de window.GABY_TURNSTILE.siteKey).
// La llave SECRETA nunca va en este archivo: va solo en el panel de
// FormSpark (Spam protection → Challenge → Turnstile), un formulario por
// barbero. Mientras siteKey esté vacía no se carga Turnstile y el aviso por
// correo funciona exactamente como siempre.
window.GABY_TURNSTILE = {
    siteKey: '0x4AAAAAAGwMWiaLWJQj52qx'
};
