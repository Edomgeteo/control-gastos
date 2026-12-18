// Criterios del simulador de pagos.
import assert from 'node:assert/strict';
import test from 'node:test';
import { preparar, suscripcion } from './ayudas.js';

function simulacion(t, [ahorros, nequi], pagos, { dias = 30, extras = [] } = {}) {
  const p = preparar(t);
  p.iniciales(ahorros, nequi);
  for (const pago of pagos) p.api('POST', 'suscripciones', suscripcion(pago));
  const r = p.api('POST', 'simulador', { dias, extras });
  return { ...p, r, estados: Object.fromEntries(r.pagos.map((x) => [x.nombre, x.estado])) };
}

test('da prioridad a lo esencial aunque venza después', (t) => {
  const { estados, r } = simulacion(t, [100, 0], [
    { nombre: 'Cine', monto: 60, proximoCobro: '2026-03-21' },
    { nombre: 'Arriendo', monto: 90, proximoCobro: '2026-04-05', esencial: true },
  ]);
  assert.deepEqual(estados, { Arriendo: 'pagar', Cine: 'aplazar' });
  assert.equal(r.cuentas[0].restante, 10);
});

test('entre pagos iguales va primero la fecha y luego el menor monto', (t) => {
  const { r } = simulacion(t, [1000, 0], [
    { nombre: 'C', monto: 30, proximoCobro: '2026-03-25' },
    { nombre: 'B', monto: 20, proximoCobro: '2026-03-25' },
    { nombre: 'A', monto: 90, proximoCobro: '2026-03-10' },
  ], { dias: 15 });
  assert.deepEqual(r.pagos.map((p) => p.nombre), ['A', 'B', 'C']);
});

test('sugiere la transferencia exacta cuando la otra cuenta alcanza', (t) => {
  const { r, saldo } = simulacion(t, [50, 100], [{ nombre: 'Luz', monto: 80, esencial: true }]);
  assert.equal(r.pagos[0].estado, 'transferir');
  assert.deepEqual(r.pagos[0].transferencias, [{ monto: 30, cuentaId: 'nequi', cuentaDestinoId: 'ahorros' }]);
  assert.deepEqual(r.cuentas.map((c) => c.restante), [0, 70, 0]);
  assert.equal(saldo('nequi'), 100); // simular no modifica nada
});

test('reúne dinero de varias cuentas, incluido el efectivo, si una sola no alcanza', (t) => {
  const { api } = preparar(t);
  const saldos = { ahorros: 10, nequi: 40, efectivo: 60 };
  for (const [id, saldoInicial] of Object.entries(saldos)) {
    api('PUT', `cuentas/${id}`, { nombre: id, tipo: 'ahorros', saldoInicial });
  }
  api('POST', 'suscripciones', suscripcion({ nombre: 'Luz', monto: 100 }));
  const r = api('POST', 'simulador', { dias: 30 });
  assert.equal(r.pagos[0].estado, 'transferir');
  assert.deepEqual(r.pagos[0].transferencias.map((x) => [x.cuentaId, x.monto]), [['efectivo', 60], ['nequi', 30]]);
  assert.deepEqual(r.cuentas.map((c) => c.restante), [0, 10, 0]);
});

test('un pago posterior no le quita dinero a uno más urgente', (t) => {
  const { estados } = simulacion(t, [835, 100], [
    { nombre: 'Internet', monto: 85, proximoCobro: '2026-04-12', esencial: true },
    { nombre: 'Arriendo', monto: 900, proximoCobro: '2026-03-30', esencial: true },
  ]);
  // Arriendo usa todo Ahorros y 65 de Nequi; a Internet solo le quedan 35.
  assert.deepEqual(estados, { Arriendo: 'transferir', Internet: 'aplazar' });
});

test('si un esencial no se cubre, los no esenciales se aplazan', (t) => {
  const { estados } = simulacion(t, [50, 40], [
    { nombre: 'Arriendo', monto: 500, esencial: true },
    { nombre: 'Agua', monto: 45, esencial: true },
    { nombre: 'Música', monto: 5, cuentaId: 'nequi' },
  ]);
  assert.deepEqual(estados, { Agua: 'pagar', Arriendo: 'aplazar', Música: 'aplazar' });
});

test('respeta el plazo, las inactivas, los vencidos y los pagos agregados', (t) => {
  const { r } = simulacion(t, [1000, 0], [
    { nombre: 'Lejana', proximoCobro: '2026-03-28', monto: 1 },
    { nombre: 'Inactiva', activa: false, monto: 1 },
    { nombre: 'Gimnasio', periodicidad: 'semanal', proximoCobro: '2026-03-13', monto: 10 },
  ], { dias: 7, extras: [{ nombre: 'Regalo', monto: 5, fecha: '2026-03-22', cuentaId: 'ahorros', esencial: false }] });
  assert.deepEqual(r.pagos.map((p) => [p.nombre, p.fecha]), [
    ['Gimnasio', '2026-03-13'], ['Gimnasio', '2026-03-20'], ['Regalo', '2026-03-22'], ['Gimnasio', '2026-03-27']]);
  assert.deepEqual(r.pagos.filter((p) => p.registrable).map((p) => p.fecha), ['2026-03-13']);
});

test('nunca asigna más dinero del disponible, ni con saldos negativos', (t) => {
  for (const [a, n] of [[0, 0], [100, 30], [70, 200], [130, 130]]) {
    const { r } = simulacion(t, [a, n], [
      { nombre: '1', monto: 60, esencial: true }, { nombre: '2', monto: 50, cuentaId: 'nequi' },
      { nombre: '3', monto: 40 }, { nombre: '4', monto: 25, cuentaId: 'nequi', esencial: true },
    ]);
    const asignado = r.pagos.filter((p) => p.estado !== 'aplazar').reduce((s, p) => s + p.monto, 0);
    assert.equal(r.cuentas.reduce((s, c) => s + c.restante, 0), a + n - asignado);
    assert.ok(r.cuentas.every((c) => c.restante >= 0));
  }
  const p = preparar(t);
  p.iniciales(0, 100);
  p.api('POST', 'movimientos', { tipo: 'gasto', fecha: '2026-03-01', monto: 50, categoriaId: 'otros', cuentaId: 'ahorros' });
  p.api('POST', 'suscripciones', suscripcion({ monto: 60 }));
  // Faltan 110 (60 del pago + 50 del saldo negativo) y Nequi solo tiene 100.
  assert.equal(p.api('POST', 'simulador', { dias: 30 }).pagos[0].estado, 'aplazar');
});
