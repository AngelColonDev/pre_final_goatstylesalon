window.AdminPortalConfig = {
    role: 'gabriel',
    mode: 'admin',
    title: 'Admin General',
    subtitle: 'Centro de operaciones de Goat Style Salón.'
};

// v103: shared-admin.js ya NO se inyecta desde aquí: va como
// <script defer> normal en el index.html, justo después de este
// app.js — los defer se ejecutan en orden de documento, así que la
// configuración de arriba ya existe cuando arranca, y el navegador
// descarga ambos en paralelo en vez de en serie.
