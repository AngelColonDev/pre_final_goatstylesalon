window.AdminPortalConfig = {
    role: 'bombe',
    mode: 'staff',
    title: 'Panel Bombe',
    subtitle: 'Gestión operativa para citas, clientes y publicaciones de Bombe.'
};

// v103: shared-admin.js ya NO se inyecta desde aquí: va como
// <script defer> normal en el index.html, justo después de este
// app.js — los defer se ejecutan en orden de documento, así que la
// configuración de arriba ya existe cuando arranca, y el navegador
// descarga ambos en paralelo en vez de en serie.
