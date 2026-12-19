// Peticiones manipuladas contra el servidor local: se envían sin pasar por la interfaz.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crearAcceso } from '../src/api/acceso.js';
import { COLORES, datosIniciales, PERIODICIDADES, TIPOS_CUENTA, TIPOS_INGRESO } from '../src/configuracion/opciones.js';
import { hoyLocal } from '../src/finanzas/fechas.js';
import { Sesiones } from '../src/usuarios/sesiones.js';
import { Usuarios } from '../src/usuarios/usuarios.js';
import { gasto, suscripcion } from './ayudas.js';

const HOY = hoyLocal();

function preparar(t) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'manipulacion-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  const atender = crearAcceso(new Usuarios(carpeta), new Sesiones());
  const entrar = (nombre) => {
    const contrasena = randomUUID();
    const r = atender('POST', 'usuarios', { nombre, contrasena, confirmacion: contrasena }, {});
    const cabeceras = { cookie: r.cookie.split(';')[0], 'x-usuario': r.contenido.usuario.id };
    return (metodo, ruta, cuerpo = {}) => atender(metodo, ruta, cuerpo, cabeceras).contenido;
  };
  const ana = entrar('Ana');
  /** Exige el rechazo y que los datos queden exactamente como estaban. */
  const rechaza = (estado, ...peticion) => {
    const antes = JSON.stringify(ana('GET', 'estado'));
    assert.throws(() => ana(...peticion), { estado }, peticion.join(' '));
    assert.equal(JSON.stringify(ana('GET', 'estado')), antes);
  };
  return { ana, entrar, rechaza };
}

test('crear y editar: el servidor revisa los datos aunque no pasen por el formulario', (t) => {
  const { ana, rechaza } = preparar(t);
  const { id } = ana('POST', 'movimientos', gasto(HOY, 100));
  for (const cambio of [{ monto: -1 }, { monto: '100' }, { fecha: '2099-01-01' }, { cuentaId: 'x' }, { categoriaId: null }]) {
    rechaza(400, 'POST', 'movimientos', { ...gasto(HOY, 100), ...cambio });
    rechaza(400, 'PUT', `movimientos/${id}`, { ...gasto(HOY, 100), ...cambio });
  }
  assert.equal(ana('PUT', `movimientos/${id}`, { ...gasto(HOY, 5), tipo: 'ingreso', id: 'otro' }).tipo, 'gasto');
});

test('eliminar: no borra lo que está en uso ni lo que no existe', (t) => {
  const { ana, rechaza } = preparar(t);
  const s = ana('POST', 'suscripciones', suscripcion());
  ana('POST', `suscripciones/${s.id}/pagar`, { fecha: HOY, monto: 10 });
  rechaza(409, 'DELETE', `suscripciones/${s.id}`);
  rechaza(409, 'DELETE', 'categorias/suscripciones');
  rechaza(409, 'DELETE', 'cuentas/efectivo');
  rechaza(404, 'DELETE', `movimientos/${randomUUID()}`);
  rechaza(404, 'DELETE', 'movimientos');
});

test('pagar: no acepta montos falsos ni más de lo que se debe', (t) => {
  const { ana, rechaza } = preparar(t);
  const s = ana('POST', 'suscripciones', suscripcion());
  const d = ana('POST', 'deudas', { acreedor: 'Banco', monto: 100, categoriaId: 'otros' });
  rechaza(400, 'POST', `suscripciones/${s.id}/pagar`, { fecha: HOY, monto: 0 });
  rechaza(404, 'POST', `suscripciones/${randomUUID()}/pagar`, { fecha: HOY, monto: 10 });
  rechaza(400, 'POST', `deudas/${d.id}/abonar`, { fecha: HOY, monto: 101, cuentaId: 'ahorros' });
});

test('nadie edita, borra ni paga lo de otra persona, aunque conozca el identificador', (t) => {
  const { ana, entrar } = preparar(t);
  const luis = entrar('Luis');
  const m = ana('POST', 'movimientos', gasto(HOY, 100));
  const s = ana('POST', 'suscripciones', suscripcion());
  assert.throws(() => luis('PUT', `movimientos/${m.id}`, gasto(HOY, 1)), { estado: 404 });
  assert.throws(() => luis('DELETE', `movimientos/${m.id}`), { estado: 404 });
  assert.throws(() => luis('POST', `suscripciones/${s.id}/pagar`, { fecha: HOY, monto: 1 }), { estado: 404 });
  assert.equal(ana('GET', 'estado').movimientos[0].monto, 100);
});

test('las reglas de Supabase conocen las mismas opciones y versión que la aplicación', () => {
  const sql = fs.readFileSync(path.resolve(import.meta.dirname, '../supabase/validacion.sql'), 'utf8');
  for (const opciones of [COLORES, PERIODICIDADES, TIPOS_CUENTA, TIPOS_INGRESO]) {
    for (const clave of Object.keys(opciones)) assert.ok(sql.includes(`'${clave}'`), `falta «${clave}» en validacion.sql`);
  }
  assert.ok(sql.includes(`is distinct from '${datosIniciales().version}'::jsonb`), 'validacion.sql es de otra versión de los datos');
});
