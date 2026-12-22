window.AdminPortalConfig = {
    role: 'miguel',
    mode: 'staff',
    title: 'Panel Miguelo',
    subtitle: 'Gestión operativa para citas, clientes y publicaciones de Miguelo.'
};

const sharedScript = document.createElement('script');
sharedScript.src = '../shared-admin.js?v=97';
document.body.appendChild(sharedScript);
