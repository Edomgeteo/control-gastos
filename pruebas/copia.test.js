// Copia de seguridad: completa, sin cálculos añadidos y suficiente para recuperar los datos.
import assert from 'node:assert/strict';
import test from 'node:test';
import { actualizarDatos } from '../src/configuracion/opciones.js';
import { crearApi } from '../src/api/rutas.js';
import { HOY, gasto, ingreso, preparar, suscripcion } from './ayudas.js';

test('la copia trae todo lo guardado y recupera el mismo estado', (t) => {
  const { api, almacen } = preparar(t);
  api('POST', 'movimientos', ingreso('2026-03-01', 900));
  api('POST', 'movimientos', { ...gasto('2026-03-02', 100), descripcion: 'Café ñ "comillas" $copia 👍' });
  const s = api('POST', 'suscripciones', suscripcion());
  api('POST', `suscripciones/${s.id}/pagar`, { fecha: HOY, monto: 10 });
  api('POST', 'deudas', { acreedor: 'Banco', monto: 50, categoriaId: 'otros' });

  const copia = api('GET', 'copia');
  assert.deepEqual(copia, almacen.datos);
  const archivo = JSON.stringify(copia, null, 2);
  const otro = { datos: actualizarDatos(JSON.parse(archivo)), modificar(f) { return f(this.datos); } };
  // Se compara como queda guardado: JSON omite los campos opcionales vacíos.
  const guardado = (estado) => JSON.parse(JSON.stringify(estado));
  assert.deepEqual(guardado(crearApi(otro, () => HOY)('GET', 'estado')), guardado(api('GET', 'estado')));

  copia.movimientos.length = 0; // cambiar la copia no toca los datos
  assert.equal(api('GET', 'estado').movimientos.length, 3);
});
