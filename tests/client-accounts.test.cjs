// Pruebas de la cuenta automática del cliente (2026-12-09) en el motor:
// memoria local de la cuenta (gs_my_account) y la sugerencia al volver.
// La parte del servidor (tabla client_accounts y RPCs) vive en
// supabase/migrations/20261209000000_cuentas_clientes.sql y se prueba contra
// Supabase cuando la migración esté aplicada; aquí se prueba lo local.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

function setup() {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
        document: { body: null },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    return { B: context.GabyBooking, storage };
}

test('cuenta automática: se recuerda en el dispositivo con nombre, correo, servicio y barbero', () => {
    const { B } = setup();
    assert.equal(B.myAccount(), null, 'Sin reservas previas no hay cuenta recordada');
    const saved = B.rememberMyAccount({ name: '  Carlos Prueba ', email: 'Carlos@Example.com', lastService: 'Classic Cut', preferredBarber: 'gabriel', clientId: 'cl-1' });
    assert.equal(saved.name, 'Carlos Prueba');
    assert.equal(saved.email, 'carlos@example.com', 'El correo se guarda en minúsculas');
    assert.equal(saved.lastService, 'Classic Cut');
    assert.equal(saved.preferredBarber, 'gabriel');
    assert.equal(saved.clientId, 'cl-1');
    const read = B.myAccount();
    assert.equal(read.email, 'carlos@example.com');
    assert.equal(read.name, 'Carlos Prueba');
});

test('cuenta automática: acepta los nombres de campos del servidor (snake_case)', () => {
    const { B } = setup();
    B.rememberMyAccount({ name: 'Ana', email: 'ana@example.com', last_service: 'Fade', preferred_barber: 'wilo', client_id: 'cl-2' });
    const read = B.myAccount();
    assert.equal(read.lastService, 'Fade');
    assert.equal(read.preferredBarber, 'wilo');
    assert.equal(read.clientId, 'cl-2');
});

test('cuenta automática: un correo inválido no se recuerda', () => {
    const { B } = setup();
    assert.equal(B.rememberMyAccount({ name: 'X', email: 'no-es-correo' }), null);
    assert.equal(B.rememberMyAccount(null), null);
    assert.equal(B.myAccount(), null);
});

test('sugerencia: solo aparece con el correo EXACTO de la cuenta (sin importar mayúsculas)', () => {
    const { B } = setup();
    B.rememberMyAccount({ name: 'Carlos Prueba', email: 'carlos@example.com', lastService: 'Classic Cut', preferredBarber: 'gabriel' });
    const hit = B.accountSuggestion('  CARLOS@example.com ');
    assert.ok(hit, 'Con el mismo correo se sugiere');
    assert.equal(hit.name, 'Carlos Prueba');
    assert.equal(B.accountSuggestion('otro@example.com'), null, 'Otro correo no sugiere nada');
    assert.equal(B.accountSuggestion(''), null);
    assert.equal(B.accountSuggestion('carlos@example'), null, 'Un correo parecido no basta: debe ser exacto');
});

test('sugerencia: sin cuenta recordada no se sugiere nada', () => {
    const { B } = setup();
    assert.equal(B.accountSuggestion('carlos@example.com'), null);
});

test('cuenta automática: un almacenamiento dañado no rompe la lectura', () => {
    const { B, storage } = setup();
    storage.set('gs_my_account', '{esto no es json');
    assert.equal(B.myAccount(), null);
    assert.equal(B.accountSuggestion('carlos@example.com'), null);
    storage.set('gs_my_account', JSON.stringify({ email: 'sin-arroba' }));
    assert.equal(B.myAccount(), null, 'Una cuenta guardada con correo inválido se ignora');
});
