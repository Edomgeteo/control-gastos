// Cuadre del informe mensual.
import assert from 'node:assert/strict';
import test from 'node:test';
import { gasto, ingreso, preparar, suscripcion, transferencia } from './ayudas.js';

function escenario(t) {
  const p = preparar(t);
  p.iniciales(500_000, 100_000);
  const agregar = (m) => p.api('POST', 'movimientos', m);
  agregar(ingreso('2026-02-28', 2_000_000));
  agregar(gasto('2026-02-10', 300_000, 'salud'));
  agregar(ingreso('2026-03-01', 2_100_000));
  agregar(ingreso('2026-03-05', 400_000, 'oficios', 'nequi'));
  agregar(gasto('2026-03-06', 250_000, 'alimentacion'));
  agregar(gasto('2026-03-07', 50_000, 'transporte', 'nequi'));
  const s = p.api('POST', 'suscripciones', suscripcion());
  p.api('POST', `suscripciones/${s.id}/pagar`, { fecha: '2026-03-20', monto: 80_000 });
  return { ...p, agregar, s };
}

test('totales, desgloses y saldo final calculados a mano', (t) => {
  const { api, s } = escenario(t);
  const i = api('GET', 'informe/2026-03');
  assert.equal(i.ingresos, 2_500_000);
  assert.equal(i.gastos, 380_000);
  assert.equal(i.resultado, 2_120_000);
  assert.equal(i.saldoInicio, 2_300_000);
  assert.equal(i.saldoFinal, 4_420_000);
  assert.deepEqual(i.ingresosPorOrigen, { salario: 2_100_000, oficios: 400_000 });
  assert.deepEqual(i.suscripciones, [{ id: s.id, nombre: 'Internet', monto: 80_000, cantidad: 1 }]);
  assert.deepEqual(i.categorias.map((c) => [c.id, c.monto, c.montoAnterior]), [
    ['alimentacion', 250_000, 0], ['suscripciones', 80_000, 0], ['transporte', 50_000, 0], ['salud', 0, 300_000]]);
  assert.deepEqual(i.anterior, {
    tipo: 'mes', desde: '2026-02-01', hasta: '2026-02-28', ingresos: 2_000_000, gastos: 300_000, resultado: 1_700_000, saldoFinal: 2_300_000 });
  assert.ok(i.verificaciones.every((v) => v.correcto));
});

test('las transferencias mueven saldos, pero no ingresos, gastos ni saldo total', (t) => {
  const { api, agregar } = escenario(t);
  const antes = api('GET', 'informe/2026-03');
  agregar(transferencia('2026-03-10', 700_000));
  agregar(transferencia('2026-03-11', 100_000, 'nequi', 'ahorros'));
  const despues = api('GET', 'informe/2026-03');
  for (const campo of ['ingresos', 'gastos', 'resultado', 'saldoFinal']) {
    assert.equal(despues[campo], antes[campo], campo);
  }
  assert.equal(despues.transferido, 800_000);
  assert.equal(despues.cuentas[0].saldoFinal, antes.cuentas[0].saldoFinal - 600_000);
  assert.equal(despues.cuentas[1].saldoFinal, antes.cuentas[1].saldoFinal + 600_000);
  assert.ok(despues.verificaciones.every((v) => v.correcto));
});

test('un retiro pasa el dinero a efectivo y solo cuenta como gasto al usarlo', (t) => {
  const { api, agregar, saldo } = escenario(t);
  const antes = api('GET', 'informe/2026-03');
  const [ahorros, nequi] = [saldo('ahorros'), saldo('nequi')];
  agregar(transferencia('2026-03-10', 200_000, 'ahorros', 'efectivo'));
  agregar(transferencia('2026-03-10', 50_000, 'nequi', 'efectivo'));
  assert.deepEqual([saldo('ahorros'), saldo('nequi'), saldo('efectivo')], [ahorros - 200_000, nequi - 50_000, 250_000]);
  assert.equal(api('GET', 'informe/2026-03').gastos, antes.gastos);
  agregar(gasto('2026-03-11', 30_000, 'otros', 'efectivo'));
  const despues = api('GET', 'informe/2026-03');
  assert.equal(despues.gastos, antes.gastos + 30_000);
  assert.equal(saldo('efectivo'), 220_000);
  assert.ok(despues.verificaciones.every((v) => v.correcto));
});

test('sin datos en el mes anterior no hay comparación', (t) => {
  const { api } = escenario(t);
  assert.equal(api('GET', 'informe/2026-02').anterior, null);
  assert.throws(() => api('GET', 'informe/2026-13'), { estado: 400 });
});

test('el informe cuadra con 400 movimientos variados', (t) => {
  const { api, almacen, iniciales } = preparar(t);
  iniciales(1_000_000, 1_000_000);
  // Generador pseudoaleatorio fijo: la prueba siempre usa los mismos datos.
  let semilla = 7;
  const azar = (n) => (semilla = (semilla * 48271) % 2147483647) % n;
  const cuentas = ['ahorros', 'nequi'];
  almacen.modificar((d) => {
    for (let i = 0; i < 400; i++) {
      const fecha = `2026-0${1 + azar(3)}-${String(1 + azar(20)).padStart(2, '0')}`;
      const a = azar(2);
      const monto = 1 + azar(500_000);
      const base = [
        ingreso(fecha, monto, ['salario', 'oficios'][azar(2)], cuentas[a]),
        gasto(fecha, monto, d.categorias[azar(8)].id, cuentas[a]),
        transferencia(fecha, monto, cuentas[a], cuentas[1 - a]),
      ][azar(3)];
      d.movimientos.push({ id: String(i), ...base });
    }
  });
  for (const mes of ['2026-01', '2026-02', '2026-03']) {
    const i = api('GET', `informe/${mes}`);
    assert.ok(i.movimientos.length > 50);
    assert.ok(i.verificaciones.every((v) => v.correcto), mes);
  }
});
