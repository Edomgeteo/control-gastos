// Registrar sin internet: nada se pierde, nada se duplica y nada queda a la vista tras cerrar sesión.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crearApiNube } from '../src/nube/api-nube.js';
import { crearApiAnotar, crearApiSinConexion, puedeAnotar } from '../src/nube/sin-conexion.js';
import { HOY, gasto, ingreso, suscripcion } from './ayudas.js';

const SIN_RED = { message: 'TypeError: Failed to fetch', code: '' };
const crearAlmacen = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
};

/** Servidor simulado. `red`: 'bien', 'cortada' o 'sin-respuesta' (guarda, pero la respuesta se pierde). */
function servidor() {
  const s = { filas: new Map(), red: 'bien', rechazo: null, escrituras: 0 };
  const cliente = { from: () => {
    const q = { filtros: {} };
    const ejecutar = () => {
      if (s.red === 'cortada') return { data: null, error: SIN_RED };
      const id = q.nuevo?.usuario_id ?? q.filtros.usuario_id;
      const actual = s.filas.get(id);
      if (!q.nuevo && !q.cambio) return { data: actual ? structuredClone(actual) : null, error: null };
      if (s.rechazo) return { data: null, error: s.rechazo };
      if (q.nuevo && actual) return { data: null, error: { code: '23505' } };
      if (q.cambio && actual?.version !== q.filtros.version) return { data: [], error: null };
      s.filas.set(id, structuredClone(q.nuevo ?? { ...actual, ...q.cambio }));
      s.escrituras++;
      return s.red === 'sin-respuesta' ? { data: null, error: SIN_RED } : { data: [{ version: 1 }], error: null };
    };
    return Object.assign(q, {
      select: () => q, insert: (nuevo) => Object.assign(q, { nuevo }), update: (cambio) => Object.assign(q, { cambio }),
      eq: (campo, valor) => { q.filtros[campo] = valor; return q; },
      maybeSingle: async () => ejecutar(), then: (ok, mal) => Promise.resolve().then(ejecutar).then(ok, mal),
    });
  } };
  s.movimientos = (u = 'ana') => s.filas.get(u)?.datos.movimientos ?? [];
  s.abrir = (almacen, usuarioId = 'ana') => crearApiSinConexion(
    (alActualizar) => crearApiNube(cliente, usuarioId, () => HOY, alActualizar),
    { almacen, usuarioId, hoy: () => HOY, hayRed: async () => s.red !== 'cortada' });
  return s;
}

/** Aplicación ya usada con señal: tiene una copia local. */
async function usada() {
  const s = servidor();
  const almacen = crearAlmacen();
  const api = s.abrir(almacen);
  await api('GET', 'estado');
  await api('POST', 'movimientos', ingreso('2026-03-01', 1000));
  return { s, almacen, api };
}
const saldo = (estado, id) => estado.cuentas.find((c) => c.id === id).saldo;

test('con señal guarda de inmediato y no deja pendientes', async () => {
  const { s, api } = await usada();
  assert.equal(s.movimientos().length, 1);
  const estado = await api('GET', 'estado');
  assert.deepEqual([estado.conexion.sinRed, estado.conexion.pendientes], [false, []]);
});

test('sin señal registra, cuenta en los saldos y se envía al volver, en un solo guardado', async () => {
  const { s, almacen, api } = await usada();
  s.red = 'cortada';
  const antes = saldo(await api('GET', 'estado'), 'nequi');
  const g = { ...gasto('2026-03-02', 100), cuentaId: 'nequi' };
  assert.equal((await api('POST', 'movimientos', g)).pendiente, true);
  await api('POST', 'movimientos', { ...g, monto: 50 });

  // Se cierra y se abre sin señal: sigue ahí.
  const otra = s.abrir(almacen);
  const estado = await otra('GET', 'estado');
  assert.equal(estado.conexion.sinRed, true);
  assert.equal(estado.movimientos.filter((m) => m.pendiente).length, 2);
  assert.equal(saldo(estado, 'nequi'), antes - 150);
  assert.equal((await otra('GET', 'informe/2026-03')).gastos, 150);
  assert.equal(s.movimientos().length, 1);

  s.red = 'bien';
  const escrituras = s.escrituras;
  const despues = await otra('GET', 'estado');
  assert.equal(s.escrituras, escrituras + 1);
  assert.deepEqual([despues.conexion.sinRed, despues.conexion.pendientes], [false, []]);
  assert.deepEqual(s.movimientos().map((m) => m.monto), [1000, 100, 50]);
});

test('si se guardó pero la respuesta se perdió, no se duplica', async () => {
  const { s, almacen, api } = await usada();
  s.red = 'sin-respuesta';
  assert.equal((await api('POST', 'movimientos', gasto('2026-03-02', 100))).pendiente, true);
  assert.equal(s.movimientos().length, 2);
  s.red = 'bien';
  for (const una of [api, s.abrir(almacen), s.abrir(almacen)]) await una('GET', 'estado');
  assert.equal(s.movimientos().length, 2);
});

test('dos pestañas enviando a la vez no duplican', async () => {
  const { s, almacen, api } = await usada();
  s.red = 'cortada';
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  s.red = 'bien';
  await Promise.all([s.abrir(almacen)('GET', 'estado'), s.abrir(almacen)('GET', 'estado'), api('GET', 'estado')]);
  assert.equal(s.movimientos().length, 2);
});

test('lo registrado en otro equipo se conserva', async () => {
  const { s, api } = await usada();
  s.red = 'cortada';
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  s.red = 'bien';
  const laptop = s.abrir(crearAlmacen());
  await laptop('GET', 'estado');
  await laptop('POST', 'movimientos', gasto('2026-03-03', 7));
  assert.deepEqual((await api('GET', 'estado')).movimientos.map((m) => m.monto).sort((a, b) => a - b), [7, 100, 1000]);
});

test('un pendiente que ya no es válido no se pierde ni detiene a los demás', async () => {
  const { s, api } = await usada();
  const { id } = await api('POST', 'categorias', { nombre: 'Viajes' });
  await api('GET', 'estado');
  s.red = 'cortada';
  await api('POST', 'movimientos', { ...gasto('2026-03-02', 100), categoriaId: id });
  await api('POST', 'movimientos', gasto('2026-03-02', 50));
  s.red = 'bien';
  const laptop = s.abrir(crearAlmacen());
  await laptop('DELETE', `categorias/${id}`);
  const { conexion } = await api('GET', 'estado');
  assert.deepEqual(s.movimientos().map((m) => m.monto), [1000, 50]);
  assert.equal(conexion.pendientes.length, 1);
  assert.ok(conexion.pendientes[0].error);
  await api('DELETE', `movimientos/${conexion.pendientes[0].id}`);
  assert.equal((await api('GET', 'estado')).conexion.pendientes.length, 0);
});

test('los datos inválidos se rechazan sin señal, y el servidor sigue teniendo la última palabra', async () => {
  const { s, api } = await usada();
  s.red = 'cortada';
  for (const malo of [{ monto: -5 }, { monto: 1.5 }, { cuentaId: 'ajena' }, { fecha: '2999-01-01' }]) {
    await assert.rejects(api('POST', 'movimientos', { ...gasto('2026-03-02', 100), ...malo }), (e) => Boolean(e.campos));
  }
  assert.equal((await api('GET', 'estado')).conexion.pendientes.length, 0);
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  s.red = 'bien';
  s.rechazo = { code: 'datos_invalidos', message: 'Monto no permitido.' };
  const { conexion } = await api('GET', 'estado');
  assert.equal(conexion.pendientes.length, 1);
  assert.match(conexion.problema, /rechazó/);
  assert.equal(s.movimientos().length, 1);
});

test('sin señal no permite otros cambios ni una copia incompleta', async () => {
  const { s, api } = await usada();
  const [{ id }] = s.movimientos();
  s.red = 'cortada';
  await api('GET', 'estado');
  for (const p of [['PUT', `movimientos/${id}`, ingreso('2026-03-01', 1)], ['DELETE', `movimientos/${id}`], ['POST', 'suscripciones', suscripcion()]]) {
    await assert.rejects(api(...p), /internet/);
  }
  await assert.rejects(api('GET', 'copia'), /internet/);
  assert.equal(s.movimientos()[0].monto, 1000);
});

test('al cerrarse por inactividad no quedan saldos ni registros; lo pendiente se conserva', async () => {
  const { s, almacen, api } = await usada();
  await api('POST', 'movimientos', { ...gasto('2026-03-02', 77777), descripcion: 'SECRETO' });
  s.red = 'cortada';
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  api.cerrar(false);
  const guardado = [...almacen.m.values()].join();
  assert.ok(!guardado.includes('SECRETO') && !guardado.includes('77777') && !guardado.includes('"monto":1000'));

  const anotar = crearApiAnotar(almacen, () => HOY);
  await anotar('POST', 'movimientos', gasto('2026-03-03', 200));
  const visto = await anotar('GET', 'estado');
  assert.equal(visto.cuantos, 2);
  assert.deepEqual([visto.movimientos, visto.cuentas.map((c) => c.saldo)], [[], [0, 0, 0]]);
  await assert.rejects(anotar('GET', 'copia'), /Inicia sesión/);

  s.red = 'bien';
  await s.abrir(almacen)('GET', 'estado'); // al volver a entrar
  assert.deepEqual(s.movimientos().map((m) => m.monto), [1000, 77777, 100, 200]);
});

test('cerrar sesión a mano borra todo, también si una respuesta llega tarde', async () => {
  const { s, almacen, api } = await usada();
  s.red = 'cortada';
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  s.red = 'bien';
  const tarde = api('GET', 'estado').catch(() => {});
  api.cerrar(true);
  await tarde;
  assert.equal(almacen.m.size, 0);
  assert.equal(puedeAnotar(almacen), false);
});

test('lo pendiente de una persona nunca se envía a otra', async () => {
  const { s, almacen, api } = await usada();
  s.red = 'cortada';
  await api('POST', 'movimientos', gasto('2026-03-02', 100));
  api.cerrar(false);
  s.red = 'bien';
  const luis = s.abrir(almacen, 'luis');
  const estado = await luis('GET', 'estado');
  assert.deepEqual([estado.movimientos, estado.conexion.pendientes], [[], []]);
  await luis('POST', 'movimientos', gasto('2026-03-02', 9));
  luis.cerrar(true);
  await s.abrir(almacen)('GET', 'estado');
  assert.deepEqual([s.movimientos('luis').length, s.movimientos('ana').length], [1, 2]);
});
