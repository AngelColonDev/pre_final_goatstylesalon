window.AdminPortalConfig = {
    role: 'gabriel',
    mode: 'admin',
    title: 'Admin General',
    subtitle: 'Centro de operaciones de Goat Style Salón.'
};

const sharedScript = document.createElement('script');
sharedScript.src = '../shared-admin.js?v=20261220b';
document.body.appendChild(sharedScript);
