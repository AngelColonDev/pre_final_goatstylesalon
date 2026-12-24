window.AdminPortalConfig = {
    role: 'bombe',
    mode: 'staff',
    title: 'Panel Bombe',
    subtitle: 'Gestión operativa para citas, clientes y publicaciones de Bombe.'
};

const sharedScript = document.createElement('script');
sharedScript.src = '../shared-admin.js?v=100';
document.body.appendChild(sharedScript);
