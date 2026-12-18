// Validación, persistencia, saldos y ciclo de las suscripciones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { esFechaValida, siguienteCobro } from '../src/finanzas/fechas.js';
import { Almacen } from '../src/persistencia/almacen.js';
import { gasto, ingreso, preparar, suscripcion, transferencia } from './ayudas.js';

const campoInvalido = (campo) => (e) => e.estado === 400 && campo in e.campos;

test('rechaza montos, fechas y campos inválidos sin guardar nada', (t) => {
  const { api, almacen } = preparar(t);
  const crear = (m) => () => api('POST', 'movimientos', m);
  for (const monto of [0, -5, 10.5, '100', null, NaN, Infinity]) {
    assert.throws(crear(gasto('2026-03-01', monto)), campoInvalido('monto'));
  }
  for (const fecha of ['', '2026-02-30', '01/03/2026', '2026-03-21']) {
    assert.throws(crear(gasto(fecha, 100)), campoInvalido('fecha'));
  }
  assert.throws(crear({ ...ingreso('2026-03-01', 100), descripcion: '  ' }), campoInvalido('descripcion'));
  assert.throws(crear(gasto('2026-03-01', 100, 'inexistente')), campoInvalido('categoriaId'));
  assert.throws(crear(gasto('2026-03-01', 100, 'otros', 'inexistente')), campoInvalido('cuentaId'));
  assert.throws(crear(transferencia('2026-03-01', 100, 'nequi', 'nequi')), campoInvalido('cuentaDestinoId'));
  assert.throws(crear({ tipo: 'otro' }), campoInvalido('tipo'));
  assert.equal(almacen.datos.movimientos.length, 0);
});

test('la hora se valida, se guarda y es opcional', (t) => {
  const { api, almacen } = preparar(t);
  for (const hora of ['24:00', '9:30', '12:60', 'tarde', 930]) {
    assert.throws(() => api('POST', 'movimientos', { ...gasto('2026-03-01', 100), hora }), campoInvalido('hora'));
  }
  const g = api('POST', 'movimientos', { ...gasto('2026-03-01', 100), hora: '14:05' });
  assert.equal(almacen.datos.movimientos[0].hora, '14:05');
  // Los registros antiguos no tienen hora y se pueden seguir editando sin ella.
  api('PUT', `movimientos/${g.id}`, { ...gasto('2026-03-01', 200), hora: '' });
  assert.equal(almacen.datos.movimientos[0].hora, undefined);
  const s = api('POST', 'suscripciones', suscripcion());
  assert.equal(api('POST', `suscripciones/${s.id}/pagar`, { fecha: '2026-03-20', hora: '08:00', monto: 1 }).hora, '08:00');
});

test('los saldos reflejan crear, editar y borrar', (t) => {
  const { api, saldo, iniciales } = preparar(t);
  iniciales(100_000, 50_000);
  api('POST', 'movimientos', ingreso('2026-03-01', 1_000_000));
  const g = api('POST', 'movimientos', gasto('2026-03-02', 200_000));
  api('POST', 'movimientos', transferencia('2026-03-03', 300_000));
  assert.equal(saldo('ahorros'), 600_000);
  assert.equal(saldo('nequi'), 350_000);
  api('PUT', `movimientos/${g.id}`, gasto('2026-03-02', 50_000, 'otros', 'nequi'));
  assert.equal(saldo('ahorros'), 800_000);
  assert.equal(saldo('nequi'), 300_000);
  api('DELETE', `movimientos/${g.id}`);
  assert.equal(saldo('nequi'), 350_000);
});

test('los datos persisten al reabrir y un archivo dañado no se sobrescribe', (t) => {
  const { api, archivo } = preparar(t);
  api('POST', 'movimientos', gasto('2026-03-01', 100));
  assert.equal(new Almacen(archivo).datos.movimientos.length, 1);
  fs.writeFileSync(archivo, '{dañado');
  assert.throws(() => new Almacen(archivo), /No se pudo leer/);
  assert.equal(fs.readFileSync(archivo, 'utf8'), '{dañado');
});

test('agrega Efectivo a los datos guardados antes, sin alterar lo demás', (t) => {
  const { api, archivo } = preparar(t);
  api('POST', 'movimientos', gasto('2026-03-01', 100));
  const viejo = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  viejo.version = 1;
  viejo.cuentas.pop();
  fs.writeFileSync(archivo, JSON.stringify(viejo));
  const almacen = new Almacen(archivo);
  assert.deepEqual(almacen.datos.cuentas.map((c) => c.id), ['ahorros', 'nequi', 'efectivo']);
  assert.deepEqual(almacen.datos.movimientos, viejo.movimientos);
  almacen.modificar(() => {});
  assert.equal(new Almacen(archivo).datos.cuentas.length, 3); // no se repite
});

test('fechas: años bisiestos y cobros a fin de mes', () => {
  assert.equal(esFechaValida('2028-02-29'), true);
  assert.equal(esFechaValida('2026-02-29'), false);
  assert.equal(siguienteCobro('2026-01-31', 'mensual', 31), '2026-02-28');
  assert.equal(siguienteCobro('2026-02-28', 'mensual', 31), '2026-03-31');
  assert.equal(siguienteCobro('2026-12-15', 'mensual', 15), '2027-01-15');
  assert.equal(siguienteCobro('2026-11-30', 'trimestral', 30), '2027-02-28');
  assert.equal(siguienteCobro('2028-02-29', 'anual', 29), '2029-02-28');
  assert.equal(siguienteCobro('2026-12-28', 'semanal', 28), '2027-01-04');
  assert.equal(siguienteCobro('2026-02-20', 'quincenal', 20), '2026-03-07');
});

test('pagar una suscripción crea el gasto y avanza; borrar el pago lo revierte', (t) => {
  const { api, saldo, almacen } = preparar(t);
  const s = api('POST', 'suscripciones', suscripcion({ proximoCobro: '2026-01-31' }));
  const proximo = () => almacen.datos.suscripciones[0].proximoCobro;
  const pagar = () => api('POST', `suscripciones/${s.id}/pagar`, { fecha: '2026-03-01', monto: 80000 });
  const primero = pagar();
  assert.equal(proximo(), '2026-02-28');
  const segundo = pagar();
  assert.equal(proximo(), '2026-03-31');
  assert.equal(saldo('ahorros'), -160000);

  // Editar el gasto conserva el vínculo con la suscripción.
  api('PUT', `movimientos/${segundo.id}`, gasto('2026-03-02', 85000));
  assert.equal(almacen.datos.movimientos[1].suscripcionId, s.id);

  assert.throws(() => api('DELETE', `suscripciones/${s.id}`), { estado: 409 });
  api('DELETE', `movimientos/${segundo.id}`);
  assert.equal(proximo(), '2026-02-28');
  api('DELETE', `movimientos/${primero.id}`);
  assert.equal(proximo(), '2026-01-31');
  api('DELETE', `suscripciones/${s.id}`);
  assert.equal(almacen.datos.suscripciones.length, 0);
});

test('las categorías en uso no se borran ni se repiten', (t) => {
  const { api } = preparar(t);
  api('POST', 'movimientos', gasto('2026-03-01', 100, 'salud'));
  assert.throws(() => api('DELETE', 'categorias/salud'), { estado: 409 });
  assert.throws(() => api('POST', 'categorias', { nombre: 'SALUD' }), campoInvalido('nombre'));
  api('DELETE', 'categorias/vivienda');
});
