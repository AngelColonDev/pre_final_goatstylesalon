// Pruebas de la FASE 1 del Centro de Soporte (Papelera universal, v77):
// el borrado en los paneles ya NO borra de verdad.
//  - Quitar un registro del estado CON motivo registrado manda la RPC
//    soft_delete_record_v2 y NUNCA emite un DELETE contra la tabla.
//  - Quitarlo SIN motivo: el commit se deshace solo (el registro vuelve)
//    y no sale ni RPC ni DELETE — sin motivo no hay papelera.
//  - GabyCloud.softDeleteRecord valida el motivo (10+ caracteres).
//  - priceNumber lee PRIMERO la foto del precio (priceTotal) y solo cae
//    al cálculo con precios actuales en citas viejas sin foto.
//  - Lo que está en la papelera (deletedAt) no cuenta en el expediente
//    del cliente (clientAppointments).
// El Supabase falso registra cada llamada: la prueba vigila la superficie
// pública (GabyCloud / GabyData.commit / GabyBooking), no el interior.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

function makeFakeSupabase(rowsByTable, calls) {
    function builder(table) {
        const b = {
            select() { return b; },
            insert(rows) { calls.push({ op: 'insert', table }); return b; },
            update(row) { calls.push({ op: 'update', table }); return b; },
            delete() { calls.push({ op: 'DELETE', table }); return b; },
            upsert(rows) { calls.push({ op: 'upsert', table }); return b; },
            eq() { return b; }, neq() { return b; }, in() { return b; },
            order() { return b; }, limit() { return b; },
            maybeSingle: async () => ({
                data: table === 'staff_roles' ? { barber_id: 'gabriel', is_admin: true, is_developer: false } : null,
                error: null
            }),
            single: async () => ({ data: null, error: null }),
            then(resolve) { resolve({ data: rowsByTable[table] || [], error: null }); }
        };
        return b;
    }
    return {
        auth: {
            getSession: async () => ({ data: { session: { user: { id: 'user-1', email: 'admin@example.test' } } } }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
        },
        from: builder,
        rpc: async (name, args) => {
            calls.push({ op: 'rpc', name, args });
            // La RPC de papelera devuelve el id afectado (text), como en vivo.
            return { data: name === 'soft_delete_record_v2' ? (args && args.p_id) : [], error: null };
        },
        channel: () => ({ on() { return this; }, subscribe() { return this; } }),
        removeChannel: async () => {},
        functions: { invoke: async () => ({ data: null, error: null }) },
        storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) }
    };
}

async function setup() {
    const storage = new Map();
    const calls = [];
    const serviceRow = {
        id: 'svc-del', name: 'Corte Papelera', price: '$10', duration: 40,
        category: 'Cortes', active: true, barber_ids: [], drink: null
    };
    const fake = makeFakeSupabase({ services: [serviceRow] }, calls);
    const context = vm.createContext({
        console, crypto: webcrypto,
        navigator: { userAgent: 'node-test' },
        localStorage: {
            getItem: k => storage.get(k) || null,
            setItem: (k, v) => storage.set(k, v),
            removeItem: k => storage.delete(k)
        },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
        document: { readyState: 'complete', body: null, getElementById: () => null, createElement: () => ({ style: {} }), addEventListener() {} },
        addEventListener() {},
        dispatchEvent() {}
    });
    context.window = context;
    context.GABY_SUPABASE = { url: 'https://example.supabase.co', anonKey: 'test-key' };
    context.supabase = { createClient: () => fake };
    for (const file of ['shared-data.js', 'booking-engine.js', 'supabase-sync.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    await context.GabyCloud.ready;
    return { context, calls, storage };
}

test('papelera: quitar un servicio CON motivo llama soft_delete_record_v2 y jamás DELETE', async () => {
    const { context, calls } = await setup();
    const state = context.GabyData.getState();
    assert.ok(state.services.some(s => s.id === 'svc-del'), 'la descarga inicial trae el servicio');
    calls.length = 0;
    context.GabyCloud.trashReason('services', 'svc-del', 'Registro duplicado');
    const okSave = await context.GabyData.commit(s => {
        s.services = s.services.filter(x => x.id !== 'svc-del');
    }, { success: null });
    assert.equal(okSave, true);
    const rpc = calls.find(c => c.op === 'rpc' && c.name === 'soft_delete_record_v2');
    assert.ok(rpc, 'se llamó la RPC de papelera v2');
    assert.equal(rpc.args.p_table, 'services');
    assert.equal(rpc.args.p_id, 'svc-del');
    assert.equal(rpc.args.p_reason, 'Registro duplicado');
    assert.equal(calls.some(c => c.op === 'DELETE'), false, 'ningún DELETE contra ninguna tabla');
});

test('papelera: quitar un servicio SIN motivo se deshace solo y no sale nada al servidor', async () => {
    const { context, calls } = await setup();
    calls.length = 0;
    const okSave = await context.GabyData.commit(s => {
        s.services = s.services.filter(x => x.id !== 'svc-del');
    }, { success: null });
    assert.equal(okSave, false, 'el commit se rechaza sin motivo');
    assert.equal(calls.some(c => c.op === 'rpc' && c.name === 'soft_delete_record_v2'), false, 'sin RPC de papelera');
    assert.equal(calls.some(c => c.op === 'DELETE'), false, 'sin DELETE');
    const state = context.GabyData.getState();
    assert.ok(state.services.some(s => s.id === 'svc-del'), 'el servicio reaparece en el estado (rollback)');
});

test('papelera: softDeleteRecord exige motivo de 10+ caracteres', async () => {
    const { context, calls } = await setup();
    calls.length = 0;
    await assert.rejects(
        () => context.GabyCloud.softDeleteRecord('services', 'svc-del', 'corto'),
        /motivo/i
    );
    assert.equal(calls.some(c => c.op === 'rpc' && c.name === 'soft_delete_record_v2'), false);
    const out = await context.GabyCloud.softDeleteRecord('services', 'svc-del', 'Registro duplicado');
    assert.equal(out, 'svc-del', 'la RPC devuelve el id enviado a la papelera');
    const rpc = calls.find(c => c.op === 'rpc' && c.name === 'soft_delete_record_v2');
    assert.equal(rpc.args.p_table, 'services');
    assert.equal(rpc.args.p_id, 'svc-del');
    assert.equal(rpc.args.p_reason, 'Registro duplicado');
});

test('precio foto: los ingresos estimados leen priceTotal aunque el catálogo cambie; sin foto, el catálogo', () => {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
        document: { body: null, getElementById: () => null, createElement: () => ({}) },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    const B = context.GabyBooking;
    const state = context.GabyData.getState();
    state.services = [{ id: 's1', name: 'Corte Foto', price: '$50', active: true }];
    state.clients = [];
    state.appointments = [
        { code: 'GS-900001', services: ['Corte Foto'], drink: '', status: 'COMPLETADA', dateTime: '2026-12-20T10:00:00', priceTotal: 45 }
    ];
    assert.equal(B.stats(state).estimatedIncome, 45, 'manda la foto (45), no el catálogo actual (50)');
    delete state.appointments[0].priceTotal;
    assert.equal(B.stats(state).estimatedIncome, 50, 'sin foto: cálculo de siempre con el catálogo');
    state.appointments[0].priceTotal = '45.00';
    assert.equal(B.stats(state).estimatedIncome, 45, 'la foto también se acepta como texto numérico');
    // Y una cita en la papelera no suma ingresos ni cuenta en las estadísticas.
    state.appointments[0].deletedAt = '2026-12-20T11:00:00.000Z';
    assert.equal(B.stats(state).estimatedIncome, 0, 'en la papelera no suma');
    assert.equal(B.stats(state).total, 0, 'en la papelera no cuenta');
});

test('papelera: clientAppointments no cuenta citas en la papelera', () => {
    const storage = new Map();
    const context = vm.createContext({
        console, crypto: webcrypto,
        localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
        document: { body: null, getElementById: () => null, createElement: () => ({}) },
        dispatchEvent() {}
    });
    context.window = context;
    for (const file of ['shared-data.js', 'booking-engine.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    const B = context.GabyBooking;
    const state = context.GabyData.getState();
    state.clients = [{ id: 'c1', name: 'Cliente', email: 'c@example.test' }];
    state.appointments = [
        { code: 'GS-900010', clientId: 'c1', status: 'COMPLETADA' },
        { code: 'GS-900011', clientId: 'c1', status: 'COMPLETADA', deletedAt: '2026-12-20T10:00:00.000Z', deletedReason: 'Registro duplicado' }
    ];
    const list = B.clientAppointments('c1', state);
    assert.equal(list.length, 1);
    assert.equal(list[0].code, 'GS-900010');
});
