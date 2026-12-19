// Inicio de sesión, separación de datos entre usuarios y herencia de datos previos.
import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crearAcceso } from '../src/api/acceso.js';
import { Almacen } from '../src/persistencia/almacen.js';
import { Sesiones } from '../src/usuarios/sesiones.js';
import { Usuarios } from '../src/usuarios/usuarios.js';
import { gasto } from './ayudas.js';

const clave = randomUUID(); // contraseña distinta en cada ejecución
const datosDe = (nombre, contrasena = clave) => ({ nombre, contrasena, confirmacion: contrasena });

function preparar(t) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'usuarios-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  const reloj = { ahora: 1_000_000 };
  const arrancar = () => crearAcceso(new Usuarios(carpeta, () => reloj.ahora), new Sesiones(() => reloj.ahora));
  const cabeceras = (r) => ({ cookie: r.cookie.split(';')[0], 'x-usuario': r.contenido.usuario.id });
  return { carpeta, reloj, arrancar, atender: arrancar(), cabeceras };
}

test('sin sesión no se accede a ningún dato', (t) => {
  const { atender, cabeceras } = preparar(t);
  const ana = cabeceras(atender('POST', 'usuarios', datosDe('Ana'), {}));
  assert.throws(() => atender('GET', 'estado', null, {}), { estado: 401 });
  assert.throws(() => atender('GET', 'estado', null, { ...ana, cookie: 'sesion_gastos=falsa' }), { estado: 401 });
  assert.throws(() => atender('POST', 'movimientos', gasto('2026-01-01', 1), {}), { estado: 401 });
  atender('DELETE', 'sesion', {}, ana);
  assert.throws(() => atender('GET', 'estado', null, ana), { estado: 401 });
});

test('cada usuario ve solo sus registros, también al reiniciar', (t) => {
  const { atender, arrancar, cabeceras } = preparar(t);
  const ana = cabeceras(atender('POST', 'usuarios', datosDe('Ana'), {}));
  const luis = cabeceras(atender('POST', 'usuarios', datosDe('Luis'), {}));
  atender('POST', 'movimientos', gasto('2026-01-01', 500), ana);
  assert.equal(atender('GET', 'estado', null, ana).contenido.movimientos.length, 1);
  assert.equal(atender('GET', 'estado', null, luis).contenido.movimientos.length, 0);
  // Pestaña de Ana con la sesión de Luis: se rechaza en lugar de mezclar.
  assert.throws(() => atender('GET', 'estado', null, { ...luis, 'x-usuario': ana['x-usuario'] }), { estado: 401 });

  const nuevo = arrancar();
  const otraVez = cabeceras(nuevo('POST', 'sesion', { nombre: ' ANA ', contrasena: clave }, {}));
  assert.equal(nuevo('GET', 'estado', null, otraVez).contenido.movimientos.length, 1);
});

test('valida el registro y no guarda la contraseña', (t) => {
  const { atender, carpeta } = preparar(t);
  atender('POST', 'usuarios', datosDe('Ana'), {});
  const rechaza = (datos, campo) => assert.throws(() => atender('POST', 'usuarios', datos, {}), (e) => campo in e.campos);
  rechaza(datosDe('ana'), 'nombre');
  rechaza(datosDe('  '), 'nombre');
  rechaza(datosDe('Luis', 'corta'), 'contrasena');
  rechaza({ ...datosDe('Luis'), confirmacion: 'distinta' }, 'confirmacion');
  assert.ok(!fs.readFileSync(path.join(carpeta, 'usuarios.json'), 'utf8').includes(clave));
});

test('una huella antigua sigue sirviendo y se refuerza al entrar', (t) => {
  const { arrancar, carpeta } = preparar(t);
  const archivo = path.join(carpeta, 'usuarios.json');
  const sal = 'ab'.repeat(16);
  const antigua = { id: randomUUID(), nombre: 'Ana', sal, huella: scryptSync(clave, sal, 64).toString('hex') };
  fs.writeFileSync(archivo, JSON.stringify({ version: 1, usuarios: [antigua] }));
  const guardado = () => JSON.parse(fs.readFileSync(archivo, 'utf8')).usuarios[0];
  const entrar = (contrasena) => arrancar()('POST', 'sesion', { nombre: 'Ana', contrasena }, {});

  assert.throws(() => entrar('incorrecta'), { estado: 401 });
  assert.deepEqual(guardado(), antigua); // un intento fallido no cambia nada
  assert.equal(entrar(clave).contenido.usuario.id, antigua.id);
  const nueva = guardado();
  assert.equal(nueva.costo, 2 ** 17);
  assert.notEqual(nueva.sal, antigua.sal);
  assert.equal(entrar(clave).contenido.usuario.id, antigua.id);
  assert.deepEqual(guardado(), nueva); // ya reforzada, no se vuelve a escribir
  assert.throws(() => entrar('incorrecta'), { estado: 401 });
});

test('bloquea 30 segundos tras 5 contraseñas incorrectas', (t) => {
  const { atender, reloj } = preparar(t);
  atender('POST', 'usuarios', datosDe('Ana'), {});
  const entrar = (contrasena) => () => atender('POST', 'sesion', { nombre: 'Ana', contrasena }, {});
  for (let i = 0; i < 5; i++) assert.throws(entrar('incorrecta'), { estado: 401 });
  assert.throws(entrar(clave), { estado: 429 });
  reloj.ahora += 30_001;
  assert.equal(entrar(clave)().contenido.usuario.nombre, 'Ana');
});

test('la sesión vence tras 30 minutos sin uso y a las 12 horas aunque se use', (t) => {
  const { atender, reloj, cabeceras } = preparar(t);
  const ana = cabeceras(atender('POST', 'usuarios', datosDe('Ana'), {}));
  const rechaza = (c) => assert.throws(() => atender('GET', 'estado', null, c), { estado: 401 });
  for (let i = 0; i < 23; i++) { // 11 horas y media; cada uso la renueva
    reloj.ahora += 30 * 60_000;
    atender('GET', 'estado', null, ana);
  }
  reloj.ahora += 30 * 60_000;
  rechaza(ana);

  const otra = cabeceras(atender('POST', 'sesion', { nombre: 'Ana', contrasena: clave }, {}));
  reloj.ahora += 31 * 60_000;
  rechaza(otra);
});

test('el primer usuario hereda los datos guardados antes de existir usuarios', (t) => {
  const { atender, carpeta, cabeceras } = preparar(t);
  new Almacen(path.join(carpeta, 'datos.json')).modificar((d) => { d.valoresBase.salario = 777; });
  const ana = cabeceras(atender('POST', 'usuarios', datosDe('Ana'), {}));
  const luis = cabeceras(atender('POST', 'usuarios', datosDe('Luis'), {}));
  assert.equal(atender('GET', 'estado', null, ana).contenido.valoresBase.salario, 777);
  assert.equal(atender('GET', 'estado', null, luis).contenido.valoresBase.salario, 0);
  assert.ok(fs.existsSync(path.join(carpeta, 'datos-sin-usuario.json')));
});

test('desde la red se puede entrar, pero no crear usuarios', (t) => {
  const { atender, cabeceras } = preparar(t);
  assert.throws(() => atender('POST', 'usuarios', datosDe('Intruso'), {}, false), { estado: 403 });
  atender('POST', 'usuarios', datosDe('Ana'), {});
  assert.equal(atender('GET', 'sesion', null, {}, false).contenido.puedeCrear, false);
  const ana = cabeceras(atender('POST', 'sesion', { nombre: 'Ana', contrasena: clave }, {}, false));
  assert.equal(atender('GET', 'estado', null, ana, false).contenido.movimientos.length, 0);
});
