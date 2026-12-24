/* Panel genérico del barbero (v89) — la puerta de los barberos que NO
   tienen carpeta propia: los que el súper admin añada desde el Centro de
   Soporte (Personas → Barberos → «Añadir barbero»). El id del barbero
   viaja en la URL (?b=<id>) y staffSignIn (supabase-sync.js) manda aquí
   a todo barbero sin carpeta en staff/<nombre>/. Es el MISMO panel
   compartido de siempre (shared-admin.js + admin-pro.js): la sesión se
   valida contra este id con requireStaff(), así que cada barbero solo
   entra a SU panel, y el administrador general entra a cualquiera. */
(function () {
    var id = '';
    try { id = new URLSearchParams(window.location.search).get('b') || ''; } catch (e) {}
    id = String(id).toLowerCase().replace(/[^a-z0-9-]/g, '');
    window.AdminPortalConfig = {
        role: id,
        mode: 'staff',
        title: 'Panel del barbero',
        subtitle: 'Gestión operativa para citas, clientes y publicaciones.'
    };

    // v103: shared-admin.js ya NO se inyecta desde aquí: va como
    // <script defer> normal en el index.html, justo después de este
    // app.js — los defer se ejecutan en orden de documento, así que la
    // configuración de arriba ya existe cuando arranca, y el navegador
    // descarga ambos en paralelo en vez de en serie.
})();
