// Deudas por pagar: abonos, límites y efecto en saldos e informe.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actualizarDatos, datosIniciales } from '../src/configuracion/opciones.js';
import { gasto, HOY, preparar } from './ayudas.js';

const deuda = (cambios = {}) =>
  ({ acreedor: 'Juan', monto: 100_000, descripcion: '', fechaLimite: '', categoriaId: 'otros', ...cambios });
const abono = (monto, cambios = {}) => ({ monto, cuentaId: 'nequi', fecha: HOY, hora: '10:00', ...cambios });
const campo = (nombre) => (e) => Boolean(e.campos?.[nombre]);

function escenario(t) {
  const p = preparar(t);
  p.iniciales(0, 500_000);
  const { id } = p.api('POST', 'deudas', deuda());
  return { ...p, id, ver: () => p.api('GET', 'estado').deudas.find((d) => d.id === id) };
}

test('anotar una deuda no mueve dinero; abonar lo descuenta y cuenta como gasto', (t) => {
  const { api, id, ver, saldo } = escenario(t);
  assert.equal(saldo('nequi'), 500_000);
  assert.equal(api('GET', 'informe/2026-03').gastos, 0);
  api('POST', `deudas/${id}/abonar`, abono(30_000));
  assert.deepEqual([ver().abonado, ver().pendiente, saldo('nequi')], [30_000, 70_000, 470_000]);
  const informe = api('GET', 'informe/2026-03');
  assert.equal(informe.gastos, 30_000);
  assert.ok(informe.verificaciones.every((v) => v.correcto));
  api('POST', `deudas/${id}/abonar`, abono(70_000));
  assert.equal(ver().pendiente, 0);
});

test('un abono nunca supera lo pendiente, tampoco al editarlo', (t) => {
  const { api, id, ver } = escenario(t);
  assert.throws(() => api('POST', `deudas/${id}/abonar`, abono(100_001)), campo('monto'));
  const a = api('POST', `deudas/${id}/abonar`, abono(60_000));
  assert.throws(() => api('POST', `deudas/${id}/abonar`, abono(40_001)), campo('monto'));
  api('POST', `deudas/${id}/abonar`, abono(10_000));
  assert.throws(() => api('PUT', `movimientos/${a.id}`, gasto(HOY, 90_001)), campo('monto'));
  api('PUT', `movimientos/${a.id}`, gasto(HOY, 90_000));
  assert.equal(ver().pendiente, 0);
  assert.throws(() => api('PUT', `deudas/${id}`, deuda({ monto: 99_999 })), campo('monto'));
  api('DELETE', `movimientos/${a.id}`);
  assert.equal(ver().pendiente, 90_000);
});

test('una deuda con abonos no se borra, ni la categoría que usa', (t) => {
  const { api, id } = escenario(t);
  assert.throws(() => api('DELETE', 'categorias/otros'), /en uso/);
  const a = api('POST', `deudas/${id}/abonar`, abono(1_000));
  assert.throws(() => api('DELETE', `deudas/${id}`), /abonos/);
  api('DELETE', `movimientos/${a.id}`);
  api('DELETE', `deudas/${id}`);
  assert.equal(api('GET', 'estado').deudas.length, 0);
});

test('se validan los datos de la deuda y del abono', (t) => {
  const { api, id } = escenario(t);
  for (const [nombre, valor] of [['acreedor', ' '], ['monto', 0], ['fechaLimite', '2026-02-30'], ['categoriaId', 'x']]) {
    assert.throws(() => api('POST', 'deudas', deuda({ [nombre]: valor })), campo(nombre));
  }
  for (const [nombre, valor] of [['cuentaId', 'x'], ['fecha', '2026-03-21'], ['monto', -1]]) {
    assert.throws(() => api('POST', `deudas/${id}/abonar`, abono(1_000, { [nombre]: valor })), campo(nombre));
  }
  assert.equal(api('POST', 'deudas', deuda({ fechaLimite: '2027-01-15' })).fechaLimite, '2027-01-15');
});

test('los datos guardados antes de esta función se conservan', () => {
  const { deudas, ...anteriores } = datosIniciales();
  const movimientos = [{ id: 'a', ...gasto(HOY, 5_000) }];
  const datos = actualizarDatos({ ...anteriores, version: 2, movimientos });
  assert.deepEqual([datos.version, datos.deudas, datos.movimientos, datos.cuentas, datos.categorias],
    [3, [], movimientos, anteriores.cuentas, anteriores.categorias]);
});
