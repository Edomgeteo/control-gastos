// Cuentas nuevas, colores y tarjetas de crédito y débito.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actualizarDatos, datosIniciales } from '../src/configuracion/opciones.js';
import { gasto, HOY, ingreso, preparar, suscripcion, transferencia } from './ayudas.js';

const campo = (nombre) => (e) => Boolean(e.campos?.[nombre]);
const banco = (cambios = {}) => ({ nombre: 'Bancolombia', tipo: 'ahorros', saldoInicial: 100_000, ...cambios });
const credito = (cambios = {}) => ({ nombre: 'Visa', tipo: 'credito', cupo: 1_000_000, deudaInicial: 0, ...cambios });

function escenario(t) {
  const p = preparar(t);
  p.iniciales(500_000, 200_000);
  const cuenta = (id) => p.api('GET', 'estado').cuentas.find((c) => c.id === id);
  return { ...p, cuenta };
}

test('se agregan cuentas, se renombran y se cambia su color', (t) => {
  const { api, cuenta } = escenario(t);
  const { id, color } = api('POST', 'cuentas', banco());
  assert.ok(!['celeste', 'violeta', 'naranja'].includes(color)); // propone uno sin usar
  assert.equal(cuenta(id).saldo, 100_000);
  api('PUT', `cuentas/${id}`, banco({ nombre: 'Mi banco', color: 'amarillo' }));
  assert.deepEqual([cuenta(id).nombre, cuenta(id).color], ['Mi banco', 'amarillo']);
  api('PUT', 'cuentas/nequi', { nombre: 'Nequi', tipo: 'billetera', saldoInicial: 0 });
  assert.equal(cuenta('nequi').color, 'violeta'); // sin indicar color, conserva el suyo
  assert.throws(() => api('POST', 'cuentas', banco({ nombre: 'mi BANCO' })), campo('nombre'));
  assert.throws(() => api('POST', 'cuentas', banco({ nombre: 'Otro', color: 'x"><b>' })), campo('color'));
  assert.throws(() => api('PUT', `cuentas/${id}`, credito()), campo('tipo'));
});

test('solo se borran cuentas sin uso, nunca Efectivo', (t) => {
  const { api } = escenario(t);
  const { id } = api('POST', 'cuentas', banco());
  const m = api('POST', 'movimientos', gasto(HOY, 1_000, 'otros', id));
  assert.throws(() => api('DELETE', `cuentas/${id}`), /registros/);
  api('DELETE', `movimientos/${m.id}`);
  api('DELETE', `cuentas/${id}`);
  assert.throws(() => api('DELETE', 'cuentas/efectivo'), /Efectivo/);
  api('DELETE', 'cuentas/nequi');
  assert.throws(() => api('DELETE', 'cuentas/ahorros'), /al menos una/);
});

test('crédito: la compra es gasto y deuda; pagarla no se cuenta otra vez', (t) => {
  const { api, cuenta, saldo } = escenario(t);
  const { id } = api('POST', 'cuentas', credito({ deudaInicial: 50_000 }));
  assert.deepEqual([cuenta(id).debe, cuenta(id).disponible], [50_000, 950_000]);
  api('POST', 'movimientos', gasto(HOY, 120_000, 'otros', id));
  assert.deepEqual([cuenta(id).debe, cuenta(id).disponible, saldo('ahorros')], [170_000, 830_000, 500_000]);
  api('POST', 'movimientos', transferencia(HOY, 100_000, 'ahorros', id));
  assert.deepEqual([cuenta(id).debe, saldo('ahorros')], [70_000, 400_000]);
  const informe = api('GET', 'informe/2026-03');
  assert.equal(informe.gastos, 120_000);
  assert.ok(informe.verificaciones.every((v) => v.correcto));
});

test('crédito: no recibe ingresos ni presta a otras cuentas, y valida su cupo', (t) => {
  const { api } = escenario(t);
  const { id } = api('POST', 'cuentas', credito());
  assert.throws(() => api('POST', 'movimientos', ingreso(HOY, 1_000, 'salario', id)), campo('cuentaId'));
  assert.throws(() => api('POST', 'movimientos', transferencia(HOY, 1_000, id, 'ahorros')), campo('cuentaId'));
  assert.throws(() => api('POST', 'cuentas', credito({ nombre: 'Otra', cupo: 0 })), campo('cupo'));
  assert.throws(() => api('POST', 'cuentas', credito({ nombre: 'Otra', deudaInicial: -1 })), campo('deudaInicial'));
});

test('débito: descuenta de su cuenta y conserva el historial si cambia de cuenta', (t) => {
  const { api, saldo, almacen } = escenario(t);
  const tarjeta = api('POST', 'tarjetas-debito', { nombre: 'Débito ahorros', cuentaId: 'ahorros' });
  const g = api('POST', 'movimientos', gasto(HOY, 30_000, 'otros', tarjeta.id));
  assert.deepEqual([g.cuentaId, g.tarjetaId, saldo('ahorros')], ['ahorros', tarjeta.id, 470_000]);
  api('PUT', `tarjetas-debito/${tarjeta.id}`, { nombre: 'Débito Nequi', cuentaId: 'nequi' });
  api('PUT', `movimientos/${g.id}`, gasto(HOY, 40_000, 'otros', tarjeta.id));
  assert.deepEqual([saldo('ahorros'), saldo('nequi')], [460_000, 200_000]);
  assert.throws(() => api('DELETE', `tarjetas-debito/${tarjeta.id}`), /gastos/);
  api('PUT', `movimientos/${g.id}`, gasto(HOY, 40_000, 'otros', 'nequi'));
  assert.equal(almacen.datos.movimientos[0].tarjetaId, undefined);
  api('DELETE', `tarjetas-debito/${tarjeta.id}`);
  assert.throws(() => api('POST', 'movimientos', transferencia(HOY, 1, tarjeta.id, 'nequi')), campo('cuentaId'));
  for (const cuentaId of ['efectivo', api('POST', 'cuentas', credito()).id]) {
    assert.throws(() => api('POST', 'tarjetas-debito', { nombre: 'X', cuentaId }), campo('cuentaId'));
  }
});

test('el simulador usa el cupo de la tarjeta, pero no lo presta', (t) => {
  const { api } = preparar(t);
  const { id } = api('POST', 'cuentas', credito({ cupo: 90_000 }));
  api('POST', 'suscripciones', suscripcion({ nombre: 'Streaming', monto: 60_000, cuentaId: id }));
  api('POST', 'suscripciones', suscripcion({ nombre: 'Agua', monto: 10_000, cuentaId: 'ahorros' }));
  const { pagos } = api('POST', 'simulador', { dias: 15 });
  assert.deepEqual(Object.fromEntries(pagos.map((p) => [p.nombre, p.estado])), { Streaming: 'pagar', Agua: 'aplazar' });
});

test('los datos anteriores conservan todo y reciben sus colores', () => {
  const { tarjetasDebito, ...anteriores } = datosIniciales();
  anteriores.cuentas.forEach((c) => { delete c.color; });
  const datos = actualizarDatos({ ...anteriores, version: 3, movimientos: [{ id: 'a', ...gasto(HOY, 5_000) }] });
  assert.deepEqual(datos.cuentas.map((c) => [c.id, c.color]), [['ahorros', 'celeste'], ['nequi', 'violeta'], ['efectivo', 'naranja']]);
  assert.deepEqual([datos.version, datos.tarjetasDebito, datos.movimientos.length], [4, [], 1]);
});
