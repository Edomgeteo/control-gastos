// Guardado en la nube con un Supabase simulado: sincronización entre equipos.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crearApiNube } from '../src/nube/api-nube.js';
import { HOY, gasto, suscripcion } from './ayudas.js';

/** Tabla en memoria con las mismas consultas que usa la aplicación. */
function tablaSimulada() {
  const t = { filas: new Map(), falla: null, guardados: 0 };
  const cliente = { from: () => {
    const q = { filtros: {} };
    const ejecutar = () => {
      if (t.falla) return { data: null, error: t.falla };
      const id = q.nuevo?.usuario_id ?? q.filtros.usuario_id;
      const actual = t.filas.get(id);
      if (q.nuevo) {
        if (actual) return { data: null, error: { code: '23505' } };
        t.filas.set(id, structuredClone(q.nuevo));
      } else if (q.cambio) {
        if (actual?.version !== q.filtros.version) return { data: [], error: null };
        t.filas.set(id, structuredClone({ ...actual, ...q.cambio }));
      } else return { data: actual ? structuredClone(actual) : null, error: null };
      t.guardados++;
      return { data: [{ version: t.filas.get(id).version }], error: null };
    };
    return Object.assign(q, {
      select: () => q,
      insert: (v) => Object.assign(q, { nuevo: v }),
      update: (v) => Object.assign(q, { cambio: v }),
      eq: (campo, valor) => { q.filtros[campo] = valor; return q; },
      maybeSingle: async () => ejecutar(),
      then: (ok, mal) => Promise.resolve().then(ejecutar).then(ok, mal),
    });
  } };
  return { t, abrir: (usuario = 'ana') => crearApiNube(cliente, usuario, () => HOY) };
}

test('guarda, separa usuarios y otro equipo ve los cambios', async () => {
  const { abrir } = tablaSimulada();
  const [laptop, celular, luis] = [abrir(), abrir(), abrir('luis')];
  assert.equal((await celular('GET', 'estado')).movimientos.length, 0);
  await laptop('POST', 'movimientos', gasto('2026-03-01', 500));
  assert.equal((await celular('GET', 'estado')).movimientos.length, 1);
  assert.equal((await luis('GET', 'estado')).movimientos.length, 0);
});

test('agrega Efectivo a quien ya tenía datos en la nube', async () => {
  const { abrir, t } = tablaSimulada();
  await abrir()('POST', 'movimientos', gasto('2026-03-01', 500));
  const { datos } = t.filas.get('ana');
  datos.version = 1;
  datos.cuentas.pop();
  const api = abrir();
  assert.equal((await api('GET', 'estado')).cuentas.length, 3);
  await api('POST', 'movimientos', { tipo: 'transferencia', fecha: '2026-03-02', monto: 50, cuentaId: 'ahorros', cuentaDestinoId: 'efectivo' });
  assert.equal(t.filas.get('ana').datos.cuentas.length, 3);
  assert.equal((await abrir()('GET', 'estado')).cuentas[2].saldo, 50);
});

test('cambios simultáneos desde dos equipos no se pierden', async () => {
  const { abrir, t } = tablaSimulada();
  const [laptop, celular] = [abrir(), abrir()];
  await Promise.all([laptop('GET', 'estado'), celular('GET', 'estado')]);
  await Promise.all([
    laptop('POST', 'movimientos', gasto('2026-03-01', 100)),
    celular('POST', 'movimientos', gasto('2026-03-02', 200)),
    laptop('POST', 'movimientos', gasto('2026-03-03', 300)),
  ]);
  const montos = (await laptop('GET', 'estado')).movimientos.map((m) => m.monto).sort();
  assert.deepEqual(montos, [100, 200, 300]);
  assert.equal(t.filas.get('ana').version, 3);
});

test('un registro inválido no guarda nada y conserva los mensajes por campo', async () => {
  const { abrir, t } = tablaSimulada();
  const api = abrir();
  await assert.rejects(api('POST', 'movimientos', gasto('2026-03-01', -1)), (e) => 'monto' in e.campos);
  assert.equal(t.guardados, 0);
  // Consultar tampoco escribe.
  await api('POST', 'simulador', { dias: 30 });
  await api('GET', 'informe/2026-03');
  assert.equal(t.guardados, 0);
});

test('pagar una suscripción guarda el gasto y la fecha en un solo paso', async () => {
  const { abrir, t } = tablaSimulada();
  const api = abrir();
  const s = await api('POST', 'suscripciones', suscripcion());
  await api('POST', `suscripciones/${s.id}/pagar`, { fecha: HOY, monto: 80000 });
  assert.equal(t.guardados, 2);
  const { datos } = t.filas.get('ana');
  assert.equal(datos.movimientos.length, 1);
  assert.equal(datos.suscripciones[0].proximoCobro, '2026-04-25');
});

test('si se supera el límite, dice cuánto esperar y que no se guardó', async () => {
  const { abrir, t } = tablaSimulada();
  const api = abrir();
  await api('GET', 'estado');
  t.falla = { code: 'limite_solicitudes', message: 'Demasiadas solicitudes. Espera 42 s y vuelve a probar.' };
  await assert.rejects(api('POST', 'movimientos', gasto('2026-03-01', 1)), /Espera 42 s .* El cambio no se guardó/);
});

test('si la IP está bloqueada, muestra el mensaje al consultar y al guardar', async () => {
  const { abrir, t } = tablaSimulada();
  const api = abrir();
  await api('GET', 'estado');
  t.falla = { code: 'ip_bloqueada', message: 'Acceso bloqueado temporalmente.' };
  for (const peticion of [['GET', 'estado'], ['POST', 'movimientos', gasto('2026-03-01', 1)]]) {
    await assert.rejects(api(...peticion), { message: 'Acceso bloqueado temporalmente.' });
  }
});

test('si falla la conexión avisa, no muestra el cambio y se recupera', async (c) => {
  c.mock.method(console, 'error', () => {});
  const { abrir, t } = tablaSimulada();
  const api = abrir();
  await api('GET', 'estado');
  t.falla = { message: 'TypeError: Failed to fetch' };
  await assert.rejects(api('POST', 'movimientos', gasto('2026-03-01', 1)), /Sin conexión/);
  t.falla = null;
  assert.equal((await api('GET', 'estado')).movimientos.length, 0);
  await api('POST', 'movimientos', gasto('2026-03-01', 1));
  assert.equal((await api('GET', 'estado')).movimientos.length, 1);
});
